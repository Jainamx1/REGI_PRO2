import { GitMerge, Plus, Search, Shield, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { CustomerRecord, DuplicateWarning } from '@shared/schemas/domain';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Table, type TableColumn } from '../components/ui/Table';
import { useToast } from '../components/ui/Toast';
import { apiClient } from '../lib/apiClient';

interface CustomersPageProps {
  onOpenTransaction: (txId: number) => void;
}

const EMPTY_FORM = {
  fullName: '',
  guardianName: '',
  mobile: '',
  address: '',
  state: 'Rajasthan',
  district: 'Jaipur',
  pinCode: '',
  notes: '',
};

export function CustomersPage({ onOpenTransaction }: CustomersPageProps) {
  const { showToast } = useToast();
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [dupWarnings, setDupWarnings] = useState<DuplicateWarning[]>([]);

  // Side Drawer state for quick view + edit
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    customer: CustomerRecord;
    transactions: Array<{
      id: number;
      reference_no: string;
      deed_category: string;
      internal_status: string;
      govt_status: string;
      party_role: string;
      created_at: string;
    }>;
    identifiers: Array<{
      id: number;
      idType: string;
      maskedValue: string;
      collectionPurpose: string;
      createdAt: string;
    }>;
  } | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState(EMPTY_FORM);

  // Sensitive identifier & Merge modals
  const [idType, setIdType] = useState('Aadhaar');
  const [idRawValue, setIdRawValue] = useState('');
  const [idPurpose, setIdPurpose] = useState('');
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeOpen, setMergeOpen] = useState(false);

  async function loadList(q = search) {
    setLoading(true);
    try {
      const res = await apiClient.customers.list(q);
      setCustomers(res.customers);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load customers', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadList(search);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [search]);

  async function openDrawer(id: number) {
    setSelectedId(id);
    setEditMode(false);
    setRevealedValue(null);
    try {
      const res = await apiClient.customers.detail(id);
      setDetailData(res);
      setEditForm({
        fullName: res.customer.fullName,
        guardianName: res.customer.guardianName,
        mobile: res.customer.mobile,
        address: res.customer.address,
        state: res.customer.state,
        district: res.customer.district,
        pinCode: res.customer.pinCode,
        notes: res.customer.notes,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load customer', 'error');
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.customers.create(form);
      setDupWarnings(res.duplicateWarnings);
      if (res.duplicateWarnings.length > 0) {
        showToast(
          `Saved "${res.customer.fullName}" (possible duplicate found — please review).`,
          'info'
        );
      } else {
        showToast(`Customer "${res.customer.fullName}" saved.`, 'success');
        setAddOpen(false);
      }
      setForm(EMPTY_FORM);
      await loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save customer', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault();
    if (!detailData) return;
    setSaving(true);
    try {
      const res = await apiClient.customers.update(detailData.customer.id, {
        ...editForm,
        version: detailData.customer.version,
      });
      if (res.invalidatedTransactionIds.length > 0) {
        showToast(
          `Customer updated. ${res.invalidatedTransactionIds.length} approved transaction(s) marked for re-approval.`,
          'info'
        );
      } else {
        showToast('Customer updated.', 'success');
      }
      setEditMode(false);
      await Promise.all([loadList(), openDrawer(detailData.customer.id)]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  const columns: TableColumn<CustomerRecord>[] = [
    {
      key: 'fullName',
      header: 'Customer Name',
      render: (c) => (
        <div>
          <p className="font-semibold text-ink">{c.fullName}</p>
          <p className="text-xs text-ink-secondary">S/o / W/o {c.guardianName}</p>
        </div>
      ),
    },
    {
      key: 'mobile',
      header: 'Mobile',
      render: (c) => <span className="tabular-nums">{c.mobile}</span>,
    },
    {
      key: 'district',
      header: 'District',
      render: (c) => <span>{c.district}</span>,
    },
    {
      key: 'transactions',
      header: 'Transactions',
      render: (c) => (
        <Badge tone="neutral">{c.transactionCount ?? 0}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (c) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={(e) => {
            e.stopPropagation();
            void openDrawer(c.id);
          }}
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-ink">Customers</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Manage buyers, sellers, and witnesses across transactions (Aadhaar/PAN not collected by default).
          </p>
        </div>
        <Button
          onClick={() => {
            setDupWarnings([]);
            setAddOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Customer
        </Button>
      </div>

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-secondary"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, mobile number, or district..."
            className="w-full rounded-lg border border-borderSoft bg-canvas py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:bg-white focus:outline-none"
          />
        </div>
      </Card>

      {loading ? (
        <Card>
          <p className="text-sm text-ink-secondary">Loading customers...</p>
        </Card>
      ) : customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Add a buyer or seller to reuse their details in Sale Deed transactions."
          action={
            <Button onClick={() => setAddOpen(true)}>Add First Customer</Button>
          }
        />
      ) : (
        <Table
          columns={columns}
          rows={customers}
          rowKey={(c) => c.id}
          onRowClick={(c) => void openDrawer(c.id)}
        />
      )}

      {/* Add Customer Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Customer"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {dupWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-saffron-soft p-3 text-xs text-saffron-text">
              <p className="font-semibold">Possible Duplicate Notice:</p>
              {dupWarnings.map((w) => (
                <p key={w.id}>
                  • {w.fullName} ({w.mobile}) — {w.reason}
                </p>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Full Name"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              required
              placeholder="e.g. Ramesh Chandra Sharma"
            />
            <Input
              label="Father's / Spouse's Name"
              value={form.guardianName}
              onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
              required
              placeholder="e.g. Mahesh Lal Sharma"
            />
            <Input
              label="10-Digit Mobile Number"
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              required
              placeholder="9876543210"
            />
            <Input
              label="District"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              required
            />
          </div>
          <Input
            label="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            required
            placeholder="House/Plot, Locality, Tehsil"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="State"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              required
            />
            <Input
              label="PIN Code"
              value={form.pinCode}
              onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
              placeholder="302001"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Close
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Side Drawer Quick View & Edit */}
      <Drawer
        open={selectedId !== null}
        onClose={() => {
          setSelectedId(null);
          setDetailData(null);
        }}
        title={detailData?.customer.fullName ?? 'Customer Details'}
        subtitle={
          detailData
            ? `S/o / W/o ${detailData.customer.guardianName} · Version ${detailData.customer.version}`
            : ''
        }
      >
        {detailData && (
          <div className="space-y-6">
            {!editMode ? (
              <>
                <div className="space-y-3 rounded-lg border border-borderSoft bg-canvas p-4 text-sm">
                  <div>
                    <p className="text-xs font-medium text-ink-secondary">Mobile</p>
                    <p className="font-semibold tabular-nums text-ink">
                      {detailData.customer.mobile}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink-secondary">Address</p>
                    <p className="text-ink">
                      {detailData.customer.address}, {detailData.customer.district},{' '}
                      {detailData.customer.state}{' '}
                      {detailData.customer.pinCode && `- ${detailData.customer.pinCode}`}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink-secondary">Added On</p>
                    <p className="text-ink">
                      {formatDateDDMMYYYY(detailData.customer.createdAt)}
                    </p>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => setEditMode(true)}
                >
                  Edit Customer Details
                </Button>
              </>
            ) : (
              <form onSubmit={handleUpdate} className="space-y-3">
                <Input
                  label="Full Name"
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  required
                />
                <Input
                  label="Father's / Spouse's Name"
                  value={editForm.guardianName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, guardianName: e.target.value })
                  }
                  required
                />
                <Input
                  label="Mobile"
                  value={editForm.mobile}
                  onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                  required
                />
                <Input
                  label="Address"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="District"
                    value={editForm.district}
                    onChange={(e) =>
                      setEditForm({ ...editForm, district: e.target.value })
                    }
                    required
                  />
                  <Input
                    label="PIN Code"
                    value={editForm.pinCode}
                    onChange={(e) =>
                      setEditForm({ ...editForm, pinCode: e.target.value })
                    }
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => setEditMode(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="flex-1" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            )}

            <div className="space-y-2 border-t border-borderSoft pt-4">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Shield className="h-4 w-4 text-brand-600" />
                  Optional Sensitive IDs (Masked)
                </h3>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setMergeOpen(true)}
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  Merge Duplicate
                </Button>
              </div>
              {detailData.identifiers.map((ident) => (
                <div
                  key={ident.id}
                  className="flex items-center justify-between rounded-lg border border-borderSoft bg-canvas px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">
                      {ident.idType}: <span className="font-mono">{ident.maskedValue}</span>
                    </p>
                    <p className="text-ink-secondary">Purpose: {ident.collectionPurpose}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const reason = window.prompt('Admin reason to reveal full ID (logged):');
                      if (!reason) return;
                      try {
                        const res = await apiClient.customers.revealIdentifier(ident.id, reason);
                        setRevealedValue(`${res.idType}: ${res.rawValue}`);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Reveal failed', 'error');
                      }
                    }}
                  >
                    Reveal
                  </Button>
                </div>
              ))}
              {revealedValue && (
                <p className="rounded bg-saffron-soft px-3 py-1.5 font-mono text-xs font-semibold text-saffron-text">
                  Revealed (audited): {revealedValue}
                </p>
              )}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiClient.customers.addIdentifier(detailData.customer.id, {
                      idType,
                      rawValue: idRawValue,
                      collectionPurpose: idPurpose,
                    });
                    setIdRawValue('');
                    setIdPurpose('');
                    showToast('Encrypted & masked identifier saved.', 'success');
                    await openDrawer(detailData.customer.id);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Could not save ID', 'error');
                  }
                }}
                className="space-y-2 rounded-lg border border-borderSoft p-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    label="ID Type"
                    value={idType}
                    onChange={(e) => setIdType(e.target.value)}
                  >
                    <option value="Aadhaar">Aadhaar</option>
                    <option value="PAN">PAN</option>
                    <option value="Voter ID">Voter ID</option>
                    <option value="Passport">Passport</option>
                    <option value="Other">Other</option>
                  </Select>
                  <Input
                    label="Number (Encrypted)"
                    value={idRawValue}
                    onChange={(e) => setIdRawValue(e.target.value)}
                    required
                  />
                </div>
                <Input
                  label="Legal Purpose (Required)"
                  value={idPurpose}
                  onChange={(e) => setIdPurpose(e.target.value)}
                  required
                  placeholder="Why is this ID needed?"
                />
                <Button type="submit" size="sm" variant="secondary" className="w-full">
                  Store Encrypted Identifier
                </Button>
              </form>
            </div>

            <div className="space-y-2 border-t border-borderSoft pt-4">
              <h3 className="text-sm font-semibold text-ink">
                Associated Transactions ({detailData.transactions.length})
              </h3>
              {detailData.transactions.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  Not linked to any transaction yet.
                </p>
              ) : (
                <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                  {detailData.transactions.map((tx) => (
                    <button
                      key={`${tx.id}-${tx.party_role}`}
                      type="button"
                      onClick={() => {
                        setSelectedId(null);
                        onOpenTransaction(tx.id);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50"
                    >
                      <div>
                        <p className="text-sm font-semibold tabular-nums text-ink">
                          {tx.reference_no}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          Role: {tx.party_role}
                        </p>
                      </div>
                      <StatusBadge domain="internal" status={tx.internal_status} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Merge Duplicate Customer"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            Move all transactions and identifiers from{' '}
            <strong>{detailData?.customer.fullName}</strong> into the target
            customer below and archive this duplicate record:
          </p>
          <Select
            label="Target Customer to Keep"
            value={mergeTargetId}
            onChange={(e) => setMergeTargetId(e.target.value)}
          >
            <option value="">-- Select Target Customer --</option>
            {customers
              .filter((c) => c.id !== detailData?.customer.id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.mobile})
                </option>
              ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMergeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!mergeTargetId}
              onClick={async () => {
                if (!detailData || !mergeTargetId) return;
                try {
                  await apiClient.customers.merge(
                    detailData.customer.id,
                    Number(mergeTargetId)
                  );
                  showToast('Duplicate customer merged successfully.', 'success');
                  setMergeOpen(false);
                  setSelectedId(null);
                  await loadList();
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Merge failed', 'error');
                }
              }}
            >
              Confirm Merge
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
