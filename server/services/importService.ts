import type { DatabaseSync } from 'node:sqlite';
import { DEED_CATEGORIES, type DeedCategory } from '../../shared/constants/app';
import { PROPERTY_TYPES, AREA_UNITS, type AreaUnit, type DemoPropertyType } from '../../shared/schemas/domain';
import { getIndianFinancialYear } from '../../shared/utils/dates';
import { DataPaths, runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { createVerifiedBackup } from './backupService';
import { DomainError, findDuplicateCustomers } from './customerService';
import { computeAreaHundredths } from './propertyService';

export interface ImportColumnMapping {
  customerName: string;
  guardianName?: string;
  mobile: string;
  address?: string;
  district?: string;
  propertyType?: string;
  propertyAddress?: string;
  areaInput?: string;
  areaUnit?: string;
  deedCategory?: string;
  considerationRupees?: string;
}

export function parseCsvText(csvText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const clean = csvText.replace(/^\uFEFF/, '').trim();
  if (!clean) return { headers: [], rows: [] };

  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) matrix.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) matrix.push(row);

  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0];
  const rows = matrix.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });

  return { headers, rows };
}

function normalizePropertyType(val: string): DemoPropertyType {
  const found = PROPERTY_TYPES.find((t) => t.toLowerCase() === val.trim().toLowerCase());
  return found ?? 'Plot';
}

function normalizeAreaUnit(val: string): AreaUnit {
  const lower = val.trim().toLowerCase();
  if (lower.includes('meter') || lower === 'sq. m.' || lower === 'sqm') return 'Sq. M.';
  if (lower.includes('yard') || lower === 'sqyd') return 'Sq. Yard';
  if (lower.includes('bigha')) return 'Bigha';
  if (lower.includes('biswa')) return 'Biswa';
  const found = AREA_UNITS.find((u) => u.toLowerCase() === lower);
  return found ?? 'Sq. Ft.';
}

function normalizeDeedCategory(val: string): DeedCategory {
  const found = DEED_CATEGORIES.find((d) => d.toLowerCase() === val.trim().toLowerCase());
  return found ?? 'Sale Deed';
}

export function previewLegacyImport(
  db: DatabaseSync,
  csvText: string,
  mapping: ImportColumnMapping
) {
  const { headers, rows } = parseCsvText(csvText);
  if (headers.length === 0 || rows.length === 0) {
    throw new DomainError('CSV file has no data rows.', 400);
  }

  const validRows: Array<{
    rowNumber: number;
    customerName: string;
    guardianName: string;
    mobile: string;
    address: string;
    district: string;
    propertyType: DemoPropertyType;
    propertyAddress: string;
    areaInput: string;
    areaUnit: AreaUnit;
    deedCategory: DeedCategory;
    considerationPaise: number;
  }> = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];
  const duplicateWarnings: Array<{ rowNumber: number; message: string }> = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const customerName = (raw[mapping.customerName] ?? '').trim();
    const mobile = (raw[mapping.mobile] ?? '').replace(/\D/g, '');
    if (customerName.length < 2) {
      errors.push({ rowNumber, message: 'Customer name is missing or too short' });
      return;
    }
    if (!/^\d{10}$/.test(mobile)) {
      errors.push({ rowNumber, message: `Invalid 10-digit mobile "${raw[mapping.mobile] ?? ''}"` });
      return;
    }

    const dups = findDuplicateCustomers(db, customerName, mobile);
    if (dups.length > 0) {
      duplicateWarnings.push({
        rowNumber,
        message: `${customerName} (${mobile}) matches existing record #${dups[0].id}`,
      });
    }

    const rawArea = mapping.areaInput ? (raw[mapping.areaInput] ?? '').trim() : '';
    const areaInput = /^\d+(\.\d{1,2})?$/.test(rawArea) ? rawArea : '1000';

    const rawCons = mapping.considerationRupees
      ? (raw[mapping.considerationRupees] ?? '').replace(/,/g, '').trim()
      : '0';
    const consNum = Number(rawCons);
    const considerationPaise =
      Number.isFinite(consNum) && consNum >= 0 ? Math.round(consNum * 100) : 0;

    validRows.push({
      rowNumber,
      customerName,
      guardianName:
        (mapping.guardianName ? raw[mapping.guardianName] : '') || 'Not Specified',
      mobile,
      address: (mapping.address ? raw[mapping.address] : '') || 'Imported Address',
      district: (mapping.district ? raw[mapping.district] : '') || 'Rajasthan',
      propertyType: normalizePropertyType(
        mapping.propertyType ? raw[mapping.propertyType] ?? '' : ''
      ),
      propertyAddress:
        (mapping.propertyAddress ? raw[mapping.propertyAddress] : '') ||
        (mapping.address ? raw[mapping.address] : '') ||
        'Imported Property',
      areaInput,
      areaUnit: normalizeAreaUnit(
        mapping.areaUnit ? raw[mapping.areaUnit] ?? '' : ''
      ),
      deedCategory: normalizeDeedCategory(
        mapping.deedCategory ? raw[mapping.deedCategory] ?? '' : ''
      ),
      considerationPaise,
    });
  });

  return {
    totalRows: rows.length,
    validCount: validRows.length,
    errorCount: errors.length,
    duplicateCount: duplicateWarnings.length,
    errors,
    duplicateWarnings,
    validRows,
  };
}

export function executeLegacyImport(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  csvText: string,
  mapping: ImportColumnMapping,
  isDemoMode: boolean
) {
  const preview = previewLegacyImport(db, csvText, mapping);
  if (preview.validRows.length === 0) {
    throw new DomainError('No valid rows to import.', 400);
  }

  // Section 8A: Always take a verified backup BEFORE importing
  const preBackup = createVerifiedBackup(db, paths, masterKey, actor, 'manual');
  const now = new Date().toISOString();
  const fy = getIndianFinancialYear(new Date());
  let importedTransactions = 0;

  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO reference_counters (financial_year, last_sequence, updated_at)
       VALUES (?, 0, ?) ON CONFLICT(financial_year) DO NOTHING`
    ).run(fy, now);

    for (const item of preview.validRows) {
      const custRes = db
        .prepare(
          `INSERT INTO customers
            (full_name, guardian_name, mobile, address, state, district, pin_code, notes, source_tag, version, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'Rajasthan', ?, '', 'Imported from legacy software', 'legacy_import', 1, ?, ?, ?)`
        )
        .run(
          item.customerName,
          item.guardianName,
          item.mobile,
          item.address,
          item.district,
          actor.userId,
          now,
          now
        );
      const custId = Number(custRes.lastInsertRowid);

      const { areaSqFtHundredths, conversionFactorUsed } = computeAreaHundredths(
        item.areaInput,
        item.areaUnit,
        db
      );
      const propRes = db
        .prepare(
          `INSERT INTO properties
            (property_type, address, district, area_input, area_unit, area_sq_ft_hundredths, conversion_factor_used,
             source_tag, version, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'legacy_import', 1, ?, ?, ?)`
        )
        .run(
          item.propertyType,
          item.propertyAddress,
          item.district,
          item.areaInput,
          item.areaUnit,
          areaSqFtHundredths,
          conversionFactorUsed,
          actor.userId,
          now,
          now
        );
      const propId = Number(propRes.lastInsertRowid);

      db.prepare(
        'UPDATE reference_counters SET last_sequence = last_sequence + 1, updated_at = ? WHERE financial_year = ?'
      ).run(now, fy);
      const seqRow = db
        .prepare('SELECT last_sequence FROM reference_counters WHERE financial_year = ?')
        .get(fy) as { last_sequence: number };
      const refNo = `PD/${fy}/${String(seqRow.last_sequence).padStart(4, '0')}`;

      const txRes = db
        .prepare(
          `INSERT INTO transactions
            (reference_no, financial_year, deed_category, internal_status, govt_status,
             assigned_operator_id, consideration_paise, approval_valid, notes, is_demo,
             source_tag, version, created_by, created_at, updated_at)
           VALUES (?, ?, ?, 'Draft', 'Not Submitted', ?, ?, 0, 'Legacy import — financial figures unverified', ?, 'legacy_import', 1, ?, ?, ?)`
        )
        .run(
          refNo,
          fy,
          item.deedCategory,
          actor.userId,
          item.considerationPaise,
          isDemoMode ? 1 : 0,
          actor.userId,
          now,
          now
        );
      const txId = Number(txRes.lastInsertRowid);

      db.prepare(
        `INSERT INTO transaction_parties (transaction_id, customer_id, party_role, ownership_share, sort_order, created_at)
         VALUES (?, ?, 'Buyer', '100%', 1, ?)`
      ).run(txId, custId, now);
      db.prepare(
        `INSERT INTO transaction_properties (transaction_id, property_id, sort_order, created_at)
         VALUES (?, ?, 1, ?)`
      ).run(txId, propId, now);
      db.prepare(
        `INSERT INTO government_tracking (transaction_id, portal_name, govt_status, updated_by, updated_at)
         VALUES (?, 'Rajasthan e-Panjiyan', 'Not Submitted', ?, ?)`
      ).run(txId, actor.userId, now);
      db.prepare(
        `INSERT INTO transaction_status_history (transaction_id, status_domain, from_status, to_status, reason, changed_by, changed_at)
         VALUES (?, 'internal', 'None', 'Draft', 'Imported from legacy CSV', ?, ?)`
      ).run(txId, actor.userId, now);

      importedTransactions += 1;
    }

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'LEGACY_IMPORT_COMPLETED',
      entityType: 'import',
      details: {
        importedTransactions,
        skippedErrors: preview.errorCount,
        preBackupFilename: preBackup.filename,
      },
    });
  });

  return {
    importedCount: importedTransactions,
    skippedCount: preview.errorCount,
    preBackupFilename: preBackup.filename,
  };
}
