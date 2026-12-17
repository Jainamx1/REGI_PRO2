import {
  CheckCircle2,
  Download,
  HardDriveDownload,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { DEED_CATEGORIES, type DeedCategory } from '@shared/constants/app';
import type { PublicUser, UserRole } from '@shared/schemas/auth';
import {
  PARTY_CATEGORIES,
  PROPERTY_TYPES,
  type DemoPropertyType,
  type PartyCategory,
} from '@shared/schemas/domain';
import type { AppInfoResponse, PingResponse } from '@shared/schemas/ipc';
import { formatDateDDMMYYYY } from '@shared/utils/dates';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DatePicker } from '../components/ui/DatePicker';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/Toast';
import {
  apiClient,
  type AuditLogEntry,
  type AuditVerifyResponse,
  type BackupListItem,
  type BackupPreviewResponse,
  type CalculationRuleItem,
} from '../lib/apiClient';

interface SettingsPageProps {
  appInfo: AppInfoResponse | null;
  user: PublicUser;
  uiTheme: 'light' | 'dark';
  onThemeChanged: (theme: 'light' | 'dark') => void;
  onPingUpdated: (ping: PingResponse) => void;
}

export function SettingsPage({
  appInfo,
  user,
  uiTheme,
  onThemeChanged,
  onPingUpdated,
}: SettingsPageProps) {
  const { showToast } = useToast();
  const [testing, setTesting] = useState(false);
  const [pingResult, setPingResult] = useState<string | null>(null);

  // Office & Area settings
  const [officeName, setOfficeName] = useState('');
  const [bighaToSqFt, setBighaToSqFt] = useState('27225');
  const [biswaToSqFt, setBiswaToSqFt] = useState('1361.25');

  // Backup & Restore state
  const [backups, setBackups] = useState<BackupListItem[]>([]);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoreTargetFilename, setRestoreTargetFilename] = useState<string | null>(null);
  const [uploadedBackupBase64, setUploadedBackupBase64] = useState<string | null>(null);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [backupPreview, setBackupPreview] = useState<BackupPreviewResponse | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Admin Calculation Rules
  const [rules, setRules] = useState<CalculationRuleItem[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleDeed, setRuleDeed] = useState<DeedCategory | 'ALL'>('Sale Deed');
  const [ruleProp, setRuleProp] = useState<DemoPropertyType | 'ALL'>('ALL');
  const [ruleParty, setRuleParty] = useState<PartyCategory | 'ALL'>('Male');
  const [ruleFrom, setRuleFrom] = useState('2026-04-01');
  const [ruleStampPct, setRuleStampPct] = useState('6');
  const [ruleTsdPct, setRuleTsdPct] = useState('0');
  const [ruleRegPct, setRuleRegPct] = useState('1');
  const [ruleSurchargePct, setRuleSurchargePct] = useState('10');
  const [ruleCsiPct, setRuleCsiPct] = useState('0');
  const [ruleSiPct, setRuleSiPct] = useState('0');
  const [ruleSource, setRuleSource] = useState('');
  const [ruleVerifiedAt, setRuleVerifiedAt] = useState('');

  // Admin Users & Audit
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('operator');
  const [newPassword, setNewPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditVerify, setAuditVerify] = useState<AuditVerifyResponse | null>(null);

  const isAdmin = user.role === 'admin';

  async function loadGeneralData() {
    const [bkRes, cfgRes, rulesRes] = await Promise.all([
      apiClient.backups.list(),
      apiClient.settings.get(),
      apiClient.rules.list(),
    ]);
    setBackups(bkRes.backups);
    setOfficeName(cfgRes.officeName);
    setBighaToSqFt(cfgRes.bighaToSqFt);
    setBiswaToSqFt(cfgRes.biswaToSqFt);
    setRules(rulesRes.rules);
  }

  async function loadAdminData() {
    if (!isAdmin) return;
    const [usersRes, auditRes, verifyRes] = await Promise.all([
      apiClient.users.list(),
      apiClient.audit.list(),
      apiClient.audit.verify(),
    ]);
    setUsersList(usersRes.users);
    setAuditLogs(auditRes.logs);
    setAuditVerify(verifyRes);
  }

  useEffect(() => {
    void loadGeneralData();
    void loadAdminData();
  }, [isAdmin]);

  async function handleToggleTheme() {
    const next = uiTheme === 'light' ? 'dark' : 'light';
    await apiClient.settings.update({ uiTheme: next });
    onThemeChanged(next);
  }

  async function handleSaveOfficeSettings(e: FormEvent) {
    e.preventDefault();
    try {
      await apiClient.settings.update({
        officeName,
        bighaToSqFt,
        biswaToSqFt,
      });
      showToast('Office and area conversion settings saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  }

  async function handleCreateRule(e: FormEvent) {
    e.preventDefault();
    const toBps = (pct: string) => Math.round((Number(pct) || 0) * 100);
    try {
      await apiClient.rules.create({
        ruleName,
        deedCategory: ruleDeed,
        propertyType: ruleProp,
        partyCategory: ruleParty,
        effectiveFrom: ruleFrom,
        effectiveTo: null,
        stampDutyBps: toBps(ruleStampPct),
        tsdBps: toBps(ruleTsdPct),
        registrationFeeBps: toBps(ruleRegPct),
        registrationCapPaise: 40_000_000,
        surchargeBps: toBps(ruleSurchargePct),
        csiBps: toBps(ruleCsiPct),
        siBps: toBps(ruleSiPct),
        baseRatePerSqFtPaise: 400_000,
        roundingMode: 'nearest_rupee',
        sourceReference: ruleSource,
        verifiedAt: ruleVerifiedAt || null,
        isSample: !ruleVerifiedAt,
      });
      setRuleName('');
      setRuleSource('');
      showToast('Versioned calculation rule added.', 'success');
      await Promise.all([loadGeneralData(), loadAdminData()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add rule', 'error');
    }
  }

  async function handleCreateBackup() {
    setCreatingBackup(true);
    try {
      const res = await apiClient.backups.create();
      showToast(
        `Verified backup created: ${res.backup.filename} (copy to USB drive recommended).`,
        'success'
      );
      await loadGeneralData();
      await loadAdminData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed', 'error');
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleRunScheduledBackup() {
    try {
      const res = await apiClient.backups.runScheduled();
      if (res.created) {
        showToast('Daily scheduled backup created & verified.', 'success');
        await loadGeneralData();
      } else {
        showToast(res.reason || 'Backup already taken today.', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Scheduled backup failed', 'error');
    }
  }

  async function handlePreviewBackup(filename: string) {
    setRestoreTargetFilename(filename);
    setUploadedBackupBase64(null);
    setBackupPreview(null);
    try {
      const res = await apiClient.backups.preview({
        filename,
        recoveryKey: recoveryKeyInput || undefined,
      });
      setBackupPreview(res.preview);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not verify backup', 'error');
    }
  }

  async function handleUploadBackupFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    setUploadedBackupBase64(base64);
    setRestoreTargetFilename(file.name);
    setBackupPreview(null);
    try {
      const res = await apiClient.backups.preview({
        rawBase64: base64,
        recoveryKey: recoveryKeyInput || undefined,
      });
      setBackupPreview(res.preview);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup preview failed', 'error');
    }
  }

  async function handleConfirmRestore() {
    if (!restoreTargetFilename) return;
    setRestoring(true);
    try {
      const res = await apiClient.backups.restore({
        filename: uploadedBackupBase64 ? undefined : restoreTargetFilename,
        rawBase64: uploadedBackupBase64 ?? undefined,
        recoveryKey: recoveryKeyInput || undefined,
      });
      showToast(
        `Restored backup (${res.source}). Safety backup saved: ${res.safetyBackupFilename}`,
        'success'
      );
      setRestoreTargetFilename(null);
      setUploadedBackupBase64(null);
      setBackupPreview(null);
      setRecoveryKeyInput('');
      await Promise.all([loadGeneralData(), loadAdminData()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed', 'error');
    } finally {
      setRestoring(false);
    }
  }

  async function handleVerifyConnection() {
    setTesting(true);
    try {
      const response = await apiClient.app.ping({
        clientTimeIso: new Date().toISOString(),
      });
      onPingUpdated(response);
      setPingResult(`Verified at ${response.serverTimeIso} (mode: ${response.mode})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setTesting(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await apiClient.users.create({
        username: newUsername.trim(),
        fullName: newFullName.trim(),
        role: newRole,
        password: newPassword,
      });
      setUsersList((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewFullName('');
      setNewPassword('');
      showToast(`Created ${res.user.role} "@${res.user.username}".`, 'success');
      await loadAdminData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create user', 'error');
    } finally {
      setCreatingUser(false);
    }
  }

  const latestBackup = backups[0] ?? null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-ink">Settings</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Backup &amp; restore, configurable rules, area units, theme, and administrator security controls.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void handleToggleTheme()}>
          {uiTheme === 'light' ? (
            <>
              <Moon className="h-4 w-4" />
              Switch to Dark Theme
            </>
          ) : (
            <>
              <Sun className="h-4 w-4" />
              Switch to Light Theme
            </>
          )}
        </Button>
      </div>

      {/* Backup & Verified Restore Section */}
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">
              Data Backup &amp; Verified Restore
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Retains 7 daily verified backups with SQLite `integrity_check` and
              AES-256-GCM encryption. Copy backups to an external USB drive.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleRunScheduledBackup}>
              Run Daily Check
            </Button>
            {isAdmin && (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-borderSoft bg-white px-3 py-1.5 text-[13px] font-medium text-ink shadow-sm hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                <span>Restore From File</span>
                <input
                  type="file"
                  accept=".pdkbackup"
                  className="hidden"
                  onChange={handleUploadBackupFile}
                />
              </label>
            )}
            <Button onClick={handleCreateBackup} disabled={creatingBackup}>
              <HardDriveDownload className="h-4 w-4" />
              {creatingBackup ? 'Backing Up...' : 'Create Verified Backup'}
            </Button>
          </div>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm ${
            latestBackup?.verifiedOk
              ? 'border-emerald-200 bg-emerald-50 text-semantic-success'
              : 'border-amber-300 bg-saffron-soft text-saffron-text'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">
                {latestBackup
                  ? `Latest Verified Backup: ${latestBackup.filename}`
                  : 'No backup created yet — create one before closing'}
              </p>
              {latestBackup && (
                <p className="text-xs">
                  Date: {formatDateDDMMYYYY(latestBackup.createdAt)} ·{' '}
                  {latestBackup.recordSummary.transactions ?? 0} transaction(s),{' '}
                  {latestBackup.recordSummary.customers ?? 0} customer(s),{' '}
                  {latestBackup.recordSummary.documents ?? 0} document(s)
                </p>
              )}
            </div>
          </div>
          {latestBackup && (
            <a
              href={`/api/backups/${encodeURIComponent(latestBackup.filename)}/download`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Save Copy to USB Drive
            </a>
          )}
        </div>

        {backups.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-borderSoft">
            <table className="min-w-full divide-y divide-borderSoft text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5">Backup File</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderSoft bg-white">
                {backups.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-ink">
                      {b.filename}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-ink-secondary">
                      {b.backupType}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-xs text-ink-secondary">
                      {formatDateDDMMYYYY(b.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={b.verifiedOk ? 'green' : 'rose'}>
                        {b.verifiedOk ? 'Verified' : 'Unverified'}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={`/api/backups/${encodeURIComponent(b.filename)}/download`}
                          className="rounded-lg border border-borderSoft px-2.5 py-1 text-xs font-medium text-ink hover:bg-slate-50"
                        >
                          Download
                        </a>
                        {isAdmin && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void handlePreviewBackup(b.filename)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restore
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Office & Area Unit Configuration (Admin) */}
      {isAdmin && (
        <Card className="space-y-4">
          <h2 className="text-[18px] font-semibold text-ink">
            Office Details &amp; Regional Area Factors (Admin Only)
          </h2>
          <form onSubmit={handleSaveOfficeSettings} className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Office Name"
              value={officeName}
              onChange={(e) => setOfficeName(e.target.value)}
              required
            />
            <Input
              label="1 Bigha (in Sq. Ft.)"
              value={bighaToSqFt}
              onChange={(e) => setBighaToSqFt(e.target.value)}
              required
            />
            <Input
              label="1 Biswa (in Sq. Ft.)"
              value={biswaToSqFt}
              onChange={(e) => setBiswaToSqFt(e.target.value)}
              required
            />
            <div className="sm:col-span-3">
              <Button type="submit" size="sm">
                Save Office &amp; Unit Factors
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Calculation Rules Configuration (Admin) */}
      <Card className="space-y-4">
        <div>
          <h2 className="text-[18px] font-semibold text-ink">
            Configurable Calculation Rules ({rules.length})
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Rules are versioned by effective date (overlapping periods are rejected)
            and require an official source reference.
          </p>
        </div>

        {rules.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-borderSoft">
            <table className="min-w-full divide-y divide-borderSoft text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2">Rule Name</th>
                  <th className="px-3 py-2">Scope</th>
                  <th className="px-3 py-2">Effective</th>
                  <th className="px-3 py-2">Stamp / RF / Sur.</th>
                  <th className="px-3 py-2">Source &amp; Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderSoft bg-white">
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-semibold text-ink">
                      {r.ruleName} (v{r.ruleVersion})
                    </td>
                    <td className="px-3 py-2 text-ink-secondary">
                      {r.deedCategory} · {r.propertyType} · {r.partyCategory}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-ink-secondary">
                      {r.effectiveFrom} &rarr; {r.effectiveTo || 'Open'}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-ink">
                      {(r.stampDutyBps / 100).toFixed(2)}% /{' '}
                      {(r.registrationFeeBps / 100).toFixed(2)}% /{' '}
                      {(r.surchargeBps / 100).toFixed(2)}%
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={r.isSample || !r.verifiedAt ? 'amber' : 'green'}>
                        {r.isSample || !r.verifiedAt ? 'Sample/Unverified' : 'Verified'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={handleCreateRule}
            className="space-y-3 border-t border-borderSoft pt-4"
          >
            <h3 className="text-sm font-semibold text-ink">
              Add Versioned Calculation Rule (Admin Only)
            </h3>
            <div className="grid gap-3 sm:grid-cols-4">
              <Input
                label="Rule Name"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                required
                placeholder="RJ Sale Deed 2026"
              />
              <Select
                label="Deed Category"
                value={ruleDeed}
                onChange={(e) => setRuleDeed(e.target.value as DeedCategory | 'ALL')}
              >
                <option value="ALL">ALL</option>
                {DEED_CATEGORIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
              <Select
                label="Property Type"
                value={ruleProp}
                onChange={(e) => setRuleProp(e.target.value as DemoPropertyType | 'ALL')}
              >
                <option value="ALL">ALL</option>
                {PROPERTY_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
              <Select
                label="Party Category"
                value={ruleParty}
                onChange={(e) => setRuleParty(e.target.value as PartyCategory | 'ALL')}
              >
                <option value="ALL">ALL</option>
                {PARTY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-6">
              <Input label="Stamp %" value={ruleStampPct} onChange={(e) => setRuleStampPct(e.target.value)} required />
              <Input label="TSD %" value={ruleTsdPct} onChange={(e) => setRuleTsdPct(e.target.value)} />
              <Input label="RF %" value={ruleRegPct} onChange={(e) => setRuleRegPct(e.target.value)} required />
              <Input label="Surcharge %" value={ruleSurchargePct} onChange={(e) => setRuleSurchargePct(e.target.value)} />
              <Input label="CSI %" value={ruleCsiPct} onChange={(e) => setRuleCsiPct(e.target.value)} />
              <Input label="SI %" value={ruleSiPct} onChange={(e) => setRuleSiPct(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <DatePicker label="Effective From" value={ruleFrom} onChange={(e) => setRuleFrom(e.target.value)} required />
              <DatePicker label="Verified Date (Blank = Sample)" value={ruleVerifiedAt} onChange={(e) => setRuleVerifiedAt(e.target.value)} />
              <Input label="Official Source / Notification" value={ruleSource} onChange={(e) => setRuleSource(e.target.value)} required placeholder="e.g. Rajasthan Notification No..." />
            </div>
            <Button type="submit" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Save New Rule Version
            </Button>
          </form>
        )}
      </Card>

      {/* Application Information */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">
              Application Information
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              System details reported from the local backend engine.
            </p>
          </div>
          <Button variant="secondary" onClick={handleVerifyConnection} disabled={testing}>
            <RefreshCw
              className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {testing ? 'Verifying...' : 'Verify Engine Connection'}
          </Button>
        </div>

        {pingResult && (
          <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-semantic-success">
            {pingResult}
          </p>
        )}

        <dl className="mt-5 grid gap-4 border-t border-borderSoft pt-5 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
              Application
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {appInfo?.appName ?? '—'} ({appInfo?.version ?? '—'})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
              Build Mode
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {appInfo?.mode === 'demo' ? 'Demo (Dummy Data Only)' : appInfo?.mode ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
              Runtime / Data Folder
            </dt>
            <dd className="mt-1 text-sm font-medium text-ink">
              {appInfo?.electronVersion ?? '—'} · {appInfo?.localDataRootName ?? '—'}
            </dd>
          </div>
        </dl>
      </Card>

      {isAdmin && (
        <>
          <Card className="space-y-5">
            <div>
              <h2 className="text-[18px] font-semibold text-ink">
                User Management (Admin Only)
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Each office user must have a separate account.
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border border-borderSoft">
              <table className="min-w-full divide-y divide-borderSoft text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5">Username</th>
                    <th className="px-4 py-2.5">Full Name</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Last Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSoft bg-white">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 font-medium text-ink">
                        @{u.username}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">{u.fullName}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={u.role === 'admin' ? 'blue' : 'neutral'}>
                          {u.role === 'admin' ? 'Admin' : 'Operator'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-ink-secondary">
                        {u.lastLoginAt ? formatDateDDMMYYYY(u.lastLoginAt) : 'Never'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleCreateUser}
              className="space-y-4 border-t border-borderSoft pt-4"
            >
              <h3 className="text-sm font-semibold text-ink">
                Add New User Account
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Input
                  label="Username"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  required
                  placeholder="operator1"
                />
                <Input
                  label="Full Name"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  required
                  placeholder="Rajesh Sharma"
                />
                <Select
                  label="Role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  required
                >
                  <option value="operator">Operator</option>
                  <option value="admin">Admin</option>
                </Select>
                <Input
                  label="Password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  placeholder="Min 8 characters"
                />
              </div>
              <Button type="submit" disabled={creatingUser}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                {creatingUser ? 'Creating...' : 'Create User'}
              </Button>
            </form>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">
                  Security Audit Log (Append-Only Hash Chain)
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Hash-chained record of logins, approvals, exports, and backups.
                </p>
              </div>
              <div className="flex items-center gap-3">
                {auditVerify && (
                  <Badge tone={auditVerify.valid ? 'green' : 'rose'}>
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {auditVerify.valid
                      ? `Chain Valid (${auditVerify.checkedCount} entries)`
                      : `Chain Tampered at #${auditVerify.brokenAtId}`}
                  </Badge>
                )}
                <Button variant="secondary" onClick={() => void loadAdminData()}>
                  Verify Chain
                </Button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto rounded-lg border border-borderSoft">
              <table className="min-w-full divide-y divide-borderSoft text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">User</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Entity</th>
                    <th className="px-3 py-2">Hash Prefix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSoft bg-white">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2 text-ink-secondary">{log.id}</td>
                      <td className="px-3 py-2 tabular-nums text-ink-secondary">
                        {formatDateDDMMYYYY(log.event_time)}
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">
                        {log.username}
                      </td>
                      <td className="px-3 py-2 text-ink">{log.action}</td>
                      <td className="px-3 py-2 text-ink-secondary">
                        {log.entity_type} {log.entity_id && `#${log.entity_id}`}
                      </td>
                      <td className="px-3 py-2 font-mono text-ink-secondary">
                        {log.entry_hash.slice(0, 12)}…
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Modal
        open={restoreTargetFilename !== null}
        onClose={() => setRestoreTargetFilename(null)}
        title="Verify & Restore Backup (Admin Only)"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            File: <span className="font-mono text-ink">{restoreTargetFilename}</span>
          </p>

          <Input
            label="Recovery Key (Required only if restoring from a different PC)"
            value={recoveryKeyInput}
            onChange={(e) => setRecoveryKeyInput(e.target.value)}
            placeholder="PDK1-XXXX-..."
          />

          {backupPreview ? (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-semantic-success">
              <p className="font-semibold">
                Backup Verified ({formatDateDDMMYYYY(backupPreview.createdAt)})
              </p>
              <p className="text-xs text-ink">
                Records: {backupPreview.recordCounts.transactions} transaction(s),{' '}
                {backupPreview.recordCounts.customers} customer(s),{' '}
                {backupPreview.recordCounts.properties} property(ies),{' '}
                {backupPreview.recordCounts.documents} document(s).
              </p>
              <p className="text-xs text-ink-secondary">
                A safety backup of your current data will be taken automatically
                before restoring.
              </p>
            </div>
          ) : (
            <Button
              variant="secondary"
              onClick={async () => {
                if (!restoreTargetFilename) return;
                const res = await apiClient.backups.preview({
                  filename: uploadedBackupBase64 ? undefined : restoreTargetFilename,
                  rawBase64: uploadedBackupBase64 ?? undefined,
                  recoveryKey: recoveryKeyInput || undefined,
                });
                setBackupPreview(res.preview);
              }}
            >
              Verify with Recovery Key
            </Button>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => setRestoreTargetFilename(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!backupPreview || restoring}
              onClick={handleConfirmRestore}
            >
              {restoring ? 'Restoring...' : 'Confirm & Restore Data'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
