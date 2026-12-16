import React, { useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Lock,
  Palette,
  Plus,
  Share,
  Sliders,
  Smartphone,
  Trash2,
  Type,
  Upload,
  X
} from 'lucide-react';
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

type SubPage = 'ROOT' | 'CATEGORIES' | 'MORE';

export const SettingsScreen: React.FC = () => {
  const {
    settings,
    currency,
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

  const [subPage, setSubPage] = useState<SubPage>('ROOT');
  const [catTab, setCatTab] = useState<TransactionType>('EXPENSE');
  const [editingCat, setEditingCat] = useState<Partial<Category> | null>(null);
  const [cName, setCName] = useState('');
  const [cEmoji, setCEmoji] = useState('✨');
  const [cColor, setCColor] = useState(CATEGORY_COLORS[0]);

  const [currencyModal, setCurrencyModal] = useState(false);
  const [currencySearch, setCurrencySearch] = useState('');
  const [pinModal, setPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;

  const handleExportJson = () => {
    downloadFile(`barya-backup-${epochDayToIso(today)}.json`, buildBackupJson(), 'application/json');
    markBackupDone();
    showToast('Backup exported');
  };

  const handleExportCsv = () => {
    downloadFile(`barya-${epochDayToIso(today)}.csv`, buildCsv(), 'text/csv;charset=utf-8');
    showToast('CSV exported');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const count = restoreBackupJson(await file.text());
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
      const { imported, skipped } = importCsv(await file.text());
      showToast(`Imported ${imported} rows${skipped ? ` (${skipped} skipped)` : ''}`);
    } catch {
      showToast('Could not read CSV');
    }
  };

  const savePin = async () => {
    if (!/^\d{4}$/.test(pinInput)) return showToast('Enter exactly 4 digits');
    const hashed = await hashPin(pinInput);
    updateSettings((s) => ({ ...s, passcode: hashed }));
    setPinInput('');
    setPinModal(false);
    showToast('PIN Lock enabled');
  };

  const openCatEdit = (cat?: Category) => {
    setEditingCat(cat ?? { type: catTab });
    setCName(cat?.name ?? '');
    setCEmoji(cat?.emoji ?? '✨');
    setCColor(cat?.colorHex ?? CATEGORY_COLORS[0]);
  };

  const submitCat = () => {
    if (!cName.trim()) return;
    if (editingCat?.id) updateCategory({ ...(editingCat as Category), name: cName.trim(), emoji: cEmoji, colorHex: cColor });
    else addCategory({ name: cName.trim(), emoji: cEmoji, colorHex: cColor, type: catTab, isDefault: false });
    setEditingCat(null);
  };

  // ================= CATEGORIES SUBPAGE =================
  if (subPage === 'CATEGORIES') {
    const managed = categories.filter((c) => c.type === catTab && c.systemKey !== SYSTEM_KEY_DEBT);
    return (
      <div style={{ minHeight: '100dvh', paddingBottom: 112 }}>
        <div className="between" style={{ padding: '16px 16px 12px' }}>
          <button className="glass-circle" onClick={() => setSubPage('ROOT')} aria-label="Back">
            <ChevronLeft size={20} />
          </button>
          <div className="glass-seg">
            <button className={`glass-seg-item ${catTab === 'EXPENSE' ? 'active' : ''}`} onClick={() => setCatTab('EXPENSE')}>Expense</button>
            <button className={`glass-seg-item ${catTab === 'INCOME' ? 'active' : ''}`} onClick={() => setCatTab('INCOME')}>Income</button>
          </div>
          <button className="glass-circle" onClick={() => openCatEdit()} aria-label="Add category">
            <Plus size={20} />
          </button>
        </div>

        <div style={{ padding: '4px 16px' }}>
          <div className="dime-card" style={{ padding: 0, overflow: 'hidden' }}>
            {managed.map((c, idx) => (
              <React.Fragment key={c.id}>
                {idx > 0 && <div className="settings-divider" />}
                <div className="settings-row">
                  <button className="row" style={{ gap: 12, flex: 1, textAlign: 'left' }} onClick={() => openCatEdit(c)}>
                    <div className="cat-icon" style={{ width: 34, height: 34, fontSize: 17, background: argbToCss(c.colorHex, 0.2) }}>{c.emoji}</div>
                    <span style={{ fontSize: 16, fontWeight: 500 }}>{c.name}</span>
                  </button>
                  <button style={{ color: 'var(--danger)', padding: 6 }} onClick={() => deleteCategory(c.id)} aria-label="Delete">
                    <Trash2 size={16} />
                  </button>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        {editingCat && (
          <div className="sheet-backdrop" onClick={() => setEditingCat(null)}>
            <div className="sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="between" style={{ marginBottom: 12 }}>
                <span style={{ fontWeight: 700, fontSize: 18 }}>{editingCat.id ? 'Edit Category' : 'New Category'}</span>
                <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setEditingCat(null)}><X size={16} /></button>
              </div>
              <input className="input" placeholder="Category name" value={cName} onChange={(e) => setCName(e.target.value)} style={{ marginBottom: 12 }} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 110, overflowY: 'auto', marginBottom: 12 }}>
                {QUICK_EMOJIS.slice(0, 48).map((em) => (
                  <button key={em} onClick={() => setCEmoji(em)} style={{ width: 36, height: 36, borderRadius: 10, fontSize: 18, background: cEmoji === em ? argbToCss(cColor, 0.25) : 'var(--bg-secondary)' }}>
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
      </div>
    );
  }

  // ================= MORE SUBPAGE =================
  if (subPage === 'MORE') {
    return (
      <div style={{ minHeight: '100dvh', paddingBottom: 112 }}>
        <div className="row" style={{ padding: '16px 16px 12px', gap: 12 }}>
          <button className="glass-circle" onClick={() => setSubPage('ROOT')} aria-label="Back">
            <ChevronLeft size={20} />
          </button>
          <span style={{ fontSize: 22, fontWeight: 600 }}>More</span>
        </div>

        <div style={{ padding: '4px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="dime-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="settings-row">
              <div className="row" style={{ gap: 12 }}>
                <div className="settings-badge" style={{ background: '#6A7CF9' }}><Type size={16} /></div>
                <span style={{ fontSize: 16, fontWeight: 500 }}>Font</span>
              </div>
              <select
                value={settings.appFont}
                onChange={(e) => updateSettings((s) => ({ ...s, appFont: e.target.value as AppFontChoice }))}
                style={{ border: 'none', background: 'transparent', fontSize: 15, color: 'var(--text-sub)', outline: 'none' }}
              >
                <option value="ROUNDED" style={{ color: '#000' }}>Rounded (Allo)</option>
                <option value="ATKINSON" style={{ color: '#000' }}>Atkinson</option>
                <option value="SYSTEM" style={{ color: '#000' }}>System</option>
              </select>
            </div>
            <div className="settings-divider" />
            <div className="settings-row">
              <div className="row" style={{ gap: 12 }}>
                <div className="settings-badge" style={{ background: '#158AB1' }}><Sliders size={16} /></div>
                <span style={{ fontSize: 16, fontWeight: 500 }}>Number Entry</span>
              </div>
              <select
                value={settings.numberEntryMode}
                onChange={(e) => updateSettings((s) => ({ ...s, numberEntryMode: e.target.value as NumberEntryMode }))}
                style={{ border: 'none', background: 'transparent', fontSize: 15, color: 'var(--text-sub)', outline: 'none' }}
              >
                <option value="DECIMAL" style={{ color: '#000' }}>Type 1 (Decimal)</option>
                <option value="CENTS_SHIFT" style={{ color: '#000' }}>Type 2 (Shift Cents)</option>
              </select>
            </div>
            <div className="settings-divider" />
            <div className="settings-row">
              <div className="row" style={{ gap: 12 }}>
                <div className="settings-badge" style={{ background: '#F39B6D' }}><Calendar size={16} /></div>
                <span style={{ fontSize: 16, fontWeight: 500 }}>Start Week on Monday</span>
              </div>
              <Toggle checked={settings.startWeekOnMonday} onChange={(v) => updateSettings((s) => ({ ...s, startWeekOnMonday: v }))} />
            </div>
          </div>

          <div className="dime-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="settings-row">
              <span style={{ fontSize: 16, fontWeight: 500 }}>Income Tracking</span>
              <Toggle checked={settings.incomeTracking} onChange={(v) => updateSettings((s) => ({ ...s, incomeTracking: v }))} />
            </div>
            <div className="settings-divider" style={{ marginLeft: 14 }} />
            <div className="settings-row">
              <span style={{ fontSize: 16, fontWeight: 500 }}>Income Adds to Budget</span>
              <Toggle checked={settings.incomeAddsToBudget} onChange={(v) => updateSettings((s) => ({ ...s, incomeAddsToBudget: v }))} />
            </div>
            <div className="settings-divider" style={{ marginLeft: 14 }} />
            <div className="settings-row">
              <span style={{ fontSize: 16, fontWeight: 500 }}>Show Calculator</span>
              <Toggle checked={settings.showCalculator} onChange={(v) => updateSettings((s) => ({ ...s, showCalculator: v }))} />
            </div>
            <div className="settings-divider" style={{ marginLeft: 14 }} />
            <div className="settings-row">
              <span style={{ fontSize: 16, fontWeight: 500 }}>Show + / − Signs</span>
              <Toggle checked={settings.showPlusMinusSign} onChange={(v) => updateSettings((s) => ({ ...s, showPlusMinusSign: v }))} />
            </div>
            <div className="settings-divider" style={{ marginLeft: 14 }} />
            <div className="settings-row">
              <span style={{ fontSize: 16, fontWeight: 500 }}>Show Upcoming Logs</span>
              <Toggle checked={settings.showUpcomingLogs} onChange={(v) => updateSettings((s) => ({ ...s, showUpcomingLogs: v }))} />
            </div>
            <div className="settings-divider" style={{ marginLeft: 14 }} />
            <div className="settings-row">
              <span style={{ fontSize: 16, fontWeight: 500 }}>Animated Charts</span>
              <Toggle checked={settings.animatedCharts} onChange={(v) => updateSettings((s) => ({ ...s, animatedCharts: v }))} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ================= ROOT SETTINGS =================
  const filteredCurrencies = CURRENCIES.filter(
    (c) => !currencySearch.trim() || c.code.toLowerCase().includes(currencySearch.toLowerCase()) || c.name.toLowerCase().includes(currencySearch.toLowerCase())
  );

  return (
    <div style={{ minHeight: '100dvh', paddingBottom: 112 }}>
      <div className="header-fade">
        <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: -0.5 }}>Settings</div>
      </div>

      <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {!isStandalone && (
          <div className="dime-card" style={{ padding: '12px 14px' }}>
            <div className="row" style={{ gap: 10, marginBottom: 4 }}>
              <Smartphone size={17} />
              <span style={{ fontWeight: 600, fontSize: 15 }}>Install on iPhone (Offline)</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-sub)', lineHeight: 1.4 }}>
              Tap <Share size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> <b>Share</b> → <b>Add to Home Screen</b> in Safari.
            </div>
          </div>
        )}

        {/* Group 1: General (Dime colored square icon badges) */}
        <div className="dime-card" style={{ padding: 0, overflow: 'hidden' }}>
          <button className="settings-row" onClick={() => setSubPage('CATEGORIES')}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#FE724E' }}><FolderKanban size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>Categories</span>
            </div>
            <div className="row" style={{ gap: 4, color: 'var(--text-sub)', fontSize: 15 }}>
              <span>{categories.filter((c) => !c.systemKey).length}</span>
              <ChevronRight size={16} />
            </div>
          </button>
          <div className="settings-divider" />

          <button className="settings-row" onClick={() => { setCurrencySearch(''); setCurrencyModal(true); }}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#6FD298' }}><Coins size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>Currency</span>
            </div>
            <div className="row" style={{ gap: 4, color: 'var(--text-sub)', fontSize: 15 }}>
              <span>{currency.symbol} {currency.code}</span>
              <ChevronRight size={16} />
            </div>
          </button>
          <div className="settings-divider" />

          <div className="settings-row">
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#FF78A3' }}><Palette size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>Appearance</span>
            </div>
            <select
              value={settings.themeMode}
              onChange={(e) => updateSettings((s) => ({ ...s, themeMode: e.target.value as ThemeMode }))}
              style={{ border: 'none', background: 'transparent', fontSize: 15, color: 'var(--text-sub)', outline: 'none' }}
            >
              <option value="SYSTEM" style={{ color: '#000' }}>System</option>
              <option value="LIGHT" style={{ color: '#000' }}>Light</option>
              <option value="DARK" style={{ color: '#000' }}>Dark</option>
              <option value="PINK" style={{ color: '#000' }}>Pink</option>
            </select>
          </div>
          <div className="settings-divider" />

          <button className="settings-row" onClick={() => setSubPage('MORE')}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#8E94F2' }}><Sliders size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>More</span>
            </div>
            <ChevronRight size={16} color="var(--text-sub)" />
          </button>
        </div>

        {/* Group 2: Security */}
        <div className="dime-card" style={{ padding: 0, overflow: 'hidden' }}>
          <button
            className="settings-row"
            onClick={() => {
              if (settings.passcode) {
                if (window.confirm('Turn off 4-Digit PIN Lock?')) {
                  updateSettings((s) => ({ ...s, passcode: '' }));
                  showToast('PIN removed');
                }
              } else {
                setPinModal(true);
              }
            }}
          >
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#279AF4' }}><Lock size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>App Lock (PIN)</span>
            </div>
            <span style={{ fontSize: 15, color: 'var(--text-sub)' }}>{settings.passcode ? 'On' : 'Off'}</span>
          </button>
          {settings.passcode && (
            <>
              <div className="settings-divider" />
              <div className="settings-row">
                <span style={{ fontSize: 16, fontWeight: 500, marginLeft: 42 }}>Lock After</span>
                <select
                  value={settings.autoLockSeconds}
                  onChange={(e) => updateSettings((s) => ({ ...s, autoLockSeconds: Number(e.target.value) }))}
                  style={{ border: 'none', background: 'transparent', fontSize: 15, color: 'var(--text-sub)', outline: 'none' }}
                >
                  <option value={0} style={{ color: '#000' }}>Immediately</option>
                  <option value={30} style={{ color: '#000' }}>30 seconds</option>
                  <option value={60} style={{ color: '#000' }}>1 minute</option>
                  <option value={300} style={{ color: '#000' }}>5 minutes</option>
                </select>
              </div>
            </>
          )}
        </div>

        {/* Group 3: Data & Backup */}
        <div className="dime-card" style={{ padding: 0, overflow: 'hidden' }}>
          <button className="settings-row" onClick={handleExportJson}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#86CD82' }}><Download size={16} /></div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 500 }}>Export Backup (.json)</div>
                <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                  {lastBackupAt ? `Last: ${new Date(lastBackupAt).toLocaleDateString()}` : `${transactions.length} logs · Android compatible`}
                </div>
              </div>
            </div>
            <ChevronRight size={16} color="var(--text-sub)" />
          </button>
          <div className="settings-divider" />

          <button className="settings-row" onClick={() => restoreInputRef.current?.click()}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#158AB1' }}><Upload size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>Restore Backup</span>
            </div>
            <ChevronRight size={16} color="var(--text-sub)" />
          </button>
          <div className="settings-divider" />

          <button className="settings-row" onClick={handleExportCsv}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#DE639A' }}><FileSpreadsheet size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>Export Spreadsheet (.csv)</span>
            </div>
            <ChevronRight size={16} color="var(--text-sub)" />
          </button>
          <div className="settings-divider" />

          <button className="settings-row" onClick={() => csvInputRef.current?.click()}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#6A7CF9' }}><Upload size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500 }}>Import CSV</span>
            </div>
            <ChevronRight size={16} color="var(--text-sub)" />
          </button>
          <div className="settings-divider" />

          <button className="settings-row" onClick={() => setConfirmErase(true)}>
            <div className="row" style={{ gap: 12 }}>
              <div className="settings-badge" style={{ background: '#FE6663' }}><Trash2 size={16} /></div>
              <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--danger)' }}>Erase All Data</span>
            </div>
          </button>
        </div>

        <input ref={restoreInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleRestoreFile} />
        <input ref={csvInputRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleCsvImportFile} />

        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-sub)', padding: '4px 0 8px' }}>
          Barya · 100% Offline · Zero Ads · GPLv3
        </div>
      </div>

      {/* Currency Search Sheet */}
      {currencyModal && (
        <div className="sheet-backdrop" onClick={() => setCurrencyModal(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontSize: 19, fontWeight: 700 }}>Currency</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setCurrencyModal(false)}><X size={16} /></button>
            </div>
            <input className="input" placeholder="Search currencies..." value={currencySearch} onChange={(e) => setCurrencySearch(e.target.value)} style={{ marginBottom: 12 }} />
            <div style={{ maxHeight: '50dvh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filteredCurrencies.map((c) => (
                <button
                  key={c.code}
                  className="popover-row"
                  onClick={() => { updateSettings((s) => ({ ...s, currencyCode: c.code })); setCurrencyModal(false); }}
                >
                  <span>{c.name}</span>
                  <span style={{ color: 'var(--text-sub)', fontWeight: 600 }}>{c.code} {c.symbol}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Set PIN Sheet */}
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
              placeholder="••••"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              style={{ marginBottom: 12, textAlign: 'center', fontSize: 24, letterSpacing: 12 }}
            />
            <button className="btn-primary" onClick={savePin}>Save PIN</button>
          </div>
        </div>
      )}

      {/* Erase Confirmation */}
      {confirmErase && (
        <div className="sheet-backdrop" onClick={() => setConfirmErase(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ margin: '0 0 8px' }}>Erase all data?</h3>
            <p style={{ margin: '0 0 16px', fontSize: 15, color: 'var(--text-sub)' }}>
              Everything stored on this device will be permanently deleted.
            </p>
            <div className="row" style={{ gap: 10 }}>
              <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setConfirmErase(false)}>Cancel</button>
              <button className="btn-danger" style={{ flex: 1 }} onClick={() => { clearAllData(); setConfirmErase(false); showToast('All data erased'); }}>Erase</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
