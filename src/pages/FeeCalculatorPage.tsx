import { AlertTriangle, ArrowLeftRight, Calculator } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DEED_CATEGORIES, type DeedCategory } from '@shared/constants/app';
import {
  PARTY_CATEGORIES,
  PROPERTY_TYPES,
  type DemoPropertyType,
  type FeeCalculationResult,
  type PartyCategory,
} from '@shared/schemas/domain';
import { formatIndianRupeesFromPaise } from '@shared/utils/money';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/Toast';
import { apiClient } from '../lib/apiClient';

function parseRupeesToPaise(rupeesStr: string): number {
  const clean = rupeesStr.trim().replace(/,/g, '');
  if (!clean) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    throw new Error('Enter a valid rupee amount (up to 2 decimal places)');
  }
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

function parseAreaSqFtHundredths(areaStr: string): number {
  const clean = areaStr.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    throw new Error('Enter a valid positive area');
  }
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

export function FeeCalculatorPage() {
  const { showToast } = useToast();
  const [deedCategory, setDeedCategory] = useState<DeedCategory>('Sale Deed');
  const [propertyType, setPropertyType] = useState<DemoPropertyType>('Plot');
  const [areaSqFt, setAreaSqFt] = useState('1500');
  const [areaSqM, setAreaSqM] = useState('139.35');
  const [sampleRateRupees, setSampleRateRupees] = useState('4000');
  const [considerationRupees, setConsiderationRupees] = useState('2500000');
  const [partyCategory, setPartyCategory] = useState<PartyCategory>('Male');
  const [isHf, setIsHf] = useState(false);
  const [isLease, setIsLease] = useState(false);
  const [otherFeesRupees, setOtherFeesRupees] = useState('0');
  const [officialPortalRupees, setOfficialPortalRupees] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<FeeCalculationResult | null>(null);

  function convertSqFtToSqM() {
    const val = Number(areaSqFt);
    if (!Number.isFinite(val) || val < 0) return;
    setAreaSqM((val / 10.7639).toFixed(2));
  }

  function convertSqMToSqFt() {
    const val = Number(areaSqM);
    if (!Number.isFinite(val) || val < 0) return;
    setAreaSqFt((val * 10.7639).toFixed(2));
  }

  async function handleCalculate(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const portalPaise = officialPortalRupees.trim()
        ? parseRupeesToPaise(officialPortalRupees)
        : null;
      const res = await apiClient.calculator.calculate({
        deedCategory,
        propertyType,
        areaSqFtHundredths: parseAreaSqFtHundredths(areaSqFt),
        sampleRatePerSqFtPaise: parseRupeesToPaise(sampleRateRupees),
        declaredConsiderationPaise: parseRupeesToPaise(considerationRupees),
        partyCategory,
        isHf,
        isLease,
        otherFeesPaise: parseRupeesToPaise(otherFeesRupees),
        officialPortalFigurePaise: portalPaise,
      });
      setResult(res.calculation);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Calculation failed', 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-[24px] font-semibold text-ink">
          Valuation &amp; Fee Calculator
        </h1>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Full breakdown (`Stamp`, `TSD`, `RF`, `Surcharge`, `CSI`, `SI`) using
          Admin-verified rules when configured or clearly labelled sample rules.
        </p>
      </div>

      <div
        role="status"
        className="flex items-center gap-2.5 rounded-card border border-amber-300 bg-saffron-soft px-4 py-3 text-sm font-semibold text-saffron-text"
      >
        <AlertTriangle className="h-4 w-4 shrink-0 text-semantic-warning" />
        <span>
          {result ? `${result.sampleNotice} · ${result.estimateNotice}` : 'SAMPLE RATES - NOT VERIFIED · Estimate - verify on the official portal'}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <h2 className="text-[18px] font-semibold text-ink">
            Calculation Inputs
          </h2>
          <form onSubmit={handleCalculate} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Deed Category"
                value={deedCategory}
                onChange={(e) => setDeedCategory(e.target.value as DeedCategory)}
              >
                {DEED_CATEGORIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
              <Select
                label="Property Type"
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value as DemoPropertyType)}
              >
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>

            {/* Sq. Feet <-> Sq. Meter quick converter (from screenshot) */}
            <div className="rounded-lg border border-borderSoft bg-canvas p-3">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Sq. Feet"
                  value={areaSqFt}
                  onChange={(e) => setAreaSqFt(e.target.value)}
                  required
                />
                <Input
                  label="Sq. Meter"
                  value={areaSqM}
                  onChange={(e) => setAreaSqM(e.target.value)}
                />
              </div>
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={convertSqFtToSqM}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Sq. Ft &rarr; Sq. M
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={convertSqMToSqFt}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Sq. M &rarr; Sq. Ft
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="DLC / Sample Rate (₹/Sq. Ft.)"
                value={sampleRateRupees}
                onChange={(e) => setSampleRateRupees(e.target.value)}
                required
              />
              <Input
                label="Declared Consideration (₹)"
                value={considerationRupees}
                onChange={(e) => setConsiderationRupees(e.target.value)}
                required
              />
            </div>

            <Select
              label="Buyer / Concession Category"
              value={partyCategory}
              onChange={(e) => setPartyCategory(e.target.value as PartyCategory)}
            >
              {PARTY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <div className="flex items-center gap-6 py-1 text-sm text-ink">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isHf}
                  onChange={(e) => setIsHf(e.target.checked)}
                  className="h-4 w-4 rounded border-borderSoft text-brand-600"
                />
                <span>H/F</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isLease}
                  onChange={(e) => setIsLease(e.target.checked)}
                  className="h-4 w-4 rounded border-borderSoft text-brand-600"
                />
                <span>Lease</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Other Fees (₹)"
                value={otherFeesRupees}
                onChange={(e) => setOtherFeesRupees(e.target.value)}
              />
              <Input
                label="Official Portal Figure (₹)"
                value={officialPortalRupees}
                onChange={(e) => setOfficialPortalRupees(e.target.value)}
                placeholder="Optional compare"
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              <Calculator className="h-4 w-4" aria-hidden="true" />
              {loading ? 'Calculating...' : 'Calculate Fees'}
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borderSoft pb-3">
            <h2 className="text-[18px] font-semibold text-ink">
              Fee Breakdown Receipt
            </h2>
            <span className="rounded-full border border-amber-300 bg-saffron-soft px-2.5 py-0.5 text-xs font-semibold text-saffron-text">
              {result?.isSampleRate === false
                ? 'ADMIN-VERIFIED RULE'
                : 'SAMPLE RATES - NOT VERIFIED'}
            </span>
          </div>

          {!result ? (
            <p className="py-12 text-center text-sm text-ink-secondary">
              Choose deed type, category, and area on the left, then click{' '}
              <strong>Calculate Fees</strong>.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                {result.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-4 px-4 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{item.label}</p>
                      <p className="text-xs text-ink-secondary">{item.detail}</p>
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-ink">
                      {item.formattedAmount}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-brand-600/30 bg-brand-50 p-4">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-sm font-semibold text-brand-800">
                    Total Pay Amount (Estimated)
                  </span>
                  <span className="text-2xl font-bold tabular-nums text-brand-800">
                    {result.totalFormatted}
                  </span>
                </div>
                <p className="mt-2 text-[13px] font-medium text-ink">
                  In Words: {result.totalInEnglishWords}
                </p>
              </div>

              {result.officialPortalFigurePaise !== null && (
                <div
                  className={`rounded-lg border p-3.5 text-sm ${
                    result.portalDiscrepancyPaise === 0
                      ? 'border-emerald-200 bg-emerald-50 text-semantic-success'
                      : 'border-amber-300 bg-saffron-soft text-saffron-text'
                  }`}
                >
                  <p className="font-semibold">
                    Official Portal Figure:{' '}
                    {formatIndianRupeesFromPaise(result.officialPortalFigurePaise)}
                  </p>
                  <p className="text-xs">
                    {result.portalDiscrepancyPaise === 0
                      ? 'Matches calculated estimate exactly.'
                      : `Difference from estimate: ${formatIndianRupeesFromPaise(
                          result.portalDiscrepancyPaise ?? 0
                        )} (verify against official portal breakdown).`}
                  </p>
                </div>
              )}

              <div className="space-y-1 text-xs text-ink-secondary">
                <p>• {result.eStampNote}</p>
                <p className="font-semibold text-semantic-warning">
                  • {result.estimateNotice}
                </p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
