import { CheckCircle2, Download, FileText, Printer, Upload } from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { DEED_CATEGORIES, PAPER_SIZES, type DeedCategory, type PaperSize } from '@shared/constants/app';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/Toast';
import { apiClient, type GeneratedDocItem } from '../lib/apiClient';

export function DocumentsPage() {
  const { showToast } = useToast();
  const [docs, setDocs] = useState<GeneratedDocItem[]>([]);
  const [templates, setTemplates] = useState<
    Array<{
      id: number;
      name: string;
      deedCategory: string;
      templateVersion: number;
      paperSize: string;
      createdAt: string;
    }>
  >([]);
  const [selectedDoc, setSelectedDoc] = useState<GeneratedDocItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(false);

  // Admin Template Upload Modal
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDeed, setTplDeed] = useState<DeedCategory>('Sale Deed');
  const [tplPaper, setTplPaper] = useState<PaperSize>('A4');

  async function loadDocs() {
    setLoading(true);
    try {
      const [docsRes, tplRes] = await Promise.all([
        apiClient.documents.list(),
        apiClient.documents.listTemplates(),
      ]);
      setDocs(docsRes.documents);
      setTemplates(tplRes.templates);
      if (docsRes.documents.length > 0 && !selectedDoc) {
        setSelectedDoc(docsRes.documents[0]);
      } else if (selectedDoc) {
        const refreshed = docsRes.documents.find((d) => d.id === selectedDoc.id);
        setSelectedDoc(refreshed ?? docsRes.documents[0] ?? null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load documents', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDocs();
  }, []);

  async function handleApprove(docId: number) {
    setApproving(true);
    try {
      await apiClient.documents.approve(docId);
      showToast('Document version approved and locked.', 'success');
      await loadDocs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setApproving(false);
    }
  }

  async function handleUploadTemplateFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    try {
      const res = await apiClient.documents.uploadTemplate({
        name: tplName.trim() || file.name,
        deedCategory: tplDeed,
        paperSize: tplPaper,
        originalFilename: file.name,
        rawBase64: btoa(bin),
      });
      if (res.template.unknownTags.length > 0) {
        showToast(
          `Template uploaded with unknown placeholders: ${res.template.unknownTags.join(', ')}`,
          'info'
        );
      } else {
        showToast(`Template "${res.template.name}" uploaded & verified.`, 'success');
      }
      setTplOpen(false);
      setTplName('');
      await loadDocs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Template upload failed', 'error');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-ink">
            Documents &amp; Templates
          </h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Review generated DOCX &amp; PDF drafts, approve versions, and upload `.docx` templates per deed category.
          </p>
        </div>
        <Button variant="secondary" onClick={() => setTplOpen(true)}>
          <Upload className="h-4 w-4" />
          Upload .docx Template ({templates.length})
        </Button>
      </div>

      {loading ? (
        <Card>
          <p className="text-sm text-ink-secondary">Loading documents...</p>
        </Card>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents generated yet"
          description="Open any transaction and generate its DOCX & PDF draft from Step 7."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="space-y-3 p-4 lg:col-span-4">
            <h2 className="text-sm font-semibold text-ink">
              Generated Versions ({docs.length})
            </h2>
            <div className="max-h-[600px] divide-y divide-borderSoft overflow-y-auto rounded-lg border border-borderSoft">
              {docs.map((doc) => {
                const active = selectedDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoc(doc)}
                    className={`w-full p-3.5 text-left transition-colors ${
                      active ? 'bg-brand-50' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold tabular-nums text-ink">
                        {doc.referenceNo} · v{doc.docVersion}
                      </span>
                      <Badge
                        tone={
                          doc.approvalStatus === 'Approved'
                            ? 'green'
                            : doc.approvalStatus === 'Superseded'
                            ? 'neutral'
                            : 'amber'
                        }
                      >
                        {doc.approvalStatus}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {doc.deedCategory} · {doc.paperSize} ·{' '}
                      {formatDateDDMMYYYY(doc.createdAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="space-y-4 lg:col-span-8">
            {selectedDoc ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borderSoft pb-3">
                  <div>
                    <h2 className="text-[18px] font-semibold tabular-nums text-ink">
                      {selectedDoc.referenceNo} — Draft v{selectedDoc.docVersion}
                    </h2>
                    <p className="font-mono text-xs text-ink-secondary">
                      SHA-256: {(selectedDoc.pdfSha256 ?? selectedDoc.docxSha256).slice(0, 20)}… ·{' '}
                      {selectedDoc.paperSize}
                    </p>
                    {selectedDoc.mismatchWarning && (
                      <p className="mt-1 text-xs font-semibold text-semantic-warning">
                        {selectedDoc.mismatchWarning}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/documents/${selectedDoc.id}/file?format=docx`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-borderSoft bg-white px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      DOCX
                    </a>
                    {selectedDoc.pdfSha256 && (
                      <>
                        <a
                          href={`/api/documents/${selectedDoc.id}/file?format=pdf`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-borderSoft bg-white px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const frame = document.getElementById(
                              'doc-preview-frame'
                            ) as HTMLIFrameElement | null;
                            frame?.contentWindow?.print();
                          }}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print
                        </Button>
                      </>
                    )}
                    {selectedDoc.approvalStatus === 'Draft' && (
                      <Button
                        size="sm"
                        disabled={approving}
                        onClick={() => handleApprove(selectedDoc.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {approving ? 'Approving...' : 'Approve Document'}
                      </Button>
                    )}
                  </div>
                </div>

                {selectedDoc.pdfSha256 ? (
                  <div className="overflow-hidden rounded-lg border border-borderSoft bg-slate-100">
                    <iframe
                      id="doc-preview-frame"
                      title="Document PDF Preview"
                      src={`/api/documents/${selectedDoc.id}/file?format=pdf&inline=1`}
                      className="h-[600px] w-full"
                    />
                  </div>
                ) : (
                  <p className="rounded-lg border border-borderSoft bg-canvas p-8 text-center text-sm text-ink-secondary">
                    This version was re-imported from an external DOCX edit.
                    Download the DOCX above to view or print it in Microsoft Word.
                  </p>
                )}
              </>
            ) : (
              <p className="py-12 text-center text-sm text-ink-secondary">
                Select a document version on the left to preview.
              </p>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={tplOpen}
        onClose={() => setTplOpen(false)}
        title="Upload Custom .docx Template (Admin Only)"
      >
        <div className="space-y-4">
          <p className="text-xs text-ink-secondary">
            Only `.docx` files are accepted (macro-enabled `.docm` files are
            blocked). Unknown `{'{{TAG}}'}` placeholders are detected on upload.
          </p>
          <Input
            label="Template Name"
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder="e.g. Standard Sale Deed v2"
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Deed Category"
              value={tplDeed}
              onChange={(e) => setTplDeed(e.target.value as DeedCategory)}
            >
              {DEED_CATEGORIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
            <Select
              label="Default Paper Size"
              value={tplPaper}
              onChange={(e) => setTplPaper(e.target.value as PaperSize)}
            >
              {PAPER_SIZES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700">
            <Upload className="h-4 w-4" />
            <span>Select .docx File &amp; Upload</span>
            <input
              type="file"
              accept=".docx"
              className="hidden"
              onChange={handleUploadTemplateFile}
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}
