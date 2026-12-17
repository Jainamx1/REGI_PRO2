import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DataPaths, openDatabase } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import {
  decryptBytes,
  encryptBytes,
  sha256Hex,
  unwrapMasterKeyWithRecoveryKey,
} from '../security/cryptoService';
import { DomainError } from './customerService';

interface BackupManifest {
  formatVersion: 1;
  createdAt: string;
  backupType: string;
  dbSha256: string;
  recordCounts: {
    users: number;
    customers: number;
    properties: number;
    transactions: number;
    documents: number;
  };
  files: Array<{
    area: 'documents' | 'templates' | 'attachments';
    filename: string;
    sha256: string;
    sizeBytes: number;
  }>;
  recoveryWrappedKey: string;
}

interface BackupArchivePayload {
  manifest: BackupManifest;
  dbBase64: string;
  files: Array<{
    area: 'documents' | 'templates' | 'attachments';
    filename: string;
    dataBase64: string;
  }>;
}

function collectVaultFiles(paths: DataPaths) {
  const areas: Array<{
    area: 'documents' | 'templates' | 'attachments';
    dir: string;
  }> = [
    { area: 'documents', dir: paths.vaultDocsDir },
    { area: 'templates', dir: paths.vaultTemplatesDir },
    { area: 'attachments', dir: paths.vaultAttachmentsDir },
  ];

  const files: BackupArchivePayload['files'] = [];
  const manifestFiles: BackupManifest['files'] = [];

  for (const item of areas) {
    if (!fs.existsSync(item.dir)) continue;
    for (const entry of fs.readdirSync(item.dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(item.dir, entry.name);
      const buf = fs.readFileSync(fullPath);
      manifestFiles.push({
        area: item.area,
        filename: entry.name,
        sha256: sha256Hex(buf),
        sizeBytes: buf.length,
      });
      files.push({
        area: item.area,
        filename: entry.name,
        dataBase64: buf.toString('base64'),
      });
    }
  }

  return { files, manifestFiles };
}

function verifySqliteSnapshotIntegrity(dbPath: string): void {
  const checkDb = new DatabaseSync(dbPath);
  try {
    const res = checkDb.prepare('PRAGMA integrity_check').get() as {
      integrity_check: string;
    };
    if (res.integrity_check !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${res.integrity_check}`);
    }
  } finally {
    checkDb.close();
  }
}

function decryptAndVerifyArchive(
  encryptedArchive: Buffer,
  masterKey: Buffer | null,
  recoveryKey?: string,
  tempRoot?: string
): {
  archive: BackupArchivePayload;
  resolvedMasterKey: Buffer;
} {
  // Archive layout: JSON envelope { v: 1, recoveryWrappedKey, encryptedPayloadBase64 }
  let parsedEnvelope: {
    v: number;
    recoveryWrappedKey: string;
    encryptedPayloadBase64: string;
  };
  try {
    parsedEnvelope = JSON.parse(encryptedArchive.toString('utf8'));
  } catch {
    throw new DomainError('Invalid backup file format', 400);
  }

  if (parsedEnvelope.v !== 1 || !parsedEnvelope.encryptedPayloadBase64) {
    throw new DomainError('Unsupported backup archive version', 400);
  }

  let effectiveKey = masterKey;
  if (recoveryKey && recoveryKey.trim()) {
    try {
      effectiveKey = unwrapMasterKeyWithRecoveryKey(
        parsedEnvelope.recoveryWrappedKey,
        recoveryKey.trim()
      );
    } catch {
      throw new DomainError('Invalid Recovery Key for this backup', 400);
    }
  }

  if (!effectiveKey) {
    throw new DomainError('Master key or Recovery Key is required to open backup', 400);
  }

  let plainJson: string;
  try {
    plainJson = decryptBytes(
      Buffer.from(parsedEnvelope.encryptedPayloadBase64, 'base64'),
      effectiveKey
    ).toString('utf8');
  } catch {
    throw new DomainError(
      'Unable to decrypt backup. Provide the Recovery Key if restoring from another PC.',
      400
    );
  }

  const archive = JSON.parse(plainJson) as BackupArchivePayload;
  const dbBytes = Buffer.from(archive.dbBase64, 'base64');
  if (sha256Hex(dbBytes) !== archive.manifest.dbSha256) {
    throw new DomainError('Backup database checksum mismatch', 500);
  }

  for (const manifestFile of archive.manifest.files) {
    const match = archive.files.find(
      (f) => f.area === manifestFile.area && f.filename === manifestFile.filename
    );
    if (!match) {
      throw new DomainError(
        `Backup missing vault file: ${manifestFile.filename}`,
        500
      );
    }
    const fileBuf = Buffer.from(match.dataBase64, 'base64');
    if (sha256Hex(fileBuf) !== manifestFile.sha256) {
      throw new DomainError(
        `Backup file checksum mismatch: ${manifestFile.filename}`,
        500
      );
    }
  }

  const verifyDir = fs.mkdtempSync(
    path.join(tempRoot || process.cwd(), 'verify-bk-')
  );
  try {
    const verifyDbPath = path.join(verifyDir, 'check.db');
    fs.writeFileSync(verifyDbPath, dbBytes);
    verifySqliteSnapshotIntegrity(verifyDbPath);
  } finally {
    fs.rmSync(verifyDir, { recursive: true, force: true });
  }

  return { archive, resolvedMasterKey: effectiveKey };
}

export function listBackups(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT bh.id, bh.backup_type AS backupType, bh.file_path_hint AS filename,
              bh.manifest_sha256 AS manifestSha256, bh.verified_ok AS verifiedOk,
              bh.record_summary_json AS recordSummaryJson, bh.created_at AS createdAt,
              IFNULL(u.full_name, 'System') AS createdByName
       FROM backup_history bh
       LEFT JOIN users u ON u.id = bh.created_by
       ORDER BY bh.id DESC
       LIMIT 30`
    )
    .all()
    .map((row: Record<string, unknown>) => ({
      ...row,
      verifiedOk: row.verifiedOk === 1,
      recordSummary: JSON.parse(String(row.recordSummaryJson || '{}')),
    }));
}

export function createVerifiedBackup(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  backupType: 'manual' | 'scheduled' | 'pre_restore' | 'on_close' = 'manual'
) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `propertydesk-${backupType}-${stamp}.pdkbackup`;
  const finalBackupPath = path.join(paths.backupsDir, filename);
  const stagingDir = path.join(paths.tempDir, `bk-${crypto.randomUUID()}`);
  fs.mkdirSync(stagingDir, { recursive: true });

  try {
    const snapshotDbPath = path.join(stagingDir, 'snapshot.db');
    db.exec(`VACUUM INTO '${snapshotDbPath.replace(/'/g, "''")}';`);
    verifySqliteSnapshotIntegrity(snapshotDbPath);

    const dbBytes = fs.readFileSync(snapshotDbPath);
    const dbSha256 = sha256Hex(dbBytes);
    const { files, manifestFiles } = collectVaultFiles(paths);

    const recRow = db
      .prepare('SELECT value FROM application_settings WHERE key = ?')
      .get('master_key_recovery_wrapped') as { value: string } | undefined;
    const recoveryWrappedKey = recRow?.value ?? '';

    const counts = {
      users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
      customers: (db.prepare('SELECT COUNT(*) AS c FROM customers WHERE archived_at IS NULL').get() as { c: number }).c,
      properties: (db.prepare('SELECT COUNT(*) AS c FROM properties WHERE archived_at IS NULL').get() as { c: number }).c,
      transactions: (db.prepare('SELECT COUNT(*) AS c FROM transactions WHERE archived_at IS NULL').get() as { c: number }).c,
      documents: (db.prepare('SELECT COUNT(*) AS c FROM generated_documents').get() as { c: number }).c,
    };

    const manifest: BackupManifest = {
      formatVersion: 1,
      createdAt: new Date().toISOString(),
      backupType,
      dbSha256,
      recordCounts: counts,
      files: manifestFiles,
      recoveryWrappedKey,
    };

    const archivePayload: BackupArchivePayload = {
      manifest,
      dbBase64: dbBytes.toString('base64'),
      files,
    };

    const encryptedPayload = encryptBytes(
      Buffer.from(JSON.stringify(archivePayload), 'utf8'),
      masterKey
    );

    const envelope = JSON.stringify({
      v: 1,
      recoveryWrappedKey,
      encryptedPayloadBase64: encryptedPayload.toString('base64'),
    });

    fs.writeFileSync(finalBackupPath, envelope, 'utf8');

    // Mandatory verification: re-read from disk, decrypt, check manifest & PRAGMA integrity_check
    const readBack = fs.readFileSync(finalBackupPath);
    decryptAndVerifyArchive(readBack, masterKey, undefined, paths.tempDir);

    const manifestHash = sha256Hex(JSON.stringify(manifest));
    const now = manifest.createdAt;
    const res = db
      .prepare(
        `INSERT INTO backup_history
          (backup_type, file_path_hint, manifest_sha256, verified_ok, record_summary_json, created_by, created_at)
         VALUES (?, ?, ?, 1, ?, ?, ?)`
      )
      .run(
        backupType,
        filename,
        manifestHash,
        JSON.stringify(counts),
        actor.userId,
        now
      );

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'BACKUP_CREATED_AND_VERIFIED',
      entityType: 'backup',
      entityId: Number(res.lastInsertRowid),
      details: { filename, backupType, counts, manifestHash },
    });

    return {
      id: Number(res.lastInsertRowid),
      filename,
      backupType,
      manifestSha256: manifestHash,
      verifiedOk: true,
      recordSummary: counts,
      createdAt: now,
    };
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

export function previewBackupByFilename(
  paths: DataPaths,
  masterKey: Buffer | null,
  filename: string,
  recoveryKey?: string
) {
  const safeName = path.basename(filename);
  const fullPath = path.resolve(paths.backupsDir, safeName);
  if (!fullPath.startsWith(path.resolve(paths.backupsDir)) || !fs.existsSync(fullPath)) {
    throw new DomainError('Backup file not found', 404);
  }

  const raw = fs.readFileSync(fullPath);
  const { archive } = decryptAndVerifyArchive(
    raw,
    masterKey,
    recoveryKey,
    paths.tempDir
  );
  return {
    filename: safeName,
    createdAt: archive.manifest.createdAt,
    backupType: archive.manifest.backupType,
    recordCounts: archive.manifest.recordCounts,
    fileCount: archive.manifest.files.length,
    verifiedOk: true,
  };
}

export function getBackupDownloadBytes(paths: DataPaths, filename: string): {
  bytes: Buffer;
  filename: string;
} {
  const safeName = path.basename(filename);
  const fullPath = path.resolve(paths.backupsDir, safeName);
  if (!fullPath.startsWith(path.resolve(paths.backupsDir)) || !fs.existsSync(fullPath)) {
    throw new DomainError('Backup file not found', 404);
  }
  return { bytes: fs.readFileSync(fullPath), filename: safeName };
}

export function restoreFromBackupFile(
  getDb: () => DatabaseSync,
  setDb: (newDb: DatabaseSync) => void,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  options: { filename?: string; rawBuffer?: Buffer; recoveryKey?: string }
) {
  if (actor.role !== 'admin') {
    throw new DomainError('Only an Administrator may restore a backup.', 403);
  }

  let archiveBytes: Buffer;
  let sourceLabel = 'uploaded-file';
  if (options.rawBuffer) {
    archiveBytes = options.rawBuffer;
  } else if (options.filename) {
    const safeName = path.basename(options.filename);
    const fullPath = path.resolve(paths.backupsDir, safeName);
    if (!fullPath.startsWith(path.resolve(paths.backupsDir)) || !fs.existsSync(fullPath)) {
      throw new DomainError('Backup file not found', 404);
    }
    archiveBytes = fs.readFileSync(fullPath);
    sourceLabel = safeName;
  } else {
    throw new DomainError('Backup filename or file data is required', 400);
  }

  // 1. Verify target backup completely before modifying live data
  const { archive } = decryptAndVerifyArchive(
    archiveBytes,
    masterKey,
    options.recoveryKey,
    paths.tempDir
  );

  // 2. Take mandatory pre-restore safety backup of current live DB + vault
  const currentDb = getDb();
  const safetyBackup = createVerifiedBackup(
    currentDb,
    paths,
    masterKey,
    actor,
    'pre_restore'
  );
  const safetyPath = path.join(paths.backupsDir, safetyBackup.filename);
  const safetyRaw = fs.readFileSync(safetyPath);

  const restoreBytes = Buffer.from(archive.dbBase64, 'base64');

  // 3. Swap DB & vault atomically with rollback on failure
  try {
    currentDb.close();
  } catch {
    // Proceed even if already closing
  }

  try {
    for (const suffix of ['', '-wal', '-shm']) {
      const target = `${paths.dbFile}${suffix}`;
      if (fs.existsSync(target)) {
        fs.rmSync(target, { force: true });
      }
    }
    fs.writeFileSync(paths.dbFile, restoreBytes);

    // Clear and repopulate vault folders
    for (const dir of [paths.vaultDocsDir, paths.vaultTemplatesDir, paths.vaultAttachmentsDir]) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
    }
    for (const file of archive.files) {
      const targetDir =
        file.area === 'documents'
          ? paths.vaultDocsDir
          : file.area === 'templates'
          ? paths.vaultTemplatesDir
          : paths.vaultAttachmentsDir;
      const safeFile = path.basename(file.filename);
      fs.writeFileSync(
        path.join(targetDir, safeFile),
        Buffer.from(file.dataBase64, 'base64')
      );
    }

    const reopened = openDatabase(paths.dbFile);
    const check = reopened.prepare('PRAGMA integrity_check').get() as {
      integrity_check: string;
    };
    if (check.integrity_check !== 'ok') {
      throw new Error('Restored database failed integrity check');
    }

    setDb(reopened);

    logAuditEvent(reopened, {
      userId: actor.userId,
      username: actor.username,
      action: 'BACKUP_RESTORED',
      entityType: 'backup',
      details: {
        source: sourceLabel,
        safetyBackup: safetyBackup.filename,
        restoredCounts: archive.manifest.recordCounts,
      },
    });

    return {
      restored: true,
      source: sourceLabel,
      safetyBackupFilename: safetyBackup.filename,
      restoredCounts: archive.manifest.recordCounts,
    };
  } catch (err) {
    // Rollback from safety backup
    const { archive: rollbackArchive } = decryptAndVerifyArchive(
      safetyRaw,
      masterKey,
      undefined,
      paths.tempDir
    );
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(`${paths.dbFile}${suffix}`, { force: true });
    }
    fs.writeFileSync(paths.dbFile, Buffer.from(rollbackArchive.dbBase64, 'base64'));
    setDb(openDatabase(paths.dbFile));
    throw new DomainError(
      `Restore failed and rolled back safely: ${err instanceof Error ? err.message : 'Unknown error'}`,
      500
    );
  }
}

/**
 * Section 16: Keep multiple generations (e.g. 7 daily) and never delete the only backup.
 */
export function applyBackupRetention(
  db: DatabaseSync,
  paths: DataPaths,
  keepCount = 7
): { prunedCount: number } {
  const rows = db
    .prepare(
      'SELECT id, file_path_hint FROM backup_history WHERE verified_ok = 1 ORDER BY id DESC'
    )
    .all() as Array<{ id: number; file_path_hint: string }>;

  if (rows.length <= Math.max(1, keepCount)) {
    return { prunedCount: 0 };
  }

  const toPrune = rows.slice(Math.max(1, keepCount));
  let prunedCount = 0;
  for (const row of toPrune) {
    const filePath = path.resolve(paths.backupsDir, path.basename(row.file_path_hint));
    if (filePath.startsWith(path.resolve(paths.backupsDir)) && fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
    }
    db.prepare('DELETE FROM backup_history WHERE id = ?').run(row.id);
    prunedCount += 1;
  }

  return { prunedCount };
}

export function runScheduledBackupIfDue(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  trigger: 'scheduled' | 'on_close' = 'scheduled'
) {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const existingToday = db
    .prepare(
      'SELECT id FROM backup_history WHERE verified_ok = 1 AND created_at LIKE ? LIMIT 1'
    )
    .get(`${todayPrefix}%`);

  if (existingToday) {
    return { created: false, reason: 'Already backed up today' };
  }

  const backup = createVerifiedBackup(db, paths, masterKey, actor, trigger);
  applyBackupRetention(db, paths, 7);
  return { created: true, backup };
}

