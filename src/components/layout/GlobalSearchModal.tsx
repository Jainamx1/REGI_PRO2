import { Building2, FileCheck2, Search, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { apiClient } from '../../lib/apiClient';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onOpenTransaction: (txId: number) => void;
  onOpenCustomer: () => void;
  onOpenProperty: () => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  onOpenTransaction,
  onOpenCustomer,
  onOpenProperty,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{
    transactions: Array<{
      id: number;
      referenceNo: string;
      deedCategory: string;
      internalStatus: string;
      govtStatus: string;
      crnNumber: string;
    }>;
    customers: Array<{
      id: number;
      fullName: string;
      mobile: string;
      district: string;
    }>;
    properties: Array<{
      id: number;
      propertyType: string;
      plotNo: string;
      khasraNo: string;
      address: string;
    }>;
  }>({ transactions: [], customers: [], properties: [] });

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ transactions: [], customers: [], properties: [] });
      return;
    }

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiClient.search.query(trimmed);
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [open, query]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Global Search (Ctrl+K)"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-secondary"
            aria-hidden="true"
          />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type name, 10-digit mobile, plot/khasra number, PD/... ref no, or CRN..."
            className="w-full rounded-lg border border-borderSoft bg-canvas py-2.5 pl-10 pr-4 text-sm text-ink focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand-600"
          />
        </div>

        {loading && (
          <p className="text-sm text-ink-secondary">Searching records...</p>
        )}

        {!loading && query.trim() !== '' && (
          <div className="max-h-96 space-y-4 overflow-y-auto">
            {results.transactions.length > 0 && (
              <div>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <FileCheck2 className="h-3.5 w-3.5" />
                  Transactions
                </h3>
                <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                  {results.transactions.map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => {
                        onOpenTransaction(tx.id);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50"
                    >
                      <div>
                        <p className="font-medium tabular-nums text-ink">
                          {tx.referenceNo}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {tx.deedCategory}
                          {tx.crnNumber ? ` · CRN: ${tx.crnNumber}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge domain="internal" status={tx.internalStatus} />
                        <StatusBadge domain="government" status={tx.govtStatus} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.customers.length > 0 && (
              <div>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <Users className="h-3.5 w-3.5" />
                  Customers
                </h3>
                <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                  {results.customers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onOpenCustomer();
                        onClose();
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-50"
                    >
                      <span className="font-medium text-ink">{c.fullName}</span>
                      <span className="text-xs tabular-nums text-ink-secondary">
                        {c.mobile} · {c.district}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.properties.length > 0 && (
              <div>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <Building2 className="h-3.5 w-3.5" />
                  Properties
                </h3>
                <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                  {results.properties.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onOpenProperty();
                        onClose();
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-50"
                    >
                      <span className="font-medium text-ink">
                        {p.propertyType} — {p.plotNo || p.khasraNo || p.address}
                      </span>
                      <span className="truncate text-xs text-ink-secondary">
                        {p.address}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.transactions.length === 0 &&
              results.customers.length === 0 &&
              results.properties.length === 0 && (
                <p className="py-6 text-center text-sm text-ink-secondary">
                  No matching transactions, customers, or properties found.
                </p>
              )}
          </div>
        )}
      </div>
    </Modal>
  );
}
