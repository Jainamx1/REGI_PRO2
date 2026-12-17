import type { DatabaseSync } from 'node:sqlite';
import { sha256Hex } from './cryptoService';

export interface AuditEventInput {
  userId?: number | null;
  username?: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
}

export interface AuditLogRow {
  id: number;
  event_time: string;
  user_id: number | null;
  username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: string;
  prev_hash: string;
  entry_hash: string;
}

const GENESIS_HASH = '0'.repeat(64);

function computeAuditHash(
  prevHash: string,
  eventTime: string,
  userId: number | null,
  username: string,
  action: string,
  entityType: string,
  entityId: string,
  detailsJson: string
): string {
  const canonical = [
    prevHash,
    eventTime,
    userId === null ? 'null' : String(userId),
    username,
    action,
    entityType,
    entityId,
    detailsJson,
  ].join('|');
  return sha256Hex(canonical);
}

/**
 * Appends an immutable, hash-chained entry to audit_logs.
 * Never store passwords, full sensitive IDs, or recovery keys in details.
 */
export function logAuditEvent(db: DatabaseSync, input: AuditEventInput): void {
  const lastRow = db
    .prepare('SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1')
    .get() as { entry_hash: string } | undefined;

  const prevHash = lastRow?.entry_hash ?? GENESIS_HASH;
  const eventTime = new Date().toISOString();
  const userId = input.userId ?? null;
  const username = input.username ?? 'system';
  const entityId =
    input.entityId === undefined || input.entityId === null
      ? ''
      : String(input.entityId);
  const detailsJson = JSON.stringify(input.details ?? {});

  const entryHash = computeAuditHash(
    prevHash,
    eventTime,
    userId,
    username,
    input.action,
    input.entityType,
    entityId,
    detailsJson
  );

  db.prepare(
    `INSERT INTO audit_logs
      (event_time, user_id, username, action, entity_type, entity_id, details_json, prev_hash, entry_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    eventTime,
    userId,
    username,
    input.action,
    input.entityType,
    entityId,
    detailsJson,
    prevHash,
    entryHash
  );
}

export function verifyAuditChain(db: DatabaseSync): {
  valid: boolean;
  checkedCount: number;
  brokenAtId: number | null;
} {
  const rows = db
    .prepare('SELECT * FROM audit_logs ORDER BY id ASC')
    .all() as unknown as AuditLogRow[];

  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prev_hash !== expectedPrev) {
      return { valid: false, checkedCount: rows.length, brokenAtId: row.id };
    }
    const recomputed = computeAuditHash(
      row.prev_hash,
      row.event_time,
      row.user_id,
      row.username,
      row.action,
      row.entity_type,
      row.entity_id,
      row.details_json
    );
    if (recomputed !== row.entry_hash) {
      return { valid: false, checkedCount: rows.length, brokenAtId: row.id };
    }
    expectedPrev = row.entry_hash;
  }

  return { valid: true, checkedCount: rows.length, brokenAtId: null };
}

export function listRecentAuditLogs(db: DatabaseSync, limit = 100): AuditLogRow[] {
  return db
    .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?')
    .all(limit) as unknown as AuditLogRow[];
}
