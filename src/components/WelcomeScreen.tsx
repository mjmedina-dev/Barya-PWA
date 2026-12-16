import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { DimeIcon, IconName } from '../icons';
import { useBarya } from '../store';
import { Account } from '../types';
import { formatCurrency, hashPin } from '../analytics';
import { APP_VERSION } from '../labels';
import { AccountEditor, AccountRow, AddAccountRow, EMPTY_ACCOUNT } from './Accounts';
import { useScrollLock } from './DimePrimitives';
import { canInstallOnIos, InstallSteps } from './InstallGuide';
import { CreatePin } from './PinPad';

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'ic_sf_list_bullet_rectangle_fill', title: 'Log your money', text: 'Add what you spend and earn in a few taps.' },
  { icon: 'ic_sf_chart_bar_xaxis', title: 'See where it goes', text: 'Insights show your spending by day, category and more.' },
  { icon: 'ic_sf_archivebox_fill', title: 'Plan ahead', text: 'Budgets, debts and goals keep you on track.' }
];

const WhiteButton: React.FC<{ label: string; disabled?: boolean; onClick: () => void }> = ({ label, disabled, onClick }) => (
  <button
    type="button"
    className="pressable"
    disabled={disabled}
    onClick={onClick}
    style={{
      width: '100%', height: 50, flexShrink: 0, borderRadius: 999, fontSize: 17, fontWeight: 600,
      background: `rgba(255, 255, 255, ${disabled ? 0.5 : 1})`,
      color: `rgba(0, 0, 0, ${disabled ? 0.45 : 1})`,
      border: '1px solid color-mix(in srgb, var(--primary-text) 8%, transparent)',
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)'
    }}
  >
    {label}
  </button>
);

const page: React.CSSProperties = {
  height: '100%',
  maxWidth: 480,
  margin: '0 auto',
  padding: 'calc(24px + env(safe-area-inset-top, 0px)) 24px calc(16px + env(safe-area-inset-bottom, 0px))',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center'
};

const heading: React.CSSProperties = { marginTop: 20, fontSize: 28, fontWeight: 600, lineHeight: 1.2, textAlign: 'center' };
const intro: React.CSSProperties = { padding: '8px 8px 0', fontSize: 17, fontWeight: 400, textAlign: 'center', color: 'var(--subtitle-text)' };

export const WelcomeScreen: React.FC = () => {
  const { currency, saveStartingSetup, updateSettings } = useBarya();
  const [step, setStep] = useState<'hello' | 'install' | 'accounts' | 'pin'>('hello');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [editing, setEditing] = useState<Account | null>(null);
  useScrollLock();

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, overflowY: 'auto', background: 'var(--primary-bg)', color: 'var(--primary-text)' }}>
      {step === 'hello' ? (
        <div className="dime-page" style={{ ...page, gap: 44 }}>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <img src="./icon.svg" alt="" width={92} height={92} style={{ borderRadius: 22, boxShadow: '0 8px 16px rgba(0, 0, 0, 0.25)' }} />
            <div style={{ marginTop: 24, fontSize: 34, fontWeight: 600, lineHeight: 1.2 }}>Barya</div>
            <div style={{ marginTop: 4, fontSize: 17, color: 'var(--subtitle-text)' }}>Version {APP_VERSION}</div>
          </div>
          <div style={{ width: '100%', minHeight: 230, padding: '0 5px', display: 'flex', flexDirection: 'column', gap: 24 }}>
            {FEATURES.map((f, i) => (
              <div key={f.title} className="welcome-feature" style={{ display: 'flex', gap: 16, animationDelay: `${160 * (i + 1)}ms` }}>
                <div
                  style={{
                    width: 48, height: 48, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--primary-bg)', border: '1px solid color-mix(in srgb, var(--primary-text) 8%, transparent)', boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)'
                  }}
                >
                  <DimeIcon name={f.icon} size={24} />
                </div>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{f.title}</div>
                  <div style={{ marginTop: 4, fontSize: 17, fontWeight: 400, color: 'var(--subtitle-text)' }}>{f.text}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          <WhiteButton label="Get Started" onClick={() => setStep(canInstallOnIos() ? 'install' : 'accounts')} />
        </div>
      ) : step === 'install' ? (
        <div key="install" className="dime-page" style={page}>
          <div style={{ flex: 1, width: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <img src="./icon.svg" alt="" width={64} height={64} style={{ marginTop: 8, borderRadius: 16, flexShrink: 0 }} />
            <div style={heading}>Put Barya on your Home Screen</div>
            <div style={intro}>Install it first, then set it up from the new icon. The app and Safari keep separate data.</div>
            <div style={{ width: '100%', margin: '20px 0' }}><InstallSteps /></div>
          </div>
          <button type="button" className="dime-btn glass" style={{ flexShrink: 0 }} onClick={() => setStep('accounts')}>Use in Browser Instead</button>
        </div>
      ) : step === 'pin' ? (
        <div key="pin" className="dime-page" style={page}>
          <div style={{ flex: 1, width: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ marginTop: 8, width: 64, height: 64, flexShrink: 0, borderRadius: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'color-mix(in srgb, var(--primary-text) 8%, transparent)' }}>
              <DimeIcon name="ic_sf_lock" size={30} />
            </div>
            <div style={heading}>Lock Barya with a PIN?</div>
            <div style={intro}>You&apos;ll enter it when you open the app. A forgotten PIN can&apos;t be recovered.</div>
            <div style={{ width: '100%', margin: '24px 0 16px' }}>
              <CreatePin
                onCreated={async (pin) => {
                  const passcode = await hashPin(pin);
                  updateSettings((s) => ({ ...s, passcode }));
                  saveStartingSetup(null, accounts);
                }}
              />
            </div>
          </div>
          <button type="button" className="dime-btn glass" style={{ flexShrink: 0 }} onClick={() => saveStartingSetup(null, accounts)}>Not Now</button>
        </div>
      ) : (
        <div key="accounts" className="dime-page" style={page}>
          <div style={{ flex: 1, width: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ marginTop: 8, width: 64, height: 64, flexShrink: 0, borderRadius: 18, fontSize: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'color-mix(in srgb, var(--primary-text) 8%, transparent)' }}>👛</div>
            <div style={{ marginTop: 20, fontSize: 28, fontWeight: 600, textAlign: 'center' }}>Where&apos;s your money?</div>
            <div style={{ padding: '8px 8px 0', fontSize: 17, fontWeight: 400, textAlign: 'center', color: 'var(--subtitle-text)' }}>
              Add your wallets, cards and e-wallets. What you spend comes out of them, and what you earn goes in.
            </div>
            <div style={{ width: '100%', margin: '24px 0 20px', padding: '12px 0', borderRadius: 22, background: 'var(--settings-bg)' }}>
              {accounts.length > 0 && (
                <div style={{ padding: '6px 16px' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Total Balance</div>
                  <div style={{ fontSize: 34, fontWeight: 600 }}>{formatCurrency(accounts.reduce((s, a) => s + a.balance, 0), currency)}</div>
                </div>
              )}
              {accounts.map((a) => <AccountRow key={a.id} account={a} onClick={() => setEditing(a)} />)}
              <AddAccountRow onClick={() => setEditing(EMPTY_ACCOUNT)} />
            </div>
          </div>
          <WhiteButton label={accounts.length ? 'Continue' : 'Add an account to continue'} disabled={!accounts.length} onClick={() => setStep('pin')} />
        </div>
      )}
      {editing && (
        <AccountEditor
          initial={editing}
          others={accounts}
          onDismiss={() => setEditing(null)}
          onSave={(a) => {
            setAccounts((list) => (a.id ? list.map((x) => (x.id === a.id ? a : x)) : [...list, { ...a, id: Math.max(0, ...list.map((x) => x.id)) + 1 }]));
            setEditing(null);
          }}
          onDelete={editing.id ? () => { setAccounts((list) => list.filter((x) => x.id !== editing.id)); setEditing(null); } : undefined}
        />
      )}
    </div>,
    document.body
  );
};
