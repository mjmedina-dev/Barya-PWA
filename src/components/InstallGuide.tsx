import React, { useState, useSyncExternalStore } from 'react';
import { DimeIcon } from '../icons';

const SKIPPED_KEY = 'barya_install_skipped';

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ||
  // The dev server shows the iPhone's install screen on a computer at /?ios
  (import.meta.env.DEV && window.location.search === '?ios');
const isAndroid = () => /Android/.test(navigator.userAgent) || (import.meta.env.DEV && window.location.search === '?android');
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
/** Browsers inside apps like Messenger, which can't install anything. */
const isInsideApp = () => /GSA\/|FBAN|FBAV|Instagram|Line\/|TikTok|Twitter|; wv\)/i.test(navigator.userAgent);
const isSafari = () => !isInsideApp() && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo/i.test(navigator.userAgent);

/** On an iPhone or iPad, but opened in a browser rather than from the Home Screen. */
export const canInstallOnIos = () => isIos() && !isInstalled();
export const canInstall = () => (isIos() || isAndroid()) && !isInstalled();
/** The website itself only asks to be installed, until someone chooses to stay in the browser. */
export const shouldAskToInstall = () => canInstall() && !localStorage.getItem(SKIPPED_KEY);

// ---- Android: the browser hands over its install dialog, sometimes a moment after the page opens ----

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let installPrompt: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

window.addEventListener('beforeinstallprompt', (e) => {
  if (!isAndroid()) return;
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  changed();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installed = true;
  changed();
});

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

const list: React.CSSProperties = { listStyle: 'none', margin: 0, padding: '4px 0', borderRadius: 22, background: 'var(--settings-bg)' };

const OpenElsewhere: React.FC<{ browser: string }> = ({ browser }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      setCopied(true);
    } catch { /* the address is still in the browser's bar */ }
  };
  return (
    <div style={{ borderRadius: 22, padding: 16, background: 'var(--settings-bg)', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
      <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--primary-text)' }}>Open this page in {browser} first. Copy the link, then paste it into {browser}.</span>
      <button type="button" className="dime-btn glass" onClick={() => void copy()}>{copied ? 'Link Copied' : 'Copy Link'}</button>
    </div>
  );
};

/** Apple's own steps for iOS 27 (support.apple.com/guide/iphone/iphea86e5236). Websites can't start this themselves. */
const IosSteps: React.FC = () => (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!isSafari() && <OpenElsewhere browser="Safari" />}
      <ol style={list}>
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

const AndroidInstall: React.FC = () => {
  const prompt = useSyncExternalStore(subscribe, () => installPrompt);
  const done = useSyncExternalStore(subscribe, () => installed);

  const install = async () => {
    if (!prompt) return;
    // Each one works only once. If it's turned down, the steps take its place.
    await prompt.prompt().catch(() => undefined);
    const choice = await prompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') installed = true;
    if (installPrompt === prompt) installPrompt = null;
    changed();
  };

  if (done) {
    return (
      <div role="status" style={{ width: '100%', borderRadius: 22, padding: 16, background: 'var(--settings-bg)', fontSize: 17, fontWeight: 500, color: 'var(--primary-text)', textAlign: 'center' }}>
        Barya is being added. Open it from your Home Screen in a moment.
      </div>
    );
  }
  if (prompt) return <button type="button" className="dime-btn primary" style={{ width: '100%' }} onClick={() => void install()}>Install Barya</button>;
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {isInsideApp() && <OpenElsewhere browser="Chrome" />}
      <ol style={list}>
        <Step n={1} title="Open the browser's menu" text="In Chrome, tap ⋮ next to the address bar.">
          <span style={{ ...pill, flex: 1, minWidth: 0, justifyContent: 'center', color: 'var(--subtitle-text)' }}>
            <span className="ellipsis" style={{ padding: '0 10px' }}>{window.location.hostname}</span>
          </span>
          <span style={{ ...pill, ...pointedAt, width: 40, flexShrink: 0, justifyContent: 'center' }}><DimeIcon name="ic_sf_ellipsis" size={18} style={{ transform: 'rotate(90deg)' }} /></span>
        </Step>
        <Step n={2} title="Tap Add to Home screen" text="Some browsers call it Install app.">
          <span style={{ ...pill, ...pointedAt, flex: 1, borderRadius: 12, padding: '0 12px' }}>Add to Home screen</span>
        </Step>
        <Step n={3} title="Tap Install" text="If it's already installed, you'll find Barya with your other apps." />
        <Step n={4} title="Open Barya from its new icon" text="After opening it once online, it also works offline." />
      </ol>
    </div>
  );
};

export const InstallSteps: React.FC = () => (isIos() ? <IosSteps /> : <AndroidInstall />);

/** What the website shows on a phone. On iPhone, the installed app can't see what's saved here. */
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
      {hasEntries && isIos()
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
