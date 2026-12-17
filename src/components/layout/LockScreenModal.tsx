import { Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { PublicUser } from '@shared/schemas/auth';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { apiClient } from '../../lib/apiClient';

interface LockScreenModalProps {
  open: boolean;
  user: PublicUser;
  onUnlocked: (user: PublicUser) => void;
  onLogout: () => void;
}

export function LockScreenModal({
  open,
  user,
  onUnlocked,
  onLogout,
}: LockScreenModalProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.auth.unlock(password);
      setPassword('');
      onUnlocked(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} title="Screen Locked" closeable={false}>
      <form onSubmit={handleUnlock} className="space-y-4">
        <div className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
          <Lock className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-900">{user.fullName}</p>
            <p className="text-xs text-slate-600">
              @{user.username} · Your unsaved work is preserved safely underneath.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <Input
          label="Enter Password to Unlock"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoFocus
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button variant="ghost" onClick={onLogout}>
            Sign Out Instead
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Unlocking...' : 'Unlock'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
