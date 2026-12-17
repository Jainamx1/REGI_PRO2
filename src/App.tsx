import { useEffect, useState } from 'react';
import type { NavSectionId } from '@shared/constants/app';
import type { AuthStatusResponse, PublicUser } from '@shared/schemas/auth';
import type { AppInfoResponse, PingResponse } from '@shared/schemas/ipc';
import { AppShell } from './components/layout/AppShell';
import { GlobalSearchModal } from './components/layout/GlobalSearchModal';
import { LockScreenModal } from './components/layout/LockScreenModal';
import { ToastProvider } from './components/ui/Toast';
import { apiClient } from './lib/apiClient';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { FeeCalculatorPage } from './pages/FeeCalculatorPage';
import { ImportPage } from './pages/ImportPage';
import { LoginPage } from './pages/LoginPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionDetailPage } from './pages/TransactionDetailPage';
import { TransactionsListPage } from './pages/TransactionsListPage';
import { TransactionWizardPage } from './pages/TransactionWizardPage';

type TransactionViewMode =
  | { kind: 'list' }
  | { kind: 'detail'; txId: number }
  | { kind: 'wizard'; txId: number | null };

function PropertyDeskWorkspace() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [txView, setTxView] = useState<TransactionViewMode>({ kind: 'list' });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [uiTheme, setUiTheme] = useState<'light' | 'dark'>('light');

  const [appInfo, setAppInfo] = useState<AppInfoResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', uiTheme === 'dark');
  }, [uiTheme]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const [info, auth] = await Promise.all([
          apiClient.app.getInfo(),
          apiClient.auth.getStatus(),
        ]);
        if (!active) return;
        setAppInfo(info);
        setAuthStatus(auth);
        if (auth.authenticated && !auth.locked) {
          const cfg = await apiClient.settings.get();
          if (active) setUiTheme(cfg.uiTheme);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to communicate with PropertyDesk backend'
        );
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authStatus?.authenticated || authStatus.locked) return;
    const timer = window.setInterval(async () => {
      try {
        const latest = await apiClient.auth.getStatus();
        setAuthStatus(latest);
      } catch {
        // Ignore transient poll errors
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authStatus?.authenticated, authStatus?.locked]);

  useEffect(() => {
    if (!authStatus?.authenticated || authStatus.locked) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setGlobalSearchOpen(true);
      } else if (key === 'n') {
        e.preventDefault();
        setActiveSection('transactions');
        setTxView({ kind: 'wizard', txId: null });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authStatus?.authenticated, authStatus?.locked]);

  function handlePingUpdated(_ping: PingResponse) {
    // Updated cleanly inside Settings
  }

  async function handleAuthenticated(user: PublicUser) {
    setAuthStatus({
      initialized: true,
      authenticated: true,
      locked: false,
      user,
      idleTimeoutMinutes: authStatus?.idleTimeoutMinutes ?? 15,
    });
    setActiveSection('dashboard');
    setTxView({ kind: 'list' });
    try {
      const cfg = await apiClient.settings.get();
      setUiTheme(cfg.uiTheme);
    } catch {
      // Ignore
    }
  }

  async function handleLock() {
    try {
      await apiClient.auth.lock();
      setAuthStatus((prev) => (prev ? { ...prev, locked: true } : prev));
    } catch {
      // Ignore
    }
  }

  async function handleLogout() {
    try {
      await apiClient.auth.logout();
    } finally {
      setAuthStatus((prev) =>
        prev
          ? { ...prev, initialized: true, authenticated: false, locked: false, user: null }
          : prev
      );
    }
  }

  const mode = appInfo?.mode ?? 'demo';

  if (!authStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-sm text-ink-secondary">
        {loadError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-semantic-danger">
            {loadError}
          </div>
        ) : (
          'Loading PropertyDesk...'
        )}
      </div>
    );
  }

  if (!authStatus.authenticated || !authStatus.user) {
    return (
      <LoginPage
        mode={mode}
        initialized={authStatus.initialized}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const currentUser = authStatus.user;

  function openNewTransaction() {
    setActiveSection('transactions');
    setTxView({ kind: 'wizard', txId: null });
  }

  function openTransactionDetail(txId: number) {
    setActiveSection('transactions');
    setTxView({ kind: 'detail', txId });
  }

  function openTransactionWizard(txId: number | null) {
    setActiveSection('transactions');
    setTxView({ kind: 'wizard', txId });
  }

  function renderContent() {
    if (activeSection === 'dashboard') {
      return (
        <DashboardPage
          user={currentUser}
          onNewTransaction={openNewTransaction}
          onNavigate={(sec) => {
            setActiveSection(sec);
            if (sec === 'transactions') setTxView({ kind: 'list' });
          }}
          onOpenTransaction={openTransactionDetail}
        />
      );
    }
    if (activeSection === 'transactions') {
      if (txView.kind === 'detail') {
        return (
          <TransactionDetailPage
            transactionId={txView.txId}
            onBack={() => setTxView({ kind: 'list' })}
            onOpenWizard={(id) => setTxView({ kind: 'wizard', txId: id })}
          />
        );
      }
      if (txView.kind === 'wizard') {
        return (
          <TransactionWizardPage
            transactionId={txView.txId}
            onExit={() => setTxView({ kind: 'list' })}
            onSavedTransaction={(id) => setTxView({ kind: 'wizard', txId: id })}
            onViewDetail={(id) => setTxView({ kind: 'detail', txId: id })}
          />
        );
      }
      return (
        <TransactionsListPage
          onNewTransaction={openNewTransaction}
          onViewDetail={openTransactionDetail}
          onEditWizard={openTransactionWizard}
        />
      );
    }
    if (activeSection === 'customers') {
      return <CustomersPage onOpenTransaction={openTransactionDetail} />;
    }
    if (activeSection === 'properties') {
      return <PropertiesPage onOpenTransaction={openTransactionDetail} />;
    }
    if (activeSection === 'documents') {
      return <DocumentsPage />;
    }
    if (activeSection === 'calculator') {
      return <FeeCalculatorPage />;
    }
    if (activeSection === 'reports') {
      return <ReportsPage />;
    }
    if (activeSection === 'import') {
      return <ImportPage />;
    }
    return (
      <SettingsPage
        appInfo={appInfo}
        user={currentUser}
        uiTheme={uiTheme}
        onThemeChanged={setUiTheme}
        onPingUpdated={handlePingUpdated}
      />
    );
  }

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec === 'transactions') setTxView({ kind: 'list' });
        }}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        mode={mode}
        user={currentUser}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        onNewTransaction={openNewTransaction}
        onLock={handleLock}
        onLogout={handleLogout}
      >
        {renderContent()}
      </AppShell>

      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        onOpenTransaction={openTransactionDetail}
        onOpenCustomer={() => setActiveSection('customers')}
        onOpenProperty={() => setActiveSection('properties')}
      />

      <LockScreenModal
        open={authStatus.locked}
        user={currentUser}
        onUnlocked={(unlockedUser) =>
          setAuthStatus((prev) =>
            prev ? { ...prev, locked: false, user: unlockedUser } : prev
          )
        }
        onLogout={handleLogout}
      />
    </>
  );
}

export function App() {
  return (
    <ToastProvider>
      <PropertyDeskWorkspace />
    </ToastProvider>
  );
}

export default App;
