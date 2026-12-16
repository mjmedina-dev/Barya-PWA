import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { argbToCss, CATEGORY_COLORS, RepeatCycle, Transaction, TransactionType } from '../types';
import { amountInputText, evaluateCalculatorExpression, formatCurrency, formatDayHeading, groupThousands, roundToCents } from '../analytics';
import { REPEAT_CYCLES, REPEAT_LABEL, TYPE_OPTIONS } from '../labels';
import { useBarya } from '../store';
import {
  DeleteDialog,
  DimeAlertDialog,
  DimeDatePickerDialog,
  DimeDualAmountText,
  DimeGlassCircleButton,
  DimeNumberPad,
  GlassPopoverMenu,
  GlassPopoverRow,
  GlassSegmentedPicker,
  NewCategoryDialog,
  useScrollLock,
  useSwipeDown
} from './DimePrimitives';

const OPERATORS = '+−×÷';
const evaluate = (text: string) => evaluateCalculatorExpression(text) ?? 0;
const toCents = (amount: number) => Math.round(amount * 100);

interface Props {
  editing: Transaction | null;
  initialType?: TransactionType;
  onClose: () => void;
}

export const AddTransactionSheet: React.FC<Props> = ({ editing, initialType = 'EXPENSE', onClose }) => {
  const {
    categories, accounts, transactions, transactionsById, settings, currency, today,
    saveTransaction, deleteTransaction, restoreTransaction, stopRepeating, addCategory, showToast
  } = useBarya();

  const card = useRef<HTMLDivElement>(null);
  useScrollLock();
  useSwipeDown(card, onClose);

  // The entry this one's series repeats, while it still repeats.
  const root = editing ? (editing.templateId != null ? transactionsById.get(editing.templateId) : undefined) ?? editing : null;
  const series = root && root.repeatCycle !== 'NONE' ? root : null;

  const [type, setType] = useState<TransactionType>(editing?.type ?? initialType);
  const [cents, setCents] = useState(editing ? toCents(editing.amount) : 0);
  const [expression, setExpression] = useState(editing ? amountInputText(editing.amount) : '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [date, setDate] = useState(editing?.dateEpochDay ?? today);
  const [repeat, setRepeat] = useState<RepeatCycle>(series?.repeatCycle ?? 'NONE');
  const [accountId, setAccountId] = useState<number | null>(() =>
    editing
      ? editing.accountId ?? null
      : transactions.find((t) => t.accountId != null && accounts.some((a) => a.id === t.accountId))?.accountId ?? accounts[0]?.id ?? null
  );
  const [operators, setOperators] = useState(false);
  const [menu, setMenu] = useState<'repeat' | 'account' | null>(null);
  const [dialog, setDialog] = useState<'date' | 'category' | 'newCategory' | 'delete' | 'stop' | null>(null);
  const done = useRef(false);

  const choices = useMemo(() => categories.filter((c) => c.type === type), [categories, type]);
  const [pickedCategory, setPickedCategory] = useState(editing?.categoryId ?? 0);
  // The last pick if it fits the type, then the entry's own category, then the first one.
  const category =
    choices.find((c) => c.id === pickedCategory) ?? choices.find((c) => c.id === editing?.categoryId) ?? choices[0];
  const account = accounts.find((a) => a.id === accountId);

  const centsShift = settings.numberEntryMode === 'CENTS_SHIFT' && currency.defaultDecimals > 0;
  const shifting = centsShift && !operators;
  const amount = shifting ? cents / 100 : roundToCents(evaluate(expression));
  const hasOperator = !shifting && [...expression.slice(1)].some((c) => OPERATORS.includes(c));
  const hasInput = shifting ? cents > 0 : expression.length > 0;
  const digits = shifting
    ? (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : groupThousands(expression || '0');
  const length = currency.symbol.length + digits.length;
  const amountSize = length <= 6 ? 60 : length <= 8 ? 48 : length <= 11 ? 36 : length <= 16 ? 26 : 20;

  const write = (next: string) => {
    setExpression(next);
    setCents(toCents(evaluate(next)));
  };
  const writeCents = (next: number) => {
    setCents(next);
    setExpression(next === 0 ? '' : (next / 100).toFixed(2));
  };

  const typeDigit = (key: string) => {
    if (shifting) {
      if (key !== '.' && cents < 1_000_000_000) writeCents(cents * 10 + Number(key));
      return;
    }
    const last = expression.split(/[+−×÷]/).pop() ?? '';
    if (key === '.') {
      if ((currency.defaultDecimals === 0 && !operators) || last.includes('.')) return;
      setExpression(last ? `${expression}.` : `${expression}0.`);
      return;
    }
    if (last === '0') return write(expression.slice(0, -1) + key);
    const [whole, decimals] = last.split('.');
    if (decimals != null ? decimals.length >= 2 : whole.length >= 8) return;
    write(expression + key);
  };
  const typeOperator = (op: string) => {
    const base = expression || (cents > 0 ? (cents / 100).toFixed(2) : '');
    if (base) setExpression((OPERATORS.includes(base[base.length - 1]) ? base.slice(0, -1) : base) + op);
  };
  const backspace = () => (shifting ? writeCents(Math.floor(cents / 10)) : write(expression.slice(0, -1)));
  const collapse = () => {
    const result = evaluateCalculatorExpression(expression);
    if (result != null) write(amountInputText(result));
  };

  const suggestions = useMemo(() => {
    const q = note.trim().toLowerCase();
    if (!q || editing) return [];
    const seen = new Set<string>();
    const out: Transaction[] = [];
    for (const t of transactions) {
      const key = t.note.toLowerCase();
      if (t.type !== type || !key.trim() || !key.includes(q) || key === q || seen.has(key)) continue;
      seen.add(key);
      if (out.push(t) === 4) break;
    }
    return out;
  }, [note, editing, transactions, type]);

  const canSubmit = amount > 0 && category != null;
  const submit = () => {
    if (done.current || !canSubmit) return;
    done.current = true;
    const last = editing?.lastGeneratedEpochDay;
    saveTransaction({
      id: editing?.id,
      amount,
      note: note.trim(),
      categoryId: category.id,
      type,
      dateEpochDay: date,
      createdAtMillis: editing?.createdAtMillis,
      repeatCycle: repeat,
      templateId: editing?.templateId ?? null,
      lastGeneratedEpochDay:
        last == null || editing!.dateEpochDay !== date ? null : editing!.repeatCycle === 'NONE' ? Math.max(last, today) : last,
      accountId: account?.id ?? null
    });
    onClose();
  };

  // Typing on a hardware keyboard works like the pad.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (dialog || menu || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return;
      if (/^[\d.]$/.test(e.key)) typeDigit(e.key);
      else if (e.key === 'Backspace') backspace();
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) submit();
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const dragStart = useRef<[number, number] | null>(null);
  const dot = <span style={{ color: 'var(--subtitle-text)', opacity: 0.5, fontWeight: 600 }}>·</span>;
  const metaStyle: React.CSSProperties = { padding: '12px 4px', fontSize: 17, fontWeight: 600, color: 'var(--subtitle-text)' };
  const repeating = repeat !== 'NONE';

  return createPortal(
    <div className="dime-sheet-scrim" style={{ padding: 0 }} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div ref={card} className="dime-full-sheet" role="dialog" aria-modal="true" aria-label={editing ? 'Edit transaction' : 'Add transaction'}>
        <div className="row" style={{ width: '100%', height: 44, flexShrink: 0, justifyContent: 'space-between', gap: 10 }}>
          <DimeGlassCircleButton icon="ic_sf_xmark" label="Close" onClick={onClose} />
          {settings.incomeTracking || editing?.type === 'INCOME' ? (
            <GlassSegmentedPicker value={type} options={TYPE_OPTIONS} onSelect={setType} />
          ) : (
            <span style={{ fontSize: 20, fontWeight: 600 }}>Expense</span>
          )}
          <div className="row" style={{ gap: 8 }}>
            {editing && (
              <DimeGlassCircleButton
                icon="ic_sf_trash_fill"
                label="Delete transaction"
                containerColor="color-mix(in srgb, var(--alert-red) 20%, transparent)"
                iconColor="var(--alert-red)"
                onClick={() => setDialog('delete')}
              />
            )}
            <div>
              <DimeGlassCircleButton
                icon="ic_sf_repeat"
                label="Repeat cycle"
                containerColor={repeating ? 'color-mix(in srgb, var(--income-green) 20%, transparent)' : undefined}
                iconColor={repeating ? 'var(--income-green)' : undefined}
                onClick={() => setMenu('repeat')}
              />
              {menu === 'repeat' && (
                <GlassPopoverMenu align="end" onDismiss={() => setMenu(null)}>
                  {REPEAT_CYCLES.map((c) => (
                    <GlassPopoverRow key={c} title={REPEAT_LABEL[c]} selected={c === repeat} onClick={() => { setRepeat(c); setMenu(null); }} />
                  ))}
                </GlassPopoverMenu>
              )}
            </div>
          </div>
        </div>

        <div
          style={{ flex: 1, width: '100%', minHeight: 0, marginTop: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          onTouchStart={(e) => { dragStart.current = [e.touches[0].clientX, e.touches[0].clientY]; }}
          onTouchEnd={(e) => {
            const from = dragStart.current;
            dragStart.current = null;
            if (!from || !settings.incomeTracking) return;
            const dx = e.changedTouches[0].clientX - from[0];
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - from[1])) setType(dx > 0 ? 'INCOME' : 'EXPENSE');
          }}
        >
          <div className="row" style={{ justifyContent: 'center', gap: 12, maxWidth: '100%' }}>
            {settings.showCalculator && (
              <DimeGlassCircleButton
                icon="ic_sf_calculator"
                label="Toggle calculator operators"
                iconSize={18}
                containerColor={operators ? 'var(--dark-bg)' : undefined}
                iconColor={operators ? 'var(--light-icon)' : 'var(--subtitle-text)'}
                onClick={() => setOperators((v) => !v)}
              />
            )}
            <DimeDualAmountText
              prefix={type === 'INCOME' && hasInput ? `+${currency.symbol}` : currency.symbol}
              digits={digits}
              fontSize={amountSize}
              fontWeight={700}
              digitColor={hasInput ? 'var(--primary-text)' : 'color-mix(in srgb, var(--primary-text) 30%, transparent)'}
              style={{ lineHeight: 1.2 }}
            />
            {!shifting && expression && <DimeGlassCircleButton icon="ic_sf_delete_left_fill" label="Delete last digit" onClick={backspace} />}
          </div>
          {hasOperator && amount > 0 && (
            <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>= {formatCurrency(amount, currency)}</span>
          )}
          <input
            className="dime-bare-input"
            style={{ width: '70%', height: 44, fontSize: 17, fontWeight: 500, textAlign: 'center' }}
            placeholder="Note"
            aria-label="Note"
            maxLength={80}
            enterKeyHint="done"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </div>

        <div style={{ height: 4 }} />
        {suggestions.length > 0 ? (
          <div className="hscroll" style={{ width: '100%', flexShrink: 0 }}>
            {suggestions.map((s) => {
              const color = categories.find((c) => c.id === s.categoryId)?.colorHex ?? CATEGORY_COLORS[0];
              return (
                <button
                  key={s.id}
                  type="button"
                  className="dime-glass row pressable"
                  style={{ borderRadius: 999, padding: '12px 16px', gap: 6, flexShrink: 0, fontSize: 17, fontWeight: 500 }}
                  onClick={() => {
                    setNote(s.note);
                    if (amount <= 0) write(amountInputText(s.amount));
                    if (choices.some((c) => c.id === s.categoryId)) setPickedCategory(s.categoryId);
                  }}
                >
                  {s.note}
                  <span style={{ borderRadius: 8, padding: '2px 6px', fontSize: 13, color: argbToCss(color), background: argbToCss(color, 0.23) }}>
                    {formatCurrency(s.amount, currency)}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className="row" style={{ gap: 8, maxWidth: '100%', flexShrink: 0 }}>
              <button type="button" style={{ ...metaStyle, whiteSpace: 'nowrap' }} onClick={() => setDialog('date')}>{formatDayHeading(date, today)}</button>
              {dot}
              <button
                type="button"
                className="ellipsis"
                style={{ ...metaStyle, ...(category ? { color: argbToCss(category.colorHex) } : {}) }}
                onClick={() => setDialog('category')}
              >
                {category ? `${category.emoji} ${category.name}` : 'Category'}
              </button>
              {accounts.length > 0 && (
                <>
                  {dot}
                  <div style={{ minWidth: 0, display: 'flex' }}>
                    <button type="button" className="ellipsis" style={metaStyle} disabled={accounts.length <= 1 && !!account} onClick={() => setMenu('account')}>
                      {account ? `${account.type.emoji} ${account.name}` : 'Choose account'}
                    </button>
                    {menu === 'account' && (
                      <GlassPopoverMenu align="end" above onDismiss={() => setMenu(null)}>
                        {accounts.map((a) => (
                          <GlassPopoverRow key={a.id} title={`${a.type.emoji} ${a.name}`} selected={a.id === accountId} onClick={() => { setAccountId(a.id); setMenu(null); }} />
                        ))}
                      </GlassPopoverMenu>
                    )}
                  </div>
                </>
              )}
            </div>
            {series && (
              <div className="row" style={{ gap: 8, fontSize: 15, flexShrink: 0 }}>
                <span style={{ fontWeight: 500, color: 'var(--subtitle-text)' }}>{REPEAT_LABEL[series.repeatCycle]}</span>
                <button type="button" style={{ padding: '12px 6px', fontWeight: 600, color: 'var(--alert-red)' }} onClick={() => setDialog('stop')}>Stop Repeating</button>
              </div>
            )}
          </>
        )}

        <div style={{ height: 12, flexShrink: 0 }} />
        <DimeNumberPad
          centsShiftMode={centsShift}
          showOperatorRow={settings.showCalculator && operators}
          allowDecimal={currency.defaultDecimals > 0}
          submitEnabled={canSubmit}
          hapticsEnabled={settings.hapticsEnabled}
          onDigit={typeDigit}
          onOperator={typeOperator}
          onEquals={collapse}
          onBackspace={backspace}
          onSubmit={submit}
        />
      </div>

      {dialog === 'stop' && series && (
        <DeleteDialog
          title="Stop Repeating?"
          message="It won't be logged again. What's already logged stays."
          confirmLabel="Stop Repeating"
          onDismiss={() => setDialog(null)}
          onDelete={() => { setDialog(null); setRepeat('NONE'); stopRepeating(series.id); }}
        />
      )}
      {dialog === 'delete' && editing && (
        <DeleteDialog
          title={editing.type === 'INCOME' ? 'Delete Income?' : 'Delete Expense?'}
          message="You can undo this right after deleting."
          onDismiss={() => setDialog(null)}
          onDelete={() => {
            if (done.current) return;
            done.current = true;
            const removed = deleteTransaction(editing.id);
            onClose();
            if (removed) showToast('Transaction deleted', () => restoreTransaction(removed));
          }}
        />
      )}
      {dialog === 'category' && (
        <DimeAlertDialog title="Choose Category" onDismiss={() => setDialog(null)} dismissLabel="Close" confirmLabel="+ New Category" onConfirm={() => setDialog('newCategory')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {choices.map((c) => {
              const active = c.id === category?.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  className="row"
                  onClick={() => { setPickedCategory(c.id); setDialog(null); }}
                  style={{
                    borderRadius: 14, padding: '12px 16px', gap: 8, fontSize: 17, fontWeight: 500, color: 'var(--primary-text)',
                    background: active ? argbToCss(c.colorHex, 0.24) : 'var(--glass-tint)',
                    boxShadow: active ? `inset 0 0 0 1.5px ${argbToCss(c.colorHex)}` : 'none'
                  }}
                >
                  <span style={{ fontSize: 16 }}>{c.emoji}</span>
                  {c.name}
                </button>
              );
            })}
          </div>
        </DimeAlertDialog>
      )}
      {dialog === 'newCategory' && (
        <NewCategoryDialog
          initialType={type}
          onDismiss={() => setDialog(null)}
          onSave={(c) => {
            setPickedCategory(addCategory(c));
            setType(c.type);
            setDialog(null);
          }}
        />
      )}
      {dialog === 'date' && (
        <DimeDatePickerDialog date={date} startWeekOnMonday={settings.startWeekOnMonday} onDismiss={() => setDialog(null)} onSelect={setDate} />
      )}
    </div>,
    document.body
  );
};
