import React, { useEffect, useRef, useState } from 'react';
import { Transaction, TransactionType } from './types';
import { triggerHaptic } from './analytics';
import { BaryaProvider, useBarya } from './store';
import { LogScreen } from './screens/LogScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { PlanScreen, PlanTarget } from './screens/PlanScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AddTransactionSheet } from './components/AddTransactionSheet';
import { clearPinFailures, PasscodeLock } from './components/PasscodeLock';
import { InstallScreen, shouldAskToInstall } from './components/InstallGuide';
import { Tab, TabBar } from './components/TabBar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { CoffeeAskDialog, CoffeeQrDialog } from './components/CoffeeDialogs';
import { opened, saveCoffee, shouldAsk } from './coffee';
import { checkReminders } from './reminders';

const PICKER_GRACE_MS = 3 * 60_000;

const BaryaAppInner: React.FC = () => {
  const app = useBarya();
  const { ready, settings, hasCompletedWelcome, toast, clearToast, transactionsById } = app;
  const [tab, setTab] = useState<Tab>('LOG');
  const [sheet, setSheet] = useState<{ editingId: number | null; type: TransactionType } | null>(null);
  const [askInstall, setAskInstall] = useState(shouldAskToInstall);
  // A fresh launch always asks for the PIN.
  const [locked, setLocked] = useState(true);
  const [planTarget, setPlanTarget] = useState<PlanTarget | null>(null);
  const hiddenAt = useRef(0);
  const pickingUntil = useRef(0);
  const [coffee, setCoffee] = useState<'ask' | 'qr' | null>(null);
  const coffeeChecked = useRef(false);
  /** Opened from a shortcut or a notification, to do something. */
  const sentHere = useRef(new URLSearchParams(location.search).has('open'));

  useEffect(() => {
    if (ready && !settings.passcode) {
      setLocked(false);
      clearPinFailures();
    }
  }, [ready, settings.passcode]);

  useEffect(() => {
    const onVis = () => {
      const now = Date.now();
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = now;
        return;
      }
      const since = hiddenAt.current;
      const picking = now < pickingUntil.current;
      hiddenAt.current = 0;
      pickingUntil.current = 0;
      if (since && settings.passcode && !picking && (now < since || now - since >= settings.autoLockSeconds * 1000)) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [settings.passcode, settings.autoLockSeconds]);

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  // Development only: ?seed fills the app with sample entries, accounts, budgets, debts and goals.
  useEffect(() => {
    if (!import.meta.env.DEV || !ready || !new URLSearchParams(location.search).has('seed')) return;
    history.replaceState(null, '', location.pathname);
    app.loadSampleData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // A tapped notification or home-screen shortcut says where to go: ?open=log, insights, budgets, debts, settings,
  // new-budget, add-expense or add-income.
  useEffect(() => {
    const go = (where: string | null) => {
      if (!where) return;
      if (where === 'log') setTab('LOG');
      else if (where === 'insights') setTab('INSIGHTS');
      else if (where === 'settings') setTab('SETTINGS');
      // Home-screen shortcuts: the entry sheet opens (after unlocking, when a PIN is set).
      else if (where === 'add-expense' || where === 'add-income') setSheet({ editingId: null, type: where === 'add-income' ? 'INCOME' : 'EXPENSE' });
      else if (where === 'budgets' || where === 'debts' || where === 'new-budget') {
        setTab('PLAN');
        setPlanTarget(where);
      }
    };
    const params = new URLSearchParams(location.search);
    if (params.has('open')) {
      go(params.get('open'));
      history.replaceState(null, '', location.pathname);
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'barya-open' && typeof e.data.url === 'string') go(new URL(e.data.url, location.href).searchParams.get('open'));
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  // Reminders that came due while Barya was away, then every minute while it's open.
  const reminderData = useRef(app);
  reminderData.current = app;
  useEffect(() => {
    if (!ready || !hasCompletedWelcome) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const a = reminderData.current;
      checkReminders({ settings: a.settings, budgets: a.budgets, transactions: a.transactions, categoriesById: a.categoriesById, debts: a.debts, lastBackupAt: a.lastBackupAt });
    };
    check();
    const timer = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ready, hasCompletedWelcome, app.budgets, app.transactions, app.debts]);

  // The coffee pop-up: at most once per launch, after any lock, and never when a shortcut or notification opened the app.
  const inUse = ready && hasCompletedWelcome && !askInstall && !(settings.passcode && locked);
  const idle = useRef(true);
  idle.current = tab === 'LOG' && !sheet;
  useEffect(() => {
    if (!inUse || coffeeChecked.current) return;
    const state = saveCoffee((s) => opened(s, app.today));
    if (sentHere.current || !shouldAsk(state, app.today)) {
      coffeeChecked.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      coffeeChecked.current = true;
      // Someone already doing something isn't interrupted; it can wait for another launch.
      if (!idle.current || document.querySelector('[role=dialog]')) return;
      setCoffee('ask');
      saveCoffee((s) => ({ ...s, lastAsked: app.today }));
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inUse]);
  const buyCoffee = () => {
    saveCoffee((s) => ({ ...s, qrOpened: app.today }));
    setCoffee('qr');
  };
  const onPickFile = () => { pickingUntil.current = Date.now() + PICKER_GRACE_MS; };

  if (!ready) return <div style={{ minHeight: '100dvh', background: 'var(--primary-bg)' }} />;

  if (askInstall) return <InstallScreen hasEntries={hasCompletedWelcome} onSkip={() => setAskInstall(false)} />;

  if (settings.passcode && locked) {
    return (
      <PasscodeLock
        storedHash={settings.passcode}
        biometricCredential={settings.biometricUnlock ? settings.biometricCredential : ''}
        hapticsEnabled={settings.hapticsEnabled}
        onUnlocked={() => setLocked(false)}
      />
    );
  }

  const openNew = (type: TransactionType = 'EXPENSE') => {
    triggerHaptic(settings.hapticsEnabled, 8);
    setSheet({ editingId: null, type });
  };
  const openEdit = (tx: Transaction) => setSheet({ editingId: tx.id, type: tx.type });
  const editing = sheet?.editingId != null ? transactionsById.get(sheet.editingId) ?? null : null;

  return (
    <div className="app-shell">
      <main key={tab} className="dime-page">
        {tab === 'LOG' && <LogScreen onAdd={() => openNew()} onEdit={openEdit} />}
        {tab === 'INSIGHTS' && <InsightsScreen onEdit={openEdit} />}
        {tab === 'PLAN' && <PlanScreen target={locked ? null : planTarget} onTargetHandled={() => setPlanTarget(null)} />}
        {tab === 'SETTINGS' && <SettingsScreen onPickFile={onPickFile} onBuyCoffee={buyCoffee} />}
      </main>

      <TabBar tab={tab} onSelect={setTab} onAdd={openNew} incomeTracking={settings.incomeTracking} onLongPress={() => triggerHaptic(settings.hapticsEnabled, 20)} />

      {sheet && (sheet.editingId == null || editing) && (
        <AddTransactionSheet editing={editing} initialType={sheet.type} onClose={() => setSheet(null)} />
      )}
      {!hasCompletedWelcome && <WelcomeScreen />}
      {coffee === 'ask' && (
        <CoffeeAskDialog onBuy={buyCoffee} onLater={() => setCoffee(null)} onNever={() => { saveCoffee((s) => ({ ...s, off: true })); setCoffee(null); }} />
      )}
      {coffee === 'qr' && <CoffeeQrDialog onDismiss={() => setCoffee(null)} onSaving={onPickFile} />}

      {toast && (
        <div className="dime-snackbar" role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button type="button" onClick={() => { toast.undo?.(); clearToast(); }}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <BaryaProvider>
    <BaryaAppInner />
  </BaryaProvider>
);

export default App;
