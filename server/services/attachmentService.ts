import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { DataPaths, runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import {
  decryptBytes,
  encryptBytes,
  sha256Hex,
} from '../security/cryptoService';
import { DomainError } from './customerService';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg']);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export function listTransactionAttachments(db: DatabaseSync, txId: number) {
  return db
    .prepare(
      `SELECT a.id, a.category, a.original_name AS originalName, a.mime_type AS mimeType,
              a.size_bytes AS sizeBytes, a.sha256_hash AS sha256Hash, a.created_at AS createdAt,
              IFNULL(u.full_name, 'System') AS uploadedByName
       FROM attachments a
       LEFT JOIN users u ON u.id = a.uploaded_by
       WHERE a.transaction_id = ?
       ORDER BY a.id DESC`
    )
    .all(txId);
}

export function uploadTransactionAttachment(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  txId: number,
  input: {
    category: string;
    originalName: string;
    mimeType: string;
    rawBytes: Buffer;
  }
) {
  const tx = db
    .prepare('SELECT id FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(txId);
  if (!tx) {
    throw new DomainError('Transaction not found', 404);
  }

  const safeOriginal = path.basename(input.originalName);
  const ext = path.extname(safeOriginal).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new DomainError(
      'Unsupported attachment file type. Allowed: PDF, PNG, JPG.',
      400
    );
  }
  if (input.rawBytes.length === 0 || input.rawBytes.length > MAX_ATTACHMENT_BYTES) {
    throw new DomainError(
      'Attachment size must be between 1 byte and 10 MB.',
      400
    );
  }

  const sha256Hash = sha256Hex(input.rawBytes);
  const vaultUuid = `${crypto.randomUUID()}${ext}.enc`;
  fs.writeFileSync(
    path.join(paths.vaultAttachmentsDir, vaultUuid),
    encryptBytes(input.rawBytes, masterKey)
  );

  const now = new Date().toISOString();
  runInTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO attachments
          (transaction_id, customer_id, category, original_name, mime_type, size_bytes, vault_uuid, sha256_hash, uploaded_by, created_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        txId,
        input.category,
        safeOriginal,
        input.mimeType || 'application/octet-stream',
        input.rawBytes.length,
        vaultUuid,
        sha256Hash,
        actor.userId,
        now
      );

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'ATTACHMENT_UPLOADED',
      entityType: 'attachment',
      entityId: Number(res.lastInsertRowid),
      details: { transactionId: txId, category: input.category, sha256Hash },
    });
  });

  return listTransactionAttachments(db, txId);
}

export function getVerifiedAttachmentBytes(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  attachmentId: number
): { bytes: Buffer; originalName: string; mimeType: string } {
  const row = db
    .prepare(
      'SELECT original_name, mime_type, vault_uuid, sha256_hash FROM attachments WHERE id = ?'
    )
    .get(attachmentId) as
    | {
        original_name: string;
        mime_type: string;
        vault_uuid: string;
        sha256_hash: string;
      }
    | undefined;
  if (!row) {
    throw new DomainError('Attachment not found', 404);
  }

  const vaultDir = path.resolve(paths.vaultAttachmentsDir);
  const fullPath = path.resolve(vaultDir, path.basename(row.vault_uuid));
  if (!fullPath.startsWith(vaultDir) || !fs.existsSync(fullPath)) {
    throw new DomainError('Attachment missing from vault', 404);
  }

  const plain = decryptBytes(fs.readFileSync(fullPath), masterKey);
  if (sha256Hex(plain) !== row.sha256_hash) {
    throw new DomainError('Attachment integrity check failed (SHA-256 mismatch)', 500);
  }

  return {
    bytes: plain,
    originalName: row.original_name,
    mimeType: row.mime_type,
  };
}
