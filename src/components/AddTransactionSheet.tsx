import React, { useMemo, useState } from 'react';
import { Calendar, Check, Delete, Plus, Repeat, Trash2, Wallet, X } from 'lucide-react';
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
  { value: 'NONE', label: 'No repeat' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'YEARLY', label: 'Yearly' }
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

  // Amount expression state
  const [expr, setExpr] = useState<string>(() => {
    if (!editing) return '';
    if (settings.numberEntryMode === 'CENTS_SHIFT') return String(Math.round(editing.amount * 100));
    return String(roundToCents(editing.amount));
  });

  // Inline new category modal
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('✨');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);

  const isCentsShift = settings.numberEntryMode === 'CENTS_SHIFT';
  const hasCalcOp = /[+\-×÷]/.test(expr);

  const computedAmount = useMemo(() => {
    if (!expr) return 0;
    if (isCentsShift && !hasCalcOp) {
      const digits = expr.replace(/\D/g, '');
      return digits ? Number(digits) / 100 : 0;
    }
    return evaluateCalculatorExpression(expr) ?? 0;
  }, [expr, isCentsShift, hasCalcOp]);

  const displayAmount = useMemo(() => {
    if (!expr) return '0';
    if (isCentsShift && !hasCalcOp) {
      const val = Number(expr.replace(/\D/g, '') || '0') / 100;
      return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return groupThousands(expr);
  }, [expr, isCentsShift, hasCalcOp]);

  const switchType = (next: TransactionType) => {
    setType(next);
    const nextCats = categories.filter((c) => c.type === next && c.systemKey !== SYSTEM_KEY_DEBT);
    if (!nextCats.some((c) => c.id === categoryId)) {
      setCategoryId(nextCats[0]?.id ?? 0);
    }
  };

  const pressKey = (k: string) => {
    triggerHaptic(settings.hapticsEnabled, 8);
    if (k === 'DEL') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (k === '=') {
      const res = evaluateCalculatorExpression(expr);
      if (res != null) {
        setExpr(isCentsShift ? String(Math.round(res * 100)) : String(res));
      }
      return;
    }
    if (['+', '−', '×', '÷'].includes(k)) {
      setExpr((prev) => {
        if (!prev) return '';
        const base = isCentsShift && !/[+\-×÷]/.test(prev) ? String(Number(prev.replace(/\D/g, '') || '0') / 100) : prev;
        if (/[+\-−×÷]$/.test(base)) return base.slice(0, -1) + k;
        return base + k;
      });
      return;
    }
    if (k === '.') {
      if (isCentsShift && !hasCalcOp) return;
      setExpr((prev) => {
        const lastPart = prev.split(/[+\-−×÷]/).pop() ?? '';
        if (lastPart.includes('.')) return prev;
        return prev === '' || /[+\-−×÷]$/.test(prev) ? prev + '0.' : prev + '.';
      });
      return;
    }
    // Digit
    setExpr((prev) => {
      if (prev.length >= 16) return prev;
      if (isCentsShift && !hasCalcOp) return (prev + k).replace(/^0+/, '');
      const lastPart = prev.split(/[+\-−×÷]/).pop() ?? '';
      if (lastPart.includes('.') && lastPart.split('.')[1].length >= 2) return prev;
      return prev === '0' ? k : prev + k;
    });
  };

  const handleSave = () => {
    if (hasCalcOp) {
      const res = evaluateCalculatorExpression(expr);
      if (res != null) {
        setExpr(isCentsShift ? String(Math.round(res * 100)) : String(res));
        return;
      }
    }
    if (computedAmount <= 0) {
      showToast('Enter an amount greater than 0');
      return;
    }
    const validCatId = categories.some((c) => c.id === categoryId) ? categoryId : filteredCats[0]?.id ?? categories[0]?.id;
    saveTransaction({
      id: editing?.id,
      amount: computedAmount,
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
    if (removed) {
      showToast('Transaction deleted', () => restoreTransaction(removed));
    }
  };

  const handleCreateCategory = () => {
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
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />

        {/* Header */}
        <div className="between" style={{ marginBottom: 12 }}>
          <button onClick={onClose} className="pill" aria-label="Close">
            <X size={16} />
          </button>

          {settings.incomeTracking ? (
            <div className="seg-control" style={{ width: 200 }}>
              <button className={`seg-btn ${type === 'EXPENSE' ? 'active' : ''}`} onClick={() => switchType('EXPENSE')}>
                Expense
              </button>
              <button className={`seg-btn ${type === 'INCOME' ? 'active' : ''}`} onClick={() => switchType('INCOME')}>
                Income
              </button>
            </div>
          ) : (
            <span style={{ fontWeight: 700, fontSize: 16 }}>{editing ? 'Edit Expense' : 'New Expense'}</span>
          )}

          {editing ? (
            <button onClick={handleDelete} className="pill" style={{ color: 'var(--danger)' }} aria-label="Delete">
              <Trash2 size={16} />
            </button>
          ) : (
            <div style={{ width: 38 }} />
          )}
        </div>

        {/* Big Amount Display */}
        <div style={{ textAlign: 'center', padding: '10px 0 8px' }}>
          <div
            className="tnum"
            style={{
              fontSize: displayAmount.length > 10 ? 34 : 46,
              fontWeight: 600,
              letterSpacing: -1,
              color: type === 'INCOME' ? 'var(--income)' : 'var(--text)',
              lineHeight: 1.15
            }}
          >
            <span style={{ opacity: 0.55, marginRight: 2, fontSize: '0.68em' }}>
              {settings.showPlusMinusSign ? (type === 'INCOME' ? '+' : '−') : ''}
              {currency.symbol}
            </span>
            {displayAmount}
          </div>
          {hasCalcOp && (
            <div className="tnum" style={{ fontSize: 13, color: 'var(--text-sub)', marginTop: 2 }}>
              = {currency.symbol}
              {computedAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </div>
          )}
        </div>

        {/* Note input */}
        <input
          className="input"
          placeholder="Add a note..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          style={{ textAlign: 'center', marginBottom: 10, padding: '10px 14px', fontSize: 14 }}
        />

        {/* Category Picker */}
        <div className="hscroll" style={{ marginBottom: 10 }}>
          {filteredCats.map((cat) => {
            const active = cat.id === categoryId;
            return (
              <button
                key={cat.id}
                onClick={() => setCategoryId(cat.id)}
                className="pill"
                style={{
                  flexShrink: 0,
                  background: active ? argbToCss(cat.colorHex) : 'var(--bg-secondary)',
                  color: active ? '#fff' : 'var(--text)'
                }}
              >
                <span>{cat.emoji}</span>
                <span>{cat.name}</span>
              </button>
            );
          })}
          <button className="pill" style={{ flexShrink: 0 }} onClick={() => setShowNewCat(true)}>
            <Plus size={14} /> New
          </button>
        </div>

        {/* Metadata row: Date, Repeat, Account */}
        <div className="hscroll" style={{ marginBottom: 4 }}>
          <label className="pill" style={{ flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
            <Calendar size={14} />
            <span>{formatDayHeading(dateEpochDay, today)}</span>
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

          <label className="pill" style={{ flexShrink: 0 }}>
            <Repeat size={14} />
            <select
              value={repeatCycle}
              onChange={(e) => setRepeatCycle(e.target.value as RepeatCycle)}
              style={{ background: 'transparent', border: 'none', outline: 'none', fontWeight: 600, fontSize: 13 }}
            >
              {REPEAT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} style={{ color: '#000' }}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          {accounts.length > 0 && (
            <label className="pill" style={{ flexShrink: 0 }}>
              <Wallet size={14} />
              <select
                value={accountId ?? ''}
                onChange={(e) => setAccountId(e.target.value ? Number(e.target.value) : null)}
                style={{ background: 'transparent', border: 'none', outline: 'none', fontWeight: 600, fontSize: 13 }}
              >
                <option value="" style={{ color: '#000' }}>No account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id} style={{ color: '#000' }}>
                    {a.type.emoji} {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Custom Keypad */}
        <div className={`keypad ${settings.showCalculator ? '' : 'no-calc'}`}>
          {settings.showCalculator ? (
            <>
              <button className="key-btn" onClick={() => pressKey('1')}>1</button>
              <button className="key-btn" onClick={() => pressKey('2')}>2</button>
              <button className="key-btn" onClick={() => pressKey('3')}>3</button>
              <button className="key-btn op" onClick={() => pressKey('÷')}>÷</button>

              <button className="key-btn" onClick={() => pressKey('4')}>4</button>
              <button className="key-btn" onClick={() => pressKey('5')}>5</button>
              <button className="key-btn" onClick={() => pressKey('6')}>6</button>
              <button className="key-btn op" onClick={() => pressKey('×')}>×</button>

              <button className="key-btn" onClick={() => pressKey('7')}>7</button>
              <button className="key-btn" onClick={() => pressKey('8')}>8</button>
              <button className="key-btn" onClick={() => pressKey('9')}>9</button>
              <button className="key-btn op" onClick={() => pressKey('−')}>−</button>

              <button className="key-btn" onClick={() => pressKey(isCentsShift && !hasCalcOp ? '00' : '.')}>
                {isCentsShift && !hasCalcOp ? '00' : '.'}
              </button>
              <button className="key-btn" onClick={() => pressKey('0')}>0</button>
              <button className="key-btn" onClick={() => pressKey('DEL')} aria-label="Backspace">
                <Delete size={20} />
              </button>
              <button className="key-btn op" onClick={() => pressKey('+')}>+</button>
            </>
          ) : (
            <>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} className="key-btn" onClick={() => pressKey(d)}>{d}</button>
              ))}
              <button className="key-btn" onClick={() => pressKey(isCentsShift ? '00' : '.')}>
                {isCentsShift ? '00' : '.'}
              </button>
              <button className="key-btn" onClick={() => pressKey('0')}>0</button>
              <button className="key-btn" onClick={() => pressKey('DEL')} aria-label="Backspace">
                <Delete size={20} />
              </button>
            </>
          )}
        </div>

        <button className="btn-primary" style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={handleSave}>
          {hasCalcOp ? '=' : <Check size={18} />}
          <span>{hasCalcOp ? 'Evaluate' : editing ? 'Save Changes' : 'Save'}</span>
        </button>

        {/* Inline New Category Mini-Sheet */}
        {showNewCat && (
          <div className="sheet-backdrop" onClick={() => setShowNewCat(false)}>
            <div className="sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="between" style={{ marginBottom: 12 }}>
                <span style={{ fontWeight: 700, fontSize: 17 }}>New {type === 'INCOME' ? 'Income' : 'Expense'} Category</span>
                <button onClick={() => setShowNewCat(false)}><X size={18} /></button>
              </div>
              <input
                className="input"
                placeholder="Category name"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                style={{ marginBottom: 12 }}
              />
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 6 }}>Emoji</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 110, overflowY: 'auto', marginBottom: 12 }}>
                {QUICK_EMOJIS.slice(0, 40).map((em) => (
                  <button
                    key={em}
                    onClick={() => setNewCatEmoji(em)}
                    style={{
                      width: 36, height: 36, borderRadius: 10, fontSize: 18,
                      background: newCatEmoji === em ? argbToCss(newCatColor, 0.25) : 'var(--bg-secondary)',
                      border: newCatEmoji === em ? `2px solid ${argbToCss(newCatColor)}` : '2px solid transparent'
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 6 }}>Color</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {CATEGORY_COLORS.slice(0, 12).map((c) => (
                  <button
                    key={c}
                    onClick={() => setNewCatColor(c)}
                    style={{
                      width: 28, height: 28, borderRadius: 99, background: argbToCss(c),
                      outline: newCatColor === c ? '3px solid var(--text)' : 'none', outlineOffset: 2
                    }}
                  />
                ))}
              </div>
              <button className="btn-primary" onClick={handleCreateCategory}>Create Category</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
