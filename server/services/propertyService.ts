import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type {
  AreaUnit,
  DemoPropertyType,
  PropertyInput,
  PropertyRecord,
  PropertyUpdateSchema,
} from '../../shared/schemas/domain';
import { runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { DomainError } from './customerService';

export const SQM_TO_SQFT_FACTOR_STR = '10.7639';
export const SQYD_TO_SQFT_FACTOR_STR = '9';

interface PropertyRow {
  id: number;
  property_type: DemoPropertyType;
  address: string;
  district: string;
  tehsil: string;
  village_locality: string;
  ward_zone: string;
  khasra_no: string;
  plot_no: string;
  survey_no: string;
  area_input: string;
  area_unit: AreaUnit;
  area_sq_ft_hundredths: number;
  conversion_factor_used: string;
  boundary_north: string;
  boundary_south: string;
  boundary_east: string;
  boundary_west: string;
  description: string;
  dlc_reference: string;
  source_tag: string;
  version: number;
  created_at: string;
  updated_at: string;
  tx_count?: number;
}

export function getAreaSettings(db?: DatabaseSync): {
  bighaToSqFt: string;
  biswaToSqFt: string;
} {
  if (!db) {
    return { bighaToSqFt: '27225', biswaToSqFt: '1361.25' };
  }
  const rows = db
    .prepare(
      "SELECT key, value FROM application_settings WHERE key IN ('bigha_to_sqft', 'biswa_to_sqft')"
    )
    .all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    bighaToSqFt: map.get('bigha_to_sqft') || '27225',
    biswaToSqFt: map.get('biswa_to_sqft') || '1361.25',
  };
}

function parseDecimalToScaled(val: string, scale = 100): number {
  const [w, f = ''] = val.trim().split('.');
  const fracLen = scale === 100 ? 2 : 4;
  const padded = (f + '0000').slice(0, fracLen);
  return Number(w) * scale + Number(padded);
}

export function computeAreaHundredths(
  areaInput: string,
  unit: AreaUnit,
  db?: DatabaseSync
): { areaSqFtHundredths: number; conversionFactorUsed: string } {
  const inputHundredths = parseDecimalToScaled(areaInput, 100);

  if (unit === 'Sq. Ft.') {
    return { areaSqFtHundredths: inputHundredths, conversionFactorUsed: '1' };
  }
  if (unit === 'Sq. M.') {
    return {
      areaSqFtHundredths: Math.round((inputHundredths * 107639) / 10000),
      conversionFactorUsed: SQM_TO_SQFT_FACTOR_STR,
    };
  }
  if (unit === 'Sq. Yard') {
    return {
      areaSqFtHundredths: inputHundredths * 9,
      conversionFactorUsed: SQYD_TO_SQFT_FACTOR_STR,
    };
  }

  const { bighaToSqFt, biswaToSqFt } = getAreaSettings(db);
  const factorStr = unit === 'Bigha' ? bighaToSqFt : biswaToSqFt;
  const factorScaled100 = parseDecimalToScaled(factorStr, 100);
  return {
    areaSqFtHundredths: Math.round((inputHundredths * factorScaled100) / 100),
    conversionFactorUsed: factorStr,
  };
}

export function formatAreaFromHundredths(sqFtHundredths: number): {
  sqFtFormatted: string;
  sqMFormatted: string;
} {
  const sqFt = (sqFtHundredths / 100).toFixed(2);
  const sqMHundredths = Math.round((sqFtHundredths * 10000) / 107639);
  const sqM = (sqMHundredths / 100).toFixed(2);
  return {
    sqFtFormatted: `${sqFt} Sq. Ft.`,
    sqMFormatted: `${sqM} Sq. M.`,
  };
}

function mapRow(row: PropertyRow): PropertyRecord {
  const formatted = formatAreaFromHundredths(row.area_sq_ft_hundredths);
  return {
    id: row.id,
    propertyType: row.property_type,
    address: row.address,
    district: row.district,
    tehsil: row.tehsil,
    villageLocality: row.village_locality,
    wardZone: row.ward_zone,
    khasraNo: row.khasra_no,
    plotNo: row.plot_no,
    surveyNo: row.survey_no,
    areaInput: row.area_input,
    areaUnit: row.area_unit,
    areaSqFtHundredths: row.area_sq_ft_hundredths,
    areaSqFtFormatted: formatted.sqFtFormatted,
    areaSqMFormatted: formatted.sqMFormatted,
    conversionFactorUsed: row.conversion_factor_used,
    boundaryNorth: row.boundary_north,
    boundarySouth: row.boundary_south,
    boundaryEast: row.boundary_east,
    boundaryWest: row.boundary_west,
    description: row.description,
    dlcReference: row.dlc_reference,
    sourceTag: row.source_tag,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    transactionCount: row.tx_count ?? 0,
  };
}

export function listProperties(
  db: DatabaseSync,
  searchQuery = ''
): PropertyRecord[] {
  const q = `%${searchQuery.trim()}%`;
  const rows = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(DISTINCT tp.transaction_id)
               FROM transaction_properties tp
               JOIN transactions t ON t.id = tp.transaction_id
               WHERE tp.property_id = p.id AND t.archived_at IS NULL) AS tx_count
       FROM properties p
       WHERE p.archived_at IS NULL
         AND (? = '%%' OR p.address LIKE ? OR p.plot_no LIKE ? OR p.khasra_no LIKE ? OR p.survey_no LIKE ? OR p.village_locality LIKE ? OR p.district LIKE ?)
       ORDER BY p.updated_at DESC, p.id DESC`
    )
    .all(q, q, q, q, q, q, q) as unknown as PropertyRow[];

  return rows.map(mapRow);
}

export function getPropertyDetail(db: DatabaseSync, id: number) {
  const row = db
    .prepare('SELECT * FROM properties WHERE id = ? AND archived_at IS NULL')
    .get(id) as unknown as PropertyRow | undefined;
  if (!row) {
    throw new DomainError('Property not found', 404);
  }

  const transactions = db
    .prepare(
      `SELECT t.id, t.reference_no, t.deed_category, t.internal_status, t.govt_status, t.created_at
       FROM transaction_properties tp
       JOIN transactions t ON t.id = tp.transaction_id
       WHERE tp.property_id = ? AND t.archived_at IS NULL
       ORDER BY t.id DESC`
    )
    .all(id);

  return {
    property: mapRow(row),
    transactions,
  };
}

export function createProperty(
  db: DatabaseSync,
  actor: SessionRecord,
  input: PropertyInput
): PropertyRecord {
  const { areaSqFtHundredths, conversionFactorUsed } = computeAreaHundredths(
    input.areaInput,
    input.areaUnit,
    db
  );
  const now = new Date().toISOString();

  let newId = 0;
  runInTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO properties
          (property_type, address, district, tehsil, village_locality, ward_zone, khasra_no, plot_no, survey_no,
           area_input, area_unit, area_sq_ft_hundredths, conversion_factor_used,
           boundary_north, boundary_south, boundary_east, boundary_west,
           description, dlc_reference, source_tag, version, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', 1, ?, ?, ?)`
      )
      .run(
        input.propertyType,
        input.address,
        input.district,
        input.tehsil,
        input.villageLocality,
        input.wardZone,
        input.khasraNo,
        input.plotNo,
        input.surveyNo,
        input.areaInput,
        input.areaUnit,
        areaSqFtHundredths,
        conversionFactorUsed,
        input.boundaryNorth,
        input.boundarySouth,
        input.boundaryEast,
        input.boundaryWest,
        input.description,
        input.dlcReference,
        actor.userId,
        now,
        now
      );
    newId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'PROPERTY_CREATED',
      entityType: 'property',
      entityId: newId,
      details: { propertyType: input.propertyType, plotNo: input.plotNo, khasraNo: input.khasraNo },
    });
  });

  const created = db
    .prepare('SELECT * FROM properties WHERE id = ?')
    .get(newId) as unknown as PropertyRow;
  return mapRow(created);
}

export function updateProperty(
  db: DatabaseSync,
  actor: SessionRecord,
  id: number,
  input: z.infer<typeof PropertyUpdateSchema>
): { property: PropertyRecord; invalidatedTransactionIds: number[] } {
  const existing = db
    .prepare('SELECT * FROM properties WHERE id = ? AND archived_at IS NULL')
    .get(id) as unknown as PropertyRow | undefined;

  if (!existing) {
    throw new DomainError('Property not found', 404);
  }
  if (existing.version !== input.version) {
    throw new DomainError(
      'This property record was updated by someone else. Please refresh and try again.',
      409
    );
  }

  const { areaSqFtHundredths, conversionFactorUsed } = computeAreaHundredths(
    input.areaInput,
    input.areaUnit,
    db
  );
  const now = new Date().toISOString();
  const invalidatedTransactionIds: number[] = [];

  runInTransaction(db, () => {
    db.prepare(
      `UPDATE properties
       SET property_type = ?, address = ?, district = ?, tehsil = ?, village_locality = ?,
           ward_zone = ?, khasra_no = ?, plot_no = ?, survey_no = ?, area_input = ?, area_unit = ?,
           area_sq_ft_hundredths = ?, conversion_factor_used = ?,
           boundary_north = ?, boundary_south = ?, boundary_east = ?, boundary_west = ?,
           description = ?, dlc_reference = ?, version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(
      input.propertyType,
      input.address,
      input.district,
      input.tehsil,
      input.villageLocality,
      input.wardZone,
      input.khasraNo,
      input.plotNo,
      input.surveyNo,
      input.areaInput,
      input.areaUnit,
      areaSqFtHundredths,
      conversionFactorUsed,
      input.boundaryNorth,
      input.boundarySouth,
      input.boundaryEast,
      input.boundaryWest,
      input.description,
      input.dlcReference,
      now,
      id
    );

    const linkedApproved = db
      .prepare(
        `SELECT DISTINCT t.id
         FROM transaction_properties tp
         JOIN transactions t ON t.id = tp.transaction_id
         WHERE tp.property_id = ? AND t.approval_valid = 1 AND t.archived_at IS NULL`
      )
      .all(id) as Array<{ id: number }>;

    for (const tx of linkedApproved) {
      db.prepare(
        'UPDATE transactions SET approval_valid = 0, version = version + 1, updated_at = ? WHERE id = ?'
      ).run(now, tx.id);
      db.prepare(
        'UPDATE transaction_snapshots SET is_valid = 0, invalidated_reason = ? WHERE transaction_id = ? AND is_valid = 1'
      ).run(`Property #${id} modified after approval`, tx.id);
      invalidatedTransactionIds.push(tx.id);
    }

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'PROPERTY_UPDATED',
      entityType: 'property',
      entityId: id,
      details: { invalidatedTransactionIds },
    });
  });

  const updated = db
    .prepare('SELECT * FROM properties WHERE id = ?')
    .get(id) as unknown as PropertyRow;
  return { property: mapRow(updated), invalidatedTransactionIds };
}
