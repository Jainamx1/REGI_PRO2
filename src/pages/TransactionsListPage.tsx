import { FileCheck2, MoreVertical, Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DEED_CATEGORIES } from '@shared/constants/app';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Table, type TableColumn } from '../components/ui/Table';
import { useToast } from '../components/ui/Toast';
import { apiClient, type TransactionListItem } from '../lib/apiClient';

interface TransactionsListPageProps {
  onNewTransaction: () => void;
  onViewDetail: (txId: number) => void;
  onEditWizard: (txId: number) => void;
}

const FILTER_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'Draft', label: 'Drafts', domain: 'internal' },
  { id: 'Ready for Review', label: 'Pending Review', domain: 'internal' },
  { id: 'Approved', label: 'Approved', domain: 'internal' },
  { id: 'Under Process', label: 'Under Process (Govt)', domain: 'govt' },
  { id: 'Registered', label: 'Registered (Govt)', domain: 'govt' },
] as const;

export function TransactionsListPage({
  onNewTransaction,
  onViewDetail,
  onEditWizard,
}: TransactionsListPageProps) {
  const { showToast } = useToast();
  const [rows, setRows] = useState<TransactionListItem[]>([]);
  const [search, setSearch] = useState('');
  const [deedFilter, setDeedFilter] = useState('');
  const [activeChip, setActiveChip] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'created_at' | 'reference_no' | 'consideration_paise'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<TransactionListItem | null>(null);
  const [archiveReason, setArchiveReason] = useState('');

  async function loadTransactions() {
    setLoading(true);
    try {
      const chip = FILTER_CHIPS.find((c) => c.id === activeChip);
      const res = await apiClient.transactions.list({
        q: search,
        deedCategory: deedFilter,
        internalStatus: chip && 'domain' in chip && chip.domain === 'internal' ? chip.id : '',
        govtStatus: chip && 'domain' in chip && chip.domain === 'govt' ? chip.id : '',
        sortBy,
        sortDir,
      });
      setRows(res.transactions);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load transactions', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTransactions();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [search, deedFilter, activeChip, sortBy, sortDir]);

  function handleSort(key: string) {
    const mapped =
      key === 'referenceNo'
        ? 'reference_no'
        : key === 'consideration'
        ? 'consideration_paise'
        : 'created_at';
    if (sortBy === mapped) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(mapped);
      setSortDir('desc');
    }
  }

  async function handleDuplicateAsDraft(tx: TransactionListItem) {
    if (
      !window.confirm(
        `Duplicate ${tx.referenceNo} as a brand-new Draft? (CRN, government status, approvals, and generated documents will NOT be copied.)`
      )
    ) {
      return;
    }
    try {
      const res = await apiClient.transactions.duplicate(tx.id);
      showToast(`Created duplicate draft ${res.transaction.referenceNo}.`, 'success');
      onEditWizard(res.transaction.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not duplicate', 'error');
    }
  }

  async function handleConfirmArchive(e: FormEvent) {
    e.preventDefault();
    if (!archiveTarget) return;
    try {
      await apiClient.transactions.archive(archiveTarget.id, archiveReason);
      showToast(`Archived ${archiveTarget.referenceNo}.`, 'success');
      setArchiveTarget(null);
      setArchiveReason('');
      await loadTransactions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Archive failed', 'error');
    }
  }

  const columns: TableColumn<TransactionListItem>[] = [
    {
      key: 'referenceNo',
      header: 'Reference No.',
      sortable: true,
      render: (tx) => (
        <div>
          <p className="font-semibold tabular-nums text-ink">{tx.referenceNo}</p>
          <p className="text-xs text-ink-secondary">{tx.deedCategory}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: 'Primary Party & Property',
      render: (tx) => (
        <div>
          <p className="font-medium text-ink">{tx.primaryPartyName}</p>
          <p className="text-xs text-ink-secondary">{tx.primaryPropertyType}</p>
        </div>
      ),
    },
    {
      key: 'consideration',
      header: 'Consideration',
      sortable: true,
      render: (tx) => (
        <span className="font-medium tabular-nums text-ink">
          {tx.considerationFormatted}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      sortable: true,
      render: (tx) => (
        <span className="tabular-nums text-ink-secondary">
          {formatDateDDMMYYYY(tx.createdAt)}
        </span>
      ),
    },
    {
      key: 'internalStatus',
      header: 'Internal Status',
      render: (tx) => (
        <StatusBadge
          domain="internal"
          status={tx.internalStatus}
          invalidated={!tx.approvalValid}
        />
      ),
    },
    {
      key: 'govtStatus',
      header: 'Government Status',
      render: (tx) => (
        <div className="space-y-0.5">
          <StatusBadge domain="government" status={tx.govtStatus} />
          {tx.crnNumber && (
            <p className="text-xs tabular-nums text-ink-secondary">
              CRN: {tx.crnNumber}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (tx) => (
        <div
          className="relative inline-flex items-center gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onViewDetail(tx.id)}
          >
            View
          </Button>
          <button
            type="button"
            aria-label="More actions"
            onClick={() =>
              setOpenMenuId((prev) => (prev === tx.id ? null : tx.id))
            }
            className="rounded-lg border border-borderSoft bg-white p-1.5 text-ink-secondary hover:bg-slate-50 hover:text-ink"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {openMenuId === tx.id && (
            <div className="absolute right-0 top-9 z-20 w-48 rounded-lg border border-borderSoft bg-white py-1 text-left shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onEditWizard(tx.id);
                }}
                className="block w-full px-3 py-2 text-sm text-ink hover:bg-slate-50"
              >
                Open in 9-Step Wizard
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  void handleDuplicateAsDraft(tx);
                }}
                className="block w-full px-3 py-2 text-sm text-ink hover:bg-slate-50"
              >
                Duplicate as New Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  setArchiveTarget(tx);
                }}
                className="block w-full px-3 py-2 text-sm text-semantic-danger hover:bg-red-50"
              >
                Archive Transaction
              </button>
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-ink">Transactions</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Manage all deed categories, drafts, approvals, duplicates, and CRN tracking.
          </p>
        </div>
        <Button onClick={onNewTransaction}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Transaction
        </Button>
      </div>

      <Card className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-8">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-secondary"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by PD ref no, party name, mobile, or CRN..."
              className="w-full rounded-lg border border-borderSoft bg-canvas py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-4">
            <Select
              label=""
              aria-label="Filter by deed type"
              value={deedFilter}
              onChange={(e) => setDeedFilter(e.target.value)}
            >
              <option value="">All Deed Categories</option>
              {DEED_CATEGORIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTER_CHIPS.map((chip) => {
            const active = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveChip(chip.id)}
                className={`rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${
                  active
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-borderSoft bg-canvas text-ink-secondary hover:bg-slate-100 hover:text-ink'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </Card>

      {loading ? (
        <Card>
          <p className="text-sm text-ink-secondary">Loading transactions...</p>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FileCheck2}
          title="No transactions match your filters"
          description="Create a new transaction across any deed category."
          action={<Button onClick={onNewTransaction}>Create Transaction</Button>}
        />
      ) : (
        <Table
          columns={columns}
          rows={rows}
          rowKey={(tx) => tx.id}
          sortKey={
            sortBy === 'reference_no'
              ? 'referenceNo'
              : sortBy === 'consideration_paise'
              ? 'consideration'
              : 'createdAt'
          }
          sortDir={sortDir}
          onSort={handleSort}
          onRowClick={(tx) => onViewDetail(tx.id)}
        />
      )}

      <Modal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title={`Archive ${archiveTarget?.referenceNo ?? ''}`}
      >
        <form onSubmit={handleConfirmArchive} className="space-y-4">
          <p className="text-sm text-ink-secondary">
            Archiving hides this transaction from active lists without permanently
            erasing history. Provide a reason:
          </p>
          <Input
            label="Reason for Archiving"
            value={archiveReason}
            onChange={(e) => setArchiveReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setArchiveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Archive Transaction
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
