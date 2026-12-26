import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Account, argbToCss, CATEGORY_COLORS, readableOn, RepeatCycle, SYSTEM_KEY_DEBT, SYSTEM_KEY_HELD, Transaction, TransactionType } from '../types';
import { amountInputText, canHoldMoney, debtRemaining, epochDayToYmd, evaluateCalculatorExpression, formatCurrency, groupThousands, roundToCents } from '../analytics';
import { REPEAT_CYCLES, REPEAT_LABEL, TYPE_OPTIONS } from '../labels';
import { openDebtsTo } from '../debtLedger';
import { useBarya } from '../store';
import { DimeIcon } from '../icons';
import {
  ChoiceRow,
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
  NO_ACCOUNT,
  useScrollLock,
  useSwipeDown
} from './DimePrimitives';

const OPERATORS = '+−×÷';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Today", "Yesterday", "Tomorrow", else "Mon, 3 Feb". */
function sheetDate(day: number, today = NaN) {
  if (day === today) return 'Today';
  if (day === today - 1) return 'Yesterday';
  if (day === today + 1) return 'Tomorrow';
  const d = epochDayToYmd(day);
  return `${DAYS[d.dow]}, ${d.day} ${MONTHS[d.month - 1]}`;
}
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
    saveTransaction, saveTransactionAsDebt, deletesDebt, debts, deleteTransaction, stopRepeating, addCategory, showToast
  } = useBarya();
  const [closing, setClosing] = useState(false);
  // Slides the sheet down first, then removes it, instead of it vanishing in one frame.
  const close = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, 220);
  };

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
  // Which account the money moves through. An edited entry keeps its own (none stays none, so fixing an old entry never
  // moves money); a new one takes the last one used, else the first. Managed accounts are only ever picked on purpose,
  // so personal spending never lands on one by default.
  const [accountId, setAccountId] = useState<number | null>(() => {
    if (editing) return editing.accountId ?? null;
    const own = accounts.filter((a) => !a.isHeld);
    return transactions.find((t) => own.some((a) => a.id === t.accountId))?.accountId ?? own[0]?.id ?? null;
  });
  const [operators, setOperators] = useState(false);
  const [menu, setMenu] = useState<'repeat' | 'account' | null>(null);
  const [dialog, setDialog] = useState<'date' | 'category' | 'newCategory' | 'delete' | 'stop' | null>(null);
  // A new expense on a managed account, waiting for "is this a debt?".
  const [askDebt, setAskDebt] = useState<{ entry: Omit<Transaction, 'id' | 'createdAtMillis'>; held: Account } | null>(null);
  const done = useRef(false);

  // An entry that belongs to a debt keeps its type, and a loan or payment its category too.
  /** The open debt to that account the expense is added to; null makes a new one. */
  const [ontoId, setOntoId] = useState<number | null>(null);
  const typeLocked = editing?.debtId != null;
  const categoryLocked = typeLocked && categories.some((c) => c.id === editing?.categoryId && c.systemKey === SYSTEM_KEY_DEBT);
  const onManaged = accounts.some((a) => a.id === accountId && a.isHeld);
  // Built-in categories are only set by their own flows: anything picked into them by hand would silently drop out of
  // budgets and insights. Managed Funds is there for managed accounts, and an entry that already has one keeps it.
  const choices = useMemo(
    () =>
      categories
        .filter((c) => c.type === type && (c.systemKey == null || c.id === editing?.categoryId || (onManaged && c.systemKey === SYSTEM_KEY_HELD)))
        .sort((a, b) => Number(onManaged && b.systemKey === SYSTEM_KEY_HELD) - Number(onManaged && a.systemKey === SYSTEM_KEY_HELD)),
    [categories, type, editing?.categoryId, onManaged]
  );
  const [pickedCategory, setPickedCategory] = useState<number | null>(null);
  // Money coming into a managed account is managed funds, unless another category was chosen.
  const managedIncome = !editing && onManaged && type === 'INCOME' && pickedCategory == null
    ? choices.find((c) => c.systemKey === SYSTEM_KEY_HELD) : undefined;
  // The pick if it fits the type, then the entry's own category, then the first ordinary one.
  const category =
    managedIncome ??
    choices.find((c) => c.id === pickedCategory) ??
    choices.find((c) => c.id === editing?.categoryId && c.type === type) ??
    choices.find((c) => c.systemKey == null);
  const account = accounts.find((a) => a.id === accountId);
  const pageBg = getComputedStyle(document.documentElement).getPropertyValue('--primary-bg') || '#ffffff';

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
    const entry = {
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
        // Moved to another day before it repeated, it starts over; after, what it logged isn't logged again.
        last == null || (editing!.dateEpochDay !== date && !transactions.some((t) => t.templateId === editing!.id)) ? null : editing!.repeatCycle === 'NONE' ? Math.max(last, today) : last,
      accountId: account?.id ?? null,
      debtId: editing?.debtId ?? null,
      debtPart: editing?.debtPart ?? null,
      debtPair: editing?.debtPair ?? null
    };
    // A new expense on a managed account: asked whether it's a debt before it's saved. Income there is money coming in,
    // and Managed Funds spending (paying it out, its own costs) is the owner's, so neither is owed.
    if (account?.isHeld && !editing && type === 'EXPENSE' && category.systemKey !== SYSTEM_KEY_HELD) {
      setAskDebt({ entry, held: account });
      return;
    }
    saveTransaction(entry);
    close();
  };

  // Spending more than an account has: said before saving, never stopped (credit cards hold debt).
  const overdrawn = (() => {
    if (!account || type !== 'EXPENSE' || !canHoldMoney(account)) return false;
    const counted = editing && editing.accountId === account.id && editing.type === 'EXPENSE' && editing.dateEpochDay <= today ? editing.amount : 0;
    return amount > account.balance + counted + 0.005;
  })();

  // Typing on a hardware keyboard works like the pad.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (dialog || menu || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return;
      if (/^[\d.]$/.test(e.key)) typeDigit(e.key);
      else if (e.key === 'Backspace') backspace();
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) submit();
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const dragStart = useRef<[number, number] | null>(null);
  const dot = <span style={{ color: 'var(--subtitle-text)', opacity: 0.5, fontWeight: 600 }}>·</span>;
  const metaStyle: React.CSSProperties = { padding: '12px 4px', fontSize: 17, fontWeight: 600, color: 'var(--subtitle-text)' };
  const repeating = repeat !== 'NONE';

  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const resize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  // Too short to stack: the number pad goes beside the amount, as tall as there's room for.
  const onItsSide = size.w > size.h && size.h < 600;

  const showTypePicker = !typeLocked && (settings.incomeTracking || editing?.type === 'INCOME');
  const topBar = (
    // A row, not a stack: with Delete showing too, the Expense/Income pill keeps clear of the buttons.
    <div className="row" style={{ width: '100%', height: 44, flexShrink: 0 }}>
      <DimeGlassCircleButton icon="ic_sf_xmark" label="Close" onClick={close} />
      <div style={{ flex: 1, minWidth: 10 }} />
      {showTypePicker ? (
        <GlassSegmentedPicker value={type} options={TYPE_OPTIONS} onSelect={setType} />
      ) : (
        <span style={{ fontSize: 20, fontWeight: 600 }}>{type === 'INCOME' ? 'Income' : 'Expense'}</span>
      )}
      <div style={{ flex: 1, minWidth: 10 }} />
      {editing ? (
        <DimeGlassCircleButton
          icon="ic_sf_trash_fill"
          label="Delete transaction"
          containerColor="color-mix(in srgb, var(--alert-red) 20%, transparent)"
          iconColor="var(--alert-red)"
          onClick={() => setDialog('delete')}
        />
      ) : (
        // Keeps the Expense/Income pill in the middle.
        <div style={{ width: 44, flexShrink: 0 }} />
      )}
    </div>
  );

  const amountAndNote = (
    <div
      style={{ flex: 1, width: '100%', minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}
      onTouchStart={(e) => { dragStart.current = [e.touches[0].clientX, e.touches[0].clientY]; }}
      onTouchEnd={(e) => {
        const from = dragStart.current;
        dragStart.current = null;
        if (!from || !settings.incomeTracking || typeLocked) return;
        const dx = e.changedTouches[0].clientX - from[0];
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - from[1])) setType(dx > 0 ? 'INCOME' : 'EXPENSE');
      }}
    >
      {/* Centred while it fits; on a short screen it scrolls instead of being cut. */}
      <div style={{ flex: 1 }} />
      {/* The amount takes only the room left beside the Delete button, shrinking to fit, so a long sum never pushes the
          button off the screen. */}
      <div className="row" style={{ width: '100%', padding: '0 12px', justifyContent: 'center' }}>
        <div style={{ width: 56, flexShrink: 0 }} />
        <DimeDualAmountText
          prefix={type === 'INCOME' && hasInput ? `+${currency.symbol}` : currency.symbol}
          digits={digits}
          fontSize={amountSize}
          fontWeight={700}
          maxLines={hasOperator ? 2 : 1}
          digitColor={hasInput ? 'var(--primary-text)' : 'color-mix(in srgb, var(--primary-text) 30%, transparent)'}
          style={{ textAlign: 'center', minWidth: 0 }}
        />
        {!shifting && expression ? (
          <DimeGlassCircleButton icon="ic_sf_delete_left_fill" label="Delete last digit" repeatOnHold style={{ marginLeft: 12 }} onClick={backspace} />
        ) : (
          // As wide as the button, so the amount stays in the middle.
          <div style={{ width: 56, flexShrink: 0 }} />
        )}
      </div>
      {hasOperator && amount > 0 && (
        <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>= {formatCurrency(amount, currency)}</span>
      )}
      <div style={{ position: 'relative', width: '70%', height: 46, padding: '0 14px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {!note && (
          <span className="row" aria-hidden style={{ position: 'absolute', gap: 8, pointerEvents: 'none', fontSize: 17, fontWeight: 500 }}>
            <DimeIcon name="ic_sf_pencil" size={16} />
            <span style={{ opacity: 0.75 }}>Add a note</span>
          </span>
        )}
        <input
          className="dime-bare-input"
          style={{ width: '100%', height: 44, fontSize: 17, fontWeight: 500, textAlign: 'center' }}
          aria-label="Note"
          maxLength={80}
          enterKeyHint="done"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
      <div className="row" style={{ gap: 12, flexShrink: 0 }}>
        {settings.showCalculator && (
          <DimeGlassCircleButton
            icon="ic_sf_calculator"
            label="Toggle calculator operators"
            iconSize={18}
            containerColor={operators ? 'var(--dark-bg)' : undefined}
            iconColor={operators ? 'var(--light-icon)' : 'var(--primary-text)'}
            onClick={() => setOperators((v) => !v)}
          />
        )}
        <div>
          <DimeGlassCircleButton
            icon="ic_sf_repeat"
            label="Repeat cycle"
            iconSize={18}
            containerColor={repeating ? 'var(--dark-bg)' : undefined}
            iconColor={repeating ? 'var(--light-icon)' : 'var(--primary-text)'}
            onClick={() => setMenu('repeat')}
          />
          {menu === 'repeat' && (
            <GlassPopoverMenu align="start" onDismiss={() => setMenu(null)}>
              {REPEAT_CYCLES.map((c) => (
                <GlassPopoverRow key={c} title={REPEAT_LABEL[c]} selected={c === repeat} onClick={() => { setRepeat(c); setMenu(null); }} />
              ))}
            </GlassPopoverMenu>
          )}
        </div>
      </div>
      <div style={{ flex: 1 }} />
    </div>
  );

  const details = suggestions.length > 0 ? (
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
              if (amount <= 0) {
                write(amountInputText(s.amount));
                setCents(toCents(s.amount));
              }
              if (choices.some((c) => c.id === s.categoryId)) setPickedCategory(s.categoryId);
            }}
          >
            {s.note}
            <span style={{ borderRadius: 4, padding: '2px 6px', fontSize: 13, color: readableOn(color, pageBg), background: argbToCss(color, 0.23) }}>
              {formatCurrency(s.amount, currency)}
            </span>
          </button>
        );
      })}
    </div>
  ) : (
    <>
      <div className="row" style={{ gap: 8, maxWidth: '100%', flexShrink: 0 }}>
        <button type="button" style={{ ...metaStyle, whiteSpace: 'nowrap', borderRadius: 12 }} onClick={() => setDialog('date')}>{sheetDate(date, today)}</button>
        {dot}
        <button
          type="button"
          className="ellipsis"
          disabled={categoryLocked}
          style={{ ...metaStyle, maxWidth: 160, borderRadius: 12, ...(category ? { color: readableOn(category.colorHex, pageBg) } : {}) }}
          onClick={() => setDialog('category')}
        >
          {category ? `${category.emoji} ${category.name}` : 'Category'}
        </button>
        {/* Shown whenever there are accounts, so an entry whose account was deleted can be moved to another. */}
        {accounts.length > 0 && (
          <>
            {dot}
            <div style={{ minWidth: 0, display: 'flex' }}>
              <button type="button" className="ellipsis" style={{ ...metaStyle, borderRadius: 12 }} onClick={() => setMenu('account')}>
                {account ? `${account.type.emoji} ${account.name}` : NO_ACCOUNT}
              </button>
              {menu === 'account' && (
                <GlassPopoverMenu align="end" above onDismiss={() => setMenu(null)}>
                  {accounts.map((a) => (
                    <GlassPopoverRow
                      key={a.id}
                      title={`${a.type.emoji} ${a.name}`}
                      detail={formatCurrency(a.balance, currency)}
                      selected={a.id === accountId}
                      onClick={() => { setAccountId(a.id); setMenu(null); }}
                    />
                  ))}
                  {/* Logged in the totals, but no account's balance changes: money already counted elsewhere. */}
                  <GlassPopoverRow title={NO_ACCOUNT} subtitle="Balances unchanged" selected={accountId == null} onClick={() => { setAccountId(null); setMenu(null); }} />
                </GlassPopoverMenu>
              )}
            </div>
          </>
        )}
      </div>
      {overdrawn && (
        <div style={{ padding: '0 24px', fontSize: 14, fontWeight: 500, color: 'var(--alert-red)', textAlign: 'center', flexShrink: 0 }}>
          This brings {account!.name} below {formatCurrency(0, currency)}.
        </div>
      )}
      {series && (
        <div className="row" style={{ gap: 8, fontSize: 15, flexShrink: 0 }}>
          <span style={{ fontWeight: 500, color: 'var(--subtitle-text)' }}>{REPEAT_LABEL[series.repeatCycle]}</span>
          <button type="button" style={{ padding: '12px 6px', borderRadius: 14, fontWeight: 600, color: 'var(--alert-red)' }} onClick={() => setDialog('stop')}>Stop Repeating</button>
        </div>
      )}
    </>
  );

  const operatorRow = settings.showCalculator && operators;
  const numberPad = (keysHeight?: number) => (
    <DimeNumberPad
      centsShiftMode={centsShift}
      showOperatorRow={operatorRow}
      allowDecimal={currency.defaultDecimals > 0}
      submitEnabled={canSubmit && !done.current}
      hapticsEnabled={settings.hapticsEnabled}
      keysHeight={keysHeight}
      onDigit={typeDigit}
      onOperator={typeOperator}
      onEquals={collapse}
      onBackspace={backspace}
      onSubmit={submit}
    />
  );

  return createPortal(
    <div
      className={`dime-sheet-scrim${closing ? ' closing' : ''}`}
      style={{ padding: 0 }}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) close(); }}
    >
      <div ref={card} className={`dime-full-sheet${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label={editing ? 'Edit transaction' : 'Add transaction'}>
        {topBar}
        <div style={{ height: 8, flexShrink: 0 }} />
        {onItsSide ? (
          <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', gap: 20 }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              {amountAndNote}
              <div style={{ height: 4, flexShrink: 0 }} />
              {details}
            </div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-end' }}>
              {numberPad(Math.max(140, size.h - 10 - 44 - 8 - 32 - (operatorRow ? 54 : 0) - 20))}
            </div>
          </div>
        ) : (
          <>
            {amountAndNote}
            <div style={{ height: 4, flexShrink: 0 }} />
            {details}
            <div style={{ height: 12, flexShrink: 0 }} />
            {numberPad()}
          </>
        )}
      </div>

      {askDebt && (() => {
        // Several expenses can be owed as one debt.
        const open = openDebtsTo(debts, askDebt.held.id);
        const onto = open.find((d) => d.id === ontoId);
        const money = (v: number) => formatCurrency(v, currency);
        return (
        <DimeAlertDialog
          title="Record as Debt?"
          onDismiss={() => { setAskDebt(null); done.current = false; }}
          dismissLabel="No"
          onDismissButton={() => { const { entry } = askDebt; setAskDebt(null); saveTransaction(entry); close(); }}
          confirmLabel={onto ? 'Add to Debt' : 'Record as Debt'}
          onConfirm={() => { const { entry, held } = askDebt; setAskDebt(null); saveTransactionAsDebt(entry, held, onto?.id ?? null); close(); }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <span>
              {`${askDebt.held.name} is a managed account. Record this expense of ${money(askDebt.entry.amount)} as an amount owed to ${askDebt.held.name}?`}
              {open.length ? '' : ' It will be added to Debts.'}
              {askDebt.entry.repeatCycle !== 'NONE' ? ' Only this first transaction is recorded as a debt.' : ''}
            </span>
            {open.length > 0 && (
              <div>
                <ChoiceRow label="New Debt" selected={!onto} onClick={() => setOntoId(null)} />
                {open.map((d) => (
                  <ChoiceRow key={d.id} label={d.note.trim() || `Debt from ${sheetDate(d.createdEpochDay)}`} detail={money(debtRemaining(d))} selected={onto === d} onClick={() => setOntoId(d.id)} />
                ))}
              </div>
            )}
            {onto && <span>You will owe {money(roundToCents(debtRemaining(onto) + askDebt.entry.amount))} on this debt.</span>}
          </div>
        </DimeAlertDialog>
        );
      })()}
      {dialog === 'stop' && series && (
        <DeleteDialog
          title="Stop Repeating?"
          message="Future occurrences will not be recorded. Existing transactions are kept."
          confirmLabel="Stop Repeating"
          onDismiss={() => setDialog(null)}
          onDelete={() => { setDialog(null); setRepeat('NONE'); stopRepeating(series.id); }}
        />
      )}
      {dialog === 'delete' && editing && (
        <DeleteDialog
          title={editing.type === 'INCOME' ? 'Delete Income?' : 'Delete Expense?'}
          message={
            editing.debtId != null && editing.debtPart === 'ORIGIN'
              ? deletesDebt(editing)
                ? 'The debt recorded with this transaction and its payments will also be deleted. You can undo this right after deleting.'
                : 'This amount will also be removed from the debt it belongs to. You can undo this right after deleting.'
              : editing.debtId != null && editing.debtPart
                ? 'This payment will be removed from the debt, along with its matching transaction if there is one. You can undo this right after deleting.'
                : 'You can undo this right after deleting.'
          }
          onDismiss={() => setDialog(null)}
          onDelete={() => {
            if (done.current) return;
            done.current = true;
            setDialog(null);
            const undo = deleteTransaction(editing.id);
            close();
            if (undo) showToast('Transaction deleted', undo);
          }}
        />
      )}
      {dialog === 'category' && (
        <DimeAlertDialog title="Choose Category" onDismiss={() => setDialog(null)} confirmLabel="Close" onConfirm={() => setDialog(null)}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {/* New Category comes first, in the dark chip (AddTransactionSheet.kt). */}
            <button
              type="button"
              className="row"
              onClick={() => setDialog('newCategory')}
              style={{ borderRadius: 14, padding: '12px 16px', gap: 8, fontSize: 17, fontWeight: 500, color: 'var(--light-icon)', background: 'var(--dark-bg)' }}
            >
              <DimeIcon name="ic_sf_plus" size={14} />
              New Category
            </button>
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
