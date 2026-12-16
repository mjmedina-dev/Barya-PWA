import React, { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Lock, Plus, Share, Smartphone, Trash2, Upload, X } from 'lucide-react';
import {
  AppFontChoice,
  argbToCss,
  Category,
  CATEGORY_COLORS,
  CURRENCIES,
  NumberEntryMode,
  QUICK_EMOJIS,
  SYSTEM_KEY_DEBT,
  ThemeMode,
  TransactionType
} from '../types';
import { epochDayToIso, hashPin } from '../analytics';
import { useBarya } from '../store';

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({ checked, onChange }) => (
  <button className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
    <div className="switch-knob" />
  </button>
);

export const SettingsScreen: React.FC = () => {
  const {
    settings,
    categories,
    transactions,
    today,
    lastBackupAt,
    updateSettings,
    addCategory,
    updateCategory,
    deleteCategory,
    buildBackupJson,
    markBackupDone,
    restoreBackupJson,
    buildCsv,
    importCsv,
    clearAllData,
    showToast
  } = useBarya();

  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [catTab, setCatTab] = useState<TransactionType>('EXPENSE');
  const [editingCat, setEditingCat] = useState<Partial<Category> | null>(null);
  const [cName, setCName] = useState('');
  const [cEmoji, setCEmoji] = useState('✨');
  const [cColor, setCColor] = useState(CATEGORY_COLORS[0]);

  const [pinModal, setPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;

  const handleExportJson = () => {
    const json = buildBackupJson();
    downloadFile(`barya-backup-${epochDayToIso(today)}.json`, json, 'application/json');
    markBackupDone();
    showToast('Backup exported');
  };

  const handleExportCsv = () => {
    const csv = buildCsv();
    downloadFile(`barya-${epochDayToIso(today)}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('CSV exported');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const count = restoreBackupJson(text);
      showToast(`Restored ${count} transactions`);
    } catch (err: any) {
      showToast(err?.message || 'Could not restore backup');
    }
  };

  const handleCsvImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { imported, skipped } = importCsv(text);
      showToast(`Imported ${imported} rows${skipped ? ` (${skipped} skipped)` : ''}`);
    } catch {
      showToast('Could not read CSV file');
    }
  };

  const savePin = async () => {
    if (!/^\d{4}$/.test(pinInput)) return showToast('Enter exactly 4 digits');
    const hashed = await hashPin(pinInput);
    updateSettings((s) => ({ ...s, passcode: hashed }));
    setPinInput('');
    setPinModal(false);
    showToast('4-digit PIN enabled');
  };

  const openCatEdit = (cat?: Category) => {
    setEditingCat(cat ?? { type: catTab });
    setCName(cat?.name ?? '');
    setCEmoji(cat?.emoji ?? '✨');
    setCColor(cat?.colorHex ?? CATEGORY_COLORS[0]);
  };

  const submitCat = () => {
    if (!cName.trim()) return;
    if (editingCat?.id) {
      updateCategory({ ...(editingCat as Category), name: cName.trim(), emoji: cEmoji, colorHex: cColor });
    } else {
      addCategory({ name: cName.trim(), emoji: cEmoji, colorHex: cColor, type: catTab, isDefault: false });
    }
    setEditingCat(null);
  };

  const managedCats = categories.filter((c) => c.type === catTab && c.systemKey !== SYSTEM_KEY_DEBT);

  return (
    <div className="page">
      <h1 style={{ margin: '0 0 14px', fontSize: 26, letterSpacing: -0.5 }}>Settings</h1>

      {/* iOS Add to Home Screen Tip */}
      {!isStandalone && (
        <div className="card" style={{ marginBottom: 14, background: 'var(--bg-secondary)', borderColor: 'transparent' }}>
          <div className="row" style={{ gap: 10, marginBottom: 6 }}>
            <Smartphone size={18} />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Install on iPhone (Offline App)</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-sub)', lineHeight: 1.4 }}>
            In Safari, tap <Share size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> <b>Share</b> → <b>Add to Home Screen</b>. Barya will run fullscreen and 100% offline.
          </div>
        </div>
      )}

      {/* Appearance */}
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', margin: '0 0 6px 4px', textTransform: 'uppercase' }}>
        Appearance
      </div>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 16 }}>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Theme</span>
          <select
            className="input"
            style={{ width: 140, padding: '7px 10px' }}
            value={settings.themeMode}
            onChange={(e) => updateSettings((s) => ({ ...s, themeMode: e.target.value as ThemeMode }))}
          >
            <option value="SYSTEM">System</option>
            <option value="LIGHT">Light</option>
            <option value="DARK">OLED Dark</option>
            <option value="PINK">Pink</option>
          </select>
        </div>

        <div className="between">
          <span style={{ fontWeight: 600 }}>Font</span>
          <select
            className="input"
            style={{ width: 170, padding: '7px 10px' }}
            value={settings.appFont}
            onChange={(e) => updateSettings((s) => ({ ...s, appFont: e.target.value as AppFontChoice }))}
          >
            <option value="ROUNDED">Rounded (Allo)</option>
            <option value="ATKINSON">Atkinson Hyperlegible</option>
            <option value="SYSTEM">System Sans</option>
          </select>
        </div>

        <div className="between">
          <span style={{ fontWeight: 600 }}>Currency</span>
          <select
            className="input"
            style={{ width: 170, padding: '7px 10px' }}
            value={settings.currencyCode}
            onChange={(e) => updateSettings((s) => ({ ...s, currencyCode: e.target.value }))}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.symbol} {c.code} — {c.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Preferences */}
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', margin: '0 0 6px 4px', textTransform: 'uppercase' }}>
        Preferences
      </div>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 16 }}>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Number Entry</span>
          <select
            className="input"
            style={{ width: 175, padding: '7px 10px' }}
            value={settings.numberEntryMode}
            onChange={(e) => updateSettings((s) => ({ ...s, numberEntryMode: e.target.value as NumberEntryMode }))}
          >
            <option value="DECIMAL">Type 1 (Decimal)</option>
            <option value="CENTS_SHIFT">Type 2 (Shift Cents)</option>
          </select>
        </div>

        <div className="between">
          <span style={{ fontWeight: 600 }}>Start week on Monday</span>
          <Toggle checked={settings.startWeekOnMonday} onChange={(v) => updateSettings((s) => ({ ...s, startWeekOnMonday: v }))} />
        </div>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Income tracking</span>
          <Toggle checked={settings.incomeTracking} onChange={(v) => updateSettings((s) => ({ ...s, incomeTracking: v }))} />
        </div>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Income adds to overall budget</span>
          <Toggle checked={settings.incomeAddsToBudget} onChange={(v) => updateSettings((s) => ({ ...s, incomeAddsToBudget: v }))} />
        </div>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Calculator on keypad</span>
          <Toggle checked={settings.showCalculator} onChange={(v) => updateSettings((s) => ({ ...s, showCalculator: v }))} />
        </div>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Show + / − signs</span>
          <Toggle checked={settings.showPlusMinusSign} onChange={(v) => updateSettings((s) => ({ ...s, showPlusMinusSign: v }))} />
        </div>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Show upcoming logs</span>
          <Toggle checked={settings.showUpcomingLogs} onChange={(v) => updateSettings((s) => ({ ...s, showUpcomingLogs: v }))} />
        </div>
        <div className="between">
          <span style={{ fontWeight: 600 }}>Animated charts</span>
          <Toggle checked={settings.animatedCharts} onChange={(v) => updateSettings((s) => ({ ...s, animatedCharts: v }))} />
        </div>
        <button className="btn-secondary" onClick={() => setCatManagerOpen(true)}>
          Manage Categories ({categories.filter((c) => !c.systemKey).length})
        </button>
      </div>

      {/* Security */}
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', margin: '0 0 6px 4px', textTransform: 'uppercase' }}>
        Security
      </div>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
        <div className="between">
          <div className="row" style={{ gap: 8 }}>
            <Lock size={16} />
            <span style={{ fontWeight: 600 }}>4-Digit PIN Lock</span>
          </div>
          {settings.passcode ? (
            <button className="btn-danger" style={{ padding: '6px 12px' }} onClick={() => { updateSettings((s) => ({ ...s, passcode: '' })); showToast('PIN removed'); }}>
              Remove PIN
            </button>
          ) : (
            <button className="pill active" onClick={() => setPinModal(true)}>Set PIN</button>
          )}
        </div>
        {settings.passcode && (
          <div className="between">
            <span style={{ fontWeight: 600, fontSize: 14 }}>Auto-lock timeout</span>
            <select
              className="input"
              style={{ width: 140, padding: '6px 10px' }}
              value={settings.autoLockSeconds}
              onChange={(e) => updateSettings((s) => ({ ...s, autoLockSeconds: Number(e.target.value) }))}
            >
              <option value={0}>Immediately</option>
              <option value={30}>30 seconds</option>
              <option value={60}>1 minute</option>
              <option value={300}>5 minutes</option>
            </select>
          </div>
        )}
      </div>

      {/* Data & Backup (Android Compatible) */}
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', margin: '0 0 6px 4px', textTransform: 'uppercase' }}>
        Data & Backup (Compatible with Android Barya)
      </div>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
          {transactions.length} transactions stored locally ·{' '}
          {lastBackupAt ? `Last backup: ${new Date(lastBackupAt).toLocaleDateString()}` : 'Never backed up'}
        </div>
        <button className="btn-secondary row" style={{ justifyContent: 'center', gap: 8 }} onClick={handleExportJson}>
          <Download size={16} /> Export Full Backup (.json)
        </button>
        <button className="btn-secondary row" style={{ justifyContent: 'center', gap: 8 }} onClick={() => restoreInputRef.current?.click()}>
          <Upload size={16} /> Restore Backup (.json)
        </button>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button className="btn-secondary row" style={{ justifyContent: 'center', gap: 6 }} onClick={handleExportCsv}>
            <FileSpreadsheet size={15} /> Export CSV
          </button>
          <button className="btn-secondary row" style={{ justifyContent: 'center', gap: 6 }} onClick={() => csvInputRef.current?.click()}>
            <Upload size={15} /> Import CSV
          </button>
        </div>
        <input ref={restoreInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleRestoreFile} />
        <input ref={csvInputRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleCsvImportFile} />

        <button className="btn-danger row" style={{ justifyContent: 'center', gap: 8, marginTop: 4 }} onClick={() => setConfirmErase(true)}>
          <Trash2 size={16} /> Erase All Data
        </button>
      </div>

      <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-sub)', paddingBottom: 8 }}>
        Barya PWA · 100% Offline · Zero Ads · GPLv3
      </div>

      {/* ---- Category Manager Sheet ---- */}
      {catManagerOpen && (
        <div className="sheet-backdrop" onClick={() => setCatManagerOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>Categories</span>
              <button className="pill" onClick={() => setCatManagerOpen(false)}><X size={16} /></button>
            </div>
            <div className="seg-control" style={{ marginBottom: 12 }}>
              <button className={`seg-btn ${catTab === 'EXPENSE' ? 'active' : ''}`} onClick={() => setCatTab('EXPENSE')}>Expense</button>
              <button className={`seg-btn ${catTab === 'INCOME' ? 'active' : ''}`} onClick={() => setCatTab('INCOME')}>Income</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              {managedCats.map((c) => (
                <div key={c.id} className="card between" style={{ padding: '10px 12px' }}>
                  <button className="row" style={{ gap: 10, flex: 1, textAlign: 'left' }} onClick={() => openCatEdit(c)}>
                    <div className="cat-badge" style={{ width: 32, height: 32, fontSize: 16, background: argbToCss(c.colorHex, 0.2) }}>{c.emoji}</div>
                    <span style={{ fontWeight: 600 }}>{c.name}</span>
                  </button>
                  <button className="pill" style={{ color: 'var(--danger)' }} onClick={() => deleteCategory(c.id)}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <button className="btn-primary row" style={{ justifyContent: 'center', gap: 6 }} onClick={() => openCatEdit()}>
              <Plus size={16} /> Add Category
            </button>
          </div>
        </div>
      )}

      {/* ---- Edit Category Sheet ---- */}
      {editingCat && (
        <div className="sheet-backdrop" onClick={() => setEditingCat(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 17 }}>{editingCat.id ? 'Edit Category' : 'New Category'}</span>
              <button className="pill" onClick={() => setEditingCat(null)}><X size={16} /></button>
            </div>
            <input className="input" placeholder="Category name" value={cName} onChange={(e) => setCName(e.target.value)} style={{ marginBottom: 12 }} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 110, overflowY: 'auto', marginBottom: 12 }}>
              {QUICK_EMOJIS.slice(0, 48).map((em) => (
                <button
                  key={em}
                  onClick={() => setCEmoji(em)}
                  style={{ width: 36, height: 36, borderRadius: 10, fontSize: 18, background: cEmoji === em ? argbToCss(cColor, 0.25) : 'var(--bg-secondary)' }}
                >
                  {em}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {CATEGORY_COLORS.map((c) => (
                <button key={c} onClick={() => setCColor(c)} style={{ width: 26, height: 26, borderRadius: 99, background: argbToCss(c), outline: cColor === c ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} />
              ))}
            </div>
            <button className="btn-primary" onClick={submitCat}>Save Category</button>
          </div>
        </div>
      )}

      {/* ---- Set PIN Sheet ---- */}
      {pinModal && (
        <div className="sheet-backdrop" onClick={() => setPinModal(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ margin: '0 0 10px' }}>Set 4-Digit PIN</h3>
            <input
              className="input tnum"
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="Enter 4 digits"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              style={{ marginBottom: 12, textAlign: 'center', fontSize: 22, letterSpacing: 10 }}
            />
            <button className="btn-primary" onClick={savePin}>Enable PIN</button>
          </div>
        </div>
      )}

      {/* ---- Erase Confirmation ---- */}
      {confirmErase && (
        <div className="sheet-backdrop" onClick={() => setConfirmErase(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ margin: '0 0 8px' }}>Erase all data?</h3>
            <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--text-sub)' }}>
              This deletes all transactions, budgets, debts, accounts, and goals on this device. Export a JSON backup first if you want to keep a copy.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setConfirmErase(false)}>Cancel</button>
              <button
                className="btn-danger"
                style={{ flex: 1 }}
                onClick={() => { clearAllData(); setConfirmErase(false); showToast('All data erased'); }}
              >
                Erase
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
