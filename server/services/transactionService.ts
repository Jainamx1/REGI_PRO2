import type { DatabaseSync } from 'node:sqlite';
import type { GovtStatus, InternalStatus } from '../../shared/constants/status';
import type {
  GovtTrackingUpdateInput,
  SaveTransactionDraftInput,
} from '../../shared/schemas/domain';
import { getIndianFinancialYear } from '../../shared/utils/dates';
import { formatIndianRupeesFromPaise } from '../../shared/utils/money';
import { runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { sha256Hex } from '../security/cryptoService';
import { listTransactionAttachments } from './attachmentService';
import { DomainError } from './customerService';
import { listTransactionPayments } from './paymentsService';
import {
  validateGovtTransition,
  validateInternalTransition,
} from './statusMachine';

interface TransactionRow {
  id: number;
  reference_no: string;
  financial_year: string;
  deed_category: string;
  internal_status: InternalStatus;
  govt_status: GovtStatus;
  assigned_operator_id: number | null;
  consideration_paise: number;
  approval_valid: number;
  approved_at: string | null;
  approved_by: number | null;
  notes: string;
  is_demo: number;
  version: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

function generateNextReferenceNumber(db: DatabaseSync): {
  referenceNo: string;
  financialYear: string;
} {
  const fy = getIndianFinancialYear(new Date());
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO reference_counters (financial_year, last_sequence, updated_at)
     VALUES (?, 0, ?)
     ON CONFLICT(financial_year) DO NOTHING`
  ).run(fy, now);

  db.prepare(
    `UPDATE reference_counters
     SET last_sequence = last_sequence + 1, updated_at = ?
     WHERE financial_year = ?`
  ).run(now, fy);

  const row = db
    .prepare('SELECT last_sequence FROM reference_counters WHERE financial_year = ?')
    .get(fy) as { last_sequence: number };

  const seq = String(row.last_sequence).padStart(4, '0');
  return {
    referenceNo: `PD/${fy}/${seq}`,
    financialYear: fy,
  };
}

export function listTransactions(
  db: DatabaseSync,
  filters?: {
    search?: string;
    deedCategory?: string;
    internalStatus?: string;
    govtStatus?: string;
    sortBy?: 'created_at' | 'reference_no' | 'consideration_paise';
    sortDir?: 'asc' | 'desc';
  }
) {
  const search = `%${(filters?.search ?? '').trim()}%`;
  const deedCategory = filters?.deedCategory ?? '';
  const internalStatus = filters?.internalStatus ?? '';
  const govtStatus = filters?.govtStatus ?? '';

  const sortCol =
    filters?.sortBy === 'reference_no'
      ? 't.reference_no'
      : filters?.sortBy === 'consideration_paise'
      ? 't.consideration_paise'
      : 't.created_at';
  const sortDir = filters?.sortDir === 'asc' ? 'ASC' : 'DESC';

  const rows = db
    .prepare(
      `SELECT t.*,
              gt.crn_number,
              (SELECT c.full_name
               FROM transaction_parties tp
               JOIN customers c ON c.id = tp.customer_id
               WHERE tp.transaction_id = t.id
               ORDER BY CASE WHEN tp.party_role = 'Buyer' THEN 0 ELSE 1 END, tp.sort_order ASC
               LIMIT 1) AS primary_party_name,
              (SELECT p.property_type
               FROM transaction_properties tprop
               JOIN properties p ON p.id = tprop.property_id
               WHERE tprop.transaction_id = t.id
               ORDER BY tprop.sort_order ASC
               LIMIT 1) AS primary_property_type
       FROM transactions t
       LEFT JOIN government_tracking gt ON gt.transaction_id = t.id
       WHERE t.archived_at IS NULL
         AND (? = '' OR t.deed_category = ?)
         AND (? = '' OR t.internal_status = ?)
         AND (? = '' OR t.govt_status = ?)
         AND (? = '%%' OR t.reference_no LIKE ? OR IFNULL(gt.crn_number, '') LIKE ?
              OR EXISTS (
                SELECT 1 FROM transaction_parties tp2
                JOIN customers c2 ON c2.id = tp2.customer_id
                WHERE tp2.transaction_id = t.id AND (c2.full_name LIKE ? OR c2.mobile LIKE ?)
              ))
       ORDER BY ${sortCol} ${sortDir}, t.id DESC`
    )
    .all(
      deedCategory,
      deedCategory,
      internalStatus,
      internalStatus,
      govtStatus,
      govtStatus,
      search,
      search,
      search,
      search,
      search
    ) as unknown as Array<
    TransactionRow & {
      crn_number: string | null;
      primary_party_name: string | null;
      primary_property_type: string | null;
    }
  >;

  return rows.map((row) => ({
    id: row.id,
    referenceNo: row.reference_no,
    financialYear: row.financial_year,
    deedCategory: row.deed_category,
    internalStatus: row.internal_status,
    govtStatus: row.govt_status,
    crnNumber: row.crn_number ?? '',
    primaryPartyName: row.primary_party_name ?? 'No party yet',
    primaryPropertyType: row.primary_property_type ?? '—',
    considerationPaise: row.consideration_paise,
    considerationFormatted: formatIndianRupeesFromPaise(row.consideration_paise),
    approvalValid: row.approval_valid === 1,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function getTransactionDetail(db: DatabaseSync, id: number) {
  const row = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(id) as unknown as TransactionRow | undefined;

  if (!row) {
    throw new DomainError('Transaction not found', 404);
  }

  const parties = db
    .prepare(
      `SELECT tp.id, tp.customer_id AS customerId, tp.party_role AS partyRole,
              tp.ownership_share AS ownershipShare, tp.representative_info AS representativeInfo,
              c.full_name AS fullName, c.guardian_name AS guardianName, c.mobile, c.address, c.district
       FROM transaction_parties tp
       JOIN customers c ON c.id = tp.customer_id
       WHERE tp.transaction_id = ?
       ORDER BY tp.sort_order ASC, tp.id ASC`
    )
    .all(id);

  const properties = db
    .prepare(
      `SELECT tprop.id, tprop.property_id AS propertyId,
              p.property_type AS propertyType, p.address, p.district, p.tehsil,
              p.village_locality AS villageLocality, p.khasra_no AS khasraNo, p.plot_no AS plotNo,
              p.area_input AS areaInput, p.area_unit AS areaUnit,
              p.area_sq_ft_hundredths AS areaSqFtHundredths,
              p.conversion_factor_used AS conversionFactorUsed,
              p.boundary_north AS boundaryNorth, p.boundary_south AS boundarySouth,
              p.boundary_east AS boundaryEast, p.boundary_west AS boundaryWest
       FROM transaction_properties tprop
       JOIN properties p ON p.id = tprop.property_id
       WHERE tprop.transaction_id = ?
       ORDER BY tprop.sort_order ASC, tprop.id ASC`
    )
    .all(id);

  const latestCalcRow = db
    .prepare(
      'SELECT * FROM fee_calculations WHERE transaction_id = ? ORDER BY id DESC LIMIT 1'
    )
    .get(id) as { id: number; breakdown_json: string } | undefined;

  const calculation = latestCalcRow
    ? { id: latestCalcRow.id, ...JSON.parse(latestCalcRow.breakdown_json) }
    : null;

  const documents = db
    .prepare(
      `SELECT id, doc_version AS docVersion, template_version AS templateVersion,
              paper_size AS paperSize, docx_sha256 AS docxSha256, pdf_sha256 AS pdfSha256,
              approval_status AS approvalStatus, approved_at AS approvedAt, is_demo AS isDemo,
              created_at AS createdAt
       FROM generated_documents
       WHERE transaction_id = ?
       ORDER BY doc_version DESC, id DESC`
    )
    .all(id);

  const snapshots = db
    .prepare(
      `SELECT id, snapshot_version AS snapshotVersion, payload_sha256 AS payloadSha256,
              is_valid AS isValid, invalidated_reason AS invalidatedReason, created_at AS createdAt
       FROM transaction_snapshots
       WHERE transaction_id = ?
       ORDER BY snapshot_version DESC, id DESC`
    )
    .all(id);

  const govtTracking = db
    .prepare(
      `SELECT portal_name AS portalName, crn_number AS crnNumber, application_ref AS applicationRef,
              submitted_at AS submittedAt, govt_status AS govtStatus, last_checked_at AS lastCheckedAt,
              operator_notes AS operatorNotes, updated_at AS updatedAt
       FROM government_tracking
       WHERE transaction_id = ?`
    )
    .get(id);

  const statusHistory = db
    .prepare(
      `SELECT h.id, h.status_domain AS statusDomain, h.from_status AS fromStatus,
              h.to_status AS toStatus, h.reason, h.changed_at AS changedAt,
              IFNULL(u.full_name, 'System') AS changedByName
       FROM transaction_status_history h
       LEFT JOIN users u ON u.id = h.changed_by
       WHERE h.transaction_id = ?
       ORDER BY h.id DESC`
    )
    .all(id);

  const payments = listTransactionPayments(db, id);
  const attachments = listTransactionAttachments(db, id);

  return {
    transaction: {
      id: row.id,
      referenceNo: row.reference_no,
      financialYear: row.financial_year,
      deedCategory: row.deed_category,
      internalStatus: row.internal_status,
      govtStatus: row.govt_status,
      considerationPaise: row.consideration_paise,
      considerationFormatted: formatIndianRupeesFromPaise(row.consideration_paise),
      approvalValid: row.approval_valid === 1,
      approvedAt: row.approved_at,
      notes: row.notes,
      isDemo: row.is_demo === 1,
      version: row.version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    parties,
    properties,
    calculation,
    documents,
    snapshots,
    payments,
    attachments,
    govtTracking: govtTracking ?? {
      portalName: 'Rajasthan e-Panjiyan',
      crnNumber: '',
      applicationRef: '',
      submittedAt: null,
      govtStatus: row.govt_status,
      lastCheckedAt: null,
      operatorNotes: '',
      updatedAt: row.updated_at,
    },
    statusHistory,
  };
}

export function saveTransactionDraft(
  db: DatabaseSync,
  actor: SessionRecord,
  input: SaveTransactionDraftInput,
  isDemoMode: boolean
) {
  const now = new Date().toISOString();
  let txId = input.id ?? 0;

  runInTransaction(db, () => {
    if (!input.id) {
      const { referenceNo, financialYear } = generateNextReferenceNumber(db);
      const res = db
        .prepare(
          `INSERT INTO transactions
            (reference_no, financial_year, deed_category, internal_status, govt_status,
             assigned_operator_id, consideration_paise, approval_valid, notes, is_demo,
             source_tag, version, created_by, created_at, updated_at)
           VALUES (?, ?, ?, 'Draft', 'Not Submitted', ?, ?, 0, ?, ?, 'manual', 1, ?, ?, ?)`
        )
        .run(
          referenceNo,
          financialYear,
          input.deedCategory,
          actor.userId,
          input.considerationPaise,
          input.notes,
          isDemoMode ? 1 : 0,
          actor.userId,
          now,
          now
        );
      txId = Number(res.lastInsertRowid);

      db.prepare(
        `INSERT INTO government_tracking
          (transaction_id, portal_name, govt_status, updated_by, updated_at)
         VALUES (?, 'Rajasthan e-Panjiyan', 'Not Submitted', ?, ?)`
      ).run(txId, actor.userId, now);

      db.prepare(
        `INSERT INTO transaction_status_history
          (transaction_id, status_domain, from_status, to_status, reason, changed_by, changed_at)
         VALUES (?, 'internal', 'None', 'Draft', 'Transaction created', ?, ?)`
      ).run(txId, actor.userId, now);
    } else {
      const existing = db
        .prepare('SELECT * FROM transactions WHERE id = ? AND archived_at IS NULL')
        .get(input.id) as unknown as TransactionRow | undefined;
      if (!existing) {
        throw new DomainError('Transaction not found', 404);
      }
      if (input.version !== undefined && existing.version !== input.version) {
        throw new DomainError(
          'This transaction was modified elsewhere. Please reload before saving.',
          409
        );
      }

      // Any edit to parties/properties/consideration after approval invalidates approval
      const shouldInvalidate = existing.approval_valid === 1;
      db.prepare(
        `UPDATE transactions
         SET deed_category = ?, consideration_paise = ?, notes = ?,
             approval_valid = CASE WHEN ? = 1 THEN 0 ELSE approval_valid END,
             version = version + 1, updated_at = ?
         WHERE id = ?`
      ).run(
        input.deedCategory,
        input.considerationPaise,
        input.notes,
        shouldInvalidate ? 1 : 0,
        now,
        txId
      );

      if (shouldInvalidate) {
        db.prepare(
          'UPDATE transaction_snapshots SET is_valid = 0, invalidated_reason = ? WHERE transaction_id = ? AND is_valid = 1'
        ).run('Transaction draft modified after approval', txId);
      }
    }

    // Replace parties cleanly
    db.prepare('DELETE FROM transaction_parties WHERE transaction_id = ?').run(txId);
    const insertParty = db.prepare(
      `INSERT INTO transaction_parties
        (transaction_id, customer_id, party_role, ownership_share, representative_info, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    input.parties.forEach((p, idx) => {
      insertParty.run(
        txId,
        p.customerId,
        p.partyRole,
        p.ownershipShare,
        p.representativeInfo,
        idx + 1,
        now
      );
    });

    // Replace properties cleanly
    db.prepare('DELETE FROM transaction_properties WHERE transaction_id = ?').run(txId);
    const insertProp = db.prepare(
      `INSERT INTO transaction_properties
        (transaction_id, property_id, sort_order, created_at)
       VALUES (?, ?, ?, ?)`
    );
    input.propertyIds.forEach((propId, idx) => {
      insertProp.run(txId, propId, idx + 1, now);
    });

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: input.id ? 'TRANSACTION_UPDATED' : 'TRANSACTION_CREATED',
      entityType: 'transaction',
      entityId: txId,
      details: {
        partyCount: input.parties.length,
        propertyCount: input.propertyIds.length,
      },
    });
  });

  return getTransactionDetail(db, txId);
}

export function transitionInternalStatus(
  db: DatabaseSync,
  actor: SessionRecord,
  txId: number,
  toStatus: InternalStatus,
  reason?: string
) {
  const existing = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(txId) as unknown as TransactionRow | undefined;
  if (!existing) {
    throw new DomainError('Transaction not found', 404);
  }

  if (toStatus === 'Approved') {
    return approveTransaction(db, actor, txId);
  }

  const { isBackward } = validateInternalTransition(
    existing.internal_status,
    toStatus,
    reason
  );

  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(
      `UPDATE transactions
       SET internal_status = ?,
           approval_valid = CASE WHEN ? = 1 THEN 0 ELSE approval_valid END,
           version = version + 1,
           updated_at = ?
       WHERE id = ?`
    ).run(toStatus, isBackward ? 1 : 0, now, txId);

    if (isBackward) {
      db.prepare(
        'UPDATE transaction_snapshots SET is_valid = 0, invalidated_reason = ? WHERE transaction_id = ? AND is_valid = 1'
      ).run(`Moved back to ${toStatus}: ${reason}`, txId);
    }

    db.prepare(
      `INSERT INTO transaction_status_history
        (transaction_id, status_domain, from_status, to_status, reason, changed_by, changed_at)
       VALUES (?, 'internal', ?, ?, ?, ?, ?)`
    ).run(txId, existing.internal_status, toStatus, reason ?? null, actor.userId, now);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'INTERNAL_STATUS_CHANGED',
      entityType: 'transaction',
      entityId: txId,
      details: {
        fromStatus: existing.internal_status,
        toStatus,
        isBackward,
        reason: reason ?? null,
      },
    });
  });

  return getTransactionDetail(db, txId);
}

export function approveTransaction(
  db: DatabaseSync,
  actor: SessionRecord,
  txId: number
) {
  const detail = getTransactionDetail(db, txId);
  const buyers = detail.parties.filter((p) => (p as { partyRole: string }).partyRole === 'Buyer');
  const sellers = detail.parties.filter((p) => (p as { partyRole: string }).partyRole === 'Seller');
  if (buyers.length === 0 || sellers.length === 0) {
    throw new DomainError(
      'At least one Buyer and one Seller are required before approval.',
      400
    );
  }
  if (detail.properties.length === 0) {
    throw new DomainError('At least one Property is required before approval.', 400);
  }
  if (!detail.calculation) {
    throw new DomainError(
      'Please calculate and save fees before approving this transaction.',
      400
    );
  }

  const fromStatus = detail.transaction.internalStatus as InternalStatus;
  if (
    fromStatus !== 'Ready for Review' &&
    fromStatus !== 'Draft' &&
    fromStatus !== 'Approved' &&
    fromStatus !== 'Documents Generated'
  ) {
    throw new DomainError(
      `Cannot approve transaction from status "${fromStatus}"`,
      400
    );
  }

  const now = new Date().toISOString();
  const snapshotPayload = JSON.stringify({
    capturedAt: now,
    referenceNo: detail.transaction.referenceNo,
    deedCategory: detail.transaction.deedCategory,
    considerationPaise: detail.transaction.considerationPaise,
    parties: detail.parties,
    properties: detail.properties,
    calculation: detail.calculation,
    templateVersion: 1,
  });
  const payloadHash = sha256Hex(snapshotPayload);

  runInTransaction(db, () => {
    const verRow = db
      .prepare(
        'SELECT IFNULL(MAX(snapshot_version), 0) AS max_ver FROM transaction_snapshots WHERE transaction_id = ?'
      )
      .get(txId) as { max_ver: number };
    const nextVer = verRow.max_ver + 1;

    db.prepare(
      'UPDATE transaction_snapshots SET is_valid = 0 WHERE transaction_id = ? AND is_valid = 1'
    ).run(txId);

    db.prepare(
      `INSERT INTO transaction_snapshots
        (transaction_id, snapshot_version, payload_json, payload_sha256, is_valid, created_by, created_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    ).run(txId, nextVer, snapshotPayload, payloadHash, actor.userId, now);

    db.prepare(
      `UPDATE transactions
       SET internal_status = 'Approved', approval_valid = 1, approved_at = ?, approved_by = ?,
           version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(now, actor.userId, now, txId);

    db.prepare(
      `INSERT INTO transaction_status_history
        (transaction_id, status_domain, from_status, to_status, reason, changed_by, changed_at)
       VALUES (?, 'internal', ?, 'Approved', ?, ?, ?)`
    ).run(txId, fromStatus, `Snapshot v${nextVer} saved`, actor.userId, now);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'TRANSACTION_APPROVED',
      entityType: 'transaction',
      entityId: txId,
      details: { snapshotVersion: nextVer, payloadHash },
    });
  });

  return getTransactionDetail(db, txId);
}

export function updateGovernmentTracking(
  db: DatabaseSync,
  actor: SessionRecord,
  txId: number,
  input: GovtTrackingUpdateInput
) {
  const existing = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(txId) as unknown as TransactionRow | undefined;
  if (!existing) {
    throw new DomainError('Transaction not found', 404);
  }

  validateGovtTransition(
    existing.govt_status,
    input.govtStatus,
    input.crnNumber,
    input.submittedAt,
    input.confirmExternalSubmission
  );

  const now = new Date().toISOString();
  const submittedAt =
    input.submittedAt ||
    (input.govtStatus === 'Submitted Externally' ? now.slice(0, 10) : null);

  runInTransaction(db, () => {
    db.prepare(
      `UPDATE transactions
       SET govt_status = ?, version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(input.govtStatus, now, txId);

    db.prepare(
      `INSERT INTO government_tracking
        (transaction_id, portal_name, crn_number, application_ref, submitted_at, govt_status,
         last_checked_at, operator_notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(transaction_id) DO UPDATE SET
         portal_name = excluded.portal_name,
         crn_number = excluded.crn_number,
         application_ref = excluded.application_ref,
         submitted_at = COALESCE(excluded.submitted_at, government_tracking.submitted_at),
         govt_status = excluded.govt_status,
         last_checked_at = excluded.last_checked_at,
         operator_notes = excluded.operator_notes,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    ).run(
      txId,
      input.portalName,
      input.crnNumber.trim(),
      input.applicationRef.trim(),
      submittedAt,
      input.govtStatus,
      now,
      input.operatorNotes,
      actor.userId,
      now
    );

    if (existing.govt_status !== input.govtStatus) {
      db.prepare(
        `INSERT INTO transaction_status_history
          (transaction_id, status_domain, from_status, to_status, reason, changed_by, changed_at)
         VALUES (?, 'government', ?, ?, ?, ?, ?)`
      ).run(
        txId,
        existing.govt_status,
        input.govtStatus,
        input.crnNumber ? `CRN: ${input.crnNumber.trim()}` : null,
        actor.userId,
        now
      );
    }

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'GOVT_STATUS_UPDATED',
      entityType: 'transaction',
      entityId: txId,
      details: {
        fromStatus: existing.govt_status,
        toStatus: input.govtStatus,
        crnNumber: input.crnNumber.trim(),
      },
    });
  });

  return getTransactionDetail(db, txId);
}

/**
 * Section 7: "Duplicate as draft" must NOT copy CRN, government status,
 * approval, generated documents, or old calculation results.
 */
export function duplicateTransactionAsDraft(
  db: DatabaseSync,
  actor: SessionRecord,
  sourceTxId: number,
  isDemoMode: boolean
) {
  const source = getTransactionDetail(db, sourceTxId);
  const parties = (source.parties as Array<{
    customerId: number;
    partyRole: string;
    ownershipShare: string;
    representativeInfo: string;
  }>).map((p) => ({
    customerId: p.customerId,
    partyRole: p.partyRole as SaveTransactionDraftInput['parties'][number]['partyRole'],
    ownershipShare: p.ownershipShare,
    representativeInfo: p.representativeInfo,
  }));
  const propertyIds = (source.properties as Array<{ propertyId: number }>).map(
    (p) => p.propertyId
  );

  const duplicated = saveTransactionDraft(
    db,
    actor,
    {
      deedCategory: source.transaction.deedCategory as SaveTransactionDraftInput['deedCategory'],
      considerationPaise: source.transaction.considerationPaise,
      notes: source.transaction.notes,
      parties,
      propertyIds,
    },
    isDemoMode
  );

  logAuditEvent(db, {
    userId: actor.userId,
    username: actor.username,
    action: 'TRANSACTION_DUPLICATED_AS_DRAFT',
    entityType: 'transaction',
    entityId: duplicated.transaction.id,
    details: { sourceTransactionId: sourceTxId },
  });

  return duplicated;
}

export function archiveTransaction(
  db: DatabaseSync,
  actor: SessionRecord,
  txId: number,
  reason: string
) {
  const existing = db
    .prepare('SELECT id, reference_no FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(txId) as { id: number; reference_no: string } | undefined;
  if (!existing) {
    throw new DomainError('Transaction not found', 404);
  }
  if (!reason || reason.trim().length < 3) {
    throw new DomainError('A reason is required to archive a transaction.', 400);
  }

  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(
      'UPDATE transactions SET archived_at = ?, version = version + 1, updated_at = ? WHERE id = ?'
    ).run(now, now, txId);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'TRANSACTION_ARCHIVED',
      entityType: 'transaction',
      entityId: txId,
      details: { referenceNo: existing.reference_no, reason: reason.trim() },
    });
  });

  return { archived: true, id: txId };
}

