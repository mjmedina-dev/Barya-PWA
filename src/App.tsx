import React, { useEffect, useRef, useState } from 'react';
import { ListOrdered, PieChart, PiggyBank, Plus, Settings } from 'lucide-react';
import { Transaction } from './types';
import { triggerHaptic } from './analytics';
import { BaryaProvider, useBarya } from './store';
import { LogScreen } from './screens/LogScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { PlanScreen } from './screens/PlanScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AddTransactionSheet } from './components/AddTransactionSheet';
import { PasscodeLock } from './components/PasscodeLock';
import { WelcomeScreen } from './components/WelcomeScreen';

type Tab = 'LOG' | 'INSIGHTS' | 'PLAN' | 'SETTINGS';

const BaryaAppInner: React.FC = () => {
  const { ready, settings, hasCompletedWelcome, toast, clearToast } = useBarya();
  const [tab, setTab] = useState<Tab>('LOG');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [locked, setLocked] = useState(false);
  const hiddenAtRef = useRef<number | null>(null);
  const initialLockChecked = useRef(false);

  // Lock on cold start if PIN is enabled
  useEffect(() => {
    if (ready && !initialLockChecked.current) {
      initialLockChecked.current = true;
      if (settings.passcode) setLocked(true);
    }
  }, [ready, settings.passcode]);

  // Auto-lock when returning from background
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAtRef.current != null) {
        const awayMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (settings.passcode && awayMs >= settings.autoLockSeconds * 1000) {
          setLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [settings.passcode, settings.autoLockSeconds]);

  if (!ready) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
        <span style={{ fontSize: 32 }}>🪙</span>
      </div>
    );
  }

  if (settings.passcode && locked) {
    return <PasscodeLock storedHash={settings.passcode} hapticsEnabled={settings.hapticsEnabled} onUnlocked={() => setLocked(false)} />;
  }

  const openNew = () => {
    triggerHaptic(settings.hapticsEnabled, 10);
    setEditingTx(null);
    setSheetOpen(true);
  };

  const openEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setSheetOpen(true);
  };

  const selectTab = (next: Tab) => {
    triggerHaptic(settings.hapticsEnabled, 6);
    setTab(next);
  };

  return (
    <div className="app-shell">
      {tab === 'LOG' && <LogScreen onAdd={openNew} onEdit={openEdit} />}
      {tab === 'INSIGHTS' && <InsightsScreen onEdit={openEdit} />}
      {tab === 'PLAN' && <PlanScreen />}
      {tab === 'SETTINGS' && <SettingsScreen />}

      {/* Floating Glass Tab Bar + Quick-Add FAB */}
      <div className="tab-bar-wrap">
        <div className="tab-bar">
          <div className="tab-pill">
            <button className={`tab-btn ${tab === 'LOG' ? 'active' : ''}`} onClick={() => selectTab('LOG')}>
              <ListOrdered size={20} />
              <span>Log</span>
            </button>
            <button className={`tab-btn ${tab === 'INSIGHTS' ? 'active' : ''}`} onClick={() => selectTab('INSIGHTS')}>
              <PieChart size={20} />
              <span>Insights</span>
            </button>
            <button className={`tab-btn ${tab === 'PLAN' ? 'active' : ''}`} onClick={() => selectTab('PLAN')}>
              <PiggyBank size={20} />
              <span>Plan</span>
            </button>
            <button className={`tab-btn ${tab === 'SETTINGS' ? 'active' : ''}`} onClick={() => selectTab('SETTINGS')}>
              <Settings size={20} />
              <span>Settings</span>
            </button>
          </div>
          <button className="fab-btn" onClick={openNew} aria-label="Add transaction">
            <Plus size={26} strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {sheetOpen && <AddTransactionSheet editing={editingTx} onClose={() => setSheetOpen(false)} />}

      {!hasCompletedWelcome && <WelcomeScreen />}

      {toast && (
        <div className="toast">
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              style={{ color: 'var(--yellow)', fontWeight: 700 }}
              onClick={() => {
                toast.undo?.();
                clearToast();
              }}
            >
              UNDO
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
