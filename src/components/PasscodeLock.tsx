import React, { useEffect, useState } from 'react';
import { DimeIcon } from '../icons';
import { triggerHaptic, verifyPin } from '../analytics';

const FAILED_KEY = 'barya_pin_failed';
const LOCKOUT_KEY = 'barya_pin_lockout_until';
const FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 15 * 60_000;

export function clearPinFailures() {
  localStorage.removeItem(FAILED_KEY);
  localStorage.removeItem(LOCKOUT_KEY);
}

interface Props {
  storedHash: string;
  hapticsEnabled: boolean;
  onUnlocked: () => void;
}

export const PasscodeLock: React.FC<Props> = ({ storedHash, hapticsEnabled, onUnlocked }) => {
  const [entered, setEntered] = useState('');
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(Date.now());
  // Never longer than the longest lockout, even if the clock was moved.
  const [lockoutUntil, setLockoutUntil] = useState(() =>
    Math.min(Number(localStorage.getItem(LOCKOUT_KEY) ?? 0), Date.now() + MAX_LOCKOUT_MS)
  );
  const lockedOut = lockoutUntil > now;

  useEffect(() => {
    if (!lockedOut) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [lockedOut]);

  const tapDigit = async (digit: string) => {
    if (lockedOut || checking || entered.length >= 4) return;
    triggerHaptic(hapticsEnabled, 8);
    setWrong(false);
    const next = entered + digit;
    setEntered(next);
    if (next.length < 4) return;
    setChecking(true);
    const ok = await verifyPin(next, storedHash);
    setChecking(false);
    if (ok) {
      clearPinFailures();
      onUnlocked();
      return;
    }
    const failed = Number(localStorage.getItem(FAILED_KEY) ?? 0) + 1;
    localStorage.setItem(FAILED_KEY, String(failed));
    if (failed % FREE_ATTEMPTS === 0) {
      const batch = Math.min(10, failed / FREE_ATTEMPTS - 1);
      const until = Date.now() + Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** batch);
      localStorage.setItem(LOCKOUT_KEY, String(until));
      setNow(Date.now());
      setLockoutUntil(until);
    }
    triggerHaptic(hapticsEnabled, 40);
    setWrong(true);
    setEntered('');
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) void tapDigit(e.key);
      else if (e.key === 'Backspace' && !checking) setEntered((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <div
      style={{
        minHeight: '100dvh',
        maxWidth: 480,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'calc(36px + env(safe-area-inset-top, 0px)) 28px calc(36px + env(safe-area-inset-bottom, 0px))',
        background: 'var(--primary-bg)',
        color: 'var(--primary-text)'
      }}
    >
      <div style={{ height: 16 }} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: 999, background: 'var(--secondary-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <DimeIcon name="ic_sf_lock" size={28} />
        </div>
        <div style={{ marginTop: 16, fontSize: 26, fontWeight: 700 }}>Barya</div>
        <div role="status" style={{ marginTop: 6, fontSize: 14, fontWeight: 500, color: wrong || lockedOut ? 'var(--alert-red)' : 'var(--subtitle-text)' }}>
          {lockedOut
            ? `Too many attempts. Try again in ${Math.max(1, Math.ceil((lockoutUntil - now) / 1000))}s.`
            : wrong
              ? 'Incorrect PIN. Try again.'
              : 'Enter your 4-digit PIN'}
        </div>
        <div style={{ display: 'flex', gap: 16, margin: '24px 0 12px' }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ width: 14, height: 14, borderRadius: 999, background: i < entered.length ? 'var(--dark-bg)' : 'var(--secondary-bg)' }} />
          ))}
        </div>
      </div>

      <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'BACK'].map((k) =>
          k === '' ? (
            <div key="gap" />
          ) : (
            <button
              key={k}
              type="button"
              disabled={lockedOut}
              aria-label={k === 'BACK' ? 'Backspace' : k}
              className="pressable"
              onClick={() => (k === 'BACK' ? !checking && setEntered((p) => p.slice(0, -1)) : void tapDigit(k))}
              style={{ height: 58, borderRadius: 22, background: 'var(--secondary-bg)', color: 'var(--primary-text)', fontSize: 20, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {k === 'BACK' ? <DimeIcon name="ic_backspace" size={24} /> : k}
            </button>
          )
        )}
      </div>
    </div>
  );
};
