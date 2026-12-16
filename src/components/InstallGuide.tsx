import React, { useState } from 'react';
import { DimeIcon } from '../icons';

const SKIPPED_KEY = 'barya_install_skipped';

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ||
  // The dev server shows the iPhone's install screen on a computer at /?ios
  (import.meta.env.DEV && window.location.search === '?ios');
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
/** Other browsers on iPhone, and the ones inside apps like Messenger. */
const isSafari = () => !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|TikTok|Twitter/i.test(navigator.userAgent);

/** On an iPhone or iPad, but opened in a browser rather than from the Home Screen. */
export const canInstallOnIos = () => isIos() && !isInstalled();
/** The website itself only asks to be installed, until someone chooses to stay in the browser. */
export const shouldAskToInstall = () => canInstallOnIos() && !localStorage.getItem(SKIPPED_KEY);

const pill: React.CSSProperties = {
  display: 'flex', alignItems: 'center', height: 40, borderRadius: 999, background: 'var(--glass-tint)',
  fontSize: 15, fontWeight: 500, color: 'var(--primary-text)'
};
const pointedAt: React.CSSProperties = { boxShadow: '0 0 0 2.5px var(--badge-blue)' };

const Step: React.FC<{ n: number; title: string; text: string; children?: React.ReactNode }> = ({ n, title, text, children }) => (
  <li style={{ display: 'flex', gap: 12, padding: '12px 16px', textAlign: 'left' }}>
    <span aria-hidden style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, background: 'var(--dark-bg)', color: 'var(--light-icon)' }}>{n}</span>
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'block', fontSize: 17, fontWeight: 600, lineHeight: '28px', color: 'var(--primary-text)' }}>{title}</span>
      <span style={{ display: 'block', fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{text}</span>
      {children && <span aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>{children}</span>}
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
        <Step n={1} title="Tap •••, then Share" text="It's next to the address bar. If you already see the Share button, tap that.">
          <span style={{ ...pill, flex: 1, minWidth: 0, justifyContent: 'center', color: 'var(--subtitle-text)' }}>
            <span className="ellipsis" style={{ padding: '0 10px' }}>{window.location.hostname}</span>
          </span>
          <span style={{ ...pill, ...pointedAt, width: 40, flexShrink: 0, justifyContent: 'center' }}><DimeIcon name="ic_sf_ellipsis" size={18} /></span>
          <DimeIcon name="ic_sf_chevron_right" size={12} color="var(--subtitle-text)" />
          <span style={{ ...pill, ...pointedAt, width: 40, flexShrink: 0, justifyContent: 'center' }}><DimeIcon name="ic_sf_export" size={18} /></span>
        </Step>
        <Step n={2} title="Tap Add to Home Screen" text="Scroll down the list to find it. Not there? Tap Edit Actions at the bottom and add it.">
          <span style={{ ...pill, ...pointedAt, flex: 1, borderRadius: 12, padding: '0 12px', justifyContent: 'space-between' }}>
            Add to Home Screen
            <span style={{ width: 20, height: 20, borderRadius: 5, border: '1.8px solid currentColor', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><DimeIcon name="ic_sf_plus" size={11} /></span>
          </span>
        </Step>
        <Step n={3} title="Tap Add" text="Keep Open as Web App turned on.">
          <span style={{ ...pill, flex: 1, borderRadius: 12, padding: '0 10px 0 12px', justifyContent: 'space-between' }}>
            Open as Web App
            <span style={{ width: 42, height: 25, borderRadius: 999, padding: 2, background: 'var(--switch-green)', display: 'flex', justifyContent: 'flex-end' }}>
              <span style={{ width: 21, height: 21, borderRadius: 999, background: '#fff' }} />
            </span>
          </span>
        </Step>
        <Step n={4} title="Open Barya from its new icon" text="You'll set it up there. After opening it once online, it also works offline." />
      </ol>
    </div>
  );
};

/** What the website shows on an iPhone. Setup waits for the installed app, which can't see what's saved here. */
export const InstallScreen: React.FC<{ hasEntries: boolean; onSkip: () => void }> = ({ hasEntries, onSkip }) => (
  <div
    className="dime-page"
    style={{
      minHeight: '100dvh', maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
      padding: 'calc(24px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px))', background: 'var(--primary-bg)', color: 'var(--primary-text)'
    }}
  >
    <img src="./icon.svg" alt="" width={76} height={76} style={{ borderRadius: 18, flexShrink: 0, boxShadow: '0 8px 16px rgba(0, 0, 0, 0.25)' }} />
    <h1 style={{ margin: '18px 0 0', fontSize: 28, fontWeight: 600, lineHeight: 1.2 }}>Add Barya to your Home Screen</h1>
    <p style={{ margin: 0, padding: '8px 8px 20px', fontSize: 17, color: 'var(--subtitle-text)' }}>
      {hasEntries
        ? 'The installed app starts empty. To keep your entries, continue in the browser, tap Back Up in Settings, then restore that file in the app.'
        : 'Install it to use it like any other app. It only takes a few taps.'}
    </p>
    <InstallSteps />
    <div style={{ flex: 1, minHeight: 12 }} />
    <button
      type="button"
      onClick={() => { localStorage.setItem(SKIPPED_KEY, '1'); onSkip(); }}
      style={{ minHeight: 44, padding: '0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}
    >
      Continue in Browser
    </button>
  </div>
);
