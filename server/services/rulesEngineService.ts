import type { DatabaseSync } from 'node:sqlite';
import type { CreateCalculationRuleInput } from '../../shared/schemas/domain';
import { runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { DomainError } from './customerService';

export interface CalculationRuleRecord {
  id: number;
  ruleName: string;
  ruleVersion: number;
  deedCategory: string;
  propertyType: string;
  partyCategory: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  stampDutyBps: number;
  tsdBps: number;
  registrationFeeBps: number;
  registrationCapPaise: number | null;
  surchargeBps: number;
  csiBps: number;
  siBps: number;
  baseRatePerSqFtPaise: number;
  roundingMode: 'nearest_rupee' | 'exact_paise';
  sourceReference: string;
  verifiedAt: string | null;
  isSample: boolean;
  createdAt: string;
}

interface RuleRow {
  id: number;
  rule_name: string;
  rule_version: number;
  deed_category: string;
  property_type: string;
  party_category: string;
  effective_from: string;
  effective_to: string | null;
  stamp_duty_bps: number;
  tsd_bps: number;
  registration_fee_bps: number;
  registration_cap_paise: number | null;
  surcharge_bps: number;
  csi_bps: number;
  si_bps: number;
  base_rate_per_sqft_paise: number;
  rounding_mode: 'nearest_rupee' | 'exact_paise';
  source_reference: string;
  verified_at: string | null;
  is_sample: number;
  created_at: string;
}

function mapRule(row: RuleRow): CalculationRuleRecord {
  return {
    id: row.id,
    ruleName: row.rule_name,
    ruleVersion: row.rule_version,
    deedCategory: row.deed_category,
    propertyType: row.property_type,
    partyCategory: row.party_category,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    stampDutyBps: row.stamp_duty_bps,
    tsdBps: row.tsd_bps,
    registrationFeeBps: row.registration_fee_bps,
    registrationCapPaise: row.registration_cap_paise,
    surchargeBps: row.surcharge_bps,
    csiBps: row.csi_bps,
    siBps: row.si_bps,
    baseRatePerSqFtPaise: row.base_rate_per_sqft_paise,
    roundingMode: row.rounding_mode,
    sourceReference: row.source_reference,
    verifiedAt: row.verified_at,
    isSample: row.is_sample === 1,
    createdAt: row.created_at,
  };
}

export function listCalculationRules(db: DatabaseSync): CalculationRuleRecord[] {
  const rows = db
    .prepare('SELECT * FROM calculation_rules ORDER BY effective_from DESC, id DESC')
    .all() as unknown as RuleRow[];
  return rows.map(mapRule);
}

export function createCalculationRule(
  db: DatabaseSync,
  actor: SessionRecord,
  input: CreateCalculationRuleInput
): CalculationRuleRecord {
  if (actor.role !== 'admin') {
    throw new DomainError('Only an Administrator may add calculation rules.', 403);
  }
  if (input.effectiveTo && input.effectiveTo < input.effectiveFrom) {
    throw new DomainError('Expiry date cannot be earlier than effective start date.', 400);
  }

  // Reject overlapping effective periods for the same scope
  const existingSameScope = db
    .prepare(
      `SELECT id, rule_name, effective_from, effective_to, rule_version
       FROM calculation_rules
       WHERE deed_category = ? AND property_type = ? AND party_category = ?`
    )
    .all(input.deedCategory, input.propertyType, input.partyCategory) as Array<{
    id: number;
    rule_name: string;
    effective_from: string;
    effective_to: string | null;
    rule_version: number;
  }>;

  const newStart = input.effectiveFrom;
  const newEnd = input.effectiveTo || '9999-12-31';

  for (const row of existingSameScope) {
    const rowStart = row.effective_from;
    const rowEnd = row.effective_to || '9999-12-31';
    if (newStart <= rowEnd && rowStart <= newEnd) {
      throw new DomainError(
        `Effective period overlaps with existing rule "${row.rule_name}" (${row.effective_from} to ${row.effective_to || 'open'}).`,
        409
      );
    }
  }

  const maxVer = existingSameScope.reduce(
    (max, r) => Math.max(max, r.rule_version),
    0
  );
  const nextVer = maxVer + 1;
  const now = new Date().toISOString();

  let newId = 0;
  runInTransaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO calculation_rules
          (rule_name, rule_version, deed_category, property_type, party_category,
           effective_from, effective_to, rate_bps, stamp_duty_bps, tsd_bps,
           registration_fee_bps, registration_cap_paise, surcharge_bps, csi_bps, si_bps,
           base_rate_per_sqft_paise, rounding_mode, source_reference, verified_at,
           verified_by, is_sample, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.ruleName,
        nextVer,
        input.deedCategory,
        input.propertyType,
        input.partyCategory,
        input.effectiveFrom,
        input.effectiveTo ?? null,
        input.stampDutyBps,
        input.stampDutyBps,
        input.tsdBps,
        input.registrationFeeBps,
        input.registrationCapPaise ?? null,
        input.surchargeBps,
        input.csiBps,
        input.siBps,
        input.baseRatePerSqFtPaise,
        input.roundingMode,
        input.sourceReference,
        input.verifiedAt ?? null,
        input.verifiedAt ? actor.userId : null,
        input.isSample ? 1 : 0,
        now
      );
    newId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'CALCULATION_RULE_CREATED',
      entityType: 'calculation_rule',
      entityId: newId,
      details: {
        ruleName: input.ruleName,
        ruleVersion: nextVer,
        deedCategory: input.deedCategory,
        isSample: input.isSample,
      },
    });
  });

  const created = db
    .prepare('SELECT * FROM calculation_rules WHERE id = ?')
    .get(newId) as unknown as RuleRow;
  return mapRule(created);
}

export function findApplicableRule(
  db: DatabaseSync,
  deedCategory: string,
  propertyType: string,
  partyCategory: string,
  asOfDate = new Date().toISOString().slice(0, 10)
): CalculationRuleRecord | null {
  const rows = db
    .prepare(
      `SELECT * FROM calculation_rules
       WHERE effective_from <= ?
         AND (effective_to IS NULL OR effective_to >= ?)
         AND (deed_category = ? OR deed_category = 'ALL')
         AND (property_type = ? OR property_type = 'ALL')
         AND (party_category = ? OR party_category = 'ALL')
       ORDER BY
         CASE WHEN deed_category = ? THEN 0 ELSE 1 END,
         CASE WHEN property_type = ? THEN 0 ELSE 1 END,
         CASE WHEN party_category = ? THEN 0 ELSE 1 END,
         rule_version DESC, id DESC
       LIMIT 1`
    )
    .get(
      asOfDate,
      asOfDate,
      deedCategory,
      propertyType,
      partyCategory,
      deedCategory,
      propertyType,
      partyCategory
    ) as unknown as RuleRow | undefined;

  return rows ? mapRule(rows) : null;
}
