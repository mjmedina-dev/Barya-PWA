import React, { useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { triggerHaptic, verifyPin } from '../analytics';

interface Props {
  storedHash: string;
  hapticsEnabled: boolean;
  onUnlocked: () => void;
}

export const PasscodeLock: React.FC<Props> = ({ storedHash, hapticsEnabled, onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleDigit = async (d: string) => {
    if (checking) return;
    triggerHaptic(hapticsEnabled, 8);
    setError('');
    if (d === 'DEL') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      setChecking(true);
      const ok = await verifyPin(next, storedHash);
      setChecking(false);
      if (ok) {
        onUnlocked();
      } else {
        triggerHaptic(hapticsEnabled, 40);
        setError('Wrong PIN. Try again.');
        setPin('');
      }
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'var(--bg)'
      }}
    >
      <div
        style={{
          width: 56, height: 56, borderRadius: 18,
          background: 'var(--bg-secondary)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: 16
        }}
      >
        <Lock size={24} />
      </div>
      <h2 style={{ margin: '0 0 6px', fontSize: 22 }}>Enter PIN</h2>
      <p style={{ margin: '0 0 24px', fontSize: 14, color: error ? 'var(--danger)' : 'var(--text-sub)' }}>
        {error || 'Unlock Barya to view your ledger'}
      </p>

      <div style={{ display: 'flex', gap: 16, marginBottom: 32 }}>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              width: 14, height: 14, borderRadius: 99,
              background: i < pin.length ? 'var(--accent)' : 'var(--bg-tertiary)',
              transition: 'background 0.12s ease'
            }}
          />
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 74px)', gap: 14 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'DEL'].map((k, idx) =>
          k === '' ? (
            <div key={idx} />
          ) : (
            <button
              key={k}
              onClick={() => handleDigit(k)}
              style={{
                height: 64, borderRadius: 99,
                background: k === 'DEL' ? 'transparent' : 'var(--bg-secondary)',
                fontSize: 24, fontWeight: 600,
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              {k === 'DEL' ? <Delete size={22} /> : k}
            </button>
          )
        )}
      </div>
    </div>
  );
};
