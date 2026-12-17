import type { DatabaseSync } from 'node:sqlite';
import { SAMPLE_RATES_NOTICE } from '../../shared/constants/app';
import type {
  FeeBreakdownItem,
  FeeCalculateInput,
  FeeCalculationResult,
  PartyCategory,
} from '../../shared/schemas/domain';
import {
  formatIndianRupeesFromPaise,
  paiseToEnglishWords,
} from '../../shared/utils/money';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import { DomainError } from './customerService';
import { findApplicableRule, type CalculationRuleRecord } from './rulesEngineService';

const DEFAULT_SAMPLE_REG_CAP_PAISE = 40_000_000;

function roundPaise(
  rawPaise: bigint,
  mode: 'nearest_rupee' | 'exact_paise'
): number {
  if (mode === 'exact_paise') return Number(rawPaise);
  const rupees = (rawPaise + 50n) / 100n;
  return Number(rupees * 100n);
}

function applyBps(
  amountPaise: number,
  bps: number,
  mode: 'nearest_rupee' | 'exact_paise'
): number {
  const raw = (BigInt(amountPaise) * BigInt(bps)) / 10_000n;
  return roundPaise(raw, mode);
}

function getDefaultSampleStampDutyBps(
  category: PartyCategory,
  deedCategory: string
): number {
  if (deedCategory === 'Mortgage' || deedCategory === 'Power of Attorney' || deedCategory === 'Will') {
    return 100; // Sample 1.00%
  }
  switch (category) {
    case 'Female':
    case 'Female SC/ST':
    case 'Joint':
    case 'SC':
    case 'ST':
    case 'Senior Citizen':
    case 'EWS':
    case 'LIG':
    case 'Rebate':
      return 500; // Sample 5.00%
    case 'Male':
    default:
      return 600; // Sample 6.00%
  }
}

export function calculateFeesWithRule(
  input: FeeCalculateInput,
  matchedRule: CalculationRuleRecord | null = null
): FeeCalculationResult {
  const roundingMode = matchedRule?.roundingMode ?? 'nearest_rupee';
  const isSampleRate = matchedRule
    ? matchedRule.isSample || !matchedRule.verifiedAt
    : true;

  const baseRaw =
    (BigInt(input.areaSqFtHundredths) * BigInt(input.sampleRatePerSqFtPaise)) /
    100n;
  const baseValuePaise = roundPaise(baseRaw, roundingMode);

  const calculatedValuationPaise = Math.max(
    baseValuePaise,
    input.declaredConsiderationPaise
  );

  const stampDutyBps = matchedRule
    ? matchedRule.stampDutyBps
    : getDefaultSampleStampDutyBps(input.partyCategory, input.deedCategory);
  const stampDutyPaise = applyBps(
    calculatedValuationPaise,
    stampDutyBps,
    roundingMode
  );

  const tsdBps = matchedRule?.tsdBps ?? 0;
  const tsdPaise = applyBps(calculatedValuationPaise, tsdBps, roundingMode);

  const registrationFeeBps = matchedRule?.registrationFeeBps ?? 100;
  const regCap =
    matchedRule !== null
      ? matchedRule.registrationCapPaise
      : DEFAULT_SAMPLE_REG_CAP_PAISE;
  const rawReg = applyBps(
    calculatedValuationPaise,
    registrationFeeBps,
    roundingMode
  );
  const registrationFeePaise =
    regCap !== null ? Math.min(rawReg, regCap) : rawReg;

  const surchargeBps = matchedRule?.surchargeBps ?? 1000;
  const surchargePaise = applyBps(stampDutyPaise, surchargeBps, roundingMode);

  const csiBps = matchedRule?.csiBps ?? 0;
  const csiPaise = applyBps(stampDutyPaise, csiBps, roundingMode);

  const siBps = matchedRule?.siBps ?? 0;
  const siPaise = applyBps(stampDutyPaise, siBps, roundingMode);

  const totalPayablePaise =
    stampDutyPaise +
    tsdPaise +
    registrationFeePaise +
    surchargePaise +
    csiPaise +
    siPaise +
    input.otherFeesPaise;

  const officialPortalFigurePaise = input.officialPortalFigurePaise ?? null;
  const portalDiscrepancyPaise =
    officialPortalFigurePaise !== null
      ? officialPortalFigurePaise - totalPayablePaise
      : null;

  const rateTag = isSampleRate ? 'SAMPLE RATE' : 'Verified Rule';

  const items: FeeBreakdownItem[] = [
    {
      label: 'Base Property Value (Area × Rate)',
      detail: `${(input.areaSqFtHundredths / 100).toFixed(2)} Sq. Ft. × ${formatIndianRupeesFromPaise(input.sampleRatePerSqFtPaise)}/Sq. Ft.`,
      amountPaise: baseValuePaise,
      formattedAmount: formatIndianRupeesFromPaise(baseValuePaise),
    },
    {
      label: 'Calculated Valuation',
      detail: `Consideration: ${formatIndianRupeesFromPaise(input.declaredConsiderationPaise)}`,
      amountPaise: calculatedValuationPaise,
      formattedAmount: formatIndianRupeesFromPaise(calculatedValuationPaise),
    },
    {
      label: `Stamp (${(stampDutyBps / 100).toFixed(2)}% — ${input.partyCategory})`,
      detail: `${input.deedCategory} · ${rateTag}`,
      amountPaise: stampDutyPaise,
      formattedAmount: formatIndianRupeesFromPaise(stampDutyPaise),
    },
    {
      label: `TSD (${(tsdBps / 100).toFixed(2)}%)`,
      detail: rateTag,
      amountPaise: tsdPaise,
      formattedAmount: formatIndianRupeesFromPaise(tsdPaise),
    },
    {
      label: `RF — Registration Fee (${(registrationFeeBps / 100).toFixed(2)}%)`,
      detail:
        regCap !== null
          ? `Cap: ${formatIndianRupeesFromPaise(regCap)}`
          : 'No cap',
      amountPaise: registrationFeePaise,
      formattedAmount: formatIndianRupeesFromPaise(registrationFeePaise),
    },
    {
      label: `Surcharge (${(surchargeBps / 100).toFixed(2)}% of Stamp)`,
      detail: `Shown separately · ${rateTag}`,
      amountPaise: surchargePaise,
      formattedAmount: formatIndianRupeesFromPaise(surchargePaise),
    },
    {
      label: `CSI (${(csiBps / 100).toFixed(2)}% of Stamp)`,
      detail: rateTag,
      amountPaise: csiPaise,
      formattedAmount: formatIndianRupeesFromPaise(csiPaise),
    },
    {
      label: `SI (${(siBps / 100).toFixed(2)}% of Stamp)`,
      detail: rateTag,
      amountPaise: siPaise,
      formattedAmount: formatIndianRupeesFromPaise(siPaise),
    },
  ];

  if (input.otherFeesPaise > 0) {
    items.push({
      label: 'Other Fees',
      detail: 'Manual entry',
      amountPaise: input.otherFeesPaise,
      formattedAmount: formatIndianRupeesFromPaise(input.otherFeesPaise),
    });
  }

  return {
    ruleId: matchedRule?.id ?? null,
    isSampleRate,
    sampleNotice: isSampleRate
      ? SAMPLE_RATES_NOTICE
      : `Verified Rule (${matchedRule?.sourceReference ?? ''})`,
    estimateNotice: 'Estimate - verify on the official portal',
    eStampNote: 'E-stamp is treated as a payment method, not an extra charge.',
    ruleName: matchedRule?.ruleName ?? `Sample ${input.deedCategory} Rules`,
    ruleVersion: matchedRule?.ruleVersion ?? 1,
    partyCategory: input.partyCategory,
    deedCategory: input.deedCategory,
    isHf: input.isHf,
    isLease: input.isLease,
    baseValuePaise,
    declaredConsiderationPaise: input.declaredConsiderationPaise,
    calculatedValuationPaise,
    stampDutyBps,
    stampDutyPaise,
    tsdPaise,
    registrationFeeBps,
    registrationCapPaise: regCap,
    registrationFeePaise,
    surchargeBps,
    surchargePaise,
    csiPaise,
    siPaise,
    otherFeesPaise: input.otherFeesPaise,
    totalPayablePaise,
    totalFormatted: formatIndianRupeesFromPaise(totalPayablePaise),
    totalInEnglishWords: paiseToEnglishWords(totalPayablePaise),
    officialPortalFigurePaise,
    portalDiscrepancyPaise,
    items,
    createdAt: new Date().toISOString(),
  };
}

export function saveTransactionCalculation(
  db: DatabaseSync,
  actor: SessionRecord,
  input: FeeCalculateInput
): FeeCalculationResult {
  const matchedRule = input.ruleId
    ? (db
        .prepare('SELECT * FROM calculation_rules WHERE id = ?')
        .get(input.ruleId) as unknown as never)
    : findApplicableRule(db, input.deedCategory, input.propertyType, input.partyCategory);

  const result = calculateFeesWithRule(
    input,
    matchedRule && 'id' in matchedRule ? (matchedRule as unknown as CalculationRuleRecord) : null
  );

  if (!input.transactionId) {
    return result;
  }

  const tx = db
    .prepare('SELECT id FROM transactions WHERE id = ? AND archived_at IS NULL')
    .get(input.transactionId);
  if (!tx) {
    throw new DomainError('Transaction not found', 404);
  }

  const res = db
    .prepare(
      `INSERT INTO fee_calculations
        (transaction_id, rule_id, rule_version, is_sample_rate, base_value_paise, applicable_rate_paise,
         calculated_valuation_paise, stamp_duty_paise, tsd_paise, registration_fee_paise,
         surcharge_paise, csi_paise, si_paise, other_fees_paise, total_payable_paise,
         official_portal_figure_paise, is_hf, is_lease, breakdown_json,
         manual_adjustment_reason, calculated_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.transactionId,
      result.ruleId ?? null,
      result.ruleVersion,
      result.isSampleRate ? 1 : 0,
      result.baseValuePaise,
      input.sampleRatePerSqFtPaise,
      result.calculatedValuationPaise,
      result.stampDutyPaise,
      result.tsdPaise,
      result.registrationFeePaise,
      result.surchargePaise,
      result.csiPaise,
      result.siPaise,
      result.otherFeesPaise,
      result.totalPayablePaise,
      result.officialPortalFigurePaise,
      input.isHf ? 1 : 0,
      input.isLease ? 1 : 0,
      JSON.stringify(result),
      input.manualAdjustmentReason ?? null,
      actor.userId,
      result.createdAt
    );

  db.prepare('UPDATE transactions SET updated_at = ? WHERE id = ?').run(
    result.createdAt,
    input.transactionId
  );

  logAuditEvent(db, {
    userId: actor.userId,
    username: actor.username,
    action: 'FEE_CALCULATED',
    entityType: 'transaction',
    entityId: input.transactionId,
    details: {
      totalPayablePaise: result.totalPayablePaise,
      isSampleRate: result.isSampleRate,
      officialPortalFigurePaise: result.officialPortalFigurePaise,
    },
  });

  return {
    ...result,
    id: Number(res.lastInsertRowid),
  };
}
