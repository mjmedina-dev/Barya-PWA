import React, { useEffect, useState } from 'react';
import { saveFile } from '../saveFile';
import { useBarya } from '../store';
import { DimeAlertDialog } from './DimePrimitives';

const column: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' };
const words: React.CSSProperties = { fontSize: 17, fontWeight: 500, color: 'var(--primary-text)' };
const small: React.CSSProperties = { fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' };

/** The occasional pop-up on opening the app. When it shows is up to `coffee.ts`. */
export const CoffeeAskDialog: React.FC<{ onBuy: () => void; onLater: () => void; onNever: () => void }> = ({ onBuy, onLater, onNever }) => (
  <DimeAlertDialog title="Enjoying Barya?" onDismiss={onLater} dismissLabel="Not Now" confirmLabel="Buy a Coffee" onConfirm={onBuy}>
    <div style={column}>
      <span aria-hidden style={{ fontSize: 52, lineHeight: 1.2 }}>☕</span>
      <span style={words}>
        Barya is free, with no ads or subscriptions. If it helps you, you can buy me a coffee. It supports me and helps me continue this project.
      </span>
      <span style={small}>Tips are optional. Every feature stays free.</span>
      <button type="button" className="pressable" onClick={onNever} style={{ ...small, minHeight: 48, minWidth: 160, borderRadius: 999 }}>
        Don&apos;t Ask Again
      </button>
    </div>
  </DimeAlertDialog>
);

const QR = './coffee_qr.png';

/** The GCash QR code. It can be saved, since a phone can't scan its own screen. */
export const CoffeeQrDialog: React.FC<{ onDismiss: () => void; onSaving?: () => void }> = ({ onDismiss, onSaving }) => {
  const { showToast } = useBarya();
  const [saving, setSaving] = useState(false);
  // Ready before the tap: Safari only opens the share sheet straight from one.
  const [image, setImage] = useState<Blob | null>(null);
  useEffect(() => {
    fetch(QR).then((r) => (r.ok ? r.blob() : null)).then(setImage).catch(() => undefined);
  }, []);
  const save = async () => {
    setSaving(true);
    onSaving?.();
    try {
      const blob = image ?? (await (await fetch(QR)).blob());
      if (await saveFile('barya-gcash-qr.png', 'image/png', blob)) showToast('QR code saved');
    } catch {
      showToast("Couldn't save the QR code");
    }
    setSaving(false);
  };
  return (
    <DimeAlertDialog title="Buy Me a Coffee" onDismiss={onDismiss} dismissLabel="Done" confirmLabel="Save QR Code" confirmDisabled={saving} onConfirm={() => void save()}>
      <div style={column}>
        <span style={words}>Thank you! Your tip supports me and helps me continue this project.</span>
        {/* On white in every theme, or scanners can't read it. */}
        <img src={QR} alt="GCash QR code" style={{ width: '100%', maxWidth: 300, aspectRatio: '1', borderRadius: 24, background: '#ffffff' }} />
        <span style={{ ...words, fontWeight: 600 }}>GCash · MA*K JU****E M.</span>
        <span style={small}>
          On this phone? Save the QR code, then upload it in GCash or another app that accepts InstaPay QR codes. Transfer fees may apply.
        </span>
      </div>
    </DimeAlertDialog>
  );
};
