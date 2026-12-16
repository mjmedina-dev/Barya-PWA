import React, { useEffect, useRef, useState } from 'react';
import { Transaction, TransactionType } from './types';
import { triggerHaptic } from './analytics';
import { BaryaProvider, useBarya } from './store';
import { LogScreen } from './screens/LogScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { PlanScreen } from './screens/PlanScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AddTransactionSheet } from './components/AddTransactionSheet';
import { clearPinFailures, PasscodeLock } from './components/PasscodeLock';
import { InstallScreen, shouldAskToInstall } from './components/InstallGuide';
import { Tab, TabBar } from './components/TabBar';
import { WelcomeScreen } from './components/WelcomeScreen';

const PICKER_GRACE_MS = 3 * 60_000;

const BaryaAppInner: React.FC = () => {
  const { ready, settings, hasCompletedWelcome, toast, clearToast, transactionsById } = useBarya();
  const [tab, setTab] = useState<Tab>('LOG');
  const [sheet, setSheet] = useState<{ editingId: number | null; type: TransactionType } | null>(null);
  const [askInstall, setAskInstall] = useState(shouldAskToInstall);
  // A fresh launch always asks for the PIN.
  const [locked, setLocked] = useState(true);
  const hiddenAt = useRef(0);
  const pickingUntil = useRef(0);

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

  if (!ready) return <div style={{ minHeight: '100dvh', background: 'var(--primary-bg)' }} />;

  if (askInstall) return <InstallScreen hasEntries={hasCompletedWelcome} onSkip={() => setAskInstall(false)} />;

  if (settings.passcode && locked) {
    return <PasscodeLock storedHash={settings.passcode} hapticsEnabled={settings.hapticsEnabled} onUnlocked={() => setLocked(false)} />;
  }

  const openNew = () => {
    triggerHaptic(settings.hapticsEnabled, 8);
    setSheet({ editingId: null, type: 'EXPENSE' });
  };
  const openEdit = (tx: Transaction) => setSheet({ editingId: tx.id, type: tx.type });
  const editing = sheet?.editingId != null ? transactionsById.get(sheet.editingId) ?? null : null;

  return (
    <div className="app-shell">
      <main key={tab} className="dime-page">
        {tab === 'LOG' && <LogScreen onAdd={openNew} onEdit={openEdit} />}
        {tab === 'INSIGHTS' && <InsightsScreen onEdit={openEdit} />}
        {tab === 'PLAN' && <PlanScreen />}
        {tab === 'SETTINGS' && <SettingsScreen onPickFile={() => { pickingUntil.current = Date.now() + PICKER_GRACE_MS; }} />}
      </main>

      <TabBar tab={tab} onSelect={setTab} onAdd={openNew} />

      {sheet && (sheet.editingId == null || editing) && (
        <AddTransactionSheet editing={editing} initialType={sheet.type} onClose={() => setSheet(null)} />
      )}
      {!hasCompletedWelcome && <WelcomeScreen />}

      {toast && (
        <div className="dime-snackbar" role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button type="button" style={{ fontWeight: 700, padding: '6px 4px' }} onClick={() => { toast.undo?.(); clearToast(); }}>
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
