import { BaryaIcon } from './BaryaIcon';
import React, { useState, useSyncExternalStore } from 'react';
import { DimeIcon } from '../icons';

const SKIPPED_KEY = 'barya_install_skipped';

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ||
  // The dev server shows the iPhone's install screen on a computer at /?ios
  (import.meta.env.DEV && window.location.search === '?ios');
const isAndroid = () => !isIos() && (/Android/.test(navigator.userAgent) || (import.meta.env.DEV && window.location.search === '?android'));
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
/** Browsers inside apps like Messenger, which can't install anything. */
const isInsideApp = () => /GSA\/|FBAN|FBAV|Instagram|Line\/|TikTok|Twitter|; wv\)/i.test(navigator.userAgent);
const isSafari = () => !isInsideApp() && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo/i.test(navigator.userAgent);

/** On an iPhone or iPad, but opened in a browser rather than from the Home Screen. */
export const canInstallOnIos = () => isIos() && !isInstalled();
export const canInstall = () => (isIos() || isAndroid()) && !isInstalled();
/** The website itself only asks to be installed: on iPhone until someone chooses to stay in the browser, on Android always. */
export const shouldAskToInstall = () => canInstall() && (isAndroid() || !localStorage.getItem(SKIPPED_KEY));

// ---- Android: Barya is a real app there, so the website offers the latest APK instead of installing itself ----

export const isAndroidPhone = () => isAndroid();
const RELEASES = 'https://github.com/mjmedina-dev/barya/releases/latest';
// Chrome would otherwise offer to install the website; on Android the app is the APK.
window.addEventListener('beforeinstallprompt', (e) => { if (isAndroid()) e.preventDefault(); });

/** The newest release's APK, looked up once; the releases page until it's known. */
let apk: { url: string; version: string } | null = null;
let apkLookup: Promise<void> | null = null;
const apkListeners = new Set<() => void>();
const subscribeApk = (l: () => void) => {
  apkListeners.add(l);
  apkLookup ??= fetch('https://api.github.com/repos/mjmedina-dev/barya/releases/latest')
    .then((r) => (r.ok ? r.json() : null))
    .then((release: { tag_name?: string; assets?: { name: string; browser_download_url: string }[] } | null) => {
      const file = release?.assets?.find((a) => a.name.endsWith('.apk'));
      if (file) {
        apk = { url: file.browser_download_url, version: release?.tag_name ?? '' };
        apkListeners.forEach((f) => f());
      }
    })
    .catch(() => undefined);
  return () => { apkListeners.delete(l); };
};

const AndroidDownload: React.FC = () => {
  const latest = useSyncExternalStore(subscribeApk, () => apk);
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <a className="dime-btn primary" style={{ width: '100%', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }} href={latest?.url ?? RELEASES} download>
        Download Barya for Android
      </a>
      <ol style={list}>
        <Step n={1} title="Download the app" text={latest?.version ? `Barya ${latest.version}, the latest release.` : 'The latest release.'} />
        <Step n={2} title="Open the downloaded file" text="If your phone asks, allow your browser to install unknown apps." />
        <Step n={3} title="Tap Install" text="Then open Barya from your apps." />
      </ol>
    </div>
  );
};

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

export const InstallSteps: React.FC = () => (isIos() ? <IosSteps /> : <AndroidDownload />);

/** What the website shows on a phone. On iPhone, the installed app can't see what's saved here. */
export const InstallScreen: React.FC<{ hasEntries: boolean; onSkip: () => void }> = ({ hasEntries, onSkip }) => (
  <div
    className="dime-page"
    style={{
      minHeight: '100dvh', maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
      padding: 'calc(24px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px))', background: 'var(--primary-bg)', color: 'var(--primary-text)'
    }}
  >
    <BaryaIcon size={76} style={{ flexShrink: 0 }} />
    <h1 style={{ margin: '18px 0 0', fontSize: 28, fontWeight: 600, lineHeight: 1.2 }}>{isIos() ? 'Add Barya to your Home Screen' : 'Get Barya for Android'}</h1>
    <p style={{ margin: 0, padding: '8px 8px 20px', fontSize: 17, color: 'var(--subtitle-text)' }}>
      {hasEntries && isIos()
        ? 'The installed app starts empty. To keep your entries, continue in the browser, tap Back Up in Settings, then restore that file in the app.'
        : isIos()
          ? 'Install it to use it like any other app. It only takes a few taps.'
          : 'On Android, Barya is a full app. Download it and install it in a few taps.'}
    </p>
    <InstallSteps />
    <div style={{ flex: 1, minHeight: 12 }} />
    {/* On Android the app is the APK: the website isn't offered there. */}
    {!isAndroid() && <button
      type="button"
      onClick={() => { localStorage.setItem(SKIPPED_KEY, '1'); onSkip(); }}
      style={{ minHeight: 44, padding: '0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}
    >
      Continue in Browser
    </button>}
  </div>
);
