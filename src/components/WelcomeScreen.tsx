import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DimeIcon, IconName } from '../icons';
import { useBarya } from '../store';
import { Account, Category, TransactionType } from '../types';
import { formatCurrency, hashPin, triggerHaptic } from '../analytics';
import { biometricAvailable, enrollBiometric } from '../biometric';
import { notificationsSupported, requestNotifications } from '../reminders';
import { TYPE_OPTIONS } from '../labels';
import { AccountEditor, AccountRow, EMPTY_ACCOUNT } from './Accounts';
import { BaryaIcon } from './BaryaIcon';
import { CategoryEmojiTile, DeleteDialog, DimeAlertDialog, DimeToggle, GlassSegmentedPicker, NewCategoryDialog, useScrollLock } from './DimePrimitives';
import { ThemePicker } from './ThemePicker';
import { BudgetPicture, InsightsPicture, LoggingPicture, reducedMotion } from './WelcomePictures';

/** The pages, in order. The first four are pictures with a title and a line or two under them; the rest have their own. */
const STEPS = ['WELCOME', 'LOG', 'INSIGHTS', 'BUDGET', 'THEME', 'ACCOUNTS', 'CATEGORIES', 'FINISH'] as const;
type Step = (typeof STEPS)[number];
const WORDS: Partial<Record<Step, [title: string, body: string]>> = {
  WELCOME: ['Welcome to Barya', 'Know your money, down to the last coin.'],
  LOG: ['Log It in Seconds', "Record what you spend and earn in a few taps, and see today's total as you go."],
  INSIGHTS: ['See Where It Goes', 'Insights break down your spending by day, category and more.'],
  BUDGET: ['Stay Within Budget', "Set limits and always know what's left. Track your debts and savings goals, too."]
};
const THEME_PAGE = STEPS.indexOf('THEME');

/** Where setup was left, so closing the app partway goes on from there instead of skipping the rest. */
const STEP_KEY = 'barya_welcome_step';
/** The accounts entered so far, kept until setup is finished. */
const DRAFT_KEY = 'barya_welcome_accounts';
/** Accounts an earlier version had already saved partway through setup: they're replaced when it's finished. */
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
const savedPage = () => {
  const step = read<string>(STEP_KEY, 'WELCOME');
  // Reminders and the lock used to have a page each.
  if (step === 'REMINDERS' || step === 'BIOMETRICS') return STEPS.length - 1;
  return Math.max(0, STEPS.indexOf(step as Step));
};

/** A phone on its side: the pictures go beside their words. */
function useShortScreen() {
  const [short, setShort] = useState(() => window.innerHeight < 480);
  useEffect(() => {
    const update = () => setShort(window.innerHeight < 480);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return short;
}

/** The first launch. Accounts are saved once, on Get Started; everything else as it's changed. */
export const WelcomeScreen: React.FC = () => {
  const { completeWelcome, saveStartingSetup } = useBarya();
  const [page, setPage] = useState(savedPage);
  const [accounts, setAccounts] = useState<Account[]>(() => read<Account[]>(DRAFT_KEY, []));
  const [introPlayed, setIntroPlayed] = useState(() => page > 0 || reducedMotion());
  const pager = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const at = useRef(page);
  /** Where the pages are heading, so quick taps each count. */
  const target = useRef(page);
  const finished = useRef(false);
  const short = useShortScreen();
  const step = STEPS[page];
  useScrollLock();
  useEffect(() => write(STEP_KEY, step), [step]);

  const place = useCallback(() => {
    // The dots and the pictures follow the finger, straight from the scroll position.
    const el = pager.current;
    if (el?.clientWidth) root.current?.style.setProperty('--at', String(el.scrollLeft / el.clientWidth));
  }, []);
  useLayoutEffect(() => {
    const el = pager.current!;
    // The page stays put when the screen turns or changes size.
    const settle = () => { el.scrollTo({ left: at.current * el.clientWidth, behavior: 'instant' }); place(); };
    settle();
    const watch = new ResizeObserver(settle);
    watch.observe(el);
    return () => watch.disconnect();
  }, [place]);
  const idle = useRef(0);
  const onScroll = () => {
    const el = pager.current!;
    place();
    const next = Math.max(0, Math.min(STEPS.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (next !== at.current) {
      at.current = next;
      setPage(next);
    }
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => { target.current = at.current; }, 160);
  };
  useEffect(() => () => window.clearTimeout(idle.current), []);

  const go = useCallback((to: number) => {
    const el = pager.current;
    if (!el) return;
    target.current = Math.max(0, Math.min(STEPS.length - 1, to));
    (document.activeElement as HTMLElement | null)?.blur?.();
    el.scrollTo({ left: target.current * el.clientWidth, behavior: reducedMotion() ? 'instant' : 'smooth' });
  }, []);
  const back = useCallback(() => go(target.current - 1), [go]);

  // The phone's Back gesture goes to the page before, on every page but the first.
  const started = page > 0;
  useEffect(() => {
    if (!started) return;
    history.pushState({ welcome: true }, '');
    const onPop = () => {
      if (target.current > 1) history.pushState({ welcome: true }, '');
      back();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [started, back]);

  const finish = () => {
    // A second tap mustn't save the accounts twice.
    if (finished.current) return;
    finished.current = true;
    const replacing = read<number[]>(SAVED_KEY, []);
    if (accounts.length || replacing.length) saveStartingSetup(null, accounts.map(({ id: _id, ...a }) => a), replacing);
    [STEP_KEY, DRAFT_KEY, SAVED_KEY].forEach((k) => localStorage.removeItem(k));
    completeWelcome();
  };

  // Everything but the coin appears as it glides into place.
  const rest: React.CSSProperties = { opacity: introPlayed ? 1 : 0, transition: 'opacity 500ms ease' };
  const shown = (on: boolean): React.CSSProperties => ({ opacity: on ? 1 : 0, visibility: on ? 'visible' : 'hidden', transition: 'opacity 120ms ease, visibility 120ms' });

  return createPortal(
    <div
      ref={root}
      style={{
        position: 'fixed', inset: 0, zIndex: 60, background: 'var(--primary-bg)', color: 'var(--primary-text)', display: 'flex', flexDirection: 'column', alignItems: 'center',
        padding: 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)'
      }}
    >
      <div className="row" style={{ width: '100%', height: 56, flexShrink: 0, padding: '0 12px', justifyContent: 'space-between', ...rest }}>
        <button type="button" aria-label="Back" className="dime-glass-circle pressable" onClick={back} style={{ width: 44, height: 44, ...shown(started) }}>
          <DimeIcon name="ic_sf_chevron_left" size={18} />
        </button>
        {/* Past the pictures, to the first thing there is to choose. */}
        <button type="button" className="pressable" onClick={() => go(THEME_PAGE)} style={{ height: 48, padding: '0 14px', borderRadius: 999, fontSize: 17, fontWeight: 600, color: 'var(--subtitle-text)', ...shown(page < THEME_PAGE) }}>
          Skip
        </button>
      </div>
      <div ref={pager} className="welcome-pager" onScroll={onScroll}>
        {STEPS.map((s, i) => (
          <div key={s} className="welcome-page" inert={i !== page}>
            {s === 'THEME' ? <ThemePage />
              : s === 'ACCOUNTS' ? <AccountsPage accounts={accounts} onChange={(list) => { setAccounts(list); write(DRAFT_KEY, list); }} />
                : s === 'CATEGORIES' ? <CategoriesPage />
                  : s === 'FINISH' ? <FinishPage />
                    : (
                      <PicturePage index={i} words={WORDS[s]!} short={short} rest={rest}>
                        {s === 'LOG' ? <LoggingPicture here={i === page} />
                          : s === 'INSIGHTS' ? <InsightsPicture here={i === page} />
                            : s === 'BUDGET' ? <BudgetPicture here={i === page} />
                              : <CoinPicture intro={!introPlayed} onPlayed={() => setIntroPlayed(true)} />}
                      </PicturePage>
                    )}
          </div>
        ))}
      </div>
      <div role="img" aria-label={`Page ${page + 1} of ${STEPS.length}`} style={{ display: 'flex', gap: 8, flexShrink: 0, padding: `${short ? 8 : 18}px 0`, ...rest }}>
        {STEPS.map((s, i) => {
          const on = `max(0, 1 - max(var(--at) - ${i}, ${i} - var(--at)))`;
          return <span key={s} style={{ width: `calc(8px + 14px * ${on})`, height: 8, borderRadius: 4, background: 'var(--primary-text)', opacity: `calc(0.2 + 0.8 * ${on})` }} />;
        })}
      </div>
      <div style={{ width: '100%', maxWidth: 520, flexShrink: 0, padding: '0 24px 16px', ...rest }}>
        <button
          type="button"
          className="pressable"
          onClick={() => (step === 'FINISH' ? finish() : go(target.current + 1))}
          style={{ width: '100%', minHeight: 52, borderRadius: 999, background: 'var(--dark-bg)', color: 'var(--light-icon)', fontSize: 17, fontWeight: 600 }}
        >
          {/* With no account yet the user can go on and add them later in Budgets. */}
          {step === 'FINISH' ? 'Get Started' : step === 'ACCOUNTS' && !accounts.length ? 'Set Up Later' : 'Continue'}
        </button>
      </div>
    </div>,
    document.body
  );
};

/** A picture over its title and a line or two; beside them on a phone on its side. */
const PicturePage: React.FC<{ index: number; words: [string, string]; short: boolean; rest: React.CSSProperties; children: React.ReactNode }> = ({ index, words, short, rest, children }) => (
  <div style={{ height: '100%', display: 'flex', flexDirection: short ? 'row' : 'column', alignItems: 'center', overflow: 'hidden' }}>
    {/* The picture trails the words a little as the page turns. */}
    <div style={{ flex: 1, minHeight: 0, minWidth: 0, width: '100%', height: short ? '100%' : undefined, transform: reducedMotion() ? undefined : `translateX(calc((${index} - var(--at)) * 25%))` }}>
      <Fitted>{children}</Fitted>
    </div>
    <div style={{ flex: short ? '1 1 0' : '0 0 auto', width: '100%', maxWidth: 520, minHeight: short ? 0 : 150, maxHeight: short ? '100%' : '55%', overflowY: 'auto', padding: '0 28px', textAlign: 'center', ...rest }}>
      <h1 style={{ margin: 0, fontSize: 32, fontWeight: 700, lineHeight: '38px' }}>{words[0]}</h1>
      <div style={{ marginTop: 12, fontSize: 17, lineHeight: '24px', color: 'var(--subtitle-text)' }}>{words[1]}</div>
    </div>
  </div>
);

/** The 360 by 420 the pictures are drawn for, shrunk to the room there is. */
const Fitted: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => setScale(Math.max(0.2, Math.min(1, el.clientWidth / 360, el.clientHeight / 420)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 360, height: 420, margin: '-210px 0 0 -180px', transform: `scale(${scale})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </div>
    </div>
  );
};

/** Barya's coin. With [intro] it rises in the middle of the screen, then glides up into place. A tap spins it. */
const CoinPicture: React.FC<{ intro: boolean; onPlayed: () => void }> = ({ intro, onPlayed }) => {
  const { settings } = useBarya();
  const [playing] = useState(intro);
  // 'center': in the middle, still hidden; 'rise': fading in and rising there; 'done': gliding into place, or there.
  const [phase, setPhase] = useState<'center' | 'rise' | 'done'>(intro ? 'center' : 'done');
  const [offset, setOffset] = useState(0);
  const slot = useRef<HTMLDivElement>(null);
  const coin = useRef<HTMLDivElement>(null);
  const played = useRef(onPlayed);
  played.current = onPlayed;

  const spin = (duration: number) => {
    // Its back shows the peso the right way round too.
    const turn = (deg: number, back = false) => `perspective(900px) rotateY(${deg}deg)${back ? ' scaleX(-1)' : ''}`;
    coin.current?.animate(
      [
        { transform: turn(0), offset: 0 }, { transform: turn(90), offset: 0.25 }, { transform: turn(90, true), offset: 0.25 },
        { transform: turn(270, true), offset: 0.75 }, { transform: turn(270), offset: 0.75 }, { transform: turn(360), offset: 1 }
      ],
      { duration, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)' }
    );
  };

  useLayoutEffect(() => {
    if (!playing) return;
    const measure = () => {
      const el = slot.current!;
      const box = el.getBoundingClientRect();
      // The picture may be shrunk, which shrinks what it's moved by too.
      setOffset((window.innerHeight / 2 - (box.top + box.height / 2)) / (box.width / el.offsetWidth || 1));
    };
    measure();
    const t0 = window.setTimeout(() => { measure(); setPhase('rise'); }, 60);
    const t1 = window.setTimeout(() => {
      setPhase('done');
      played.current();
      spin(1300);
    }, 760);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
    };
  }, [playing]);

  return (
    <div ref={slot} style={{ width: 176, height: 176 }}>
      <div
        style={{
          transform: phase === 'center' ? `translateY(${offset + 40}px) scale(0.6)` : phase === 'rise' ? `translateY(${offset}px)` : 'none',
          opacity: phase === 'center' ? 0 : 1,
          transition: phase === 'rise' ? 'transform 700ms cubic-bezier(0.4, 0, 0.2, 1), opacity 700ms cubic-bezier(0.4, 0, 0.2, 1)' : phase === 'done' && playing ? 'transform 800ms cubic-bezier(0.25, 1, 0.4, 1)' : 'none'
        }}
      >
        <div
          ref={coin}
          onClick={() => {
            triggerHaptic(settings.hapticsEnabled, 8);
            if (!reducedMotion() && phase === 'done') spin(1000);
          }}
          style={{ borderRadius: '50%', cursor: 'pointer' }}
        >
          <BaryaIcon size={176} style={{ boxShadow: '0 10px 28px rgba(0, 0, 0, 0.3)' }} />
        </div>
      </div>
    </div>
  );
};

/** Choosing a theme, with the real Log screen previewing it on a small phone. */
const ThemePage: React.FC = () => {
  const { settings, updateSettings } = useBarya();
  return (
    <div style={{ minHeight: '100%', height: window.innerHeight < 480 ? undefined : '100%', maxWidth: 568, margin: '0 auto', padding: '0 24px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Heading title="Choose Your Look" message="You can change this in Settings anytime." gap={16} />
      <ThemePicker fill selected={settings.themeMode} onSelect={(themeMode) => updateSettings((s) => ({ ...s, themeMode }))} />
    </div>
  );
};

const Heading: React.FC<{ title: string; message: string; gap?: number }> = ({ title, message, gap = 24 }) => (
  <>
    <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600, lineHeight: 1.25, textAlign: 'center' }}>{title}</h1>
    <div style={{ padding: `4px 0 ${gap}px`, fontSize: 17, textAlign: 'center', color: 'var(--subtitle-text)' }}>{message}</div>
  </>
);

/** A page with something to set up: a title, a line, and the rest, scrolling when there isn't room. A short one sits in the [middle]. */
const SetupPage: React.FC<{ title: string; message: string; middle?: boolean; children: React.ReactNode }> = ({ title, message, middle, children }) => (
  <div style={{ minHeight: '100%', maxWidth: 568, margin: '0 auto', padding: '0 24px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: middle ? 'center' : 'flex-start' }}>
    <Heading title={title} message={message} />
    {children}
  </div>
);
const setupCard: React.CSSProperties = { width: '100%', padding: '12px 0', borderRadius: 22, background: 'var(--settings-bg)' };

/**
 * The accounts money is kept in. Spending and income logged later move their balances; budgets are set separately
 * in Plan.
 */
const AccountsPage: React.FC<{ accounts: Account[]; onChange: (list: Account[]) => void }> = ({ accounts, onChange }) => {
  const { currency } = useBarya();
  const [editing, setEditing] = useState<Account | null>(null);
  return (
    <SetupPage title="Set Up Your Accounts" message="Add your wallets, cards and e-wallets. You can also do this later.">
      <div style={setupCard}>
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
      {editing && (
        <AccountEditor
          initial={editing}
          others={accounts}
          onDismiss={() => setEditing(null)}
          onSave={(a) => {
            onChange(a.id ? accounts.map((x) => (x.id === a.id ? a : x)) : [...accounts, { ...a, id: Math.max(0, ...accounts.map((x) => x.id)) + 1 }]);
            setEditing(null);
          }}
          onDelete={editing.id ? () => { onChange(accounts.filter((x) => x.id !== editing.id)); setEditing(null); } : undefined}
        />
      )}
    </SetupPage>
  );
};

const AddRow: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button type="button" onClick={onClick} className="pressable-row" style={{ width: '100%', minHeight: 64, padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
    <span style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 500, background: 'color-mix(in srgb, var(--primary-text) 8%, transparent)' }}>+</span>
    <span style={{ fontSize: 17, fontWeight: 500 }}>{label}</span>
  </button>
);

/** The categories entries are sorted into, ready to be renamed, recoloured, removed or added to. Changes are saved at once. */
const CategoriesPage: React.FC = () => {
  const { categories, addCategory, updateCategory, deleteCategory } = useBarya();
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [editing, setEditing] = useState<Category | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  // The app's own categories (debts, managed funds) aren't the user's to change.
  const shown = categories.filter((c) => c.type === type && !c.systemKey);

  return (
    <SetupPage title="Set Up Your Categories" message="Tap one to change its name, icon or color, or add your own.">
      <GlassSegmentedPicker value={type} options={TYPE_OPTIONS} onSelect={setType} />
      <div style={{ ...setupCard, marginTop: 16 }}>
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
    </SetupPage>
  );
};

/** The last page: reminders and the lock, each a switch that asks for what it needs as it's turned on. */
const FinishPage: React.FC = () => {
  const { settings, updateSettings } = useBarya();
  const [refused, setRefused] = useState(false);
  const [canBiometric, setCanBiometric] = useState(false);
  const [credential, setCredential] = useState<string | null>(null);
  useEffect(() => { void biometricAvailable().then(setCanBiometric); }, []);

  const remind = async (on: boolean) => {
    if (!on) return updateSettings((s) => ({ ...s, reminderEnabled: false }));
    const allowed = await requestNotifications();
    setRefused(!allowed);
    if (allowed) updateSettings((s) => ({ ...s, reminderEnabled: true }));
  };
  const lock = async (on: boolean) => {
    if (!on) return updateSettings((s) => ({ ...s, passcode: '', biometricUnlock: false }));
    const id = await enrollBiometric();
    if (id) setCredential(id);
  };

  return (
    <SetupPage middle title="Finishing Touches" message={canBiometric ? 'Both are optional. You can change them in Settings anytime.' : 'This is optional. You can change it in Settings anytime.'}>
      <div style={{ ...setupCard, padding: '6px 0' }}>
        <SetupSwitch
          icon="ic_sf_bell_fill"
          badge="coral"
          title="Reminders"
          message={
            !refused || settings.reminderEnabled ? 'A nudge at 8:00 PM to record your day, plus bills, debts and budget alerts.'
              : notificationsSupported() ? "Turn on notifications for Barya in your phone's settings first."
                // Safari only allows notifications once the app is on the Home Screen.
                : 'Add Barya to your Home Screen to get reminders.'
          }
          checked={settings.reminderEnabled}
          onChange={(on) => void remind(on)}
        />
        {canBiometric && (
          <>
            <div style={{ marginLeft: 72, height: 0.5, background: 'color-mix(in srgb, var(--primary-text) 10%, transparent)' }} />
            <SetupSwitch icon="ic_fingerprint" badge="indigo" title="Biometric Lock" message="Open Barya with your fingerprint or face, with a PIN as backup." checked={settings.biometricUnlock} onChange={(on) => void lock(on)} />
          </>
        )}
      </div>
      <div className="row" style={{ marginTop: 20, gap: 8, fontSize: 15, color: 'var(--subtitle-text)' }}>
        <DimeIcon name="ic_sf_lock" size={16} />
        Your records stay on your phone
      </div>
      {credential && <BackupPinDialog credential={credential} onDismiss={() => setCredential(null)} />}
    </SetupPage>
  );
};

const SetupSwitch: React.FC<{ icon: IconName; badge: string; title: string; message: string; checked: boolean; onChange: (on: boolean) => void }> = ({ icon, badge, title, message, checked, onChange }) => (
  <div onClick={() => onChange(!checked)} style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
    <span style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', background: `var(--badge-${badge})` }}>
      <DimeIcon name={icon} size={22} />
    </span>
    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 17, fontWeight: 600 }}>{title}</span>
      <span style={{ fontSize: 15, color: 'var(--subtitle-text)' }}>{message}</span>
    </span>
    <DimeToggle checked={checked} onChange={onChange} label={title} />
  </div>
);

/** The biometric lock needs a PIN behind it, for when the fingerprint or face isn't recognised. */
const BackupPinDialog: React.FC<{ credential: string; onDismiss: () => void }> = ({ credential, onDismiss }) => {
  const { updateSettings } = useBarya();
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <DimeAlertDialog
      title="Choose a Backup PIN"
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Turn On"
      confirmDisabled={pin.length !== 4 || saving}
      onConfirm={async () => {
        setSaving(true);
        const passcode = await hashPin(pin);
        updateSettings((s) => ({ ...s, passcode, biometricUnlock: true, biometricCredential: credential }));
        onDismiss();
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
  );
};
