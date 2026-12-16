import React, { useState } from 'react';
import { DimeIcon, IconName } from '../icons';

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
/** Other browsers on iPhone, and the ones inside apps like Messenger. */
const isSafari = () => !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|TikTok|Twitter/i.test(navigator.userAgent);

/** On an iPhone or iPad, but opened in a browser rather than from the Home Screen. */
export const canInstallOnIos = () => isIos() && !isInstalled();

const Step: React.FC<{ n: number; icons?: IconName[]; title: string; text: string }> = ({ n, icons = [], title, text }) => (
  <li style={{ display: 'flex', gap: 12, padding: '12px 16px', textAlign: 'left' }}>
    <span aria-hidden style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, background: 'var(--dark-bg)', color: 'var(--light-icon)' }}>{n}</span>
    <span style={{ flex: 1, minWidth: 0 }}>
      <span className="row" style={{ gap: 8, minHeight: 28, fontSize: 17, fontWeight: 600, color: 'var(--primary-text)' }}>
        {title}
        {icons.map((i) => <DimeIcon key={i} name={i} size={18} />)}
      </span>
      <span style={{ display: 'block', fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{text}</span>
    </span>
  </li>
);

/** Apple's own steps for iOS 27 (support.apple.com/guide/iphone/iphea86e5236). Websites can't start this themselves. */
export const InstallSteps: React.FC = () => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      setCopied(true);
    } catch { /* the address is still in the browser's bar */ }
  };
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!isSafari() && (
        <div style={{ borderRadius: 22, padding: 16, background: 'var(--settings-bg)', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
          <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--primary-text)' }}>Open this page in Safari first. Copy the link, then paste it into Safari.</span>
          <button type="button" className="dime-btn glass" onClick={() => void copy()}>{copied ? 'Link Copied' : 'Copy Link'}</button>
        </div>
      )}
      <ol style={{ listStyle: 'none', margin: 0, padding: '4px 0', borderRadius: 22, background: 'var(--settings-bg)' }}>
        <Step n={1} icons={['ic_sf_export']} title="Tap •••, then Share" text="It's next to the address bar. If you already see the Share button, tap that." />
        <Step n={2} icons={['ic_sf_plus']} title="Add to Home Screen" text="Scroll down the list to find it. Not there? Tap Edit Actions at the bottom and add it." />
        <Step n={3} title="Tap Add" text="Keep Open as Web App turned on, so Barya opens full screen." />
        <Step n={4} title="Open Barya" text="Use the new icon once while you're online. After that it works offline." />
      </ol>
    </div>
  );
};
