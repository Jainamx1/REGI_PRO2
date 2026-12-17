import { Lock, LogOut, Plus, Search, User } from 'lucide-react';
import type { ReactNode } from 'react';
import type { NavSectionId } from '@shared/constants/app';
import type { PublicUser } from '@shared/schemas/auth';
import { Button } from '../ui/Button';
import { DemoBanner } from './DemoBanner';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  mode: 'demo' | 'production';
  user: PublicUser;
  onOpenGlobalSearch: () => void;
  onNewTransaction: () => void;
  onLock: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  sidebarCollapsed,
  onToggleSidebar,
  mode,
  user,
  onOpenGlobalSearch,
  onNewTransaction,
  onLock,
  onLogout,
  children,
}: AppShellProps) {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      <DemoBanner mode={mode} />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          collapsed={sidebarCollapsed}
          onToggleCollapse={onToggleSidebar}
          mode={mode}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-borderSoft bg-white px-6">
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="flex w-full max-w-md items-center justify-between gap-3 rounded-lg border border-borderSoft bg-canvas px-3.5 py-2 text-left text-sm text-ink-secondary hover:border-slate-300 hover:text-ink"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                <span className="truncate">
                  Search name, mobile, plot/khasra, ref no, CRN...
                </span>
              </span>
              <kbd className="hidden rounded border border-borderSoft bg-white px-1.5 py-0.5 text-xs font-medium text-ink-secondary sm:inline-block">
                Ctrl+K
              </kbd>
            </button>

            <div className="flex shrink-0 items-center gap-2.5">
              <Button size="sm" onClick={onNewTransaction} title="Ctrl+N">
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Transaction
              </Button>

              <div className="hidden items-center gap-2 rounded-lg border border-borderSoft bg-canvas px-3 py-1.5 text-[13px] font-medium text-ink md:flex">
                <User className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                <span>{user.fullName}</span>
                <span className="rounded bg-white px-1.5 py-0.5 text-xs text-ink-secondary border border-borderSoft">
                  {user.role === 'admin' ? 'Admin' : 'Operator'}
                </span>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={onLock}
                title="Lock screen while keeping unsaved work"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Lock
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={onLogout}
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
