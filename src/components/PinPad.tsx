import React, { useEffect, useState } from 'react';
import { DimeIcon } from '../icons';

export const PinDots: React.FC<{ filled: number }> = ({ filled }) => (
  <div role="img" aria-label={`${filled} of 4 digits entered`} style={{ display: 'flex', gap: 16, margin: '24px 0 12px' }}>
    {[0, 1, 2, 3].map((i) => (
      <div key={i} style={{ width: 14, height: 14, borderRadius: 999, background: i < filled ? 'var(--dark-bg)' : 'var(--secondary-bg)' }} />
    ))}
  </div>
);

export const PinPad: React.FC<{ disabled?: boolean; onDigit: (d: string) => void; onBackspace: () => void }> = ({ disabled, onDigit, onBackspace }) => {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (disabled) return;
      if (/^\d$/.test(e.key)) onDigit(e.key);
      else if (e.key === 'Backspace') onBackspace();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'BACK'].map((k) =>
        k === '' ? (
          <div key="gap" />
        ) : (
          <button
            key={k}
            type="button"
            disabled={disabled}
            aria-label={k === 'BACK' ? 'Backspace' : k}
            className="pressable"
            onClick={() => (k === 'BACK' ? onBackspace() : onDigit(k))}
            style={{ height: 58, borderRadius: 22, background: 'var(--secondary-bg)', color: 'var(--primary-text)', fontSize: 20, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {k === 'BACK' ? <DimeIcon name="ic_backspace" size={24} /> : k}
          </button>
        )
      )}
    </div>
  );
};

/** Asks for a new PIN twice, so a slip of the finger can't lock anyone out. */
export const CreatePin: React.FC<{ onCreated: (pin: string) => void }> = ({ onCreated }) => {
  const [first, setFirst] = useState('');
  const [entered, setEntered] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [done, setDone] = useState(false);

  const digit = (d: string) => {
    if (done || entered.length >= 4) return;
    const next = entered + d;
    setMismatch(false);
    if (next.length < 4) return setEntered(next);
    if (!first) {
      setFirst(next);
      setEntered('');
    } else if (next === first) {
      setEntered(next);
      setDone(true);
      onCreated(next);
    } else {
      setFirst('');
      setEntered('');
      setMismatch(true);
    }
  };

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div role="status" style={{ fontSize: 17, fontWeight: 600, textAlign: 'center', color: mismatch ? 'var(--alert-red)' : 'var(--primary-text)' }}>
        {mismatch ? "The PINs didn't match. Try again." : first ? 'Enter it again to confirm' : 'Choose a 4-digit PIN'}
      </div>
      <PinDots filled={entered.length} />
      <div style={{ height: 12 }} />
      <PinPad disabled={done} onDigit={digit} onBackspace={() => setEntered((p) => p.slice(0, -1))} />
    </div>
  );
};
