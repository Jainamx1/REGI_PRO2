import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Edit3,
  History,
  Paperclip,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { InternalStatus } from '@shared/constants/status';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DatePicker } from '../components/ui/DatePicker';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../components/ui/Toast';
import { apiClient, type TransactionDetailResponse } from '../lib/apiClient';

interface TransactionDetailPageProps {
  transactionId: number;
  onBack: () => void;
  onOpenWizard: (txId: number) => void;
}

type TabId = 'overview' | 'parties' | 'property' | 'fees' | 'documents' | 'history';

export function TransactionDetailPage({
  transactionId,
  onBack,
  onOpenWizard,
}: TransactionDetailPageProps) {
  const { showToast } = useToast();
  const [detail, setDetail] = useState<TransactionDetailResponse | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);

  // Backward transition modal
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<InternalStatus>('Draft');
  const [statusReason, setStatusReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Payment entry state
  const [payType, setPayType] = useState('E-Stamp');
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMode, setPayMode] = useState('E-Stamp');
  const [payRef, setPayRef] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Attachment category
  const [attCategory, setAttCategory] = useState('Govt Acknowledgement');

  async function loadDetail() {
    setLoading(true);
    try {
      const res = await apiClient.transactions.detail(transactionId);
      setDetail(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load transaction', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDetail();
  }, [transactionId]);

  async function handleStatusChange(e: FormEvent) {
    e.preventDefault();
    setUpdatingStatus(true);
    try {
      const updated = await apiClient.transactions.transition(
        transactionId,
        targetStatus,
        statusReason
      );
      setDetail(updated);
      setStatusModalOpen(false);
      setStatusReason('');
      showToast(`Internal status changed to "${targetStatus}".`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleAddPayment(e: FormEvent) {
    e.preventDefault();
    const clean = payAmountRupees.trim().replace(/,/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
      showToast('Enter a valid payment amount in Rupees', 'error');
      return;
    }
    const [w, f = ''] = clean.split('.');
    const amountPaise = Number(w) * 100 + Number((f + '00').slice(0, 2));
    setSavingPayment(true);
    try {
      await apiClient.transactions.addPayment(transactionId, {
        paymentType: payType,
        amountPaise,
        paymentDate: payDate,
        paymentMode: payMode,
        challanGrnRef: payRef,
        notes: '',
      });
      setPayAmountRupees('');
      setPayRef('');
      showToast('Official payment recorded.', 'success');
      await loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save payment', 'error');
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleUploadAttachment(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    try {
      await apiClient.transactions.uploadAttachment(transactionId, {
        category: attCategory,
        originalName: file.name,
        mimeType: file.type || 'application/octet-stream',
        rawBase64: btoa(bin),
      });
      showToast('Encrypted attachment saved.', 'success');
      await loadDetail();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    }
  }

  if (loading || !detail) {
    return (
      <Card>
        <p className="text-sm text-ink-secondary">Loading transaction details...</p>
      </Card>
    );
  }

  const tx = detail.transaction;
  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'parties', label: `Parties (${detail.parties.length})` },
    { id: 'property', label: `Property (${detail.properties.length})` },
    { id: 'fees', label: 'Fees' },
    { id: 'documents', label: `Documents (${detail.documents.length})` },
    { id: 'history', label: `History (${detail.statusHistory.length})` },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Transactions
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[24px] font-semibold tabular-nums text-ink">
              {tx.referenceNo}
            </h1>
            <StatusBadge
              domain="internal"
              status={tx.internalStatus}
              invalidated={!tx.approvalValid}
            />
            <StatusBadge domain="government" status={tx.govtStatus} />
          </div>
          <p className="text-sm text-ink-secondary">
            {tx.deedCategory} · Created {formatDateDDMMYYYY(tx.createdAt)} ·
            Consideration {tx.considerationFormatted}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={() => setStatusModalOpen(true)}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Change Status
          </Button>
          <Button onClick={() => onOpenWizard(tx.id)}>
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            Open in 9-Step Wizard
          </Button>
        </div>
      </div>

      {!tx.approvalValid && tx.approvedAt && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-sm text-semantic-danger"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>Re-approval required:</strong> Party, property, or draft
              details changed after approval. Previous snapshots are preserved,
              and you must re-approve before relying on final documents.
            </span>
          </div>
          <Button size="sm" onClick={() => onOpenWizard(tx.id)}>
            Review &amp; Re-approve
          </Button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-borderSoft">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="text-[18px] font-semibold text-ink">
              Transaction Summary
            </h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-secondary">Reference Number</dt>
                <dd className="font-semibold tabular-nums text-ink">
                  {tx.referenceNo}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-secondary">Deed Category</dt>
                <dd className="font-medium text-ink">{tx.deedCategory}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-secondary">Internal Status</dt>
                <dd className="mt-1">
                  <StatusBadge
                    domain="internal"
                    status={tx.internalStatus}
                    invalidated={!tx.approvalValid}
                  />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-secondary">Government Status</dt>
                <dd className="mt-1">
                  <StatusBadge domain="government" status={tx.govtStatus} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-secondary">CRN / Portal Ref</dt>
                <dd className="font-medium tabular-nums text-ink">
                  {detail.govtTracking.crnNumber || 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-secondary">Submitted Date</dt>
                <dd className="font-medium tabular-nums text-ink">
                  {detail.govtTracking.submittedAt
                    ? formatDateDDMMYYYY(detail.govtTracking.submittedAt)
                    : '—'}
                </dd>
              </div>
            </dl>
            {tx.notes && (
              <div className="border-t border-borderSoft pt-3 text-sm">
                <p className="text-xs font-medium text-ink-secondary">Notes</p>
                <p className="mt-1 text-ink">{tx.notes}</p>
              </div>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-[18px] font-semibold text-ink">
              Approval Snapshots ({detail.snapshots.length})
            </h2>
            {detail.snapshots.length === 0 ? (
              <p className="text-sm text-ink-secondary">
                No approval snapshot captured yet. Complete Step 8 in the Wizard to
                approve and lock a snapshot.
              </p>
            ) : (
              <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft text-sm">
                {detail.snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-start justify-between gap-3 p-3"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        Snapshot v{snap.snapshotVersion}
                      </p>
                      <p className="font-mono text-xs text-ink-secondary">
                        SHA-256: {snap.payloadSha256.slice(0, 16)}…
                      </p>
                      {snap.invalidatedReason && (
                        <p className="mt-1 text-xs text-semantic-danger">
                          Invalidated: {snap.invalidatedReason}
                        </p>
                      )}
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        snap.isValid === 1
                          ? 'bg-emerald-50 text-semantic-success'
                          : 'bg-red-50 text-semantic-danger'
                      }`}
                    >
                      {snap.isValid === 1 ? 'Valid' : 'Invalidated'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'parties' && (
        <Card className="space-y-3">
          <h2 className="text-[18px] font-semibold text-ink">Parties</h2>
          {detail.parties.length === 0 ? (
            <p className="text-sm text-ink-secondary">No parties added yet.</p>
          ) : (
            <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
              {detail.parties.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-semibold text-ink">
                      {p.fullName}{' '}
                      <span className="text-xs font-normal text-ink-secondary">
                        (S/o / W/o {p.guardianName})
                      </span>
                    </p>
                    <p className="text-sm text-ink-secondary">
                      {p.address}, {p.district} · Mobile: {p.mobile}
                    </p>
                  </div>
                  <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                    {p.partyRole} ({p.ownershipShare})
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === 'property' && (
        <Card className="space-y-3">
          <h2 className="text-[18px] font-semibold text-ink">Properties</h2>
          {detail.properties.length === 0 ? (
            <p className="text-sm text-ink-secondary">No property attached yet.</p>
          ) : (
            <div className="space-y-3">
              {detail.properties.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-borderSoft bg-canvas p-4 text-sm"
                >
                  <p className="font-semibold text-ink">
                    {p.propertyType} · {p.plotNo && `Plot ${p.plotNo}`}{' '}
                    {p.khasraNo && `Khasra ${p.khasraNo}`}
                  </p>
                  <p className="mt-1 text-ink-secondary">
                    {p.address}, {p.district}
                  </p>
                  <p className="mt-1 tabular-nums text-ink">
                    Area: {p.areaInput} {p.areaUnit} (Factor: {p.conversionFactorUsed})
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === 'fees' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="text-[18px] font-semibold text-ink">
              Fee Calculation Breakdown (Estimated)
            </h2>
            {!detail.calculation ? (
              <p className="text-sm text-ink-secondary">
                No fee calculation saved yet. Open Step 5 in the Wizard.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-300 bg-saffron-soft px-3.5 py-2 text-xs font-semibold text-saffron-text">
                  {detail.calculation.sampleNotice} · {detail.calculation.estimateNotice}
                </div>
                <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                  {detail.calculation.items.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
                    >
                      <span>{item.label}</span>
                      <span className="font-semibold tabular-nums">
                        {item.formattedAmount}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-brand-50 p-4">
                  <p className="text-lg font-bold tabular-nums text-brand-800">
                    Total Estimated: {detail.calculation.totalFormatted}
                  </p>
                  <p className="mt-1 text-xs text-ink">
                    In Words: {detail.calculation.totalInEnglishWords}
                  </p>
                </div>
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="text-[18px] font-semibold text-ink">
              Official Payments &amp; Challans (Recorded Separately)
            </h2>
            <form onSubmit={handleAddPayment} className="grid gap-3 sm:grid-cols-5">
              <Select
                label="Payment Type"
                value={payType}
                onChange={(e) => setPayType(e.target.value)}
              >
                <option value="Stamp">Stamp</option>
                <option value="E-Stamp">E-Stamp</option>
                <option value="E-Gras">E-Gras</option>
                <option value="E-Registration">E-Registration</option>
                <option value="Office Fee">Office Fee</option>
                <option value="Other">Other</option>
              </Select>
              <Input
                label="Amount (₹)"
                value={payAmountRupees}
                onChange={(e) => setPayAmountRupees(e.target.value)}
                required
              />
              <DatePicker
                label="Date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                required
              />
              <Select
                label="Mode"
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
              >
                <option value="E-Stamp">E-Stamp</option>
                <option value="E-Gras">E-Gras</option>
                <option value="Challan">Challan</option>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </Select>
              <Input
                label="Challan / GRN Ref"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="GRN/E-Stamp No"
              />
              <div className="sm:col-span-5">
                <Button type="submit" size="sm" disabled={savingPayment}>
                  <Plus className="h-3.5 w-3.5" />
                  {savingPayment ? 'Recording...' : 'Record Payment'}
                </Button>
              </div>
            </form>

            {detail.payments.length > 0 && (
              <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft text-sm">
                {detail.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        {p.paymentType} ({p.paymentMode})
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {formatDateDDMMYYYY(p.paymentDate)}
                        {p.challanGrnRef && ` · Ref: ${p.challanGrnRef}`}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums text-semantic-success">
                      {p.amountFormatted}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'documents' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="text-[18px] font-semibold text-ink">
              Generated Documents
            </h2>
            {detail.documents.length === 0 ? (
              <p className="text-sm text-ink-secondary">
                No documents generated yet. Open Step 7 in the Wizard.
              </p>
            ) : (
              <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
                {detail.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-4 p-4 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        {tx.deedCategory} Draft v{doc.docVersion} ({doc.paperSize})
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Status: {doc.approvalStatus} · Generated{' '}
                        {formatDateDDMMYYYY(doc.createdAt)}
                      </p>
                      {doc.mismatchWarning && (
                        <p className="mt-1 text-xs font-semibold text-semantic-warning">
                          Warning: {doc.mismatchWarning}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/documents/${doc.id}/file?format=docx`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-borderSoft bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        DOCX
                      </a>
                      {doc.pdfSha256 && (
                        <a
                          href={`/api/documents/${doc.id}/file?format=pdf`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[18px] font-semibold text-ink">
                  <Paperclip className="h-4 w-4 text-brand-600" />
                  Encrypted Attachments ({detail.attachments.length})
                </h2>
                <p className="text-xs text-ink-secondary">
                  Store government portal acknowledgements, e-Stamp receipts, or
                  supporting scans (PDF, PNG, JPG up to 10 MB).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Attachment category"
                  value={attCategory}
                  onChange={(e) => setAttCategory(e.target.value)}
                  className="rounded-lg border border-borderSoft bg-white px-3 py-2 text-xs text-ink"
                >
                  <option value="Govt Acknowledgement">Govt Acknowledgement</option>
                  <option value="E-Stamp Receipt">E-Stamp Receipt</option>
                  <option value="Challan / GRN">Challan / GRN</option>
                  <option value="Supporting Scan">Supporting Scan</option>
                </select>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload File</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={handleUploadAttachment}
                  />
                </label>
              </div>
            </div>

            {detail.attachments.length > 0 && (
              <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft text-sm">
                {detail.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div>
                      <p className="font-medium text-ink">
                        {att.originalName}{' '}
                        <span className="text-xs text-ink-secondary">
                          ({att.category})
                        </span>
                      </p>
                      <p className="font-mono text-xs text-ink-secondary">
                        SHA-256: {att.sha256Hash.slice(0, 16)}…
                      </p>
                    </div>
                    <a
                      href={`/api/attachments/${att.id}/file`}
                      className="inline-flex items-center gap-1 rounded-lg border border-borderSoft px-2.5 py-1 text-xs font-medium text-ink hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'history' && (
        <Card className="space-y-4">
          <h2 className="flex items-center gap-2 text-[18px] font-semibold text-ink">
            <History className="h-4 w-4 text-brand-600" />
            Status Change History
          </h2>
          <div className="divide-y divide-borderSoft rounded-lg border border-borderSoft">
            {detail.statusHistory.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm">
                <div>
                  <p className="font-medium text-ink">
                    [{h.statusDomain === 'government' ? 'Government' : 'Internal'}]{' '}
                    {h.fromStatus} &rarr; <strong>{h.toStatus}</strong>
                  </p>
                  {h.reason && (
                    <p className="text-xs text-ink-secondary">Reason: {h.reason}</p>
                  )}
                </div>
                <div className="text-right text-xs text-ink-secondary">
                  <p>{h.changedByName}</p>
                  <p className="tabular-nums">{formatDateDDMMYYYY(h.changedAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        title="Change Internal Status"
      >
        <form onSubmit={handleStatusChange} className="space-y-4">
          <Select
            label="New Internal Status"
            value={targetStatus}
            onChange={(e) => setTargetStatus(e.target.value as InternalStatus)}
          >
            <option value="Draft">Draft</option>
            <option value="Information Pending">Information Pending</option>
            <option value="Ready for Review">Ready for Review</option>
            <option value="On Hold">On Hold</option>
            <option value="Closed">Closed</option>
            <option value="Cancelled">Cancelled</option>
          </Select>
          <Input
            label="Reason (Required when moving backwards)"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            placeholder="Explain why the status is being changed..."
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setStatusModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updatingStatus}>
              {updatingStatus ? 'Updating...' : 'Update Status'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
