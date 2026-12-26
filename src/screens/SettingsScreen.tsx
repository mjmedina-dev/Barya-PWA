import React, { useEffect, useMemo, useRef, useState } from 'react';
import { biometricAvailable, enrollBiometric } from '../biometric';
import { notificationsSupported, requestNotifications } from '../reminders';
import { DimeIcon, IconName } from '../icons';
import { useBarya } from '../store';
import { AppFontChoice, Category, CURRENCIES, NumberEntryMode, ThemeMode, TransactionType } from '../types';
import { epochDayToIso, hashPin, todayEpochDay, verifyPin } from '../analytics';
import { THEMES } from '../labels';
import { clearPinFailures } from '../components/PasscodeLock';
import { canInstall, canInstallOnIos, InstallSteps, isAndroidPhone } from '../components/InstallGuide';
import { APP_VERSION } from '../labels';
import { saveFile } from '../saveFile';
import {
  CategoryEmojiTile,
  ChoiceRow,
  DeleteDialog,
  DimeAlertDialog,
  DimeGlassCircleButton,
  DimeToggle,
  GlassSegmentedPicker,
  NewCategoryDialog
} from '../components/DimePrimitives';

const FONTS: [AppFontChoice, string, string][] = [
  ['ROUNDED', 'Rounded (Allo)', 'Rounded'],
  ['ATKINSON', 'Atkinson Hyperlegible', 'Atkinson'],
  ['SYSTEM', 'System Sans', 'System']
];
const NUMBER_ENTRY: [NumberEntryMode, string, string][] = [
  ['DECIMAL', 'Type 1 (Decimal Point)', 'Type 1'],
  ['CENTS_SHIFT', 'Type 2 (Shift Cents)', 'Type 2']
];
const AUTO_LOCK: [number, string][] = [
  [0, 'Immediately'], [30, 'After 30 seconds'], [60, 'After 1 minute'], [300, 'After 5 minutes'], [900, 'After 15 minutes']
];

const Section: React.FC<{ title: string; footer?: string; children: React.ReactNode }> = ({ title, footer, children }) => (
  <section>
    <div className="dime-settings-section-title" role="heading" aria-level={2}>{title}</div>
    <div className="dime-settings-card">{children}</div>
    {footer && <div className="dime-settings-footer">{footer}</div>}
  </section>
);

const Divider: React.FC<{ start?: number }> = ({ start = 58 }) => <div className="dime-settings-divider" style={{ marginLeft: start }} />;

interface RowProps {
  icon: IconName;
  badge: string;
  title: string;
}
const Badge: React.FC<{ icon: IconName; badge: string }> = ({ icon, badge }) => (
  <span className="dime-settings-icon" style={{ background: `var(--badge-${badge})` }}><DimeIcon name={icon} size={18} /></span>
);

/** The title, and the value beside it, or under it when there isn't room for both. */
const Label: React.FC<{ title: string; value?: string }> = ({ title, value }) => (
  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, fontSize: 17, fontWeight: 400 }}>
    <span>{title}</span>
    {value && <span style={{ color: 'var(--subtitle-text)' }}>{value}</span>}
  </span>
);

const Row: React.FC<RowProps & { value?: string; disabled?: boolean; onClick: () => void }> = ({ icon, badge, title, value, disabled, onClick }) => (
  <button type="button" className="dime-settings-row pressable-row" disabled={disabled} onClick={onClick}>
    <Badge icon={icon} badge={badge} />
    <Label title={title} value={value} />
    <DimeIcon name="ic_sf_chevron_right" size={14} color="var(--subtitle-text)" style={{ opacity: 0.6, width: 8 }} />
  </button>
);

const InfoRow: React.FC<RowProps & { value: string }> = ({ icon, badge, title, value }) => (
  <div className="dime-settings-row">
    <Badge icon={icon} badge={badge} />
    <Label title={title} value={value} />
  </div>
);

const ToggleRow: React.FC<RowProps & { checked: boolean; onChange: (v: boolean) => void }> = ({ icon, badge, title, checked, onChange }) => (
  <div className="dime-settings-row" style={{ cursor: 'pointer' }} onClick={() => onChange(!checked)}>
    <Badge icon={icon} badge={badge} />
    <Label title={title} />
    <DimeToggle checked={checked} onChange={onChange} label={title} />
  </div>
);

/** A theme's page, cards, text and buttons (styles.css). */
const LOOKS: Record<Exclude<ThemeMode, 'SYSTEM'>, [page: string, card: string, ink: string, button: string]> = {
  LIGHT: ['#E6E7EC', '#FFFFFF', '#010101', '#3C3C3C'],
  DARK: ['#000000', '#1C1C1E', '#FFFFFF', '#FFFFFF'],
  PINK: ['#FCF5EE', '#FFFAF6', '#3A1424', '#C83B70'],
  COASTAL: ['#EAE0CF', '#F7F2E8', '#213448', '#213448']
};

/** Every theme, each shown in its own colours. */
const ThemeDialog: React.FC<{ selected: ThemeMode; onSelect: (mode: ThemeMode) => void; onDismiss: () => void }> = ({ selected, onSelect, onDismiss }) => {
  const night = window.matchMedia('(prefers-color-scheme: dark)').matches;
  return (
    <DimeAlertDialog title="Theme" onDismiss={onDismiss} confirmLabel="Done" onConfirm={onDismiss}>
      <div role="radiogroup" aria-label="Theme" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {THEMES.map(([mode, label]) => {
          const [page, card, ink, button] = LOOKS[mode === 'SYSTEM' ? (night ? 'DARK' : 'LIGHT') : mode];
          const chosen = mode === selected;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => { onSelect(mode); onDismiss(); }}
              style={{
                width: '100%', minHeight: 68, padding: '8px 12px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', color: 'var(--primary-text)',
                background: chosen ? 'color-mix(in srgb, var(--primary-text) 6%, transparent)' : 'transparent'
              }}
            >
              <span aria-hidden style={{ width: 76, height: 48, flexShrink: 0, padding: 8, borderRadius: 12, background: page, boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--primary-text) 16%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ width: 26, height: 32, padding: 5, borderRadius: 5, background: card, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {[16, 11, 14].map((w) => <span key={w} style={{ width: w, height: 2.5, borderRadius: 2, background: ink }} />)}
                </span>
                <span style={{ width: 22, height: 22, borderRadius: 11, background: button }} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 17, fontWeight: chosen ? 600 : 500 }}>{label}</span>
                {mode === 'SYSTEM' && <span style={{ display: 'block', fontSize: 13, color: 'var(--subtitle-text)' }}>Follows your phone&apos;s light or dark mode</span>}
              </span>
              {chosen && <DimeIcon name="ic_sf_checkmark" size={16} />}
            </button>
          );
        })}
      </div>
    </DimeAlertDialog>
  );
};

function ChoiceDialog<T extends string | number | boolean>({ title, options, selected, onSelect, onDismiss }: {
  title: string;
  options: [T, string][];
  selected: T;
  onSelect: (v: T) => void;
  onDismiss: () => void;
}) {
  return (
    <DimeAlertDialog title={title} onDismiss={onDismiss} confirmLabel="Done" onConfirm={onDismiss}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {options.map(([v, label]) => (
          <ChoiceRow key={String(v)} label={label} selected={v === selected} onClick={() => { onSelect(v); onDismiss(); }} />
        ))}
      </div>
    </DimeAlertDialog>
  );
}

const CurrencyDialog: React.FC<{ selected: string; onSelect: (code: string) => void; onDismiss: () => void }> = ({ selected, onSelect, onDismiss }) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      [...CURRENCIES]
        .sort((a, b) => Number(b.code === selected) - Number(a.code === selected))
        .filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)),
    [selected, q]
  );
  return (
    <DimeAlertDialog title="Currency" onDismiss={onDismiss} confirmLabel="Done" onConfirm={onDismiss}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input className="dime-textfield" placeholder="Search currencies" aria-label="Search currencies" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div style={{ height: '50dvh', overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {shown.map((c) => (
            <ChoiceRow
              key={c.code}
              label={c.name}
              detail={c.symbol.trim() === c.code ? c.code : `${c.code}  ${c.symbol}`}
              selected={c.code === selected}
              onClick={() => { onSelect(c.code); onDismiss(); }}
            />
          ))}
        </div>
      </div>
    </DimeAlertDialog>
  );
};

const PinField: React.FC<{ label: string; value: string; disabled?: boolean; onChange: (v: string) => void; onSubmit?: () => void }> = ({ label, value, disabled, onChange, onSubmit }) => (
  <input
    className="dime-textfield pin-field"
    type="password"
    inputMode="numeric"
    pattern="[0-9]*"
    autoComplete="off"
    placeholder={label}
    aria-label={label}
    disabled={disabled}
    value={value}
    onKeyDown={(e) => { if (e.key === 'Enter' && value.length === 4 && onSubmit) onSubmit(); }}
    onChange={(e) => !disabled && /^\d{0,4}$/.test(e.target.value) && onChange(e.target.value)}
  />
);

/**
 * Sets a 4-digit PIN; when there is one already ([current], its hash), it's asked for first and can be turned off.
 * A new PIN is typed twice: it's hidden and can't be reset, so one slip would lock the user out for good.
 */
export const PinDialog: React.FC<{
  title: string;
  message: string;
  saveLabel: string;
  current?: string;
  onTurnOff?: () => void;
  onDismiss: () => void;
  onSave: (hashed: string) => void;
}> = ({ title, message, saveLabel, current = '', onTurnOff, onDismiss, onSave }) => {
  const [verified, setVerified] = useState(!current);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = async () => {
    if (pin.length !== 4 || busy) return;
    const typed = pin;
    if (!verified) {
      setBusy(true);
      const ok = await verifyPin(typed, current);
      setVerified(ok);
      setError(ok ? null : 'Incorrect PIN. Try again.');
      setPin('');
      setBusy(false);
      return;
    }
    if (chosen == null) {
      setChosen(typed);
      setError(null);
      setPin('');
      return;
    }
    if (chosen !== typed) {
      setChosen(null);
      setError("The PINs don't match. Try again.");
      setPin('');
      return;
    }
    setBusy(true);
    const hashed = await hashPin(typed);
    onSave(hashed);
  };

  const dialogTitle = !verified ? 'Verify Current PIN' : chosen == null ? title : 'Confirm PIN';
  const prompt = error ?? (!verified ? 'Enter your current 4-digit PIN to change or turn off App Lock.' : chosen == null ? message : 'Enter the same PIN again.');
  const fieldLabel = !verified ? 'Current 4-Digit PIN' : chosen == null ? 'New PIN' : 'Confirm PIN';
  const confirmLabel = !verified ? (busy ? 'Checking…' : 'Continue') : chosen == null ? 'Continue' : busy ? 'Saving…' : saveLabel;

  return (
    <DimeAlertDialog
      title={dialogTitle}
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel={confirmLabel}
      confirmDisabled={pin.length !== 4 || busy}
      onConfirm={() => void next()}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <span aria-live="polite" style={{ fontSize: 15, fontWeight: 500, color: error ? 'var(--alert-red)' : 'var(--subtitle-text)' }}>
          {prompt}
        </span>
        <PinField label={fieldLabel} value={pin} disabled={busy} onChange={(v) => { setPin(v); setError(null); }} onSubmit={() => void next()} />
        {verified && (
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--primary-text)' }}>
            A forgotten PIN can&apos;t be recovered or reset.
          </span>
        )}
        {verified && chosen == null && onTurnOff && (
          <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={onTurnOff}>
            Turn Off PIN
          </button>
        )}
      </div>
    </DimeAlertDialog>
  );
};

const DeleteCategoryDialog: React.FC<{
  category: Category;
  entries: number;
  others: Category[];
  onDismiss: () => void;
  onDelete: (moveToId: number | null) => void;
}> = ({ category, entries, others, onDismiss, onDelete }) => {
  const [moveTo, setMoveTo] = useState<number | null>(null);
  if (others.length === 0) {
    return (
      <DimeAlertDialog title="Last Category" onDismiss={onDismiss} confirmLabel="OK" onConfirm={onDismiss}>
        &quot;{category.name}&quot; can&apos;t be deleted. It&apos;s the only {category.type === 'EXPENSE' ? 'expense' : 'income'} category left, and every entry needs one. Add another first.
      </DimeAlertDialog>
    );
  }
  const message = `"${category.name}" will be deleted, along with any budget set for it. This can't be undone.`;
  if (entries === 0) {
    return <DeleteDialog title="Delete Category?" message={message} onDismiss={onDismiss} onDelete={() => onDelete(null)} />;
  }
  return (
    <DimeAlertDialog
      title="Delete Category?"
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Delete"
      confirmDisabled={moveTo == null}
      destructive
      onConfirm={() => onDelete(moveTo)}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>{message}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ padding: '0 16px 4px', fontSize: 15, fontWeight: 600, color: 'var(--primary-text)' }}>
            Move {entries} {entries === 1 ? 'entry' : 'entries'} to…
          </div>
          {others.map((other) => (
            <ChoiceRow key={other.id} label={`${other.emoji} ${other.name}`} selected={other.id === moveTo} onClick={() => setMoveTo(other.id)} />
          ))}
        </div>
      </div>
    </DimeAlertDialog>
  );
};

/** "8:00 PM". */
function formatReminderTime(hour: number, minute: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

const ReminderTimeDialog: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => {
  const { settings, updateSettings } = useBarya();
  const [random, setRandom] = useState(settings.reminderRandomTime);
  const [time, setTime] = useState(`${String(settings.reminderHour).padStart(2, '0')}:${String(settings.reminderMinute).padStart(2, '0')}`);
  return (
    <DimeAlertDialog
      title="Budget Reminder Time"
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Save"
      onConfirm={() => {
        const [h, m] = time.split(':').map(Number);
        updateSettings((s) => ({ ...s, reminderRandomTime: random, reminderHour: Number.isFinite(h) ? h : s.reminderHour, reminderMinute: Number.isFinite(m) ? m : s.reminderMinute }));
        onDismiss();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>Barya will remind you once a day to review your budget and record expenses.</span>
        <div className="dime-settings-card">
          <ToggleRow icon="ic_sf_sparkles" badge="magenta" title="Random Time Each Day" checked={random} onChange={setRandom} />
        </div>
        {random ? (
          <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>A reminder is sent at a random time between 9:00 AM and 8:59 PM each day.</span>
        ) : (
          <input
            type="time"
            aria-label="Reminder time"
            className="dime-time-input"
            value={time}
            onChange={(e) => e.target.value && setTime(e.target.value)}
          />
        )}
      </div>
    </DimeAlertDialog>
  );
};

function lastBackupLabel(at: number): string {
  if (at <= 0) return 'Never';
  const d = new Date(at);
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
  const days = todayEpochDay() - day;
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

/** As on Android: a backup larger than this is not read. */
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

type Dialog = 'reminderTime' | 'install' | 'currency' | 'theme' | 'font' | 'numbers' | 'week' | 'pin' | 'autoLock' | 'erase' | 'restore' | 'licenses' | 'newCategory';

export const SettingsScreen: React.FC<{ onPickFile: () => void; onBuyCoffee: () => void }> = ({ onPickFile, onBuyCoffee }) => {
  const {
    settings, updateSettings, categories, transactions, currency, lastBackupAt,
    buildBackupJson, markBackupDone, buildCsv, restoreBackupJson, clearAllData,
    addCategory, updateCategory, deleteCategory, showToast
  } = useBarya();
  const [page, setPage] = useState<'ROOT' | 'CATEGORIES' | 'ADVANCED'>('ROOT');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [newCurrency, setNewCurrency] = useState<string | null>(null);
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [notDeleted, setNotDeleted] = useState<string | null>(null);
  const [canUseBiometrics, setCanUseBiometrics] = useState(false);
  useEffect(() => { void biometricAvailable().then(setCanUseBiometrics); }, []);
  /** Turns a notification on, asking for permission first; turned back off when the browser says no. */
  const notify = <K extends keyof typeof settings>(key: K) => (on: boolean) => {
    updateSettings((s) => ({ ...s, [key]: on }));
    if (!on) return;
    void requestNotifications().then((allowed) => {
      if (allowed) return;
      updateSettings((s) => ({ ...s, [key]: false }));
      showToast(notificationsSupported() ? 'Notifications are blocked for Barya' : 'Add Barya to your Home Screen to get reminders');
    });
  };
  const toggleBiometrics = async (on: boolean) => {
    if (!on) {
      updateSettings((s) => ({ ...s, biometricUnlock: false }));
      return;
    }
    const credential = await enrollBiometric();
    if (credential) updateSettings((s) => ({ ...s, biometricUnlock: true, biometricCredential: credential }));
  };
  const filePicker = useRef<HTMLInputElement>(null);
  const close = () => setDialog(null);
  const open = (next: typeof page) => {
    setPage(next);
    window.scrollTo(0, 0);
  };
  const set = <K extends keyof typeof settings>(key: K) => (value: (typeof settings)[K]) => updateSettings((s) => ({ ...s, [key]: value }));
  const day = epochDayToIso(todayEpochDay());

  const reason = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
  const backUp = async () => {
    onPickFile();
    try {
      if (await saveFile(`barya-backup-${day}.json`, 'application/json', buildBackupJson())) {
        markBackupDone();
        showToast('Backup saved');
      }
    } catch (e) {
      showToast(`Backup failed: ${reason(e, 'Could not open destination file')}`);
    }
  };
  const exportCsv = async () => {
    onPickFile();
    try {
      if (await saveFile(`barya-${day}.csv`, 'text/csv', buildCsv())) showToast('Spreadsheet saved');
    } catch (e) {
      showToast(`Export failed: ${reason(e, 'Could not open destination file')}`);
    }
  };
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('File is too large to be a Barya backup');
      let text: string;
      try {
        text = await file.text();
      } catch {
        throw new Error('Could not open selected file');
      }
      showToast(`Restored ${restoreBackupJson(text)} transactions`);
    } catch (e) {
      showToast(`Restore failed: ${reason(e, 'unreadable file')}`);
    }
  };

  const header = (title: string, trailing?: React.ReactNode) => (
    <div className="row" style={{ position: 'relative', justifyContent: 'space-between', minHeight: 44, paddingBottom: 4 }}>
      <DimeGlassCircleButton icon="ic_chevron_left" label="Back to Settings" onClick={() => open('ROOT')} />
      <h1 style={{ position: 'absolute', left: 52, right: 52, margin: 0, textAlign: 'center', fontSize: 20, fontWeight: 600, pointerEvents: 'none' }}>{title}</h1>
      {trailing}
    </div>
  );
  const shown = categories.filter((c) => c.type === type);
  const count = (t: TransactionType) => categories.filter((c) => c.type === t).length;

  return (
    <div style={{ padding: '16px 16px var(--tab-clearance)' }}>
      {page === 'ROOT' && (
        <div className="settings-page back">
          <h1 style={{ margin: 0, minHeight: 44, fontSize: 28, fontWeight: 600, lineHeight: 1.3 }}>Settings</h1>
          {canInstall() && (
            <Section title="Install">
              <Row icon="ic_sf_plus" badge="blue" title={isAndroidPhone() ? 'Get the Android App' : 'Add to Home Screen'} value={isAndroidPhone() ? 'Download' : 'How to'} onClick={() => setDialog('install')} />
            </Section>
          )}
          <Section title="General">
            <Row icon="ic_sf_currency" badge="blue" title="Currency" value={currency.symbol.trim() === currency.code ? currency.code : `${currency.code} (${currency.symbol})`} onClick={() => setDialog('currency')} />
            <Divider />
            <Row icon="ic_dime_budget" badge="mint" title="Categories" value={String(categories.length)} onClick={() => open('CATEGORIES')} />
            <Divider />
            <ToggleRow icon="ic_sf_banknote" badge="leaf" title="Track Income" checked={settings.incomeTracking} onChange={set('incomeTracking')} />
            <Divider />
            <Row icon="ic_sf_theme" badge="indigo" title="Theme" value={THEMES.find(([k]) => k === settings.themeMode)![1]} onClick={() => setDialog('theme')} />
            <Divider />
            <Row icon="tab_settings" badge="periwinkle" title="Advanced" onClick={() => open('ADVANCED')} />
          </Section>
          <Section title="Reminders" footer="Budget Alerts come at 50%, 80% and 100% of a budget. Bill Reminders come the day before a bill is due.">
            <ToggleRow icon="ic_sf_bell" badge="salmon" title="Daily Reminder" checked={settings.reminderEnabled} onChange={notify('reminderEnabled')} />
            <Divider />
            <Row
              icon="ic_sf_sun"
              badge="blue"
              title="Reminder Time"
              disabled={!settings.reminderEnabled}
              value={settings.reminderRandomTime ? 'Random' : formatReminderTime(settings.reminderHour, settings.reminderMinute)}
              onClick={() => setDialog('reminderTime')}
            />
            <Divider />
            <ToggleRow icon="ic_dime_budget" badge="apricot" title="Budget Alerts" checked={settings.budgetAlerts} onChange={notify('budgetAlerts')} />
            <Divider />
            <ToggleRow icon="ic_repeat" badge="ocean" title="Bill Reminders" checked={settings.billReminders} onChange={notify('billReminders')} />
            <Divider />
            <ToggleRow icon="ic_sf_debt" badge="indigo" title="Debt Due Reminders" checked={settings.debtReminders} onChange={notify('debtReminders')} />
            <Divider />
            <ToggleRow icon="ic_sf_tray" badge="mint" title="Monthly Backup Reminder" checked={settings.backupReminder} onChange={notify('backupReminder')} />
          </Section>
          <Section title="Security">
            <Row icon="ic_sf_lock" badge="periwinkle" title="App Lock (PIN)" value={settings.passcode ? 'PIN On' : 'Off'} onClick={() => setDialog('pin')} />
            {settings.passcode && (
              <>
                <Divider />
                <Row
                  icon="ic_sf_sun"
                  badge="blue"
                  title="Auto-Lock"
                  value={AUTO_LOCK.find(([s]) => s === settings.autoLockSeconds)?.[1] ?? `After ${settings.autoLockSeconds}s`}
                  onClick={() => setDialog('autoLock')}
                />
                {canUseBiometrics && (
                  <>
                    <Divider />
                    <ToggleRow icon="ic_fingerprint" badge="leaf" title="Unlock with Biometrics" checked={settings.biometricUnlock} onChange={(on) => void toggleBiometrics(on)} />
                  </>
                )}
              </>
            )}
          </Section>
          <Section title="Data" footer="A backup is one file with your entries, budgets, debts, accounts and goals. Restoring one replaces everything now in Barya.">
            <Row icon="ic_sf_tray" badge="blue" title="Back Up" value={lastBackupLabel(lastBackupAt)} onClick={() => void backUp()} />
            <Divider />
            <Row icon="ic_sf_arrow_up" badge="indigo" title="Restore From Backup" onClick={() => setDialog('restore')} />
            <Divider />
            <Row icon="ic_sf_export" badge="mint" title="Export to Spreadsheet" value="CSV" disabled={transactions.length === 0} onClick={() => void exportCsv()} />
          </Section>
          <Section title="Delete">
            <button type="button" className="dime-settings-row pressable-row" style={{ fontSize: 17, color: 'var(--alert-red)' }} onClick={() => setDialog('erase')}>Erase All Data</button>
          </Section>
          <Section title="Support">
            <Row icon="ic_coffee" badge="orange" title="Buy Me a Coffee" onClick={onBuyCoffee} />
          </Section>
          <Section title="About">
            <Row icon="ic_book" badge="periwinkle" title="Open-Source Licenses" onClick={() => setDialog('licenses')} />
            <Divider />
            <InfoRow icon="ic_stat_barya" badge="ocean" title="Version" value={APP_VERSION} />
          </Section>
          <div style={{ textAlign: 'center', fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>Barya · 100% Offline, Ad-Free &amp; Private</div>
        </div>
      )}

      {page === 'CATEGORIES' && (
        <div className="settings-page" style={{ gap: 16 }}>
          {header('Categories', <DimeGlassCircleButton icon="ic_plus" label="Add new category" onClick={() => setDialog('newCategory')} />)}
          <div style={{ textAlign: 'center' }}>
            <GlassSegmentedPicker value={type} options={[['EXPENSE', `Expense (${count('EXPENSE')})`], ['INCOME', `Income (${count('INCOME')})`]]} onSelect={setType} />
          </div>
          <Section title={type === 'EXPENSE' ? 'Expense Categories' : 'Income Categories'}>
            {shown.map((c, i) => (
              <React.Fragment key={c.id}>
                {i > 0 && <Divider start={64} />}
                <div className="row" style={{ padding: '0 16px', minHeight: 60 }}>
                  <button
                    type="button"
                    disabled={c.systemKey != null}
                    className="row"
                    style={{ flex: 1, minWidth: 0, gap: 12, padding: '12px 0', textAlign: 'left', color: 'var(--primary-text)', cursor: c.systemKey != null ? 'default' : 'pointer' }}
                    onClick={() => setEditing(c)}
                  >
                    <CategoryEmojiTile emoji={c.emoji} colorHex={c.colorHex} size={36} />
                    <span className="ellipsis" style={{ fontSize: 17, fontWeight: 500 }}>{c.name}</span>
                  </button>
                  {c.systemKey != null ? (
                    <span style={{ fontSize: 15, color: 'var(--subtitle-text)' }}>Default</span>
                  ) : (
                    <button type="button" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)} style={{ width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <DimeIcon name="ic_trash" size={18} color="var(--alert-red)" />
                    </button>
                  )}
                </div>
              </React.Fragment>
            ))}
          </Section>
        </div>
      )}

      {page === 'ADVANCED' && (
        <div className="settings-page">
          {header('Advanced')}
          <Section title="General">
            <Row icon="ic_sf_font" badge="magenta" title="Font" value={FONTS.find(([k]) => k === settings.appFont)![2]} onClick={() => setDialog('font')} />
            <Divider />
            <Row icon="ic_calendar" badge="apricot" title="First Day of Week" value={settings.startWeekOnMonday ? 'Monday' : 'Sunday'} onClick={() => setDialog('week')} />
            {'vibrate' in navigator && (
              <>
                <Divider />
                <ToggleRow icon="ic_sf_haptics" badge="coral" title="Haptic Feedback" checked={settings.hapticsEnabled} onChange={set('hapticsEnabled')} />
              </>
            )}
          </Section>
          <Section title="Entries" footer="Income Raises Budget adds the income you receive to your overall budget.">
            <Row icon="ic_sf_keyboard" badge="salmon" title="Number Keypad" value={NUMBER_ENTRY.find(([k]) => k === settings.numberEntryMode)![2]} onClick={() => setDialog('numbers')} />
            <Divider />
            <ToggleRow icon="ic_sf_calculator" badge="blue" title="Calculator in Keypad" checked={settings.showCalculator} onChange={set('showCalculator')} />
            <Divider />
            <ToggleRow icon="ic_sf_plusminus" badge="coral" title="Show +/- Signs" checked={settings.showPlusMinusSign} onChange={set('showPlusMinusSign')} />
            <Divider />
            <ToggleRow icon="ic_sf_sun" badge="ocean" title="Show Upcoming Entries" checked={settings.showUpcomingLogs} onChange={set('showUpcomingLogs')} />
            <Divider />
            <ToggleRow icon="ic_dime_budget" badge="leaf" title="Income Raises Budget" checked={settings.incomeAddsToBudget} onChange={set('incomeAddsToBudget')} />
          </Section>
        </div>
      )}

      <input
        ref={filePicker}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          void restore(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {dialog === 'install' && (
        <DimeAlertDialog title={isAndroidPhone() ? 'Get the Android App' : 'Add to Home Screen'} onDismiss={close} confirmLabel="Done" onConfirm={close}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <InstallSteps />
            {canInstallOnIos() && <span style={{ fontSize: 15 }}>The Home Screen app keeps its own data. To bring these entries along, use Back Up here first, then Restore From Backup there.</span>}
          </div>
        </DimeAlertDialog>
      )}
      {dialog === 'currency' && (
        <CurrencyDialog
          selected={settings.currencyCode}
          onDismiss={close}
          onSelect={(code) => (transactions.length > 0 && code !== settings.currencyCode ? setNewCurrency(code) : set('currencyCode')(code))}
        />
      )}
      {newCurrency && (
        <DimeAlertDialog
          title={`Change to ${newCurrency}?`}
          onDismiss={() => setNewCurrency(null)}
          dismissLabel="Cancel"
          confirmLabel="Change"
          onConfirm={() => { set('currencyCode')(newCurrency); setNewCurrency(null); }}
        >
          Only the currency sign changes. Your amounts stay the same numbers; they aren&apos;t converted.
        </DimeAlertDialog>
      )}
      {dialog === 'reminderTime' && <ReminderTimeDialog onDismiss={close} />}
      {dialog === 'theme' && <ThemeDialog selected={settings.themeMode} onSelect={set('themeMode')} onDismiss={close} />}
      {dialog === 'font' && <ChoiceDialog title="Font" options={FONTS.map(([k, l]) => [k, l])} selected={settings.appFont} onSelect={set('appFont')} onDismiss={close} />}
      {dialog === 'numbers' && <ChoiceDialog title="Number Entry" options={NUMBER_ENTRY.map(([k, l]) => [k, l])} selected={settings.numberEntryMode} onSelect={set('numberEntryMode')} onDismiss={close} />}
      {dialog === 'week' && <ChoiceDialog title="First Day of Week" options={[[false, 'Sunday'], [true, 'Monday']]} selected={settings.startWeekOnMonday} onSelect={set('startWeekOnMonday')} onDismiss={close} />}
      {dialog === 'autoLock' && <ChoiceDialog title="Lock After" options={AUTO_LOCK} selected={settings.autoLockSeconds} onSelect={set('autoLockSeconds')} onDismiss={close} />}
      {dialog === 'pin' && (
        <PinDialog
          title={settings.passcode ? 'Update or Remove PIN' : 'Set 4-Digit PIN'}
          message="Protect your logs, budgets, and debts when opening Barya."
          saveLabel="Save PIN"
          current={settings.passcode}
          onTurnOff={settings.passcode ? () => {
            clearPinFailures();
            updateSettings((s) => ({ ...s, passcode: '', biometricUnlock: false }));
            close();
          } : undefined}
          onDismiss={close}
          onSave={(passcode) => {
            updateSettings((s) => ({ ...s, passcode }));
            close();
          }}
        />
      )}
      {dialog === 'erase' && (
        <DeleteDialog
          title="Erase All Data?"
          message="This permanently deletes all logged transactions, budgets, debts, accounts and goals on this device."
          confirmLabel="Erase"
          onDismiss={close}
          onDelete={() => { clearAllData(); close(); }}
        />
      )}
      {dialog === 'restore' && (
        <DeleteDialog
          title="Restore From Backup?"
          message="Everything currently in Barya will be replaced by the backup file you pick next. Export a backup first if you want to keep today's data."
          confirmLabel="Choose File"
          onDismiss={close}
          onDelete={() => { close(); onPickFile(); filePicker.current?.click(); }}
        />
      )}
      {dialog === 'licenses' && (
        <DimeAlertDialog title="About & Licenses" onDismiss={close} confirmLabel="Close" onConfirm={close}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--primary-text)' }}>Barya v{APP_VERSION}</span>
            <span>Barya is free, open-source software licensed under the GNU General Public License v3.0 (GPLv3).</span>
            <span style={{ fontSize: 13, whiteSpace: 'pre-line' }}>
              {'• UI components & icon sets adapted from Dime by Rafael Soh (rafsoh/dimeApp) — GNU GPLv3.\n' +
                '• Allo font — SIL Open Font License 1.1.\n' +
                '• Atkinson Hyperlegible Next font (Braille Institute) — SIL Open Font License 1.1.\n' +
                '• React (Meta) and Workbox (Google) — MIT License.'}
            </span>
          </div>
        </DimeAlertDialog>
      )}
      {dialog === 'newCategory' && (
        <NewCategoryDialog initialType={type} onDismiss={close} onSave={(c) => { setType(c.type); addCategory(c); close(); }} />
      )}
      {editing && (
        <NewCategoryDialog initialType={editing.type} editing={editing} onDismiss={() => setEditing(null)} onSave={(c) => { updateCategory({ ...c, id: editing.id, isDefault: false, systemKey: editing.systemKey }); setEditing(null); }} />
      )}
      {deleting && (
        <DeleteCategoryDialog
          category={deleting}
          entries={transactions.filter((t) => t.categoryId === deleting.id).length}
          others={categories.filter((c) => c.type === deleting.type && !c.systemKey && c.id !== deleting.id)}
          onDismiss={() => setDeleting(null)}
          onDelete={(moveToId) => {
            const target = deleting;
            setDeleting(null);
            if (!deleteCategory(target.id, moveToId)) setNotDeleted(target.name);
          }}
        />
      )}
      {notDeleted && (
        <DimeAlertDialog title="Category Not Deleted" onDismiss={() => setNotDeleted(null)} confirmLabel="OK" onConfirm={() => setNotDeleted(null)}>
          &quot;{notDeleted}&quot; couldn&apos;t be deleted, and nothing was changed. Try again.
        </DimeAlertDialog>
      )}
    </div>
  );
};
