import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, List, Plus, Settings, WalletCards } from 'lucide-react';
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

  useEffect(() => {
    if (ready && !initialLockChecked.current) {
      initialLockChecked.current = true;
      if (settings.passcode) setLocked(true);
    }
  }, [ready, settings.passcode]);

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
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }} />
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

      {/* Exact 1:1 DimeCustomTabBar: Log, Insights, centered 65x38 "+" capsule, Plan, Settings */}
      <nav className="dime-tabbar" aria-label="Primary navigation">
        <div className="dime-tabbar-inner">
          <button className={`dime-tab-btn ${tab === 'LOG' ? 'active' : ''}`} onClick={() => selectTab('LOG')} aria-label="Log">
            <List size={27} strokeWidth={2.2} />
          </button>
          <button className={`dime-tab-btn ${tab === 'INSIGHTS' ? 'active' : ''}`} onClick={() => selectTab('INSIGHTS')} aria-label="Insights">
            <BarChart3 size={26} strokeWidth={2.2} />
          </button>

          <div className="dime-add-capsule-wrap">
            <button className="dime-add-capsule" onClick={openNew} aria-label="Add transaction">
              <Plus size={22} strokeWidth={2.8} />
            </button>
          </div>

          <button className={`dime-tab-btn ${tab === 'PLAN' ? 'active' : ''}`} onClick={() => selectTab('PLAN')} aria-label="Plan">
            <WalletCards size={26} strokeWidth={2.1} />
          </button>
          <button className={`dime-tab-btn ${tab === 'SETTINGS' ? 'active' : ''}`} onClick={() => selectTab('SETTINGS')} aria-label="Settings">
            <Settings size={26} strokeWidth={2.1} />
          </button>
        </div>
      </nav>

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
