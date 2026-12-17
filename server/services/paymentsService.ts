import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { CreatePaymentSchema } from '../../shared/schemas/domain';
import { formatIndianRupeesFromPaise } from '../../shared/utils/money';
import { runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { DomainError } from './customerService';

export function listTransactionPayments(db: DatabaseSync, txId: number) {
  const rows = db
    .prepare(
      `SELECT p.id, p.transaction_id AS transactionId, p.payment_type AS paymentType,
              p.amount_paise AS amountPaise, p.payment_date AS paymentDate,
              p.payment_mode AS paymentMode, p.challan_grn_ref AS challanGrnRef,
              p.notes, p.created_at AS createdAt, IFNULL(u.full_name, 'System') AS recordedByName
       FROM payments p
       LEFT JOIN users u ON u.id = p.recorded_by
       WHERE p.transaction_id = ?
       ORDER BY p.payment_date DESC, p.id DESC`
    )
    .all(txId) as Array<{
    id: number;
    transactionId: number;
    paymentType: string;
    amountPaise: number;
    paymentDate: string;
    paymentMode: string;
    challanGrnRef: string;
    notes: string;
    createdAt: string;
    recordedByName: string;
  }>;

  return rows.map((r) => ({
    ...r,
    amountFormatted: formatIndianRupeesFromPaise(r.amountPaise),
  }));
}

export function addTransactionPayment(
  db: DatabaseSync,
  actor: SessionRecord,
  txId: number,
  input: z.infer<typeof CreatePaymentSchema>
) {
  const tx = db
    .prepare('SELECT id FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(txId);
  if (!tx) {
    throw new DomainError('Transaction not found', 404);
  }

  const now = new Date().toISOString();
  let newId = 0;

  runInTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO payments
          (transaction_id, payment_type, amount_paise, payment_date, payment_mode, challan_grn_ref, notes, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        txId,
        input.paymentType,
        input.amountPaise,
        input.paymentDate,
        input.paymentMode,
        input.challanGrnRef,
        input.notes,
        actor.userId,
        now
      );
    newId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'PAYMENT_RECORDED',
      entityType: 'payment',
      entityId: newId,
      details: {
        transactionId: txId,
        paymentType: input.paymentType,
        amountPaise: input.amountPaise,
        challanGrnRef: input.challanGrnRef,
      },
    });
  });

  return listTransactionPayments(db, txId);
}
