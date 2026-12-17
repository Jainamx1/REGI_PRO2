import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calculator,
  FilePlus2,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NavSectionId } from '@shared/constants/app';
import type { PublicUser } from '@shared/schemas/auth';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { StatusBadge } from '../components/ui/StatusBadge';
import { apiClient, type DashboardResponse } from '../lib/apiClient';

interface DashboardPageProps {
  user: PublicUser;
  onNewTransaction: () => void;
  onNavigate: (section: NavSectionId) => void;
  onOpenTransaction: (txId: number) => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage({
  user,
  onNewTransaction,
  onNavigate,
  onOpenTransaction,
}: DashboardPageProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.dashboard
      .getSummary()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load dashboard');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-ink">
            {getGreeting()}, {user.fullName}
          </h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Today is {formatDateDDMMYYYY(new Date())} · Office workload overview
          </p>
        </div>
        <Button onClick={onNewTransaction}>
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          New Sale Deed
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-red-200 bg-red-50 px-4 py-3 text-sm text-semantic-danger"
        >
          {error}
        </div>
      )}

      {/* Four Large Stat Cards (Real DB counts) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-[13px] font-medium text-ink-secondary">Drafts</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-ink">
            {data ? data.stats.drafts : '—'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            In-progress office drafts
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-[13px] font-medium text-ink-secondary">
            Pending Review
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-semantic-info">
            {data ? data.stats.pendingReview : '—'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Awaiting review or re-approval
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-[13px] font-medium text-ink-secondary">
            Under Process (Govt)
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-brand-600">
            {data ? data.stats.underProcess : '—'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Submitted externally with CRN
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-[13px] font-medium text-ink-secondary">
            Registered (Govt)
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-semantic-success">
            {data ? data.stats.registered : '—'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Docs: {data ? data.stats.generatedDocuments : '—'} · Imported:{' '}
            {data ? data.stats.importedRecords : '—'}
          </p>
        </Card>
      </section>

      {/* Large Quick Action Tiles */}
      <section>
        <h2 className="mb-3 text-[18px] font-semibold text-ink">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={onNewTransaction}
            className="flex items-center gap-3 rounded-card border border-borderSoft bg-white p-4 text-left shadow-sm transition-colors hover:border-brand-600 hover:bg-brand-50/40"
          >
            <div className="rounded-lg bg-brand-50 p-2.5 text-brand-600">
              <FilePlus2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">New Transaction</p>
              <p className="text-xs text-ink-secondary">Start a Sale Deed</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="flex items-center gap-3 rounded-card border border-borderSoft bg-white p-4 text-left shadow-sm transition-colors hover:border-brand-600 hover:bg-brand-50/40"
          >
            <div className="rounded-lg bg-brand-50 p-2.5 text-brand-600">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">Add Customer</p>
              <p className="text-xs text-ink-secondary">Buyer, Seller, Witness</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('properties')}
            className="flex items-center gap-3 rounded-card border border-borderSoft bg-white p-4 text-left shadow-sm transition-colors hover:border-brand-600 hover:bg-brand-50/40"
          >
            <div className="rounded-lg bg-brand-50 p-2.5 text-brand-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">Add Property</p>
              <p className="text-xs text-ink-secondary">Plot or House record</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('calculator')}
            className="flex items-center gap-3 rounded-card border border-borderSoft bg-white p-4 text-left shadow-sm transition-colors hover:border-brand-600 hover:bg-brand-50/40"
          >
            <div className="rounded-lg bg-brand-50 p-2.5 text-brand-600">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">Fee Calculator</p>
              <p className="text-xs text-ink-secondary">Sample rate estimate</p>
            </div>
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Needs Your Attention */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-semibold text-ink">
              Needs your attention
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {data?.latestBackup
                ? `Last backup: ${formatDateDDMMYYYY(data.latestBackup.createdAt)}`
                : 'No backup yet — take backup'}
            </button>
          </div>

          {!data || data.attentionItems.length === 0 ? (
            <EmptyState
              icon={AlertCircle}
              title="Nothing urgent right now"
              description="Transactions ready for review, invalidated approvals, or portal objections will appear here."
            />
          ) : (
            <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
              {data.attentionItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenTransaction(item.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="font-semibold tabular-nums text-ink">
                      {item.referenceNo} · {item.primaryParty || 'No party'}
                    </p>
                    <p className="truncate text-xs text-semantic-warning">
                      {item.attentionReason}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-ink-secondary" />
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* Recent Transactions */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-semibold text-ink">
              Recent Transactions
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-sm font-medium text-brand-600 hover:underline"
            >
              View all
            </button>
          </div>

          {!data || data.recentTransactions.length === 0 ? (
            <EmptyState
              icon={FilePlus2}
              title="No transactions yet"
              description="Create your first Sale Deed draft to walk through the complete office workflow."
              action={
                <Button size="sm" onClick={onNewTransaction}>
                  Create Sale Deed Draft
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
              {data.recentTransactions.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onOpenTransaction(tx.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="font-semibold tabular-nums text-ink">
                      {tx.referenceNo}
                    </p>
                    <p className="truncate text-xs text-ink-secondary">
                      {tx.primaryParty || 'Draft'} · {tx.considerationFormatted}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <StatusBadge domain="internal" status={tx.internalStatus} />
                    <StatusBadge domain="government" status={tx.govtStatus} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
