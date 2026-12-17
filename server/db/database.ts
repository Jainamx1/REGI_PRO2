import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface DataPaths {
  rootDir: string;
  dbDir: string;
  dbFile: string;
  preMigrationBackupDir: string;
  vaultDocsDir: string;
  vaultTemplatesDir: string;
  vaultAttachmentsDir: string;
  backupsDir: string;
  tempDir: string;
}

export function resolveDataPaths(overrideRoot?: string): DataPaths {
  const rootDir =
    overrideRoot ||
    process.env.PROPERTYDESK_DATA_DIR ||
    path.join(process.env.APPDATA || process.cwd(), 'PropertyDesk');

  const dbDir = path.join(rootDir, 'db');
  const paths: DataPaths = {
    rootDir,
    dbDir,
    dbFile: path.join(dbDir, 'propertydesk.db'),
    preMigrationBackupDir: path.join(dbDir, 'pre-migration-backups'),
    vaultDocsDir: path.join(rootDir, 'vault', 'documents'),
    vaultTemplatesDir: path.join(rootDir, 'vault', 'templates'),
    vaultAttachmentsDir: path.join(rootDir, 'vault', 'attachments'),
    backupsDir: path.join(rootDir, 'backups'),
    tempDir: path.join(rootDir, 'temp'),
  };

  for (const dir of [
    paths.rootDir,
    paths.dbDir,
    paths.preMigrationBackupDir,
    paths.vaultDocsDir,
    paths.vaultTemplatesDir,
    paths.vaultAttachmentsDir,
    paths.backupsDir,
    paths.tempDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return paths;
}

export function openDatabase(dbFile: string): DatabaseSync {
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if transaction already closed
    }
    throw err;
  }
}
