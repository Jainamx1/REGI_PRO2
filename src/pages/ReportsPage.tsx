import { BarChart3, Download, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEED_CATEGORIES } from '@shared/constants/app';
import { GOVT_STATUSES, INTERNAL_STATUSES } from '@shared/constants/status';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DatePicker } from '../components/ui/DatePicker';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../components/ui/Toast';
import { apiClient, type ReportResponse } from '../lib/apiClient';

export function ReportsPage() {
  const { showToast } = useToast();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [deedCategory, setDeedCategory] = useState('');
  const [internalStatus, setInternalStatus] = useState('');
  const [govtStatus, setGovtStatus] = useState('');
  const [partyQuery, setPartyQuery] = useState('');
  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadReport() {
    setLoading(true);
    try {
      const res = await apiClient.reports.get({
        fromDate,
        toDate,
        deedCategory,
        internalStatus,
        govtStatus,
        partyQuery,
      });
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load report', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport();
  }, []);

  const exportCsvUrl = `/api/reports/export/csv?${new URLSearchParams({
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
    ...(deedCategory ? { deedCategory } : {}),
    ...(internalStatus ? { internalStatus } : {}),
    ...(govtStatus ? { govtStatus } : {}),
    ...(partyQuery ? { partyQuery } : {}),
  }).toString()}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-ink">Reports</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Transaction register, calculated vs. officially paid totals (`Stamp`, `E-Stamp`, `E-Gras`, `E-Registration`), and formula-safe exports.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / PDF
          </Button>
          <a
            href={exportCsvUrl}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
          >
            <Download className="h-4 w-4" />
            Export Excel CSV
          </a>
        </div>
      </div>

      {/* Filters matching screenshot + Section 12 */}
      <Card className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <DatePicker
            label="From"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <DatePicker
            label="To"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <Select
            label="Deed Type"
            value={deedCategory}
            onChange={(e) => setDeedCategory(e.target.value)}
          >
            <option value="">All Deeds</option>
            {DEED_CATEGORIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <Select
            label="Internal Status"
            value={internalStatus}
            onChange={(e) => setInternalStatus(e.target.value)}
          >
            <option value="">All Internal</option>
            {INTERNAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select
            label="Govt Status"
            value={govtStatus}
            onChange={(e) => setGovtStatus(e.target.value)}
          >
            <option value="">All Govt</option>
            {GOVT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Input
            label="Party / Ref / CRN"
            value={partyQuery}
            onChange={(e) => setPartyQuery(e.target.value)}
            placeholder="Search..."
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFromDate('');
              setToDate('');
              setDeedCategory('');
              setInternalStatus('');
              setGovtStatus('');
              setPartyQuery('');
            }}
          >
            Reset
          </Button>
          <Button size="sm" onClick={() => void loadReport()}>
            Search Records
          </Button>
        </div>
      </Card>

      {/* Registered vs Closed vs Pending Summary (Section 12) */}
      {data && (
        <div className="grid gap-4 sm:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              Pending (Internal)
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
              {data.statusSummary.pendingInternal}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              Registered (Govt)
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-semantic-success">
              {data.statusSummary.registeredGovt}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              Closed (Internal)
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-brand-700">
              {data.statusSummary.closedInternal}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              Calculated vs. Paid Total
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-ink">
              Calc: {data.totals.calcTotalFormatted}
            </p>
            <p className="text-xs font-semibold tabular-nums text-semantic-success">
              Paid: {data.totals.paidTotalFormatted}
            </p>
          </Card>
        </div>
      )}

      {/* Report Table matching screenshot columns + bottom totals */}
      {loading ? (
        <Card>
          <p className="text-sm text-ink-secondary">Generating report...</p>
        </Card>
      ) : !data || data.rows.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No matching records"
          description="Adjust your date range or status filters to view matching transactions."
        />
      ) : (
        <div className="overflow-x-auto rounded-card border border-borderSoft bg-white shadow-sm">
          <table className="min-w-full divide-y divide-borderSoft text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase text-ink-secondary">
              <tr>
                <th className="px-3 py-3">S.No</th>
                <th className="px-3 py-3">Seller | Buyer</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Face Value</th>
                <th className="px-3 py-3 text-right">Paid Stamp</th>
                <th className="px-3 py-3 text-right">Paid E-Stamp</th>
                <th className="px-3 py-3 text-right">Paid E-Gras</th>
                <th className="px-3 py-3 text-right">Paid E-Reg.</th>
                <th className="px-3 py-3 text-right">Calc. Total</th>
                <th className="px-3 py-3 text-right">Paid Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderSoft">
              {data.rows.map((r) => (
                <tr key={r.id} className="h-12 hover:bg-slate-50">
                  <td className="px-3 py-2 tabular-nums text-ink-secondary">
                    {r.sNo}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-semibold text-ink">{r.sellerBuyerLabel}</p>
                    <p className="tabular-nums text-[11px] text-ink-secondary">
                      {r.referenceNo} {r.crnNumber && `· CRN ${r.crnNumber}`}
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone="neutral">{r.deedCategory}</Badge>
                  </td>
                  <td className="px-3 py-2 tabular-nums text-ink-secondary">
                    {r.date}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      <StatusBadge domain="internal" status={r.internalStatus} />
                      <StatusBadge domain="government" status={r.govtStatus} />
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.faceValueFormatted}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    ₹{(r.paidStampPaise / 100).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    ₹{(r.paidEStampPaise / 100).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    ₹{(r.paidEGrasPaise / 100).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    ₹{(r.paidERegPaise / 100).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {r.calcTotalFormatted}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-semantic-success">
                    {r.paidTotalFormatted}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-borderSoft bg-slate-50 font-semibold text-ink">
              <tr>
                <td colSpan={5} className="px-3 py-3">
                  Totals ({data.totals.count} record(s))
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {data.totals.faceValueFormatted}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {data.totals.paidStampFormatted}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {data.totals.paidEStampFormatted}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {data.totals.paidEGrasFormatted}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {data.totals.paidERegFormatted}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {data.totals.calcTotalFormatted}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-semantic-success">
                  {data.totals.paidTotalFormatted}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
