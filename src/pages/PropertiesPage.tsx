import { Building2, Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  AREA_UNITS,
  PROPERTY_TYPES,
  type AreaUnit,
  type DemoPropertyType,
  type PropertyRecord,
} from '@shared/schemas/domain';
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

interface PropertiesPageProps {
  onOpenTransaction: (txId: number) => void;
}

const EMPTY_PROP_FORM = {
  propertyType: 'Plot' as DemoPropertyType,
  address: '',
  district: 'Jaipur',
  tehsil: 'Jaipur',
  villageLocality: '',
  wardZone: '',
  khasraNo: '',
  plotNo: '',
  surveyNo: '',
  areaInput: '',
  areaUnit: 'Sq. Ft.' as AreaUnit,
  boundaryNorth: '',
  boundarySouth: '',
  boundaryEast: '',
  boundaryWest: '',
  description: '',
  dlcReference: '',
};

function computePreviewConversion(areaInput: string, areaUnit: AreaUnit): string {
  const num = Number(areaInput);
  if (!areaInput || Number.isNaN(num) || num <= 0) return '—';
  if (areaUnit === 'Sq. Ft.') {
    return `${(num / 10.7639).toFixed(2)} Sq. M. (factor 10.7639)`;
  }
  if (areaUnit === 'Sq. M.') {
    return `${(num * 10.7639).toFixed(2)} Sq. Ft. (factor 10.7639)`;
  }
  if (areaUnit === 'Sq. Yard') {
    return `${(num * 9).toFixed(2)} Sq. Ft. (factor 9)`;
  }
  return `Uses configurable ${areaUnit} factor from Settings`;
}

export function PropertiesPage({ onOpenTransaction }: PropertiesPageProps) {
  const { showToast } = useToast();
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_PROP_FORM);
  const [saving, setSaving] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    property: PropertyRecord;
    transactions: Array<{
      id: number;
      reference_no: string;
      deed_category: string;
      internal_status: string;
      govt_status: string;
      created_at: string;
    }>;
  } | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState(EMPTY_PROP_FORM);

  async function loadList(q = search) {
    setLoading(true);
    try {
      const res = await apiClient.properties.list(q);
      setProperties(res.properties);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load properties', 'error');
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
    try {
      const res = await apiClient.properties.detail(id);
      setDetailData(res);
      setEditForm({
        propertyType: res.property.propertyType,
        address: res.property.address,
        district: res.property.district,
        tehsil: res.property.tehsil,
        villageLocality: res.property.villageLocality,
        wardZone: res.property.wardZone,
        khasraNo: res.property.khasraNo,
        plotNo: res.property.plotNo,
        surveyNo: res.property.surveyNo,
        areaInput: res.property.areaInput,
        areaUnit: res.property.areaUnit,
        boundaryNorth: res.property.boundaryNorth,
        boundarySouth: res.property.boundarySouth,
        boundaryEast: res.property.boundaryEast,
        boundaryWest: res.property.boundaryWest,
        description: res.property.description,
        dlcReference: res.property.dlcReference,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load property', 'error');
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.properties.create(form);
      showToast(`${res.property.propertyType} saved.`, 'success');
      setForm(EMPTY_PROP_FORM);
      setAddOpen(false);
      await loadList();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save property', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault();
    if (!detailData) return;
    setSaving(true);
    try {
      const res = await apiClient.properties.update(detailData.property.id, {
        ...editForm,
        version: detailData.property.version,
      });
      if (res.invalidatedTransactionIds.length > 0) {
        showToast(
          `Property updated. ${res.invalidatedTransactionIds.length} approved transaction(s) marked for re-approval.`,
          'info'
        );
      } else {
        showToast('Property updated.', 'success');
      }
      setEditMode(false);
      await Promise.all([loadList(), openDrawer(detailData.property.id)]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  const columns: TableColumn<PropertyRecord>[] = [
    {
      key: 'propertyType',
      header: 'Property',
      render: (p) => (
        <div>
          <p className="font-semibold text-ink">
            {p.propertyType} · {p.plotNo ? `Plot ${p.plotNo}` : p.khasraNo ? `Khasra ${p.khasraNo}` : 'Record'}
          </p>
          <p className="truncate text-xs text-ink-secondary">{p.address}</p>
        </div>
      ),
    },
    {
      key: 'district',
      header: 'Tehsil / District',
      render: (p) => (
        <span>
          {[p.tehsil, p.district].filter(Boolean).join(', ')}
        </span>
      ),
    },
    {
      key: 'area',
      header: 'Area (Explicit)',
      render: (p) => (
        <div className="tabular-nums">
          <p className="font-medium text-ink">
            {p.areaInput} {p.areaUnit}
          </p>
          <p className="text-xs text-ink-secondary">{p.areaSqFtFormatted}</p>
        </div>
      ),
    },
    {
      key: 'transactions',
      header: 'Txns',
      render: (p) => <Badge tone="neutral">{p.transactionCount ?? 0}</Badge>,
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (p) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={(e) => {
            e.stopPropagation();
            void openDrawer(p.id);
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
          <h1 className="text-[24px] font-semibold text-ink">Properties</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Plot, House, Flat, Agricultural, and Commercial records with explicit unit conversion (`Sq. Ft.`, `Sq. M.`, `Sq. Yard`, `Bigha`, `Biswa`).
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Property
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
            placeholder="Search by plot no, khasra no, locality, or address..."
            className="w-full rounded-lg border border-borderSoft bg-canvas py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:bg-white focus:outline-none"
          />
        </div>
      </Card>

      {loading ? (
        <Card>
          <p className="text-sm text-ink-secondary">Loading properties...</p>
        </Card>
      ) : properties.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No properties recorded"
          description="Add a Plot or House record to attach it to a Sale Deed transaction."
          action={<Button onClick={() => setAddOpen(true)}>Add First Property</Button>}
        />
      ) : (
        <Table
          columns={columns}
          rows={properties}
          rowKey={(p) => p.id}
          onRowClick={(p) => void openDrawer(p.id)}
        />
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Property"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label="Property Type"
              value={form.propertyType}
              onChange={(e) =>
                setForm({ ...form, propertyType: e.target.value as DemoPropertyType })
              }
              required
            >
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            <Input
              label="Plot Number"
              value={form.plotNo}
              onChange={(e) => setForm({ ...form, plotNo: e.target.value })}
              placeholder="e.g. 18"
            />
            <Input
              label="Khasra Number"
              value={form.khasraNo}
              onChange={(e) => setForm({ ...form, khasraNo: e.target.value })}
              placeholder="e.g. 142"
            />
          </div>

          <Input
            label="Property Address / Colony"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            required
            placeholder="e.g. Plot 18, Sector 3, Vidyadhar Nagar"
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Locality / Village"
              value={form.villageLocality}
              onChange={(e) => setForm({ ...form, villageLocality: e.target.value })}
            />
            <Input
              label="Tehsil"
              value={form.tehsil}
              onChange={(e) => setForm({ ...form, tehsil: e.target.value })}
            />
            <Input
              label="District"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              required
            />
          </div>

          <div className="grid gap-4 rounded-lg border border-borderSoft bg-canvas p-3.5 sm:grid-cols-3">
            <Input
              label="Area Value"
              value={form.areaInput}
              onChange={(e) => setForm({ ...form, areaInput: e.target.value })}
              required
              placeholder="e.g. 1500"
            />
            <Select
              label="Area Unit"
              value={form.areaUnit}
              onChange={(e) =>
                setForm({ ...form, areaUnit: e.target.value as AreaUnit })
              }
              required
            >
              {AREA_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
            <div className="flex flex-col justify-center text-xs text-ink-secondary">
              <span className="font-medium text-ink">Explicit Conversion:</span>
              <span className="mt-1 tabular-nums">
                {computePreviewConversion(form.areaInput, form.areaUnit)}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="North Boundary"
              value={form.boundaryNorth}
              onChange={(e) => setForm({ ...form, boundaryNorth: e.target.value })}
              placeholder="Road 30 ft"
            />
            <Input
              label="South Boundary"
              value={form.boundarySouth}
              onChange={(e) => setForm({ ...form, boundarySouth: e.target.value })}
              placeholder="Plot 19"
            />
            <Input
              label="East Boundary"
              value={form.boundaryEast}
              onChange={(e) => setForm({ ...form, boundaryEast: e.target.value })}
              placeholder="Plot 17"
            />
            <Input
              label="West Boundary"
              value={form.boundaryWest}
              onChange={(e) => setForm({ ...form, boundaryWest: e.target.value })}
              placeholder="Park"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Property'}
            </Button>
          </div>
        </form>
      </Modal>

      <Drawer
        open={selectedId !== null}
        onClose={() => {
          setSelectedId(null);
          setDetailData(null);
        }}
        title={
          detailData
            ? `${detailData.property.propertyType} — ${
                detailData.property.plotNo || detailData.property.khasraNo || 'Detail'
              }`
            : 'Property Details'
        }
        subtitle={
          detailData ? `Version ${detailData.property.version}` : ''
        }
      >
        {detailData && (
          <div className="space-y-6">
            {!editMode ? (
              <>
                <div className="space-y-3 rounded-lg border border-borderSoft bg-canvas p-4 text-sm">
                  <div>
                    <p className="text-xs font-medium text-ink-secondary">Address</p>
                    <p className="text-ink">
                      {detailData.property.address}, {detailData.property.district}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink-secondary">
                      Stored Area &amp; Conversion Factor
                    </p>
                    <p className="font-semibold tabular-nums text-ink">
                      {detailData.property.areaInput} {detailData.property.areaUnit}
                    </p>
                    <p className="text-xs tabular-nums text-ink-secondary">
                      {detailData.property.areaSqFtFormatted} ·{' '}
                      {detailData.property.areaSqMFormatted} (factor:{' '}
                      {detailData.property.conversionFactorUsed})
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink-secondary">Boundaries</p>
                    <p className="text-xs text-ink">
                      N: {detailData.property.boundaryNorth || '—'} · S:{' '}
                      {detailData.property.boundarySouth || '—'} · E:{' '}
                      {detailData.property.boundaryEast || '—'} · W:{' '}
                      {detailData.property.boundaryWest || '—'}
                    </p>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => setEditMode(true)}
                >
                  Edit Property Details
                </Button>
              </>
            ) : (
              <form onSubmit={handleUpdate} className="space-y-3">
                <Input
                  label="Address"
                  value={editForm.address}
                  onChange={(e) =>
                    setEditForm({ ...editForm, address: e.target.value })
                  }
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Plot No."
                    value={editForm.plotNo}
                    onChange={(e) =>
                      setEditForm({ ...editForm, plotNo: e.target.value })
                    }
                  />
                  <Input
                    label="Khasra No."
                    value={editForm.khasraNo}
                    onChange={(e) =>
                      setEditForm({ ...editForm, khasraNo: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Area"
                    value={editForm.areaInput}
                    onChange={(e) =>
                      setEditForm({ ...editForm, areaInput: e.target.value })
                    }
                    required
                  />
                  <Select
                    label="Unit"
                    value={editForm.areaUnit}
                    onChange={(e) =>
                      setEditForm({ ...editForm, areaUnit: e.target.value as AreaUnit })
                    }
                  >
                    {AREA_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </Select>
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
              <h3 className="text-sm font-semibold text-ink">
                Associated Transactions ({detailData.transactions.length})
              </h3>
              {detailData.transactions.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No transactions linked yet.
                </p>
              ) : (
                <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                  {detailData.transactions.map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(null);
                        onOpenTransaction(tx.id);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50"
                    >
                      <span className="text-sm font-semibold tabular-nums text-ink">
                        {tx.reference_no}
                      </span>
                      <StatusBadge domain="internal" status={tx.internal_status} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
