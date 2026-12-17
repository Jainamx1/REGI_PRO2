import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  Plus,
  Printer,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DEED_CATEGORIES, PAPER_SIZES, type DeedCategory, type PaperSize } from '@shared/constants/app';
import { GOVT_STATUSES, type GovtStatus } from '@shared/constants/status';
import {
  AREA_UNITS,
  PARTY_CATEGORIES,
  PARTY_ROLES,
  PROPERTY_TYPES,
  type AreaUnit,
  type CustomerRecord,
  type DemoPropertyType,
  type PartyCategory,
  type PartyRole,
  type PropertyRecord,
} from '@shared/schemas/domain';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DatePicker } from '../components/ui/DatePicker';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Stepper } from '../components/ui/Stepper';
import { useToast } from '../components/ui/Toast';
import { apiClient, type TransactionDetailResponse } from '../lib/apiClient';

interface TransactionWizardPageProps {
  transactionId: number | null;
  onExit: () => void;
  onSavedTransaction: (txId: number) => void;
  onViewDetail: (txId: number) => void;
}

const WIZARD_STEPS = [
  { id: 1, label: 'Document Type' },
  { id: 2, label: 'Parties' },
  { id: 3, label: 'Property' },
  { id: 4, label: 'Details' },
  { id: 5, label: 'Fees' },
  { id: 6, label: 'Review' },
  { id: 7, label: 'Documents' },
  { id: 8, label: 'Approval' },
  { id: 9, label: 'Submission' },
] as const;

function parseRupeesToPaise(val: string): number {
  const clean = val.trim().replace(/,/g, '');
  if (!clean) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    throw new Error('Enter a valid amount in Rupees');
  }
  const [w, f = ''] = clean.split('.');
  return Number(w) * 100 + Number((f + '00').slice(0, 2));
}

export function TransactionWizardPage({
  transactionId,
  onExit,
  onSavedTransaction,
  onViewDetail,
}: TransactionWizardPageProps) {
  const { showToast } = useToast();
  const [step, setStep] = useState(1);
  const [txId, setTxId] = useState<number | null>(transactionId);
  const [detail, setDetail] = useState<TransactionDetailResponse | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Master lists
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);

  // Draft form state
  const [deedCategory, setDeedCategory] = useState<DeedCategory>('Sale Deed');
  const [selectedParties, setSelectedParties] = useState<
    Array<{ customerId: number; partyRole: PartyRole; ownershipShare: string }>
  >([]);
  const [selectedPropertyIds, setSelectedPropertyIds] = useState<number[]>([]);
  const [considerationRupees, setConsiderationRupees] = useState('2500000');
  const [notes, setNotes] = useState('');

  // Step 2 & 3 picker & quick-add state
  const [pickCustomerId, setPickCustomerId] = useState<string>('');
  const [pickRole, setPickRole] = useState<PartyRole>('Buyer');
  const [pickShare, setPickShare] = useState('100%');
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCust, setQuickCust] = useState({
    fullName: '',
    guardianName: '',
    mobile: '',
    address: '',
    state: 'Rajasthan',
    district: 'Jaipur',
    pinCode: '',
    notes: '',
  });

  const [pickPropertyId, setPickPropertyId] = useState<string>('');
  const [quickPropOpen, setQuickPropOpen] = useState(false);
  const [quickProp, setQuickProp] = useState({
    propertyType: 'Plot' as DemoPropertyType,
    address: '',
    district: 'Jaipur',
    tehsil: 'Jaipur',
    villageLocality: '',
    wardZone: '',
    khasraNo: '',
    plotNo: '',
    surveyNo: '',
    areaInput: '1500',
    areaUnit: 'Sq. Ft.' as AreaUnit,
    boundaryNorth: '',
    boundarySouth: '',
    boundaryEast: '',
    boundaryWest: '',
    description: '',
    dlcReference: '',
  });

  // Step 5 Fees
  const [sampleRateRupees, setSampleRateRupees] = useState('4000');
  const [partyCategory, setPartyCategory] = useState<PartyCategory>('Male');
  const [isHf, setIsHf] = useState(false);
  const [isLease, setIsLease] = useState(false);
  const [otherFeesRupees, setOtherFeesRupees] = useState('0');
  const [officialPortalRupees, setOfficialPortalRupees] = useState('');
  const [calculating, setCalculating] = useState(false);

  // Step 7 Documents
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [topMarginMm, setTopMarginMm] = useState('25');
  const [generatingDoc, setGeneratingDoc] = useState(false);

  // Step 8 Approval
  const [approving, setApproving] = useState(false);

  // Step 9 Govt Submission
  const [govtPortal, setGovtPortal] = useState('Rajasthan e-Panjiyan');
  const [govtStatus, setGovtStatus] = useState<GovtStatus>('Submitted Externally');
  const [crnNumber, setCrnNumber] = useState('');
  const [applicationRef, setApplicationRef] = useState('');
  const [submittedDate, setSubmittedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [govtNotes, setGovtNotes] = useState('');
  const [confirmExternal, setConfirmExternal] = useState(false);
  const [savingGovt, setSavingGovt] = useState(false);

  async function refreshLookups() {
    const [custRes, propRes] = await Promise.all([
      apiClient.customers.list(),
      apiClient.properties.list(),
    ]);
    setCustomers(custRes.customers);
    setProperties(propRes.properties);
  }

  async function loadTransaction(id: number) {
    const res = await apiClient.transactions.detail(id);
    setDetail(res);
    setTxId(res.transaction.id);
    setDeedCategory(res.transaction.deedCategory);
    setSelectedParties(
      res.parties.map((p) => ({
        customerId: p.customerId,
        partyRole: p.partyRole as PartyRole,
        ownershipShare: p.ownershipShare,
      }))
    );
    setSelectedPropertyIds(res.properties.map((p) => p.propertyId));
    setConsiderationRupees(String(res.transaction.considerationPaise / 100));
    setNotes(res.transaction.notes);
    setGovtPortal(res.govtTracking.portalName || 'Rajasthan e-Panjiyan');
    setCrnNumber(res.govtTracking.crnNumber || '');
    setApplicationRef(res.govtTracking.applicationRef || '');
    setGovtNotes(res.govtTracking.operatorNotes || '');
    if (res.govtTracking.submittedAt) {
      setSubmittedDate(res.govtTracking.submittedAt.slice(0, 10));
    }
    setGovtStatus(
      res.govtTracking.govtStatus === 'Not Submitted'
        ? 'Submitted Externally'
        : res.govtTracking.govtStatus
    );
  }

  useEffect(() => {
    void refreshLookups();
    if (transactionId) {
      void loadTransaction(transactionId);
    }
  }, [transactionId]);

  async function handleSaveDraft(silent = false): Promise<number | null> {
    setSaving(true);
    try {
      const saved = await apiClient.transactions.saveDraft({
        id: txId ?? undefined,
        deedCategory,
        considerationPaise: parseRupeesToPaise(considerationRupees),
        notes,
        parties: selectedParties.map((p) => ({
          customerId: p.customerId,
          partyRole: p.partyRole,
          ownershipShare: p.ownershipShare,
          representativeInfo: '',
        })),
        propertyIds: selectedPropertyIds,
        version: detail?.transaction.version,
      });
      setDetail(saved);
      setTxId(saved.transaction.id);
      onSavedTransaction(saved.transaction.id);
      setLastSavedAt(new Date().toLocaleTimeString());
      if (!silent) {
        showToast(`Draft ${saved.transaction.referenceNo} saved.`, 'success');
      }
      return saved.transaction.id;
    } catch (err) {
      if (!silent) {
        showToast(err instanceof Error ? err.message : 'Save failed', 'error');
      }
      return null;
    } finally {
      setSaving(false);
    }
  }

  // Ctrl+S shortcut inside wizard
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveDraft(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  async function handleQuickAddCustomer(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiClient.customers.create(quickCust);
      await refreshLookups();
      setSelectedParties((prev) => [
        ...prev,
        { customerId: res.customer.id, partyRole: pickRole, ownershipShare: '100%' },
      ]);
      setQuickCustOpen(false);
      setQuickCust({
        fullName: '',
        guardianName: '',
        mobile: '',
        address: '',
        state: 'Rajasthan',
        district: 'Jaipur',
        pinCode: '',
        notes: '',
      });
      showToast(`Added "${res.customer.fullName}" as ${pickRole}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add customer', 'error');
    }
  }

  async function handleQuickAddProperty(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiClient.properties.create(quickProp);
      await refreshLookups();
      setSelectedPropertyIds([res.property.id]);
      setQuickPropOpen(false);
      showToast(`Added ${res.property.propertyType} to transaction.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add property', 'error');
    }
  }

  async function handleCalculateFees() {
    const activeTxId = txId ?? (await handleSaveDraft(true));
    if (!activeTxId) return;
    const primaryProp = properties.find((p) => p.id === selectedPropertyIds[0]);
    if (!primaryProp) {
      showToast('Please select or add a property in Step 3 first.', 'error');
      return;
    }

    setCalculating(true);
    try {
      await apiClient.calculator.calculate({
        transactionId: activeTxId,
        deedCategory,
        propertyType: primaryProp.propertyType as DemoPropertyType,
        areaSqFtHundredths: primaryProp.areaSqFtHundredths,
        sampleRatePerSqFtPaise: parseRupeesToPaise(sampleRateRupees),
        declaredConsiderationPaise: parseRupeesToPaise(considerationRupees),
        partyCategory,
        isHf,
        isLease,
        otherFeesPaise: parseRupeesToPaise(otherFeesRupees),
        officialPortalFigurePaise: officialPortalRupees.trim()
          ? parseRupeesToPaise(officialPortalRupees)
          : null,
      });
      await loadTransaction(activeTxId);
      setLastSavedAt(new Date().toLocaleTimeString());
      showToast('Sample fee calculation saved to transaction.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Calculation failed', 'error');
    } finally {
      setCalculating(false);
    }
  }

  async function handleGenerateDocuments() {
    const activeTxId = txId ?? (await handleSaveDraft(true));
    if (!activeTxId) return;
    setGeneratingDoc(true);
    try {
      await apiClient.transactions.generateDocument(activeTxId, {
        paperSize,
        topMarginMm: Number(topMarginMm) || 25,
      });
      await loadTransaction(activeTxId);
      showToast('Hindi Sale Deed DOCX & PDF generated with DEMO watermark.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Document generation failed', 'error');
    } finally {
      setGeneratingDoc(false);
    }
  }

  async function handleApproveTransaction() {
    const activeTxId = txId ?? (await handleSaveDraft(true));
    if (!activeTxId) return;
    setApproving(true);
    try {
      const updated = await apiClient.transactions.approve(activeTxId);
      setDetail(updated);
      showToast('Transaction approved and immutable snapshot saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setApproving(false);
    }
  }

  async function handleSaveGovtSubmission(e: FormEvent) {
    e.preventDefault();
    const activeTxId = txId ?? (await handleSaveDraft(true));
    if (!activeTxId) return;
    setSavingGovt(true);
    try {
      const updated = await apiClient.transactions.updateGovernment(activeTxId, {
        portalName: govtPortal,
        govtStatus,
        crnNumber,
        applicationRef,
        submittedAt: submittedDate || null,
        operatorNotes: govtNotes,
        confirmExternalSubmission: confirmExternal,
      });
      setDetail(updated);
      showToast(`Government status updated to "${govtStatus}".`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSavingGovt(false);
    }
  }

  const buyersCount = selectedParties.filter((p) => p.partyRole === 'Buyer').length;
  const sellersCount = selectedParties.filter((p) => p.partyRole === 'Seller').length;
  const missingFields: string[] = [];
  if (buyersCount === 0) missingFields.push('At least one Buyer');
  if (sellersCount === 0) missingFields.push('At least one Seller');
  if (selectedPropertyIds.length === 0) missingFields.push('At least one Property');
  if (!detail?.calculation) missingFields.push('Fee Calculation (Step 5)');

  const latestDoc = detail?.documents[0] ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Transactions
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-[24px] font-semibold text-ink">
              {detail ? detail.transaction.referenceNo : 'New Sale Deed Draft'}
            </h1>
            {detail && (
              <>
                <StatusBadge
                  domain="internal"
                  status={detail.transaction.internalStatus}
                  invalidated={!detail.transaction.approvalValid}
                />
                <StatusBadge
                  domain="government"
                  status={detail.transaction.govtStatus}
                />
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {lastSavedAt && (
            <span className="text-xs text-ink-secondary">
              Last saved at {lastSavedAt}
            </span>
          )}
          {detail && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onViewDetail(detail.transaction.id)}
            >
              View Detail Page
            </Button>
          )}
        </div>
      </div>

      {/* 9-Step Progress Bar */}
      <Card className="p-4">
        <Stepper
          steps={WIZARD_STEPS}
          currentStep={step}
          onSelectStep={(s) => setStep(s)}
        />
      </Card>

      {/* Step Content */}
      <Card className="min-h-[380px]">
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-[18px] font-semibold text-ink">
              Step 1: Select Document Type
            </h2>
            <p className="text-sm text-ink-secondary">
              Choose any registration deed or request category for this transaction.
            </p>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {DEED_CATEGORIES.map((cat) => {
                const selected = deedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDeedCategory(cat)}
                    className={`rounded-card border-2 p-4 text-left transition-colors ${
                      selected
                        ? 'border-brand-600 bg-brand-50 shadow-sm'
                        : 'border-borderSoft bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <FileCheck2
                        className={`h-5 w-5 ${
                          selected ? 'text-brand-600' : 'text-ink-secondary'
                        }`}
                      />
                      {selected && (
                        <span className="h-2.5 w-2.5 rounded-full bg-saffron" />
                      )}
                    </div>
                    <p className="mt-2.5 text-sm font-semibold text-ink">{cat}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">
                  Step 2: Select or Add Parties
                </h2>
                <p className="text-sm text-ink-secondary">
                  Add at least one Buyer and one Seller. Existing customers can be
                  reused across multiple transactions.
                </p>
              </div>
              <Button variant="secondary" onClick={() => setQuickCustOpen(true)}>
                <Plus className="h-4 w-4" />
                Quick Add New Customer
              </Button>
            </div>

            <div className="grid gap-3 rounded-lg border border-borderSoft bg-canvas p-4 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <Select
                  label="Select Existing Customer"
                  value={pickCustomerId}
                  onChange={(e) => setPickCustomerId(e.target.value)}
                >
                  <option value="">-- Choose Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.mobile})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-3">
                <Select
                  label="Role in This Deed"
                  value={pickRole}
                  onChange={(e) => setPickRole(e.target.value as PartyRole)}
                >
                  {PARTY_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Input
                  label="Share"
                  value={pickShare}
                  onChange={(e) => setPickShare(e.target.value)}
                />
              </div>
              <div className="flex items-end sm:col-span-2">
                <Button
                  className="w-full"
                  onClick={() => {
                    const cid = Number(pickCustomerId);
                    if (!cid) {
                      showToast('Select a customer first', 'error');
                      return;
                    }
                    setSelectedParties((prev) => [
                      ...prev,
                      { customerId: cid, partyRole: pickRole, ownershipShare: pickShare || '100%' },
                    ]);
                    setPickCustomerId('');
                  }}
                >
                  Add Party
                </Button>
              </div>
            </div>

            <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
              {selectedParties.length === 0 ? (
                <p className="p-6 text-center text-sm text-ink-secondary">
                  No parties added yet. Pick a customer above or click Quick Add.
                </p>
              ) : (
                selectedParties.map((sp, idx) => {
                  const c = customers.find((item) => item.id === sp.customerId);
                  return (
                    <div
                      key={`${sp.customerId}-${sp.partyRole}-${idx}`}
                      className="flex items-center justify-between gap-3 p-3.5 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink">
                          {c?.fullName ?? `Customer #${sp.customerId}`}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {c?.mobile} · {c?.address}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge tone="teal">
                          {sp.partyRole} ({sp.ownershipShare})
                        </Badge>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedParties((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          aria-label="Remove party"
                          className="rounded p-1 text-ink-secondary hover:bg-red-50 hover:text-semantic-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">
                  Step 3: Select or Add Property
                </h2>
                <p className="text-sm text-ink-secondary">
                  Attach the Plot or House being transferred in this Sale Deed.
                </p>
              </div>
              <Button variant="secondary" onClick={() => setQuickPropOpen(true)}>
                <Plus className="h-4 w-4" />
                Quick Add New Property
              </Button>
            </div>

            <div className="flex flex-wrap items-end gap-3 rounded-lg border border-borderSoft bg-canvas p-4">
              <div className="min-w-[260px] flex-1">
                <Select
                  label="Select Existing Property"
                  value={pickPropertyId}
                  onChange={(e) => setPickPropertyId(e.target.value)}
                >
                  <option value="">-- Choose Property --</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.propertyType} · {p.plotNo ? `Plot ${p.plotNo}` : `Khasra ${p.khasraNo}`} — {p.address} ({p.areaInput} {p.areaUnit})
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                onClick={() => {
                  const pid = Number(pickPropertyId);
                  if (!pid) {
                    showToast('Select a property first', 'error');
                    return;
                  }
                  if (!selectedPropertyIds.includes(pid)) {
                    setSelectedPropertyIds((prev) => [...prev, pid]);
                  }
                  setPickPropertyId('');
                }}
              >
                Attach Property
              </Button>
            </div>

            <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
              {selectedPropertyIds.length === 0 ? (
                <p className="p-6 text-center text-sm text-ink-secondary">
                  No property attached yet.
                </p>
              ) : (
                selectedPropertyIds.map((pid) => {
                  const p = properties.find((item) => item.id === pid);
                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between gap-3 p-4 text-sm"
                    >
                      <div className="flex items-start gap-3">
                        <Building2 className="mt-0.5 h-5 w-5 text-brand-600" />
                        <div>
                          <p className="font-semibold text-ink">
                            {p?.propertyType ?? 'Property'} ·{' '}
                            {p?.plotNo ? `Plot ${p.plotNo}` : p?.khasraNo ? `Khasra ${p.khasraNo}` : `#${pid}`}
                          </p>
                          <p className="text-xs text-ink-secondary">
                            {p?.address}, {p?.district} · {p?.areaSqFtFormatted} ({p?.areaSqMFormatted})
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPropertyIds((prev) =>
                            prev.filter((id) => id !== pid)
                          )
                        }
                        aria-label="Remove property"
                        className="rounded p-1 text-ink-secondary hover:bg-red-50 hover:text-semantic-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-[18px] font-semibold text-ink">
              Step 4: Transaction Details
            </h2>
            <div className="grid max-w-2xl gap-4">
              <Input
                label="Declared Sale Consideration (₹)"
                value={considerationRupees}
                onChange={(e) => setConsiderationRupees(e.target.value)}
                required
                hint="Stored internally as integer paise—no floating-point rounding."
              />
              <div className="space-y-1.5">
                <label
                  htmlFor="tx-notes"
                  className="block text-[13px] font-medium text-ink"
                >
                  Office Notes
                </label>
                <textarea
                  id="tx-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remarks for office review..."
                  className="w-full rounded-lg border border-borderSoft bg-white px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
                />
              </div>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">
                  Step 5: Valuation &amp; Fee Calculation
                </h2>
                <p className="text-sm text-ink-secondary">
                  Uses sample Demo rates only. Save the calculation to include it in
                  your Sale Deed draft.
                </p>
              </div>
              <span className="rounded-full border border-amber-300 bg-saffron-soft px-3 py-1 text-xs font-semibold text-saffron-text">
                SAMPLE RATES - NOT VERIFIED
              </span>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <Input
                  label="Sample Rate (₹ per Sq. Ft.)"
                  value={sampleRateRupees}
                  onChange={(e) => setSampleRateRupees(e.target.value)}
                />
                <Input
                  label="Declared Consideration (₹)"
                  value={considerationRupees}
                  onChange={(e) => setConsiderationRupees(e.target.value)}
                />
                <Select
                  label="Party Category"
                  value={partyCategory}
                  onChange={(e) =>
                    setPartyCategory(e.target.value as PartyCategory)
                  }
                >
                  {PARTY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
                <div className="flex items-center gap-6 text-sm text-ink">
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
                    label="Portal Figure (₹)"
                    value={officialPortalRupees}
                    onChange={(e) => setOfficialPortalRupees(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
                <Button
                  className="w-full"
                  onClick={handleCalculateFees}
                  disabled={calculating}
                >
                  <Calculator className="h-4 w-4" />
                  {calculating ? 'Calculating...' : 'Calculate & Save Sample Fees'}
                </Button>
              </div>

              <div className="rounded-lg border border-borderSoft bg-canvas p-4 lg:col-span-7">
                {!detail?.calculation ? (
                  <p className="py-10 text-center text-sm text-ink-secondary">
                    Click <strong>Calculate &amp; Save Sample Fees</strong> to compute
                    and attach the fee breakdown.
                  </p>
                ) : (
                  <div className="space-y-3 text-sm">
                    <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft bg-white">
                      {detail.calculation.items.map((item) => (
                        <div
                          key={item.label}
                          className="flex justify-between gap-3 px-3.5 py-2.5"
                        >
                          <span className="text-ink">{item.label}</span>
                          <span className="font-semibold tabular-nums text-ink">
                            {item.formattedAmount}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-lg bg-brand-50 p-3.5">
                      <div className="flex justify-between font-bold text-brand-800">
                        <span>Total Estimated Payable</span>
                        <span className="text-lg tabular-nums">
                          {detail.calculation.totalFormatted}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink">
                        In Words: {detail.calculation.totalInEnglishWords}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-5">
            <h2 className="text-[18px] font-semibold text-ink">
              Step 6: Review Information
            </h2>

            {missingFields.length > 0 ? (
              <div className="rounded-lg border border-amber-300 bg-saffron-soft p-4 text-sm text-saffron-text">
                <p className="font-semibold">
                  Complete these items before generating documents or approving:
                </p>
                <ul className="mt-1 list-disc pl-5">
                  {missingFields.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-semantic-success">
                All required Sale Deed details are complete! You can save, generate
                the Hindi Sale Deed (Step 7), and approve (Step 8).
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3 text-sm">
              <div className="rounded-lg border border-borderSoft p-4">
                <p className="text-xs font-semibold uppercase text-ink-secondary">
                  Parties ({selectedParties.length})
                </p>
                <p className="mt-1 font-medium text-ink">
                  {buyersCount} Buyer(s), {sellersCount} Seller(s)
                </p>
              </div>
              <div className="rounded-lg border border-borderSoft p-4">
                <p className="text-xs font-semibold uppercase text-ink-secondary">
                  Properties ({selectedPropertyIds.length})
                </p>
                <p className="mt-1 font-medium text-ink">
                  {selectedPropertyIds.length > 0 ? 'Attached' : 'Missing'}
                </p>
              </div>
              <div className="rounded-lg border border-borderSoft p-4">
                <p className="text-xs font-semibold uppercase text-ink-secondary">
                  Estimated Total
                </p>
                <p className="mt-1 font-semibold tabular-nums text-ink">
                  {detail?.calculation?.totalFormatted ?? 'Not calculated'}
                </p>
              </div>
            </div>

            {detail && detail.transaction.internalStatus === 'Draft' && (
              <Button
                variant="secondary"
                disabled={missingFields.length > 0}
                onClick={async () => {
                  const updated = await apiClient.transactions.transition(
                    detail.transaction.id,
                    'Ready for Review'
                  );
                  setDetail(updated);
                  showToast('Marked Ready for Review.', 'success');
                }}
              >
                Mark as Ready for Review
              </Button>
            )}
          </div>
        )}

        {step === 7 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">
                  Step 7: Generate Sale Deed Draft (DOCX &amp; PDF)
                </h2>
                <p className="text-sm text-ink-secondary">
                  Generates both DOCX and PDF with a DEMO watermark for A4 or Legal paper.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-4 rounded-lg border border-borderSoft bg-canvas p-4">
              <div className="w-40">
                <Select
                  label="Paper Size"
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                >
                  {PAPER_SIZES.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-44">
                <Input
                  label="Top Margin (mm)"
                  type="number"
                  min={10}
                  max={80}
                  value={topMarginMm}
                  onChange={(e) => setTopMarginMm(e.target.value)}
                />
              </div>
              <Button onClick={handleGenerateDocuments} disabled={generatingDoc}>
                <FileText className="h-4 w-4" />
                {generatingDoc
                  ? 'Generating DOCX & PDF...'
                  : `Generate ${deedCategory} Draft`}
              </Button>
              {txId && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-borderSoft bg-white px-3.5 py-2 text-sm font-medium text-ink shadow-sm hover:bg-slate-50">
                  <span>Re-import Edited .docx</span>
                  <input
                    type="file"
                    accept=".docx"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !txId) return;
                      const buf = await file.arrayBuffer();
                      const bytes = new Uint8Array(buf);
                      let bin = '';
                      for (let i = 0; i < bytes.length; i += 1) {
                        bin += String.fromCharCode(bytes[i]);
                      }
                      try {
                        await apiClient.transactions.reimportDocx(txId, {
                          originalFilename: file.name,
                          rawBase64: btoa(bin),
                        });
                        await loadTransaction(txId);
                        showToast('Re-imported edited DOCX as a new version.', 'success');
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Re-import failed', 'error');
                      }
                    }}
                  />
                </label>
              )}
            </div>

            {latestDoc && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-borderSoft bg-white p-4">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      Draft v{latestDoc.docVersion} ({latestDoc.paperSize}) ·{' '}
                      {latestDoc.approvalStatus}
                    </p>
                    <p className="font-mono text-xs text-ink-secondary">
                      SHA-256: {latestDoc.pdfSha256?.slice(0, 20)}…
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/documents/${latestDoc.id}/file?format=docx`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-borderSoft bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download DOCX
                    </a>
                    <a
                      href={`/api/documents/${latestDoc.id}/file?format=pdf`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-borderSoft bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </a>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const frame = document.getElementById(
                          'wizard-pdf-preview'
                        ) as HTMLIFrameElement | null;
                        frame?.contentWindow?.print();
                      }}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print
                    </Button>
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-borderSoft bg-slate-100">
                  <iframe
                    id="wizard-pdf-preview"
                    title="Hindi Sale Deed Draft Preview"
                    src={`/api/documents/${latestDoc.id}/file?format=pdf&inline=1`}
                    className="h-[460px] w-full"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {step === 8 && (
          <div className="space-y-5">
            <h2 className="text-[18px] font-semibold text-ink">
              Step 8: Operator Approval &amp; Immutable Snapshot
            </h2>
            <p className="text-sm text-ink-secondary">
              Approving locks an immutable snapshot of all parties, property details,
              and fee calculations. Any later edit to a linked customer or property
              automatically marks this approval invalid without erasing history.
            </p>

            {detail?.transaction.approvalValid && detail.transaction.approvedAt ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-semantic-success">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-5 w-5" />
                  Transaction Approved on{' '}
                  {formatDateDDMMYYYY(detail.transaction.approvedAt)}
                </p>
                <p className="mt-1 text-xs">
                  Snapshot v{detail.snapshots[0]?.snapshotVersion ?? 1} locked (SHA-256:{' '}
                  {detail.snapshots[0]?.payloadSha256.slice(0, 16)}…).
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {detail && !detail.transaction.approvalValid && detail.transaction.approvedAt && (
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-semantic-danger">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Previous approval was invalidated because linked party/property data changed.
                  </div>
                )}
                <Button
                  size="lg"
                  onClick={handleApproveTransaction}
                  disabled={approving || missingFields.length > 0}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {approving ? 'Approving...' : 'Approve Transaction & Lock Snapshot'}
                </Button>
              </div>
            )}
          </div>
        )}

        {step === 9 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[18px] font-semibold text-ink">
                Step 9: Manual Government Submission &amp; CRN Tracking
              </h2>
              <p className="text-sm text-ink-secondary">
                PropertyDesk never connects directly to e-Panjiyan. Submit manually on
                the official portal, then record the CRN and status here.
              </p>
            </div>

            <form onSubmit={handleSaveGovtSubmission} className="max-w-2xl space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Government Portal Name"
                  value={govtPortal}
                  onChange={(e) => setGovtPortal(e.target.value)}
                  required
                />
                <Select
                  label="Government Status"
                  value={govtStatus}
                  onChange={(e) => setGovtStatus(e.target.value as GovtStatus)}
                >
                  {GOVT_STATUSES.filter((s) => s !== 'Not Submitted').map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="CRN / Portal Reference"
                  value={crnNumber}
                  onChange={(e) => setCrnNumber(e.target.value)}
                  placeholder="e.g. RJ-CRN-2026-00912"
                  required
                />
                <Input
                  label="Application Ref (Optional)"
                  value={applicationRef}
                  onChange={(e) => setApplicationRef(e.target.value)}
                />
                <DatePicker
                  label="Submission Date"
                  value={submittedDate}
                  onChange={(e) => setSubmittedDate(e.target.value)}
                />
              </div>

              <Input
                label="Operator Notes"
                value={govtNotes}
                onChange={(e) => setGovtNotes(e.target.value)}
                placeholder="Token slot, challan ref, or officer remarks..."
              />

              {govtStatus === 'Submitted Externally' && (
                <label className="flex items-start gap-2.5 rounded-lg border border-borderSoft bg-canvas p-3 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={confirmExternal}
                    onChange={(e) => setConfirmExternal(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-borderSoft text-brand-600"
                  />
                  <span>
                    I confirm this transaction was submitted manually by our office
                    on the official government portal (Mark as Submitted Externally).
                  </span>
                </label>
              )}

              <Button type="submit" disabled={savingGovt}>
                <Send className="h-4 w-4" />
                {savingGovt
                  ? 'Saving...'
                  : govtStatus === 'Submitted Externally'
                  ? 'Mark as Submitted Externally'
                  : 'Update Government Status'}
              </Button>
            </form>
          </div>
        )}
      </Card>

      {/* Always-visible Sticky Footer Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-borderSoft bg-white px-5 py-3.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => void handleSaveDraft(false)}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Draft (Ctrl+S)'}
          </Button>
        </div>

        <Button
          disabled={step === 9}
          onClick={async () => {
            if (step >= 2 && step <= 4) {
              await handleSaveDraft(true);
            }
            setStep((s) => Math.min(9, s + 1));
          }}
        >
          Next Step
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      {/* Quick Add Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title={`Quick Add ${pickRole}`}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-3">
          <Input
            label="Full Name"
            value={quickCust.fullName}
            onChange={(e) => setQuickCust({ ...quickCust, fullName: e.target.value })}
            required
          />
          <Input
            label="Father's / Spouse's Name"
            value={quickCust.guardianName}
            onChange={(e) =>
              setQuickCust({ ...quickCust, guardianName: e.target.value })
            }
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="10-Digit Mobile"
              value={quickCust.mobile}
              onChange={(e) => setQuickCust({ ...quickCust, mobile: e.target.value })}
              required
            />
            <Input
              label="District"
              value={quickCust.district}
              onChange={(e) =>
                setQuickCust({ ...quickCust, district: e.target.value })
              }
              required
            />
          </div>
          <Input
            label="Address"
            value={quickCust.address}
            onChange={(e) => setQuickCust({ ...quickCust, address: e.target.value })}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setQuickCustOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add &amp; Attach</Button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Property Modal */}
      <Modal
        open={quickPropOpen}
        onClose={() => setQuickPropOpen(false)}
        title="Quick Add Property"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleQuickAddProperty} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <Select
              label="Type"
              value={quickProp.propertyType}
              onChange={(e) =>
                setQuickProp({
                  ...quickProp,
                  propertyType: e.target.value as DemoPropertyType,
                })
              }
            >
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            <Input
              label="Plot No."
              value={quickProp.plotNo}
              onChange={(e) => setQuickProp({ ...quickProp, plotNo: e.target.value })}
            />
            <Input
              label="Khasra No."
              value={quickProp.khasraNo}
              onChange={(e) => setQuickProp({ ...quickProp, khasraNo: e.target.value })}
            />
          </div>
          <Input
            label="Address"
            value={quickProp.address}
            onChange={(e) => setQuickProp({ ...quickProp, address: e.target.value })}
            required
          />
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="District"
              value={quickProp.district}
              onChange={(e) => setQuickProp({ ...quickProp, district: e.target.value })}
              required
            />
            <Input
              label="Area"
              value={quickProp.areaInput}
              onChange={(e) =>
                setQuickProp({ ...quickProp, areaInput: e.target.value })
              }
              required
            />
            <Select
              label="Unit"
              value={quickProp.areaUnit}
              onChange={(e) =>
                setQuickProp({ ...quickProp, areaUnit: e.target.value as AreaUnit })
              }
            >
              {AREA_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setQuickPropOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save &amp; Attach</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
