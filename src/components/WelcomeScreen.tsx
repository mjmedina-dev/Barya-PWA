import React, { useState } from 'react';
import { CATEGORY_COLORS, CURRENCIES, MONEY_SOURCES } from '../types';
import { useBarya } from '../store';

export const WelcomeScreen: React.FC = () => {
  const { settings, currency, updateSettings, saveStartingSetup, completeWelcome } = useBarya();
  const [step, setStep] = useState(0);
  const [accountName, setAccountName] = useState('Cash');
  const [accountBalance, setAccountBalance] = useState('');
  const [monthlyBudget, setMonthlyBudget] = useState('');

  const finish = () => {
    const bal = Number(accountBalance);
    const lim = Number(monthlyBudget);
    const accounts = accountName.trim()
      ? [{
          name: accountName.trim(),
          type: { label: MONEY_SOURCES[0].label, emoji: MONEY_SOURCES[0].emoji, source: MONEY_SOURCES[0].key },
          balance: Number.isFinite(bal) && bal > 0 ? bal : 0,
          colorHex: CATEGORY_COLORS[0],
          lastDigits: ''
        }]
      : [];
    const budget = Number.isFinite(lim) && lim > 0
      ? {
          categoryId: null,
          limitAmount: lim,
          period: 'MONTHLY' as const,
          cycleAnchor: 'STARTS_ON' as const,
          cycleDay: 1,
          source: 'CASH' as const,
          sourceAccountId: null
        }
      : null;

    if (accounts.length || budget) saveStartingSetup(budget, accounts);
    else completeWelcome();
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 70, background: 'var(--bg)',
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        padding: '32px 24px calc(28px + env(safe-area-inset-bottom, 0px))',
        maxWidth: 520, margin: '0 auto'
      }}
    >
      {step === 0 ? (
        <>
          <div style={{ marginTop: 40 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🪙</div>
            <h1 style={{ margin: '0 0 8px', fontSize: 32, letterSpacing: -0.6 }}>Welcome to Barya</h1>
            <p style={{ margin: '0 0 28px', color: 'var(--text-sub)', fontSize: 16, lineHeight: 1.45 }}>
              Know your money, down to the last coin. 100% offline, private, and stored right on your device.
            </p>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 8 }}>
              Choose your currency
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {CURRENCIES.slice(0, 8).map((c) => {
                const active = settings.currencyCode === c.code;
                return (
                  <button
                    key={c.code}
                    onClick={() => updateSettings((s) => ({ ...s, currencyCode: c.code }))}
                    className="card"
                    style={{
                      padding: '12px 6px', textAlign: 'center',
                      background: active ? 'var(--accent)' : 'var(--bg-secondary)',
                      color: active ? 'var(--accent-text)' : 'var(--text)',
                      borderColor: 'transparent'
                    }}
                  >
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{c.symbol}</div>
                    <div style={{ fontSize: 11, opacity: 0.8 }}>{c.code}</div>
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="btn-primary" onClick={() => setStep(1)}>Continue</button>
            <button className="btn-secondary" onClick={completeWelcome}>Skip setup</button>
          </div>
        </>
      ) : (
        <>
          <div style={{ marginTop: 32 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 26 }}>Quick Starting Setup</h2>
            <p style={{ margin: '0 0 22px', color: 'var(--text-sub)', fontSize: 14 }}>
              Optional — you can always add or change these later in Plan.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>First Account Name</div>
                <input className="input" value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="e.g. Cash, GCash, Bank" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Starting Balance ({currency.symbol})</div>
                <input className="input tnum" type="number" inputMode="decimal" value={accountBalance} onChange={(e) => setAccountBalance(e.target.value)} placeholder="0" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Monthly Overall Budget ({currency.symbol})</div>
                <input className="input tnum" type="number" inputMode="decimal" value={monthlyBudget} onChange={(e) => setMonthlyBudget(e.target.value)} placeholder="Optional" />
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="btn-primary" onClick={finish}>Start Tracking</button>
            <button className="btn-secondary" onClick={() => setStep(0)}>Back</button>
          </div>
        </>
      )}
    </div>
  );
};
