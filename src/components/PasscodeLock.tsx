import React, { useEffect, useRef, useState } from 'react';
import { triggerHaptic, verifyPin } from '../analytics';
import { verifyBiometric } from '../biometric';
import { BaryaIcon } from './BaryaIcon';
import { DimeNumberPad } from './DimePrimitives';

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
  biometricCredential: string;
  hapticsEnabled: boolean;
  onUnlocked: () => void;
}

/** The four dots: an empty one is a ring and a filled one solid, both in the text colour, clear on any theme. */
export const PinDots: React.FC<{ filled: number }> = ({ filled }) => (
  <div role="img" aria-label={`${filled} of 4 digits entered`} style={{ display: 'flex', gap: 16 }}>
    {[0, 1, 2, 3].map((i) => (
      <div
        key={i}
        style={{
          width: 14, height: 14, borderRadius: 999, boxSizing: 'border-box',
          background: i < filled ? 'var(--primary-text)' : 'transparent',
          border: i < filled ? 'none' : '1.5px solid color-mix(in srgb, var(--primary-text) 45%, transparent)'
        }}
      />
    ))}
  </div>
);

/**
 * PIN pad, the same keys as logging an entry: Backspace bottom left, and the face or fingerprint where the tick would
 * be. After five wrong PINs it locks out for a while, longer each time.
 */
export const PasscodeLock: React.FC<Props> = ({ storedHash, biometricCredential, hapticsEnabled, onUnlocked }) => {
  const [entered, setEntered] = useState('');
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(Date.now());
  // Never longer than the longest lockout, even if the clock was moved.
  const [lockoutUntil, setLockoutUntil] = useState(() =>
    Math.min(Number(localStorage.getItem(LOCKOUT_KEY) ?? 0), Date.now() + MAX_LOCKOUT_MS)
  );
  const lockedOut = lockoutUntil > now;
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const asked = useRef(false);

  useEffect(() => {
    const resize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    if (!lockedOut) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [lockedOut]);

  const askBiometric = async () => {
    if (!biometricCredential) return;
    if (await verifyBiometric(biometricCredential)) {
      clearPinFailures();
      onUnlocked();
    }
  };

  // The face or fingerprint is asked for once, as the lock opens.
  useEffect(() => {
    if (biometricCredential && !asked.current) {
      asked.current = true;
      void askBiometric();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biometricCredential]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) void tapDigit(e.key);
      else if (e.key === 'Backspace') backspace();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const tapDigit = async (digit: string) => {
    if (lockedOut || checking || entered.length >= 4) return;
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

  const backspace = () => {
    if (!lockedOut && !checking) setEntered((p) => p.slice(0, -1));
  };

  // On its side a phone is too short for the keypad below the logo: they go side by side, keys sized to fit.
  const sideways = size.w > size.h && size.h < 600;
  const keysHeight = sideways ? Math.max(160, Math.min(320, size.h - 24)) : undefined;

  const header = (compact: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <BaryaIcon size={compact ? 56 : 72} label="Locked" />
      <div style={{ marginTop: 16, fontSize: 28, fontWeight: 400 }}>Barya</div>
      <div role="status" style={{ marginTop: 6, fontSize: 14, fontWeight: 400, color: wrong || lockedOut ? 'var(--alert-red)' : 'var(--subtitle-text)' }}>
        {lockedOut
          ? `Too many attempts. Try again in ${Math.max(1, Math.ceil((lockoutUntil - now) / 1000))}s.`
          : wrong
            ? 'Incorrect PIN. Try again.'
            : 'Enter your 4-digit PIN'}
      </div>
      <div style={{ height: 24 }} />
      <PinDots filled={entered.length} />
    </div>
  );

  const keypad = (
    <DimeNumberPad
      centsShiftMode
      showOperatorRow={false}
      allowDecimal={false}
      submitEnabled
      hapticsEnabled={hapticsEnabled}
      keysHeight={keysHeight}
      submitIcon={biometricCredential ? 'ic_fingerprint' : null}
      submitDescription="Use fingerprint or face"
      onDigit={(d) => void tapDigit(d)}
      onOperator={() => undefined}
      onEquals={() => undefined}
      onBackspace={backspace}
      onSubmit={() => void askBiometric()}
    />
  );

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 120, overflowY: 'auto', background: 'var(--primary-bg)', color: 'var(--primary-text)',
        padding: 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)'
      }}
    >
      {sideways ? (
        <div style={{ height: '100%', display: 'flex', alignItems: 'center', gap: 28, padding: '12px 28px' }}>
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>{header(true)}</div>
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}><div style={{ width: '100%', maxWidth: 380 }}>{keypad}</div></div>
        </div>
      ) : (
        <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '36px 28px' }}>
          <div style={{ height: 16 }} />
          {header(false)}
          <div style={{ width: '100%', maxWidth: 420 }}>{keypad}</div>
        </div>
      )}
    </div>
  );
};
