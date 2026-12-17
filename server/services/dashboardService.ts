import type { DatabaseSync } from 'node:sqlite';
import { formatIndianRupeesFromPaise } from '../../shared/utils/money';

export function getDashboardSummary(db: DatabaseSync) {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS totalTransactions,
        SUM(CASE WHEN internal_status IN ('Draft', 'Information Pending') THEN 1 ELSE 0 END) AS drafts,
        SUM(CASE WHEN internal_status = 'Ready for Review' OR (internal_status = 'Approved' AND approval_valid = 0) THEN 1 ELSE 0 END) AS pendingReview,
        SUM(CASE WHEN govt_status IN ('Submitted Externally', 'Under Process') THEN 1 ELSE 0 END) AS underProcess,
        SUM(CASE WHEN govt_status = 'Registered' THEN 1 ELSE 0 END) AS registered,
        SUM(CASE WHEN source_tag = 'legacy_import' THEN 1 ELSE 0 END) AS importedRecords
       FROM transactions
       WHERE archived_at IS NULL`
    )
    .get() as {
    totalTransactions: number;
    drafts: number | null;
    pendingReview: number | null;
    underProcess: number | null;
    registered: number | null;
    importedRecords: number | null;
  };

  const docCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM generated_documents')
    .get() as { cnt: number };

  const attentionItems = db
    .prepare(
      `SELECT t.id, t.reference_no AS referenceNo, t.internal_status AS internalStatus,
              t.govt_status AS govtStatus, t.approval_valid AS approvalValid, t.updated_at AS updatedAt,
              (SELECT c.full_name FROM transaction_parties tp
               JOIN customers c ON c.id = tp.customer_id
               WHERE tp.transaction_id = t.id LIMIT 1) AS primaryParty
       FROM transactions t
       WHERE t.archived_at IS NULL
         AND (
           t.internal_status = 'Ready for Review'
           OR t.approval_valid = 0 AND t.approved_at IS NOT NULL
           OR t.govt_status = 'Objection Raised'
         )
       ORDER BY t.updated_at DESC
       LIMIT 6`
    )
    .all() as Array<{
    id: number;
    referenceNo: string;
    internalStatus: string;
    govtStatus: string;
    approvalValid: number;
    updatedAt: string;
    primaryParty: string | null;
  }>;

  const recentTransactions = db
    .prepare(
      `SELECT t.id, t.reference_no AS referenceNo, t.deed_category AS deedCategory,
              t.internal_status AS internalStatus, t.govt_status AS govtStatus,
              t.consideration_paise AS considerationPaise, t.updated_at AS updatedAt,
              gt.crn_number AS crnNumber,
              (SELECT c.full_name FROM transaction_parties tp
               JOIN customers c ON c.id = tp.customer_id
               WHERE tp.transaction_id = t.id LIMIT 1) AS primaryParty
       FROM transactions t
       LEFT JOIN government_tracking gt ON gt.transaction_id = t.id
       WHERE t.archived_at IS NULL
       ORDER BY t.updated_at DESC, t.id DESC
       LIMIT 6`
    )
    .all() as Array<{
    id: number;
    referenceNo: string;
    deedCategory: string;
    internalStatus: string;
    govtStatus: string;
    considerationPaise: number;
    updatedAt: string;
    crnNumber: string | null;
    primaryParty: string | null;
  }>;

  const latestBackup = db
    .prepare(
      'SELECT id, backup_type AS backupType, verified_ok AS verifiedOk, created_at AS createdAt FROM backup_history ORDER BY id DESC LIMIT 1'
    )
    .get() as
    | { id: number; backupType: string; verifiedOk: number; createdAt: string }
    | undefined;

  return {
    stats: {
      totalTransactions: counts.totalTransactions ?? 0,
      drafts: counts.drafts ?? 0,
      pendingReview: counts.pendingReview ?? 0,
      underProcess: counts.underProcess ?? 0,
      registered: counts.registered ?? 0,
      importedRecords: counts.importedRecords ?? 0,
      generatedDocuments: docCountRow.cnt ?? 0,
    },
    attentionItems: attentionItems.map((item) => ({
      ...item,
      approvalValid: item.approvalValid === 1,
      attentionReason:
        item.approvalValid === 0
          ? 'Record changed after approval — re-approval required'
          : item.govtStatus === 'Objection Raised'
          ? 'Government portal objection raised'
          : 'Ready for review and approval',
    })),
    recentTransactions: recentTransactions.map((tx) => ({
      ...tx,
      crnNumber: tx.crnNumber ?? '',
      considerationFormatted: formatIndianRupeesFromPaise(tx.considerationPaise),
    })),
    latestBackup: latestBackup
      ? { ...latestBackup, verifiedOk: latestBackup.verifiedOk === 1 }
      : null,
  };
}

export function globalSearch(db: DatabaseSync, rawQuery: string) {
  const q = rawQuery.trim();
  if (!q) {
    return { transactions: [], customers: [], properties: [] };
  }
  const like = `%${q}%`;

  const transactions = db
    .prepare(
      `SELECT t.id, t.reference_no AS referenceNo, t.deed_category AS deedCategory,
              t.internal_status AS internalStatus, t.govt_status AS govtStatus,
              IFNULL(gt.crn_number, '') AS crnNumber
       FROM transactions t
       LEFT JOIN government_tracking gt ON gt.transaction_id = t.id
       WHERE t.archived_at IS NULL
         AND (t.reference_no LIKE ? OR IFNULL(gt.crn_number, '') LIKE ?)
       ORDER BY t.id DESC
       LIMIT 8`
    )
    .all(like, like);

  const customers = db
    .prepare(
      `SELECT id, full_name AS fullName, mobile, district
       FROM customers
       WHERE archived_at IS NULL
         AND (full_name LIKE ? OR mobile LIKE ?)
       ORDER BY id DESC
       LIMIT 8`
    )
    .all(like, like);

  const properties = db
    .prepare(
      `SELECT id, property_type AS propertyType, plot_no AS plotNo, khasra_no AS khasraNo, address
       FROM properties
       WHERE archived_at IS NULL
         AND (plot_no LIKE ? OR khasra_no LIKE ? OR address LIKE ?)
       ORDER BY id DESC
       LIMIT 8`
    )
    .all(like, like, like);

  return { transactions, customers, properties };
}
