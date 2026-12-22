import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DimeIcon, IconName } from '../icons';
import { useBarya } from '../store';
import { Account, Category, TransactionType } from '../types';
import { formatCurrency, hashPin } from '../analytics';
import { biometricAvailable, enrollBiometric } from '../biometric';
import { notificationsSupported, requestNotifications } from '../reminders';
import { TYPE_OPTIONS } from '../labels';
import { AccountEditor, AccountRow, EMPTY_ACCOUNT } from './Accounts';
import { BaryaIcon } from './BaryaIcon';
import { CategoryEmojiTile, DeleteDialog, DimeAlertDialog, GlassSegmentedPicker, NewCategoryDialog, useScrollLock } from './DimePrimitives';
import { ThemePicker } from './ThemePicker';

type Step = 'WELCOME' | 'THEME' | 'ACCOUNTS' | 'CATEGORIES' | 'REMINDERS' | 'BIOMETRICS';

/** Where setup was left, so closing the app partway goes on from there instead of skipping the rest. */
const STEP_KEY = 'barya_welcome_step';
/** The accounts entered so far, kept until Continue saves them. */
const DRAFT_KEY = 'barya_welcome_accounts';
/** The accounts Continue saved, replaced if the user comes back to the page and continues again. */
const SAVED_KEY = 'barya_welcome_saved_ids';

const read = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* ignore */ }
};
const clearSetup = () => [STEP_KEY, DRAFT_KEY, SAVED_KEY].forEach((k) => localStorage.removeItem(k));

const FEATURES: { icon: IconName; header: string; subtitle: string }[] = [
  { icon: 'ic_sf_list_bullet_rectangle_fill', header: 'Track Your Spending', subtitle: 'Record expenses and income in a few taps.' },
  { icon: 'ic_sf_chart_bar_xaxis', header: 'Understand Your Spending', subtitle: 'Insights break down your spending by day, category and more.' },
  { icon: 'ic_sf_archivebox_fill', header: 'Plan Ahead', subtitle: 'Manage budgets, debts and savings goals in one place.' }
];

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What untinted iOS glass looks like over a plain page: its fill, a soft shadow and a faint rim. */
const clearGlass = (radius: number | string, fill = 'var(--primary-bg)'): React.CSSProperties => ({
  background: fill,
  borderRadius: radius,
  border: '1px solid color-mix(in srgb, var(--primary-text) 8%, transparent)',
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.2)'
});

/** Dime's white glass button, white in either appearance. */
const WhiteButton: React.FC<{ label: string; disabled?: boolean; onClick: () => void; style?: React.CSSProperties }> = ({ label, disabled, onClick, style }) => (
  <button
    type="button"
    className="pressable"
    disabled={disabled}
    onClick={onClick}
    style={{
      width: '100%', height: 50, flexShrink: 0, fontSize: 17, fontWeight: 600,
      ...clearGlass(999, `rgba(255, 255, 255, ${disabled ? 0.6 : 1})`),
      color: `rgba(0, 0, 0, ${disabled ? 0.8 : 1})`,
      ...style
    }}
  >
    {label}
  </button>
);

/** Clear of the bars and any camera cut-out, and no wider than reads well on a tablet or on its side. */
const page: React.CSSProperties = {
  minHeight: '100%',
  maxWidth: 560,
  margin: '0 auto',
  padding: 'calc(24px + env(safe-area-inset-top, 0px)) calc(24px + env(safe-area-inset-right, 0px)) calc(16px + env(safe-area-inset-bottom, 0px)) calc(24px + env(safe-area-inset-left, 0px))',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center'
};
const scroller: React.CSSProperties = { flex: 1, minHeight: 0, width: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' };
const title: React.CSSProperties = { marginTop: 24, fontSize: 28, fontWeight: 600, lineHeight: 1.2, textAlign: 'center' };
const intro: React.CSSProperties = { padding: '8px 8px 0', fontSize: 17, fontWeight: 400, textAlign: 'center', color: 'var(--subtitle-text)' };

/** A phone on its side: the pages leave out their big icon, so what there is to do stays in view. */
function useShortScreen() {
  const [short, setShort] = useState(() => window.innerHeight < 480);
  useEffect(() => {
    const update = () => setShort(window.innerHeight < 480);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return short;
}

const PageIcon: React.FC<{ icon: IconName }> = ({ icon }) => {
  const short = useShortScreen();
  if (short) return null;
  return (
    <div style={{ marginTop: 12, width: 84, height: 84, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...clearGlass(24) }}>
      <DimeIcon name={icon} size={38} />
    </div>
  );
};

/** The first-launch cover: the welcome page, the theme, the starting accounts and categories, then reminders and the lock. */
export const WelcomeScreen: React.FC = () => {
  const { completeWelcome } = useBarya();
  const [step, setStep] = useState<Step>(() => read<Step>(STEP_KEY, 'WELCOME'));
  const [introPlayed, setIntroPlayed] = useState(false);
  const [canBiometric, setCanBiometric] = useState(false);
  useScrollLock();
  useEffect(() => write(STEP_KEY, step), [step]);
  useEffect(() => { void biometricAvailable().then(setCanBiometric); }, []);

  const finish = () => {
    clearSetup();
    completeWelcome();
  };
  const back = () =>
    setStep((s) => ({ WELCOME: 'WELCOME', THEME: 'WELCOME', ACCOUNTS: 'THEME', CATEGORIES: 'ACCOUNTS', REMINDERS: 'CATEGORIES', BIOMETRICS: 'REMINDERS' } as const)[s]);

  // Back goes to the page before, on every page but the first: the phone's Back gesture as well as the button.
  useEffect(() => {
    if (step === 'WELCOME') return;
    history.pushState({ welcome: step }, '');
    const onPop = () => back();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [step]);

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, overflowY: 'auto', background: 'var(--primary-bg)', color: 'var(--primary-text)' }}>
      <div key={step} className="welcome-step" style={{ height: '100%' }}>
        {step === 'WELCOME' && (
          <WelcomePage intro={!introPlayed && !reducedMotion()} onStart={() => { setIntroPlayed(true); setStep('THEME'); }} />
        )}
        {step === 'THEME' && <ThemePage onNext={() => setStep('ACCOUNTS')} />}
        {step === 'ACCOUNTS' && <AccountsPage onNext={() => setStep('CATEGORIES')} />}
        {step === 'CATEGORIES' && <CategoriesPage onNext={() => setStep('REMINDERS')} />}
        {step === 'REMINDERS' && (
          // Nothing to ask on a phone with no fingerprint or face set up.
          <RemindersPage onNext={() => (canBiometric ? setStep('BIOMETRICS') : finish())} />
        )}
        {step === 'BIOMETRICS' && <BiometricsPage onFinish={finish} />}
      </div>
      {step !== 'WELCOME' && (
        <button
          type="button"
          aria-label="Back"
          className="dime-glass-circle pressable welcome-back"
          onClick={() => history.back()}
          style={{
            position: 'fixed', zIndex: 61, width: 44, height: 44,
            top: 'calc(8px + env(safe-area-inset-top, 0px))', left: 'calc(12px + env(safe-area-inset-left, 0px))'
          }}
        >
          <DimeIcon name="ic_sf_chevron_left" size={18} />
        </button>
      )}
    </div>,
    document.body
  );
};

/**
 * Dime's welcome page. With [intro], the logo first fades in and rises in the middle of the page, half as big again,
 * then glides up into its place while the rest of the page appears.
 */
const WelcomePage: React.FC<{ intro: boolean; onStart: () => void }> = ({ intro, onStart }) => {
  const [shown, setShown] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  // 'center': in the middle, still hidden; 'rise': fading in and rising there; 'travel': gliding into place; 'done'.
  const [phase, setPhase] = useState<'center' | 'rise' | 'travel' | 'done'>(intro ? 'center' : 'done');
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    if (!intro) return;
    const pageBox = pageRef.current!.getBoundingClientRect();
    const logoBox = logoRef.current!.getBoundingClientRect();
    setOffset(pageBox.top + pageBox.height / 2 - (logoBox.top + logoBox.height / 2));
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPhase('rise')));
    const t1 = window.setTimeout(() => setPhase('travel'), 700 + 250);
    const t2 = window.setTimeout(() => setPhase('done'), 700 + 250 + 1100);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [intro]);

  useEffect(() => {
    if (phase !== 'done' && phase !== 'travel') return;
    if (shown >= FEATURES.length) return;
    const t = window.setTimeout(() => setShown((n) => n + 1), phase === 'travel' ? 700 : 160);
    return () => window.clearTimeout(t);
  }, [phase, shown]);

  // While it moves, the logo is drawn at its largest (138) and only ever scaled down, so it stays sharp.
  const big = 138;
  const settled = phase === 'done';
  const logoTransform =
    phase === 'center' ? `translateY(${offset + 40}px) scale(${(2 / 3) * 1.5 * 0.6})`
      : phase === 'rise' ? `translateY(${offset}px) scale(${(2 / 3) * 1.5})`
        : 'translateY(0) scale(0.6667)';
  const logoTransition =
    phase === 'rise' ? 'transform 700ms cubic-bezier(0.4, 0, 0.2, 1), opacity 700ms cubic-bezier(0.4, 0, 0.2, 1)'
      : phase === 'travel' ? 'transform 1100ms cubic-bezier(0.25, 1, 0.4, 1)'
        : 'none';
  const rest: React.CSSProperties = intro
    ? { opacity: phase === 'travel' || phase === 'done' ? 1 : 0, transition: 'opacity 900ms ease' }
    : {};

  return (
    <div ref={pageRef} className="dime-page" style={{ ...page, gap: 44, height: '100%' }}>
      {/* Centred; scrolls on a screen too short for it, so the button stays in view. */}
      <div style={{ ...scroller, justifyContent: 'center', gap: 44 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div ref={logoRef} style={{ width: 92, height: 92, position: 'relative', flexShrink: 0 }}>
            {settled ? (
              <BaryaIcon size={92} />
            ) : (
              <div
                style={{
                  position: 'absolute', left: (92 - big) / 2, top: (92 - big) / 2, width: big, height: big,
                  transform: logoTransform, transition: logoTransition, opacity: phase === 'center' ? 0 : 1,
                  willChange: 'transform, opacity'
                }}
              >
                <BaryaIcon size={big} />
              </div>
            )}
          </div>
          <div style={{ marginTop: 24, fontSize: 34, fontWeight: 600, lineHeight: 1.2, ...rest }}>Barya</div>
          <div style={{ marginTop: 4, fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)', textAlign: 'center', ...rest }}>
            Know your money, down to the last coin
          </div>
        </div>
        <div style={{ width: '100%', minHeight: 230, padding: '0 5px', display: 'flex', flexDirection: 'column', gap: 24, ...rest }}>
          {FEATURES.map((f, i) => (
            <div key={f.header} className={i < shown ? 'welcome-feature' : undefined} style={{ display: 'flex', gap: 16, visibility: i < shown ? 'visible' : 'hidden' }}>
              <div style={{ width: 48, height: 48, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...clearGlass(14) }}>
                <DimeIcon name={f.icon} size={24} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 20, fontWeight: 600 }}>{f.header}</div>
                <div style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>{f.subtitle}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <WhiteButton label="Get Started" onClick={onStart} style={rest} />
    </div>
  );
};

/** Choosing a theme, with the real Log screen previewing it on a small phone. */
const ThemePage: React.FC<{ onNext: () => void }> = ({ onNext }) => {
  const { settings, updateSettings } = useBarya();
  return (
    <div className="dime-page" style={{ ...page, height: '100%', paddingTop: 'calc(16px + env(safe-area-inset-top, 0px))' }}>
      <div style={{ ...scroller }}>
        <div style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.2, textAlign: 'center' }}>Choose your look</div>
        <div style={{ ...intro, padding: '4px 0 16px' }}>You can change this in Settings anytime.</div>
        <ThemePicker fill selected={settings.themeMode} onSelect={(themeMode) => updateSettings((s) => ({ ...s, themeMode }))} />
      </div>
      <WhiteButton label="Continue" onClick={onNext} />
    </div>
  );
};

/**
 * The accounts money is kept in. Spending and income logged later move their balances; budgets are set separately
 * in Plan. With none, the user can go on and add them later.
 */
const AccountsPage: React.FC<{ onNext: () => void }> = ({ onNext }) => {
  const { currency, saveStartingSetup } = useBarya();
  const [accounts, setAccounts] = useState<Account[]>(() => read<Account[]>(DRAFT_KEY, []));
  const [editing, setEditing] = useState<Account | null>(null);
  const leaving = useRef(false);
  const keep = (list: Account[]) => {
    setAccounts(list);
    write(DRAFT_KEY, list);
  };

  return (
    <div className="dime-page" style={{ ...page, height: '100%' }}>
      <div style={scroller}>
        <PageIcon icon="ic_wallet" />
        <div style={title}>Set Up Your Accounts</div>
        <div style={intro}>Add your wallets, cards and e-wallets. What you spend comes out of them, and what you earn goes in.</div>
        <div style={{ width: '100%', margin: '24px 0 20px', padding: '12px 0', borderRadius: 22, background: 'var(--settings-bg)' }}>
          {accounts.length > 0 && (
            <div style={{ padding: '6px 16px' }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Total Balance</div>
              <div style={{ marginTop: 2, fontSize: 34, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {formatCurrency(accounts.reduce((s, a) => s + a.balance, 0), currency)}
              </div>
            </div>
          )}
          {accounts.map((a) => <AccountRow key={a.id} account={a} onClick={() => setEditing(a)} />)}
          <AddRow label="Add Account" onClick={() => setEditing(EMPTY_ACCOUNT)} />
        </div>
      </div>
      <WhiteButton
        label={accounts.length ? 'Continue' : 'Set Up Later'}
        onClick={() => {
          // A second tap mustn't save the accounts twice.
          if (leaving.current) return;
          leaving.current = true;
          const ids = saveStartingSetup(null, accounts.map(({ id: _id, ...a }) => a), read<number[]>(SAVED_KEY, []));
          write(SAVED_KEY, ids);
          onNext();
        }}
      />
      {editing && (
        <AccountEditor
          initial={editing}
          others={accounts}
          onDismiss={() => setEditing(null)}
          onSave={(a) => {
            keep(a.id ? accounts.map((x) => (x.id === a.id ? a : x)) : [...accounts, { ...a, id: Math.max(0, ...accounts.map((x) => x.id)) + 1 }]);
            setEditing(null);
          }}
          onDelete={editing.id ? () => { keep(accounts.filter((x) => x.id !== editing.id)); setEditing(null); } : undefined}
        />
      )}
    </div>
  );
};

const AddRow: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button type="button" onClick={onClick} className="pressable-row" style={{ width: '100%', minHeight: 64, padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
    <span style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 500, background: 'color-mix(in srgb, var(--primary-text) 8%, transparent)' }}>+</span>
    <span style={{ fontSize: 17, fontWeight: 500 }}>{label}</span>
  </button>
);

/** The categories entries are sorted into, ready to be renamed, recoloured, removed or added to. Changes are saved at once. */
const CategoriesPage: React.FC<{ onNext: () => void }> = ({ onNext }) => {
  const { categories, addCategory, updateCategory, deleteCategory } = useBarya();
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [editing, setEditing] = useState<Category | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  // The app's own categories (debts, managed funds) aren't the user's to change.
  const shown = categories.filter((c) => c.type === type && !c.systemKey);

  return (
    <div className="dime-page" style={{ ...page, height: '100%' }}>
      <div style={scroller}>
        <PageIcon icon="ic_sf_circle_grid_2x2_fill" />
        <div style={title}>Set Up Your Categories</div>
        <div style={{ ...intro, paddingBottom: 24 }}>Tap a category to change its name, icon or color. Remove the ones you don&apos;t need, or add your own.</div>
        <GlassSegmentedPicker value={type} options={TYPE_OPTIONS} onSelect={setType} />
        <div style={{ width: '100%', margin: '16px 0 20px', padding: '12px 0', borderRadius: 22, background: 'var(--settings-bg)' }}>
          <AddRow label="Add Category" onClick={() => setAdding(true)} />
          {shown.map((c) => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', minHeight: 64 }}>
              <button type="button" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)} className="pressable-row" style={{ flex: 1, minWidth: 0, minHeight: 64, padding: '6px 0 6px 16px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
                <CategoryEmojiTile emoji={c.emoji} colorHex={c.colorHex} size={44} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
              </button>
              {/* Every entry needs a category, so the last one stays. */}
              {shown.length > 1 && (
                <button type="button" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)} className="pressable" style={{ width: 48, height: 48, marginRight: 4, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--subtitle-text)' }}>
                  <DimeIcon name="ic_sf_trash" size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      <WhiteButton label="Continue" onClick={onNext} />
      {adding && (
        <NewCategoryDialog initialType={type} onDismiss={() => setAdding(false)} onSave={(c) => { setAdding(false); setType(c.type); addCategory({ ...c, isDefault: false }); }} />
      )}
      {editing && (
        // Once changed it's the user's own, so Settings lets them change it again.
        <NewCategoryDialog initialType={editing.type} editing={editing} onDismiss={() => setEditing(null)} onSave={(c) => { setEditing(null); updateCategory({ ...editing, ...c, id: editing.id, isDefault: false }); }} />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Category?"
          message={`"${deleting.name}" will be removed. You can add it again later.`}
          onDismiss={() => setDeleting(null)}
          onDelete={() => { deleteCategory(deleting.id); setDeleting(null); }}
        />
      )}
    </div>
  );
};

/** A page that asks for one thing: an icon, what it's for, and Allow over Not now. */
const PermissionPage: React.FC<{
  icon: IconName;
  heading: string;
  message: string;
  points: { icon: IconName; header: string; subtitle: string }[];
  allowLabel: string;
  onAllow: () => void;
  onSkip: () => void;
}> = ({ icon, heading, message, points, allowLabel, onAllow, onSkip }) => (
  <div className="dime-page" style={{ ...page, height: '100%' }}>
    <div style={{ ...scroller, justifyContent: 'center' }}>
      <PageIcon icon={icon} />
      <div style={title}>{heading}</div>
      <div style={{ ...intro, padding: '8px 0 0' }}>{message}</div>
      <div style={{ width: '100%', padding: '32px 0 20px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        {points.map((p) => (
          <div key={p.header} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'color-mix(in srgb, var(--primary-text) 8%, transparent)' }}>
              <DimeIcon name={p.icon} size={20} />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ fontSize: 17, fontWeight: 600 }}>{p.header}</div>
              <div style={{ fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{p.subtitle}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
    <WhiteButton label={allowLabel} onClick={onAllow} />
    <button type="button" onClick={onSkip} className="pressable" style={{ marginTop: 8, width: '100%', height: 48, flexShrink: 0, borderRadius: 999, fontSize: 17, fontWeight: 600, color: 'var(--subtitle-text)' }}>
      Not now
    </button>
  </div>
);

const RemindersPage: React.FC<{ onNext: () => void }> = ({ onNext }) => {
  const { updateSettings } = useBarya();
  // A browser that can't show notifications (Safari before the app is added to the Home Screen) has nothing to ask.
  useEffect(() => {
    if (!notificationsSupported()) onNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <PermissionPage
      icon="ic_sf_bell_fill"
      heading="Stay on track"
      message="Let Barya send you reminders. You can change them any time in Settings."
      points={[
        { icon: 'ic_sf_pencil', header: 'Daily Check-in', subtitle: 'A daily reminder at 8:00 PM to record your transactions.' },
        { icon: 'ic_sf_calendar', header: 'Bills and Debts', subtitle: 'Get notified before bills and debts are due.' },
        { icon: 'ic_sf_chart_bar', header: 'Budget Alerts', subtitle: 'Get notified when a budget is running low.' }
      ]}
      allowLabel="Allow reminders"
      onAllow={async () => {
        if (await requestNotifications()) updateSettings((s) => ({ ...s, reminderEnabled: true }));
        onNext();
      }}
      onSkip={onNext}
    />
  );
};

/** The biometric lock. It needs a PIN behind it, for when the fingerprint or face isn't recognised. */
const BiometricsPage: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const { updateSettings } = useBarya();
  const [credential, setCredential] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <>
      <PermissionPage
        icon="ic_fingerprint"
        heading="Keep it private"
        message="Use your fingerprint or face to unlock Barya and keep your financial data private."
        points={[
          { icon: 'ic_sf_lock_fill', header: 'Automatic Lock', subtitle: 'Barya locks automatically after a period of inactivity.' },
          { icon: 'ic_sf_circle_grid_2x2_fill', header: 'Backup PIN', subtitle: 'Set a 4-digit PIN to use when biometrics are unavailable.' },
          { icon: 'ic_sf_eye_slash', header: 'Private Data', subtitle: 'Everything stays on this phone, and only you can open it.' }
        ]}
        allowLabel="Use biometrics"
        onAllow={async () => {
          const id = await enrollBiometric();
          if (id) setCredential(id);
        }}
        onSkip={onFinish}
      />
      {credential && (
        <DimeAlertDialog
          title="Choose a Backup PIN"
          onDismiss={() => setCredential(null)}
          confirmLabel="Turn on"
          confirmDisabled={pin.length !== 4 || saving}
          onConfirm={async () => {
            setSaving(true);
            const passcode = await hashPin(pin);
            updateSettings((s) => ({ ...s, passcode, biometricUnlock: true, biometricCredential: credential }));
            onFinish();
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 12 }}>Choose a 4-digit PIN. A forgotten PIN cannot be recovered.</div>
          <input
            className="dime-textfield"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            aria-label="4-digit PIN"
            placeholder="4-digit PIN"
            value={pin}
            disabled={saving}
            autoFocus
            onChange={(e) => { const v = e.target.value; if (v.length <= 4 && /^\d*$/.test(v)) setPin(v); }}
          />
        </DimeAlertDialog>
      )}
    </>
  );
};
