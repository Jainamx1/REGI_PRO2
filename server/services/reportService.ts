import type { DatabaseSync } from 'node:sqlite';
import { formatDateDDMMYYYY } from '../../shared/utils/dates';
import { formatIndianRupeesFromPaise } from '../../shared/utils/money';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';

export interface ReportFilters {
  fromDate?: string;
  toDate?: string;
  deedCategory?: string;
  internalStatus?: string;
  govtStatus?: string;
  partyQuery?: string;
  customerId?: number;
}

export function sanitizeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Section 12: Prevent spreadsheet formula injection (= + - @ tab CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateReportData(db: DatabaseSync, filters: ReportFilters = {}) {
  const fromIso = filters.fromDate ? `${filters.fromDate}T00:00:00.000Z` : '';
  const toIso = filters.toDate ? `${filters.toDate}T23:59:59.999Z` : '';
  const deedCategory = filters.deedCategory ?? '';
  const internalStatus = filters.internalStatus ?? '';
  const govtStatus = filters.govtStatus ?? '';
  const partyLike = `%${(filters.partyQuery ?? '').trim()}%`;
  const customerId = filters.customerId ?? null;

  const rawRows = db
    .prepare(
      `SELECT t.id, t.reference_no AS referenceNo, t.deed_category AS deedCategory,
              t.internal_status AS internalStatus, t.govt_status AS govtStatus,
              t.consideration_paise AS considerationPaise, t.source_tag AS sourceTag,
              t.created_at AS createdAt,
              IFNULL(gt.crn_number, '') AS crnNumber,
              (SELECT GROUP_CONCAT(c.full_name, ', ')
               FROM transaction_parties tp
               JOIN customers c ON c.id = tp.customer_id
               WHERE tp.transaction_id = t.id AND tp.party_role IN ('Seller', 'Mortgagor', 'Owner')) AS sellers,
              (SELECT GROUP_CONCAT(c.full_name, ', ')
               FROM transaction_parties tp
               JOIN customers c ON c.id = tp.customer_id
               WHERE tp.transaction_id = t.id AND tp.party_role IN ('Buyer', 'Mortgagee', 'Applicant', 'Other')) AS buyers,
              IFNULL((SELECT fc.stamp_duty_paise FROM fee_calculations fc WHERE fc.transaction_id = t.id ORDER BY fc.id DESC LIMIT 1), 0) AS calcStampPaise,
              IFNULL((SELECT fc.registration_fee_paise FROM fee_calculations fc WHERE fc.transaction_id = t.id ORDER BY fc.id DESC LIMIT 1), 0) AS calcRegPaise,
              IFNULL((SELECT fc.total_payable_paise FROM fee_calculations fc WHERE fc.transaction_id = t.id ORDER BY fc.id DESC LIMIT 1), 0) AS calcTotalPaise,
              IFNULL((SELECT SUM(p.amount_paise) FROM payments p WHERE p.transaction_id = t.id AND p.payment_type = 'Stamp'), 0) AS paidStampPaise,
              IFNULL((SELECT SUM(p.amount_paise) FROM payments p WHERE p.transaction_id = t.id AND p.payment_type = 'E-Stamp'), 0) AS paidEStampPaise,
              IFNULL((SELECT SUM(p.amount_paise) FROM payments p WHERE p.transaction_id = t.id AND p.payment_type = 'E-Gras'), 0) AS paidEGrasPaise,
              IFNULL((SELECT SUM(p.amount_paise) FROM payments p WHERE p.transaction_id = t.id AND p.payment_type = 'E-Registration'), 0) AS paidERegPaise
       FROM transactions t
       LEFT JOIN government_tracking gt ON gt.transaction_id = t.id
       WHERE t.archived_at IS NULL
         AND (? = '' OR t.created_at >= ?)
         AND (? = '' OR t.created_at <= ?)
         AND (? = '' OR t.deed_category = ?)
         AND (? = '' OR t.internal_status = ?)
         AND (? = '' OR t.govt_status = ?)
         AND (? IS NULL OR EXISTS (SELECT 1 FROM transaction_parties tp WHERE tp.transaction_id = t.id AND tp.customer_id = ?))
         AND (? = '%%' OR t.reference_no LIKE ? OR IFNULL(gt.crn_number, '') LIKE ?
              OR EXISTS (SELECT 1 FROM transaction_parties tp2 JOIN customers c2 ON c2.id = tp2.customer_id
                         WHERE tp2.transaction_id = t.id AND c2.full_name LIKE ?))
       ORDER BY t.created_at DESC, t.id DESC`
    )
    .all(
      fromIso,
      fromIso,
      toIso,
      toIso,
      deedCategory,
      deedCategory,
      internalStatus,
      internalStatus,
      govtStatus,
      govtStatus,
      customerId,
      customerId,
      partyLike,
      partyLike,
      partyLike,
      partyLike
    ) as Array<{
    id: number;
    referenceNo: string;
    deedCategory: string;
    internalStatus: string;
    govtStatus: string;
    considerationPaise: number;
    sourceTag: string;
    createdAt: string;
    crnNumber: string;
    sellers: string | null;
    buyers: string | null;
    calcStampPaise: number;
    calcRegPaise: number;
    calcTotalPaise: number;
    paidStampPaise: number;
    paidEStampPaise: number;
    paidEGrasPaise: number;
    paidERegPaise: number;
  }>;

  const rows = rawRows.map((r, index) => {
    const paidTotalPaise =
      r.paidStampPaise + r.paidEStampPaise + r.paidEGrasPaise + r.paidERegPaise;
    const sellerBuyerLabel = `${r.sellers || '—'} | ${r.buyers || '—'}`;
    return {
      sNo: index + 1,
      id: r.id,
      referenceNo: r.referenceNo,
      sellerBuyerLabel,
      deedCategory: r.deedCategory,
      date: formatDateDDMMYYYY(r.createdAt),
      internalStatus: r.internalStatus,
      govtStatus: r.govtStatus,
      crnNumber: r.crnNumber,
      sourceTag: r.sourceTag,
      faceValuePaise: r.considerationPaise,
      faceValueFormatted: formatIndianRupeesFromPaise(r.considerationPaise),
      calcStampPaise: r.calcStampPaise,
      calcRegPaise: r.calcRegPaise,
      calcTotalPaise: r.calcTotalPaise,
      calcTotalFormatted: formatIndianRupeesFromPaise(r.calcTotalPaise),
      paidStampPaise: r.paidStampPaise,
      paidEStampPaise: r.paidEStampPaise,
      paidEGrasPaise: r.paidEGrasPaise,
      paidERegPaise: r.paidERegPaise,
      paidTotalPaise,
      paidTotalFormatted: formatIndianRupeesFromPaise(paidTotalPaise),
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      count: acc.count + 1,
      faceValuePaise: acc.faceValuePaise + r.faceValuePaise,
      calcStampPaise: acc.calcStampPaise + r.calcStampPaise,
      calcRegPaise: acc.calcRegPaise + r.calcRegPaise,
      calcTotalPaise: acc.calcTotalPaise + r.calcTotalPaise,
      paidStampPaise: acc.paidStampPaise + r.paidStampPaise,
      paidEStampPaise: acc.paidEStampPaise + r.paidEStampPaise,
      paidEGrasPaise: acc.paidEGrasPaise + r.paidEGrasPaise,
      paidERegPaise: acc.paidERegPaise + r.paidERegPaise,
      paidTotalPaise: acc.paidTotalPaise + r.paidTotalPaise,
    }),
    {
      count: 0,
      faceValuePaise: 0,
      calcStampPaise: 0,
      calcRegPaise: 0,
      calcTotalPaise: 0,
      paidStampPaise: 0,
      paidEStampPaise: 0,
      paidEGrasPaise: 0,
      paidERegPaise: 0,
      paidTotalPaise: 0,
    }
  );

  // Separate Registered vs Closed vs Pending counts (Section 12)
  const statusSummary = {
    pendingInternal: rows.filter((r) =>
      ['Draft', 'Information Pending', 'Ready for Review', 'On Hold'].includes(
        r.internalStatus
      )
    ).length,
    registeredGovt: rows.filter((r) => r.govtStatus === 'Registered').length,
    closedInternal: rows.filter((r) => r.internalStatus === 'Closed').length,
    importedRecords: rows.filter((r) => r.sourceTag === 'legacy_import').length,
  };

  const byDeedMap = new Map<
    string,
    { deedCategory: string; count: number; calcTotalPaise: number; paidTotalPaise: number }
  >();
  for (const r of rows) {
    const existing = byDeedMap.get(r.deedCategory) ?? {
      deedCategory: r.deedCategory,
      count: 0,
      calcTotalPaise: 0,
      paidTotalPaise: 0,
    };
    existing.count += 1;
    existing.calcTotalPaise += r.calcTotalPaise;
    existing.paidTotalPaise += r.paidTotalPaise;
    byDeedMap.set(r.deedCategory, existing);
  }

  return {
    rows,
    totals: {
      ...totals,
      faceValueFormatted: formatIndianRupeesFromPaise(totals.faceValuePaise),
      calcStampFormatted: formatIndianRupeesFromPaise(totals.calcStampPaise),
      calcRegFormatted: formatIndianRupeesFromPaise(totals.calcRegPaise),
      calcTotalFormatted: formatIndianRupeesFromPaise(totals.calcTotalPaise),
      paidStampFormatted: formatIndianRupeesFromPaise(totals.paidStampPaise),
      paidEStampFormatted: formatIndianRupeesFromPaise(totals.paidEStampPaise),
      paidEGrasFormatted: formatIndianRupeesFromPaise(totals.paidEGrasPaise),
      paidERegFormatted: formatIndianRupeesFromPaise(totals.paidERegPaise),
      paidTotalFormatted: formatIndianRupeesFromPaise(totals.paidTotalPaise),
    },
    statusSummary,
    byDeedType: Array.from(byDeedMap.values()).map((d) => ({
      ...d,
      calcTotalFormatted: formatIndianRupeesFromPaise(d.calcTotalPaise),
      paidTotalFormatted: formatIndianRupeesFromPaise(d.paidTotalPaise),
    })),
  };
}

export function exportReportCsv(
  db: DatabaseSync,
  actor: SessionRecord,
  filters: ReportFilters
): { csv: string; filename: string } {
  const report = generateReportData(db, filters);
  const headers = [
    'S.No',
    'Reference No',
    'Seller | Buyer',
    'Deed Type',
    'Date',
    'Internal Status',
    'Government Status',
    'CRN',
    'Face Value (INR)',
    'Calculated Stamp (INR)',
    'Calculated Reg Fee (INR)',
    'Calculated Total (INR)',
    'Paid Stamp (INR)',
    'Paid E-Stamp (INR)',
    'Paid E-Gras (INR)',
    'Paid E-Reg (INR)',
    'Paid Total (INR)',
    'Source',
  ];

  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const r of report.rows) {
    lines.push(
      [
        r.sNo,
        r.referenceNo,
        r.sellerBuyerLabel,
        r.deedCategory,
        r.date,
        r.internalStatus,
        r.govtStatus,
        r.crnNumber,
        (r.faceValuePaise / 100).toFixed(2),
        (r.calcStampPaise / 100).toFixed(2),
        (r.calcRegPaise / 100).toFixed(2),
        (r.calcTotalPaise / 100).toFixed(2),
        (r.paidStampPaise / 100).toFixed(2),
        (r.paidEStampPaise / 100).toFixed(2),
        (r.paidEGrasPaise / 100).toFixed(2),
        (r.paidERegPaise / 100).toFixed(2),
        (r.paidTotalPaise / 100).toFixed(2),
        r.sourceTag,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  logAuditEvent(db, {
    userId: actor.userId,
    username: actor.username,
    action: 'REPORT_EXPORTED',
    entityType: 'report',
    details: { rowCount: report.rows.length, filters },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    csv: '\uFEFF' + lines.join('\r\n'), // UTF-8 BOM for Excel compatibility
    filename: `PropertyDesk_Report_${stamp}.csv`,
  };
}
