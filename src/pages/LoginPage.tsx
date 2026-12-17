import {
  CheckCircle2,
  KeyRound,
  Lock,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { PublicUser } from '@shared/schemas/auth';
import { DemoBanner } from '../components/layout/DemoBanner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { apiClient } from '../lib/apiClient';

interface LoginPageProps {
  mode: 'demo' | 'production';
  initialized: boolean;
  onAuthenticated: (user: PublicUser) => void;
}

export function LoginPage({
  mode,
  initialized,
  onAuthenticated,
}: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [setupUser, setSetupUser] = useState<PublicUser | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [savedConfirmed, setSavedConfirmed] = useState(false);

  async function handleSetupSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.auth.setup({
        username: username.trim(),
        fullName: fullName.trim(),
        password,
      });
      setSetupUser(res.user);
      setRecoveryKey(res.recoveryKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.auth.demoLogin();
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.auth.login({
        username: username.trim(),
        password,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  if (recoveryKey && setupUser) {
    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        <DemoBanner mode={mode} />
        <div className="flex flex-1 items-center justify-center p-6">
          <Card className="w-full max-w-lg space-y-5">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-saffron-soft p-2.5 text-saffron-text">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-[20px] font-semibold text-ink">
                  Save Your One-Time Recovery Key
                </h1>
                <p className="mt-1 text-sm text-ink-secondary">
                  PropertyDesk works offline without email resets. Print or write
                  down this key and store it safely—you need it to restore encrypted
                  backups on a new PC.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-amber-300 bg-saffron-soft p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-saffron-text">
                Administrator Recovery Key (Shown Once)
              </p>
              <p className="mt-2 select-all font-mono text-base font-bold tracking-wider text-ink">
                {recoveryKey}
              </p>
            </div>

            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print Recovery Key
            </Button>

            <label className="flex items-start gap-2.5 rounded-lg border border-borderSoft bg-canvas p-3 text-sm text-ink">
              <input
                type="checkbox"
                checked={savedConfirmed}
                onChange={(e) => setSavedConfirmed(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-borderSoft text-brand-600"
              />
              <span>
                I have printed or securely saved this Recovery Key. I understand it
                will not be shown again.
              </span>
            </label>

            <Button
              className="w-full"
              disabled={!savedConfirmed}
              onClick={() => onAuthenticated(setupUser)}
            >
              Continue to PropertyDesk
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <DemoBanner mode={mode} />

      <div className="grid flex-1 lg:grid-cols-12">
        {/* Deep Teal Brand Panel */}
        <div className="flex flex-col justify-between bg-sidebar p-8 text-slate-100 lg:col-span-5 lg:p-12">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 rounded-sm bg-saffron" aria-hidden="true" />
              <span className="text-xl font-semibold tracking-tight text-white">
                PropertyDesk
              </span>
            </div>
            <h2 className="mt-8 text-[28px] font-semibold leading-tight text-white">
              Property Registration &amp; Document Workspace
            </h2>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-slate-300">
              Built for daily office workflows in Rajasthan—structured party and
              property records, transparent fee calculations, Hindi deed drafting,
              manual CRN tracking, and verified backups.
            </p>
          </div>

          <ul className="mt-8 space-y-3 border-t border-sidebar-border pt-6 text-sm text-slate-200">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-saffron" />
              100% offline local database on this computer
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-saffron" />
              Separate Internal &amp; Government registration tracking
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-saffron" />
              Immutable approval snapshots &amp; encrypted backups
            </li>
          </ul>
        </div>

        {/* Sign-In Form Panel */}
        <div className="flex items-center justify-center p-6 lg:col-span-7 lg:p-12">
          <Card className="w-full max-w-md space-y-5">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-brand-50 p-2.5 text-brand-600">
                {initialized ? (
                  <Lock className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <div>
                <h1 className="text-[22px] font-semibold text-ink">
                  {initialized ? 'Sign In' : 'First-Time Setup'}
                </h1>
                <p className="text-[13px] text-ink-secondary">
                  {initialized
                    ? 'Enter your office account credentials'
                    : 'Create your Administrator account to begin'}
                </p>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-semantic-danger"
              >
                {error}
              </div>
            )}

            {mode === 'demo' && (
              <div className="space-y-2 rounded-lg border border-amber-300 bg-saffron-soft p-4">
                <p className="text-[13px] font-semibold text-saffron-text">
                  Quick Demo Access (Dummy Data Only)
                </p>
                <Button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting ? 'Opening Demo...' : 'One-Click Demo Login (Admin)'}
                </Button>
                <p className="text-center text-xs text-saffron-text">
                  Unlock password if locked:{' '}
                  <code className="font-mono font-semibold">DemoUser#2026</code>
                </p>
              </div>
            )}

            {!initialized ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <Input
                  label="Administrator Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. admin"
                  required
                  hint="Letters, numbers, _, ., - (minimum 3 characters)"
                />
                <Input
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Office Administrator"
                  required
                />
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  required
                />
                <Input
                  label="Confirm Password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  required
                />
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Setting Up Account...' : 'Create Admin Account'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <Input
                  label="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  required
                />
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                />
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Signing In...' : 'Sign In'}
                </Button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
