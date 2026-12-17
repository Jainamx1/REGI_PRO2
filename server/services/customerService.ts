import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type {
  CustomerIdentifierInputSchema,
  CustomerInput,
  CustomerRecord,
  CustomerUpdateSchema,
  DuplicateWarning,
} from '../../shared/schemas/domain';
import { runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { decryptField, encryptField } from '../security/cryptoService';

interface CustomerRow {
  id: number;
  full_name: string;
  guardian_name: string;
  mobile: string;
  address: string;
  state: string;
  district: string;
  pin_code: string;
  notes: string;
  source_tag: string;
  version: number;
  created_at: string;
  updated_at: string;
  tx_count?: number;
}

export class DomainError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function mapRow(row: CustomerRow): CustomerRecord {
  return {
    id: row.id,
    fullName: row.full_name,
    guardianName: row.guardian_name,
    mobile: row.mobile,
    address: row.address,
    state: row.state,
    district: row.district,
    pinCode: row.pin_code,
    notes: row.notes,
    sourceTag: row.source_tag,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    transactionCount: row.tx_count ?? 0,
  };
}

export function maskIdentifierValue(idType: string, raw: string): string {
  const clean = raw.replace(/\s+/g, '');
  if (clean.length <= 4) return 'XXXX';
  const last4 = clean.slice(-4);
  if (idType === 'Aadhaar') {
    return `XXXX-XXXX-${last4}`;
  }
  return `${'X'.repeat(Math.max(4, clean.length - 4))}${last4}`;
}

export function findDuplicateCustomers(
  db: DatabaseSync,
  fullName: string,
  mobile: string,
  excludeId?: number
): DuplicateWarning[] {
  const rows = db
    .prepare(
      `SELECT id, full_name, mobile
       FROM customers
       WHERE archived_at IS NULL
         AND (? IS NULL OR id != ?)
         AND (mobile = ? OR LOWER(full_name) = LOWER(?))`
    )
    .all(
      excludeId ?? null,
      excludeId ?? null,
      mobile.trim(),
      fullName.trim()
    ) as Array<{ id: number; full_name: string; mobile: string }>;

  return rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    mobile: row.mobile,
    reason:
      row.mobile === mobile.trim()
        ? 'Same mobile number already exists'
        : 'Same customer name already exists',
  }));
}

export function listCustomers(
  db: DatabaseSync,
  searchQuery = ''
): CustomerRecord[] {
  const q = `%${searchQuery.trim()}%`;
  const rows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(DISTINCT tp.transaction_id)
               FROM transaction_parties tp
               JOIN transactions t ON t.id = tp.transaction_id
               WHERE tp.customer_id = c.id AND t.archived_at IS NULL) AS tx_count
       FROM customers c
       WHERE c.archived_at IS NULL
         AND (? = '%%' OR c.full_name LIKE ? OR c.mobile LIKE ? OR c.district LIKE ? OR c.address LIKE ?)
       ORDER BY c.updated_at DESC, c.id DESC`
    )
    .all(q, q, q, q, q) as unknown as CustomerRow[];

  return rows.map(mapRow);
}

export function getCustomerDetail(db: DatabaseSync, id: number) {
  const row = db
    .prepare('SELECT * FROM customers WHERE id = ? AND archived_at IS NULL')
    .get(id) as unknown as CustomerRow | undefined;
  if (!row) {
    throw new DomainError('Customer not found', 404);
  }

  const transactions = db
    .prepare(
      `SELECT t.id, t.reference_no, t.deed_category, t.internal_status, t.govt_status,
              tp.party_role, t.created_at
       FROM transaction_parties tp
       JOIN transactions t ON t.id = tp.transaction_id
       WHERE tp.customer_id = ? AND t.archived_at IS NULL
       ORDER BY t.id DESC`
    )
    .all(id);

  const identifiers = db
    .prepare(
      `SELECT id, id_type AS idType, masked_value AS maskedValue,
              collection_purpose AS collectionPurpose, created_at AS createdAt
       FROM customer_identifiers
       WHERE customer_id = ?
       ORDER BY id DESC`
    )
    .all(id);

  return {
    customer: mapRow(row),
    transactions,
    identifiers,
  };
}

export function createCustomer(
  db: DatabaseSync,
  actor: SessionRecord,
  input: CustomerInput
): { customer: CustomerRecord; duplicateWarnings: DuplicateWarning[] } {
  const duplicateWarnings = findDuplicateCustomers(
    db,
    input.fullName,
    input.mobile
  );
  const now = new Date().toISOString();

  let newId = 0;
  runInTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO customers
          (full_name, guardian_name, mobile, address, state, district, pin_code, notes, source_tag, version, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', 1, ?, ?, ?)`
      )
      .run(
        input.fullName,
        input.guardianName,
        input.mobile,
        input.address,
        input.state,
        input.district,
        input.pinCode,
        input.notes,
        actor.userId,
        now,
        now
      );
    newId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'CUSTOMER_CREATED',
      entityType: 'customer',
      entityId: newId,
      details: { fullName: input.fullName, district: input.district },
    });
  });

  const created = db
    .prepare('SELECT * FROM customers WHERE id = ?')
    .get(newId) as unknown as CustomerRow;
  return { customer: mapRow(created), duplicateWarnings };
}

export function updateCustomer(
  db: DatabaseSync,
  actor: SessionRecord,
  id: number,
  input: z.infer<typeof CustomerUpdateSchema>
): { customer: CustomerRecord; invalidatedTransactionIds: number[] } {
  const existing = db
    .prepare('SELECT * FROM customers WHERE id = ? AND archived_at IS NULL')
    .get(id) as unknown as CustomerRow | undefined;

  if (!existing) {
    throw new DomainError('Customer not found', 404);
  }
  if (existing.version !== input.version) {
    throw new DomainError(
      'This customer record was updated by someone else. Please refresh and try again.',
      409
    );
  }

  const now = new Date().toISOString();
  const invalidatedTransactionIds: number[] = [];

  runInTransaction(db, () => {
    db.prepare(
      `UPDATE customers
       SET full_name = ?, guardian_name = ?, mobile = ?, address = ?, state = ?,
           district = ?, pin_code = ?, notes = ?, version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(
      input.fullName,
      input.guardianName,
      input.mobile,
      input.address,
      input.state,
      input.district,
      input.pinCode,
      input.notes,
      now,
      id
    );

    const linkedApproved = db
      .prepare(
        `SELECT DISTINCT t.id
         FROM transaction_parties tp
         JOIN transactions t ON t.id = tp.transaction_id
         WHERE tp.customer_id = ? AND t.approval_valid = 1 AND t.archived_at IS NULL`
      )
      .all(id) as Array<{ id: number }>;

    for (const tx of linkedApproved) {
      db.prepare(
        'UPDATE transactions SET approval_valid = 0, version = version + 1, updated_at = ? WHERE id = ?'
      ).run(now, tx.id);
      db.prepare(
        'UPDATE transaction_snapshots SET is_valid = 0, invalidated_reason = ? WHERE transaction_id = ? AND is_valid = 1'
      ).run(`Customer #${id} modified after approval`, tx.id);
      invalidatedTransactionIds.push(tx.id);
    }

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'CUSTOMER_UPDATED',
      entityType: 'customer',
      entityId: id,
      details: { invalidatedTransactionIds },
    });
  });

  const updated = db
    .prepare('SELECT * FROM customers WHERE id = ?')
    .get(id) as unknown as CustomerRow;
  return { customer: mapRow(updated), invalidatedTransactionIds };
}

export function addCustomerIdentifier(
  db: DatabaseSync,
  masterKey: Buffer,
  actor: SessionRecord,
  customerId: number,
  input: z.infer<typeof CustomerIdentifierInputSchema>
) {
  const existing = db
    .prepare('SELECT id FROM customers WHERE id = ? AND archived_at IS NULL')
    .get(customerId);
  if (!existing) {
    throw new DomainError('Customer not found', 404);
  }

  const masked = maskIdentifierValue(input.idType, input.rawValue);
  const encrypted = encryptField(input.rawValue.trim(), masterKey);
  const now = new Date().toISOString();

  let newId = 0;
  runInTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO customer_identifiers
          (customer_id, id_type, masked_value, encrypted_value, collection_purpose, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        customerId,
        input.idType,
        masked,
        encrypted,
        input.collectionPurpose,
        actor.userId,
        now,
        now
      );
    newId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'IDENTIFIER_ADDED',
      entityType: 'customer_identifier',
      entityId: newId,
      details: { customerId, idType: input.idType, maskedValue: masked },
    });
  });

  return {
    id: newId,
    idType: input.idType,
    maskedValue: masked,
    collectionPurpose: input.collectionPurpose,
    createdAt: now,
  };
}

export function revealCustomerIdentifier(
  db: DatabaseSync,
  masterKey: Buffer,
  actor: SessionRecord,
  identifierId: number,
  reason: string
): { id: number; idType: string; rawValue: string } {
  if (actor.role !== 'admin') {
    throw new DomainError('Only an Administrator may reveal full sensitive identifiers.', 403);
  }
  if (!reason || reason.trim().length < 3) {
    throw new DomainError('A reason is required to reveal a sensitive identifier.', 400);
  }

  const row = db
    .prepare(
      'SELECT id, customer_id, id_type, encrypted_value FROM customer_identifiers WHERE id = ?'
    )
    .get(identifierId) as
    | { id: number; customer_id: number; id_type: string; encrypted_value: string }
    | undefined;
  if (!row) {
    throw new DomainError('Identifier not found', 404);
  }

  const rawValue = decryptField(row.encrypted_value, masterKey);
  logAuditEvent(db, {
    userId: actor.userId,
    username: actor.username,
    action: 'IDENTIFIER_REVEALED',
    entityType: 'customer_identifier',
    entityId: identifierId,
    details: { customerId: row.customer_id, idType: row.id_type, reason: reason.trim() },
  });

  return { id: row.id, idType: row.id_type, rawValue };
}

export function mergeCustomers(
  db: DatabaseSync,
  actor: SessionRecord,
  sourceCustomerId: number,
  targetCustomerId: number
) {
  if (sourceCustomerId === targetCustomerId) {
    throw new DomainError('Cannot merge a customer with itself', 400);
  }

  const source = db
    .prepare('SELECT id, full_name FROM customers WHERE id = ? AND archived_at IS NULL')
    .get(sourceCustomerId) as { id: number; full_name: string } | undefined;
  const target = db
    .prepare('SELECT id, full_name FROM customers WHERE id = ? AND archived_at IS NULL')
    .get(targetCustomerId) as { id: number; full_name: string } | undefined;

  if (!source || !target) {
    throw new DomainError('Source or target customer not found', 404);
  }

  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(
      'UPDATE transaction_parties SET customer_id = ? WHERE customer_id = ?'
    ).run(targetCustomerId, sourceCustomerId);
    db.prepare(
      'UPDATE customer_identifiers SET customer_id = ? WHERE customer_id = ?'
    ).run(targetCustomerId, sourceCustomerId);
    db.prepare(
      'UPDATE attachments SET customer_id = ? WHERE customer_id = ?'
    ).run(targetCustomerId, sourceCustomerId);

    db.prepare(
      'UPDATE customers SET archived_at = ?, updated_at = ? WHERE id = ?'
    ).run(now, now, sourceCustomerId);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'CUSTOMERS_MERGED',
      entityType: 'customer',
      entityId: targetCustomerId,
      details: {
        archivedSourceId: sourceCustomerId,
        sourceName: source.full_name,
        targetName: target.full_name,
      },
    });
  });

  return getCustomerDetail(db, targetCustomerId);
}
