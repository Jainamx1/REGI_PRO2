import { AlertTriangle, CheckCircle2, FileUp, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/Toast';
import { apiClient } from '../lib/apiClient';

function parseHeaderLine(csvText: string): string[] {
  const firstLine = csvText.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '';
  return firstLine
    .split(',')
    .map((h) => h.replace(/^"|"$/g, '').trim())
    .filter(Boolean);
}

export function ImportPage() {
  const { showToast } = useToast();
  const [csvText, setCsvText] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({
    customerName: '',
    guardianName: '',
    mobile: '',
    address: '',
    district: '',
    propertyType: '',
    areaInput: '',
    areaUnit: '',
    deedCategory: '',
    considerationRupees: '',
  });
  const [preview, setPreview] = useState<{
    totalRows: number;
    validCount: number;
    errorCount: number;
    duplicateCount: number;
    errors: Array<{ rowNumber: number; message: string }>;
    duplicateWarnings: Array<{ rowNumber: number; message: string }>;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const hdrs = parseHeaderLine(text);
    setCsvText(text);
    setHeaders(hdrs);
    setPreview(null);

    const guess = (needle: string) =>
      hdrs.find((h) => h.toLowerCase().includes(needle)) ?? '';
    setMapping({
      customerName: guess('name'),
      guardianName: guess('father') || guess('guardian'),
      mobile: guess('mobile') || guess('phone'),
      address: guess('address'),
      district: guess('district') || guess('city'),
      propertyType: guess('property'),
      areaInput: guess('area'),
      areaUnit: guess('unit'),
      deedCategory: guess('deed') || guess('type'),
      considerationRupees: guess('amount') || guess('value'),
    });
  }

  async function handlePreview() {
    if (!csvText || !mapping.customerName || !mapping.mobile) {
      showToast('Upload a CSV and map at least Customer Name and Mobile.', 'error');
      return;
    }
    try {
      const res = await apiClient.import.preview(csvText, mapping);
      setPreview(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Preview failed', 'error');
    }
  }

  async function handleExecuteImport() {
    setImporting(true);
    try {
      const res = await apiClient.import.execute(csvText, mapping);
      showToast(
        `Imported ${res.importedCount} record(s). Pre-import backup: ${res.preBackupFilename}`,
        'success'
      );
      setPreview(null);
      setCsvText('');
      setHeaders([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-[24px] font-semibold text-ink">
          Legacy Data Import (Section 8A)
        </h1>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Import exported CSV records from the previous software. Always takes a
          verified backup first and marks imported financial values as unverified.
        </p>
      </div>

      <Card className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-brand-50 p-2.5 text-brand-600">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[18px] font-semibold text-ink">
                Step 1: Select CSV Export File
              </h2>
              <p className="text-xs text-ink-secondary">
                Export Excel sheets as `.csv` (UTF-8) before importing here.
              </p>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700">
            <Upload className="h-4 w-4" />
            <span>Choose CSV File</span>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleFileSelect}
            />
          </label>
        </div>

        {headers.length > 0 && (
          <div className="space-y-4 border-t border-borderSoft pt-4">
            <h3 className="text-sm font-semibold text-ink">
              Step 2: Map Columns ({headers.length} columns detected)
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { key: 'customerName', label: 'Customer Name *' },
                { key: 'mobile', label: 'Mobile Number *' },
                { key: 'guardianName', label: 'Father / Spouse Name' },
                { key: 'address', label: 'Address' },
                { key: 'district', label: 'District / City' },
                { key: 'deedCategory', label: 'Deed Category' },
                { key: 'propertyType', label: 'Property Type' },
                { key: 'areaInput', label: 'Area Value' },
                { key: 'considerationRupees', label: 'Face Value / Consideration (₹)' },
              ].map((field) => (
                <Select
                  key={field.key}
                  label={field.label}
                  value={mapping[field.key] ?? ''}
                  onChange={(e) =>
                    setMapping({ ...mapping, [field.key]: e.target.value })
                  }
                >
                  <option value="">-- Skip --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </Select>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={handlePreview}>
                Validate &amp; Preview Import
              </Button>
            </div>
          </div>
        )}
      </Card>

      {preview && (
        <Card className="space-y-4">
          <h2 className="text-[18px] font-semibold text-ink">
            Step 3: Validation Report
          </h2>
          <div className="grid gap-3 sm:grid-cols-4 text-sm">
            <div className="rounded-lg border border-borderSoft p-3">
              <p className="text-xs text-ink-secondary">Total Rows</p>
              <p className="text-xl font-semibold tabular-nums">{preview.totalRows}</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-semantic-success">
              <p className="text-xs">Valid Rows</p>
              <p className="text-xl font-semibold tabular-nums">{preview.validCount}</p>
            </div>
            <div className="rounded-lg border border-amber-300 bg-saffron-soft p-3 text-saffron-text">
              <p className="text-xs">Duplicate Warnings</p>
              <p className="text-xl font-semibold tabular-nums">
                {preview.duplicateCount}
              </p>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-semantic-danger">
              <p className="text-xs">Errors (Will Skip)</p>
              <p className="text-xl font-semibold tabular-nums">{preview.errorCount}</p>
            </div>
          </div>

          {preview.duplicateWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-saffron-soft p-3 text-xs text-saffron-text">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Possible Duplicates Detected:
              </p>
              {preview.duplicateWarnings.slice(0, 5).map((w) => (
                <p key={w.rowNumber}>
                  Row {w.rowNumber}: {w.message}
                </p>
              ))}
            </div>
          )}

          {preview.errors.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-semantic-danger">
              <p className="font-semibold">Validation Errors:</p>
              {preview.errors.slice(0, 8).map((err) => (
                <p key={err.rowNumber}>
                  Row {err.rowNumber}: {err.message}
                </p>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-4 border-t border-borderSoft pt-3">
            <p className="text-xs text-ink-secondary">
              A verified pre-import backup will be created automatically before
              writing to the database.
            </p>
            <Button
              disabled={preview.validCount === 0 || importing}
              onClick={handleExecuteImport}
            >
              <CheckCircle2 className="h-4 w-4" />
              {importing
                ? 'Backing Up & Importing...'
                : `Import ${preview.validCount} Valid Record(s)`}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
