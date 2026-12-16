import React, { useMemo, useState } from 'react';
import { Calculator, Check, Delete, Plus, Repeat, Trash2, X } from 'lucide-react';
import {
  argbToCss,
  CATEGORY_COLORS,
  QUICK_EMOJIS,
  RepeatCycle,
  SYSTEM_KEY_DEBT,
  Transaction,
  TransactionType
} from '../types';
import {
  epochDayToIso,
  evaluateCalculatorExpression,
  formatCurrency,
  formatDayHeading,
  groupThousands,
  isoToEpochDay,
  roundToCents,
  triggerHaptic
} from '../analytics';
import { useBarya } from '../store';

interface Props {
  editing: Transaction | null;
  initialType?: TransactionType;
  onClose: () => void;
}

const REPEAT_OPTIONS: { value: RepeatCycle; label: string }[] = [
  { value: 'NONE', label: 'Does not repeat' },
  { value: 'DAILY', label: 'Repeats Daily' },
  { value: 'WEEKLY', label: 'Repeats Weekly' },
  { value: 'MONTHLY', label: 'Repeats Monthly' },
  { value: 'YEARLY', label: 'Repeats Yearly' }
];

export const AddTransactionSheet: React.FC<Props> = ({ editing, initialType = 'EXPENSE', onClose }) => {
  const {
    categories,
    accounts,
    settings,
    currency,
    today,
    saveTransaction,
    deleteTransaction,
    restoreTransaction,
    addCategory,
    showToast
  } = useBarya();

  const [type, setType] = useState<TransactionType>(editing?.type ?? initialType);
  const filteredCats = useMemo(
    () => categories.filter((c) => c.type === type && c.systemKey !== SYSTEM_KEY_DEBT),
    [categories, type]
  );

  const [categoryId, setCategoryId] = useState<number>(() => editing?.categoryId ?? filteredCats[0]?.id ?? 0);
  const [note, setNote] = useState(editing?.note ?? '');
  const [dateEpochDay, setDateEpochDay] = useState(editing?.dateEpochDay ?? today);
  const [repeatCycle, setRepeatCycle] = useState<RepeatCycle>(editing?.repeatCycle ?? 'NONE');
  const [accountId, setAccountId] = useState<number | null>(editing?.accountId ?? accounts[0]?.id ?? null);
  const [showOperatorRow, setShowOperatorRow] = useState(false);

  const [showRepeatMenu, setShowRepeatMenu] = useState(false);
  const [showCatPicker, setShowCatPicker] = useState(false);
  const [showAccMenu, setShowAccMenu] = useState(false);

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('✨');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);

  const isCentsShift = settings.numberEntryMode === 'CENTS_SHIFT' && currency.defaultDecimals > 0;
  const usingCentsShiftNow = isCentsShift && !showOperatorRow;

  const [expr, setExpr] = useState<string>(() => {
    if (!editing) return '';
    if (isCentsShift) return String(Math.round(editing.amount * 100));
    return String(roundToCents(editing.amount));
  });

  const hasOperator = !usingCentsShiftNow && /[+−×÷]/.test(expr.slice(1));

  const evaluatedAmount = useMemo(() => {
    if (!expr) return 0;
    if (usingCentsShiftNow) {
      const digits = expr.replace(/\D/g, '');
      return digits ? Number(digits) / 100 : 0;
    }
    return evaluateCalculatorExpression(expr) ?? 0;
  }, [expr, usingCentsShiftNow]);

  const displayDigits = useMemo(() => {
    if (!expr) return '0';
    if (usingCentsShiftNow) {
      const val = Number(expr.replace(/\D/g, '') || '0') / 100;
      return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return groupThousands(expr);
  }, [expr, usingCentsShiftNow]);

  const hasInput = expr.length > 0 && evaluatedAmount >= 0 && displayDigits !== '0';
  const amountLen = currency.symbol.length + displayDigits.length;
  const amountFontSize = amountLen <= 6 ? 60 : amountLen <= 8 ? 48 : amountLen <= 11 ? 36 : 26;

  const selectedCategory = filteredCats.find((c) => c.id === categoryId) ?? filteredCats[0];
  const selectedAccount = accounts.find((a) => a.id === accountId) ?? null;

  const switchType = (next: TransactionType) => {
    setType(next);
    const nextCats = categories.filter((c) => c.type === next && c.systemKey !== SYSTEM_KEY_DEBT);
    if (!nextCats.some((c) => c.id === categoryId)) setCategoryId(nextCats[0]?.id ?? 0);
  };

  const pressKey = (k: string) => {
    triggerHaptic(settings.hapticsEnabled, 8);
    if (k === 'DEL') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (['+', '−', '×', '÷'].includes(k)) {
      setExpr((prev) => {
        if (!prev) return '';
        const base = isCentsShift && !/[+−×÷]/.test(prev) ? String(Number(prev.replace(/\D/g, '') || '0') / 100) : prev;
        if (/[+−×÷]$/.test(base)) return base.slice(0, -1) + k;
        return base + k;
      });
      return;
    }
    if (k === '.') {
      if (usingCentsShiftNow) return;
      setExpr((prev) => {
        const last = prev.split(/[+−×÷]/).pop() ?? '';
        if (last.includes('.')) return prev;
        return prev === '' || /[+−×÷]$/.test(prev) ? prev + '0.' : prev + '.';
      });
      return;
    }
    setExpr((prev) => {
      if (prev.length >= 16) return prev;
      if (usingCentsShiftNow) return (prev + k).replace(/^0+/, '');
      const last = prev.split(/[+−×÷]/).pop() ?? '';
      if (last.includes('.') && last.split('.')[1].length >= 2) return prev;
      return prev === '0' ? k : prev + k;
    });
  };

  const handleSave = () => {
    if (hasOperator) {
      const res = evaluateCalculatorExpression(expr);
      if (res != null) {
        setExpr(isCentsShift && !showOperatorRow ? String(Math.round(res * 100)) : String(res));
        return;
      }
    }
    if (evaluatedAmount <= 0) return showToast('Enter an amount');
    const validCatId = categories.some((c) => c.id === categoryId) ? categoryId : filteredCats[0]?.id ?? categories[0]?.id;
    saveTransaction({
      id: editing?.id,
      amount: evaluatedAmount,
      note: note.trim(),
      categoryId: validCatId,
      type,
      dateEpochDay,
      repeatCycle,
      templateId: editing?.templateId ?? null,
      lastGeneratedEpochDay: editing?.lastGeneratedEpochDay ?? null,
      accountId
    });
    triggerHaptic(settings.hapticsEnabled, 14);
    onClose();
  };

  const handleDelete = () => {
    if (!editing) return;
    const removed = deleteTransaction(editing.id);
    onClose();
    if (removed) showToast('Transaction deleted', () => restoreTransaction(removed));
  };

  const createCategory = () => {
    if (!newCatName.trim()) return;
    const id = addCategory({
      name: newCatName.trim(),
      emoji: newCatEmoji || '📌',
      colorHex: newCatColor,
      type,
      isDefault: false
    });
    setCategoryId(id);
    setNewCatName('');
    setShowNewCat(false);
    setShowCatPicker(false);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet sheet-full" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />

        {/* Exact Dime Top Bar: Close | Expense/Income GlassSegmentedPicker | Delete + Repeat */}
        <div className="between" style={{ gap: 8 }}>
          <button className="glass-circle" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>

          {settings.incomeTracking ? (
            <div className="glass-seg">
              <button className={`glass-seg-item ${type === 'EXPENSE' ? 'active' : ''}`} onClick={() => switchType('EXPENSE')}>
                Expense
              </button>
              <button className={`glass-seg-item ${type === 'INCOME' ? 'active' : ''}`} onClick={() => switchType('INCOME')}>
                Income
              </button>
            </div>
          ) : (
            <span style={{ fontSize: 20, fontWeight: 600 }}>{editing ? 'Edit' : 'Expense'}</span>
          )}

          <div className="row" style={{ gap: 8 }}>
            {editing && (
              <button
                className="glass-circle"
                style={{ background: 'rgba(254, 71, 58, 0.18)', color: 'var(--danger)' }}
                onClick={handleDelete}
                aria-label="Delete"
              >
                <Trash2 size={18} />
              </button>
            )}

            <div style={{ position: 'relative' }}>
              <button
                className="glass-circle"
                style={
                  repeatCycle !== 'NONE'
                    ? { background: 'rgba(0, 168, 111, 0.2)', color: 'var(--income)' }
                    : undefined
                }
                onClick={() => setShowRepeatMenu((v) => !v)}
                aria-label="Repeat"
              >
                <Repeat size={18} />
              </button>
              {showRepeatMenu && (
                <>
                  <div className="popover-backdrop" onClick={() => setShowRepeatMenu(false)} />
                  <div className="popover-menu" style={{ right: 0, top: 50 }}>
                    {REPEAT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        className="popover-row"
                        onClick={() => { setRepeatCycle(opt.value); setShowRepeatMenu(false); }}
                      >
                        <span>{opt.label}</span>
                        {repeatCycle === opt.value && <Check size={16} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Centered Amount + Note Area (flex: 1) */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8
          }}
        >
          <div className="row" style={{ gap: 12, justifyContent: 'center' }}>
            {settings.showCalculator && (
              <button
                className="glass-circle"
                style={
                  showOperatorRow
                    ? { background: 'var(--dark-bg)', color: 'var(--light-icon)' }
                    : { color: 'var(--text-sub)' }
                }
                onClick={() => setShowOperatorRow((v) => !v)}
                aria-label="Toggle calculator"
              >
                <Calculator size={18} />
              </button>
            )}

            <div
              className="dual-amount"
              style={{
                fontSize: amountFontSize,
                fontWeight: 700,
                opacity: hasInput ? 1 : 0.3,
                color: type === 'INCOME' && hasInput ? 'var(--income)' : 'var(--text)'
              }}
            >
              <span className="dual-prefix">
                {type === 'INCOME' && hasInput ? `+${currency.symbol}` : currency.symbol}
              </span>
              <span>{displayDigits}</span>
            </div>

            {!usingCentsShiftNow && expr.length > 0 && (
              <button className="glass-circle" onClick={() => pressKey('DEL')} aria-label="Backspace">
                <Delete size={19} />
              </button>
            )}
          </div>

          {hasOperator && evaluatedAmount > 0 && (
            <div className="tnum" style={{ fontSize: 15, fontWeight: 500, color: 'var(--text-sub)' }}>
              = {formatCurrency(evaluatedAmount, currency)}
            </div>
          )}

          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 80))}
            placeholder="Note"
            style={{
              width: '72%',
              height: 44,
              border: 'none',
              background: 'transparent',
              outline: 'none',
              textAlign: 'center',
              fontSize: 17,
              fontWeight: 500
            }}
          />
        </div>

        {/* Exact Dime Inline Metadata Row: Today · 🍔 Food · Cash */}
        <div className="row" style={{ justifyContent: 'center', gap: 8, padding: '8px 0 12px', flexWrap: 'wrap' }}>
          <label style={{ position: 'relative', fontSize: 17, fontWeight: 600, color: 'var(--text-sub)', cursor: 'pointer' }}>
            {formatDayHeading(dateEpochDay, today)}
            <input
              type="date"
              value={epochDayToIso(dateEpochDay)}
              onChange={(e) => {
                const ep = isoToEpochDay(e.target.value);
                if (ep != null) setDateEpochDay(ep);
              }}
              style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
            />
          </label>

          <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-sub)', opacity: 0.5 }}>·</span>

          <button
            style={{
              fontSize: 17,
              fontWeight: 600,
              color: selectedCategory ? argbToCss(selectedCategory.colorHex) : 'var(--text-sub)'
            }}
            onClick={() => setShowCatPicker(true)}
          >
            {selectedCategory ? `${selectedCategory.emoji} ${selectedCategory.name}` : 'Category'}
          </button>

          {accounts.length > 0 && (
            <>
              <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-sub)', opacity: 0.5 }}>·</span>
              <div style={{ position: 'relative' }}>
                <button
                  style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-sub)' }}
                  onClick={() => setShowAccMenu((v) => !v)}
                >
                  {selectedAccount ? `${selectedAccount.type.emoji} ${selectedAccount.name}` : 'No account'}
                </button>
                {showAccMenu && (
                  <>
                    <div className="popover-backdrop" onClick={() => setShowAccMenu(false)} />
                    <div className="popover-menu" style={{ bottom: 34, right: 0 }}>
                      <button className="popover-row" onClick={() => { setAccountId(null); setShowAccMenu(false); }}>
                        <span>No account</span>
                        {accountId == null && <Check size={15} />}
                      </button>
                      {accounts.map((a) => (
                        <button key={a.id} className="popover-row" onClick={() => { setAccountId(a.id); setShowAccMenu(false); }}>
                          <span>{a.type.emoji} {a.name}</span>
                          {accountId === a.id && <Check size={15} />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* Collapsible Calculator Operators Row */}
        {showOperatorRow && settings.showCalculator && (
          <div className="dime-op-row">
            {['÷', '×', '−', '+'].map((op) => (
              <button key={op} className="dime-op-key" onClick={() => pressKey(op)}>{op}</button>
            ))}
          </div>
        )}

        {/* Exact Dime 3-Column Number Pad */}
        <div className="dime-numpad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} className="dime-num-key" onClick={() => pressKey(d)}>{d}</button>
          ))}
          <button
            className="dime-num-key"
            onClick={() => pressKey(usingCentsShiftNow ? 'DEL' : '.')}
            aria-label={usingCentsShiftNow ? 'Backspace' : 'Decimal'}
          >
            {usingCentsShiftNow ? <Delete size={22} /> : '.'}
          </button>
          <button className="dime-num-key" onClick={() => pressKey('0')}>0</button>
          <button className="dime-num-key submit" onClick={handleSave} aria-label="Save">
            {hasOperator ? '=' : <Check size={24} strokeWidth={2.8} />}
          </button>
        </div>

        {/* Category Picker Sheet */}
        {showCatPicker && (
          <div className="sheet-backdrop" onClick={() => setShowCatPicker(false)}>
            <div className="sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="between" style={{ marginBottom: 14 }}>
                <span style={{ fontSize: 19, fontWeight: 700 }}>Category</span>
                <button className="pill" onClick={() => setShowNewCat(true)}><Plus size={15} /> New</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {filteredCats.map((cat) => {
                  const active = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => { setCategoryId(cat.id); setShowCatPicker(false); }}
                      style={{
                        padding: '12px 8px',
                        borderRadius: 16,
                        background: active ? argbToCss(cat.colorHex) : argbToCss(cat.colorHex, 0.14),
                        color: active ? '#fff' : 'var(--text)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6
                      }}
                    >
                      <span style={{ fontSize: 22 }}>{cat.emoji}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* New Category Modal */}
        {showNewCat && (
          <div className="sheet-backdrop" onClick={() => setShowNewCat(false)}>
            <div className="sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="between" style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 18, fontWeight: 700 }}>New Category</span>
                <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setShowNewCat(false)}><X size={16} /></button>
              </div>
              <input className="input" placeholder="Category name" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} style={{ marginBottom: 12 }} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 110, overflowY: 'auto', marginBottom: 12 }}>
                {QUICK_EMOJIS.slice(0, 40).map((em) => (
                  <button
                    key={em}
                    onClick={() => setNewCatEmoji(em)}
                    style={{ width: 36, height: 36, borderRadius: 10, fontSize: 18, background: newCatEmoji === em ? argbToCss(newCatColor, 0.25) : 'var(--bg-secondary)' }}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {CATEGORY_COLORS.slice(0, 12).map((c) => (
                  <button key={c} onClick={() => setNewCatColor(c)} style={{ width: 28, height: 28, borderRadius: 99, background: argbToCss(c), outline: newCatColor === c ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} />
                ))}
              </div>
              <button className="btn-primary" onClick={createCategory}>Create Category</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
