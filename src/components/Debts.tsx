import React, { useMemo, useState } from 'react';
import { useBarya } from '../store';
import { argbToCss, CATEGORY_COLORS, Debt, DebtDirection, DEBT_EMOJIS } from '../types';
import { amountInputText, debtRemaining, formatCurrency, formatShortDate, parseAmountInput, roundToCents, splitCurrency } from '../analytics';
import { CardChip, InsightsCard, PlanEmptyBox } from './Cards';
import {
  AccountDropdown,
  AmountField,
  CategoryEmojiTile,
  DateRow,
  DeleteDialog,
  DimeAlertDialog,
  DimeBudgetMeter,
  DimeChoicePill,
  DimeDatePickerDialog,
  DimeDualAmountText,
  DimeEmptyState,
  DimeToggle,
  EmojiRow,
  FormCard,
  FormDivider,
  FormNote,
  GlassSegmentedPicker,
  TextRow
} from './DimePrimitives';

export type DebtFilter = DebtDirection | 'SETTLED';
const DIRECTION_LABEL: Record<DebtDirection, string> = { OWED_TO_ME: 'They Owe Me', I_OWE: 'I Owe' };
const BADGE_LABEL: Record<DebtDirection, string> = { OWED_TO_ME: 'Owed to you', I_OWE: 'You owe' };
const isDone = (d: Debt) => d.isSettled || debtRemaining(d) <= 0.005;

export const newDebt = (direction: DebtDirection, today: number): Debt => ({
  id: 0,
  personName: '',
  note: '',
  emoji: direction === 'OWED_TO_ME' ? '🤝' : '💳',
  colorHex: direction === 'OWED_TO_ME' ? CATEGORY_COLORS[21] : CATEGORY_COLORS[1],
  totalAmount: 0,
  paidAmount: 0,
  direction,
  createdEpochDay: today,
  dueEpochDay: null,
  isSettled: false
});

export const DebtsContent: React.FC<{ filter: DebtFilter; onFilter: (f: DebtFilter) => void; onEdit: (d: Debt) => void }> = ({ filter, onFilter, onEdit }) => {
  const { debts, debtSummary, currency, today, reopenDebt } = useBarya();
  const [paying, setPaying] = useState<{ debt: Debt; full: boolean } | null>(null);
  const [reopening, setReopening] = useState<Debt | null>(null);
  const shown = useMemo(() => debts.filter((d) => (filter === 'SETTLED' ? isDone(d) : d.direction === filter && !isDone(d))), [debts, filter]);

  if (!debts.length) {
    return (
      <PlanEmptyBox>
        <DimeEmptyState
          icon="ic_sf_debt"
          title={'No debts logged yet'}
          actionLabel="They Owe Me"
          onAction={() => onEdit(newDebt('OWED_TO_ME', today))}
          secondaryLabel="I Owe"
          onSecondary={() => onEdit(newDebt('I_OWE', today))}
        />
      </PlanEmptyBox>
    );
  }

  const net = debtSummary.netPosition;
  const settled = filter === 'SETTLED';
  const side = (direction: DebtDirection, amount: number, color: string) => (
    <button
      type="button"
      aria-pressed={filter === direction}
      onClick={() => onFilter(direction)}
      style={{
        flex: 1, minWidth: 0, padding: 12, borderRadius: 14, textAlign: 'left', background: 'var(--glass-tint)',
        boxShadow: filter === direction ? 'inset 0 0 0 1.5px color-mix(in srgb, var(--primary-text) 60%, transparent)' : 'none'
      }}
    >
      <span className="card-sub" style={{ display: 'block' }}>{DIRECTION_LABEL[direction]}</span>
      <span className="ellipsis" style={{ display: 'block', marginTop: 4, fontSize: 17, fontWeight: 600, color }}>{formatCurrency(amount, currency)}</span>
    </button>
  );

  return (
    <div className="plan-list">
      <InsightsCard>
        <div className="row card-sub" style={{ justifyContent: 'space-between' }}>
          <span>Net Debt Position</span>
          <span>{debtSummary.activeCount} active</span>
        </div>
        <DimeDualAmountText
          {...splitCurrency(net, currency, Math.abs(net) > 0.005)}
          fontSize={34}
          fontWeight={600}
          digitColor={net > 0.005 ? 'var(--income-green)' : net < -0.005 ? 'var(--alert-red)' : undefined}
          style={{ margin: '6px 0 12px', lineHeight: 1.25 }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          {side('OWED_TO_ME', debtSummary.totalOwedToMe, 'var(--income-green)')}
          {side('I_OWE', debtSummary.totalIOwe, 'var(--alert-red)')}
        </div>
      </InsightsCard>

      {(settled || debtSummary.settledCount > 0) && (
        <div className="row" style={{ justifyContent: 'space-between', padding: '0 8px 0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>
          <span>{settled ? 'Settled' : DIRECTION_LABEL[filter as DebtDirection]}</span>
          <button type="button" style={{ padding: '12px 8px', fontWeight: 600, color: 'var(--primary-text)' }} onClick={() => onFilter(settled ? 'OWED_TO_ME' : 'SETTLED')}>
            {settled ? 'Show active' : `Settled (${debtSummary.settledCount})`}
          </button>
        </div>
      )}

      {shown.length === 0 ? (
        <DimeEmptyState
          icon="ic_sf_debt"
          title={filter === 'OWED_TO_ME' ? 'Nobody owes you right now' : filter === 'I_OWE' ? "You don't owe anyone right now" : 'No settled debts yet'}
          actionLabel={settled ? undefined : filter === 'I_OWE' ? 'Log What I Owe' : 'Log Debt'}
          onAction={settled ? undefined : () => onEdit(newDebt(filter as DebtDirection, today))}
        />
      ) : (
        shown.map((d) => (
          <DebtCard
            key={d.id}
            debt={d}
            onClick={() => onEdit(d)}
            onPay={(full) => setPaying({ debt: d, full })}
            onReopen={() => setReopening(d)}
          />
        ))
      )}

      {paying && <PaymentDialog debt={paying.debt} full={paying.full} onDismiss={() => setPaying(null)} />}
      {reopening && (
        <DimeAlertDialog
          title="Reopen This Debt?"
          onDismiss={() => setReopening(null)}
          dismissLabel="Cancel"
          confirmLabel="Reopen"
          onConfirm={() => { reopenDebt(reopening); setReopening(null); }}
        >
          The payment that settled it is undone. If it was logged, its entry is removed too.
        </DimeAlertDialog>
      )}
    </div>
  );
};

const DebtCard: React.FC<{ debt: Debt; onClick: () => void; onPay: (full: boolean) => void; onReopen: () => void }> = ({ debt, onClick, onPay, onReopen }) => {
  const { currency, today } = useBarya();
  const accent = debt.direction === 'OWED_TO_ME' ? 'var(--income-green)' : 'var(--alert-red)';
  const due = debt.dueEpochDay;
  const done = isDone(debt);
  const overdue = due != null && due < today && !done;
  const dueText = due == null ? null : debt.isSettled || due > today ? `Due ${formatShortDate(due)}` : due < today ? `Overdue · ${formatShortDate(due)}` : 'Due Today';
  const subtitle = [debt.note.trim(), dueText].filter(Boolean).join(' · ');
  const money = (v: number) => formatCurrency(v, currency);
  return (
    <InsightsCard onClick={onClick} label={`Edit debt with ${debt.personName}`}>
      <div className="row" style={{ gap: 12 }}>
        <CategoryEmojiTile emoji={debt.emoji} colorHex={debt.colorHex} size={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="ellipsis" style={{ fontSize: 17, fontWeight: 600 }}>{debt.personName}</span>
            <span style={{ flexShrink: 0, borderRadius: 8, padding: '2px 6px', fontSize: 13, fontWeight: 600, color: accent, background: `color-mix(in srgb, ${accent} 18%, transparent)` }}>{BADGE_LABEL[debt.direction]}</span>
          </div>
          {subtitle && <div className="ellipsis card-sub" style={{ marginTop: 2, color: overdue ? 'var(--alert-red)' : undefined }}>{subtitle}</div>}
        </div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={{ fontSize: 17, fontWeight: 600, color: done ? 'var(--income-green)' : accent }}>{done ? 'Settled' : money(debtRemaining(debt))}</div>
          <div className="card-sub">{done ? '' : 'of '}{money(debt.totalAmount)}</div>
        </div>
      </div>
      <div style={{ margin: '12px 0' }}>
        <DimeBudgetMeter
          progressRatio={debt.isSettled ? 1 : debt.totalAmount > 0 ? Math.min(1, debt.paidAmount / debt.totalAmount) : 0}
          fillColor={debt.isSettled ? 'var(--income-green)' : argbToCss(debt.colorHex)}
        />
      </div>
      <div className="row" style={{ gap: 8 }}>
        <span className="card-sub" style={{ flex: 1 }}>{debt.isSettled ? 'Paid in full' : debt.paidAmount > 0.005 ? `${money(debt.paidAmount)} paid so far` : 'No payments yet'}</span>
        {done ? (
          <CardChip label="Reopen" onClick={onReopen} />
        ) : (
          <>
            <CardChip label="Pay Part" onClick={() => onPay(false)} />
            <CardChip label="Settle" solid onClick={() => onPay(true)} />
          </>
        )}
      </div>
    </InsightsCard>
  );
};

const SwitchCard: React.FC<{ title: string; detail?: string; checked: boolean; onChange: (v: boolean) => void }> = ({ title, detail, checked, onChange }) => (
  <div className="row" onClick={() => onChange(!checked)} style={{ gap: 12, padding: '12px 16px', borderRadius: 16, textAlign: 'left', cursor: 'pointer', background: 'color-mix(in srgb, var(--primary-text) 6%, transparent)' }}>
    <span style={{ flex: 1, fontSize: 15, fontWeight: detail ? 600 : 500, color: 'var(--primary-text)' }}>
      {title}
      {detail && <span className="card-sub" style={{ display: 'block' }}>{detail}</span>}
    </span>
    <DimeToggle checked={checked} onChange={onChange} label={title} />
  </div>
);

export const DebtEditor: React.FC<{ initial: Debt; onDismiss: () => void }> = ({ initial, onDismiss }) => {
  const { debts, accounts, currency, settings, today, saveDebt, deleteDebt } = useBarya();
  const isNew = initial.id === 0;
  const [direction, setDirection] = useState(initial.direction);
  const [person, setPerson] = useState(initial.personName);
  const [note, setNote] = useState(initial.note);
  const [emoji, setEmoji] = useState(initial.emoji);
  const [due, setDue] = useState<number | null>(initial.dueEpochDay ?? null);
  const [total, setTotal] = useState(initial.totalAmount > 0 ? amountInputText(initial.totalAmount) : '');
  const [paid, setPaid] = useState(initial.paidAmount > 0 ? amountInputText(initial.paidAmount) : '');
  const [alsoLog, setAlsoLog] = useState(false);
  const [accountId, setAccountId] = useState<number | null>(accounts[0]?.id ?? null);
  const [removeLinked, setRemoveLinked] = useState(!initial.isSettled);
  const [dialog, setDialog] = useState<'date' | 'delete' | null>(null);

  const people = useMemo(() => {
    const names = new Map<string, string>();
    for (const d of debts) {
      const name = d.personName.trim();
      if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
    return names;
  }, [debts]);

  const lent = direction === 'OWED_TO_ME';
  const totalValue = parseAmountInput(total) ?? 0;
  const paidValue = Math.min(Math.max(parseAmountInput(paid) ?? 0, 0), Math.max(totalValue, 0));
  const paidDelta = isNew ? 0 : roundToCents(paidValue - initial.paidAmount);
  const paidChanged = Math.abs(paidDelta) > 0.005;
  const account = accounts.find((a) => a.id === accountId);
  const overdraft = isNew && lent && !!account && account.type.source !== 'CREDIT_CARD' && totalValue > account.balance + 0.005;
  const accountLabel = isNew
    ? lent ? 'Lent From' : 'Received Into'
    : paidDelta > 0
      ? lent ? 'Received Into' : 'Paid From'
      : lent ? 'Take Back From' : 'Put Back Into';

  const save = () => {
    const settled = !isNew && totalValue - paidValue <= 0.005;
    saveDebt(
      {
        ...initial,
        personName: person.trim(),
        note: note.trim(),
        emoji,
        totalAmount: totalValue,
        paidAmount: isNew ? 0 : settled ? totalValue : paidValue,
        direction,
        dueEpochDay: due,
        isSettled: settled,
        paidBeforeSettle: !settled ? null : initial.isSettled ? initial.paidBeforeSettle : initial.paidAmount
      },
      alsoLog || ((isNew || paidChanged) && accountId != null),
      accountId
    );
    onDismiss();
  };

  return (
    <>
      <DimeAlertDialog title={isNew ? 'Log Debt' : 'Edit Debt'} onDismiss={onDismiss} dismissLabel="Cancel" confirmLabel="Save" confirmDisabled={!person.trim() || totalValue <= 0} onConfirm={save}>
        <div className="form-stack">
          <div style={{ textAlign: 'center' }}>
            <GlassSegmentedPicker value={direction} options={[['OWED_TO_ME', 'They Owe Me'], ['I_OWE', 'I Owe']]} onSelect={setDirection} />
          </div>
          <AmountField label="Total Amount" symbol={currency.symbol} value={total} onChange={setTotal} />
          <FormCard>
            <TextRow label={lent ? 'Who Owes You' : 'Who You Owe'} value={person} onChange={setPerson} placeholder="Name" maxLength={50} />
            {isNew && people.size > 0 && !people.has(person.toLowerCase()) && (
              <div className="hscroll" style={{ padding: '0 16px 16px' }}>
                {[...people.values()].slice(0, 8).map((p) => <DimeChoicePill key={p} label={p} selected={false} onClick={() => setPerson(p)} />)}
              </div>
            )}
            <FormDivider />
            <TextRow label="What For" value={note} onChange={setNote} placeholder="Optional" maxLength={80} />
            {!isNew && (
              <>
                <FormDivider />
                <TextRow label={`Already Paid (${currency.symbol})`} value={paid} onChange={setPaid} placeholder="0" numeric />
              </>
            )}
          </FormCard>
          <FormCard>
            {accounts.length > 0 && (isNew || paidChanged) && (
              <>
                <AccountDropdown label={accountLabel} accounts={accounts} selectedId={accountId} noneLabel="Don't Log" onSelect={setAccountId} />
                <FormDivider />
              </>
            )}
            <DateRow label="Due Date" date={due} onClick={() => setDialog('date')} onClear={() => setDue(null)} />
            <FormDivider />
            <EmojiRow emoji={emoji} choices={DEBT_EMOJIS} onPick={setEmoji} />
          </FormCard>
          {overdraft && <FormNote error>This will bring {account!.name} below {currency.symbol}0.</FormNote>}
          {isNew && accounts.length === 0 && (
            <SwitchCard title="Also log in Transactions" detail={lent ? 'Records cash lent out as an Expense' : 'Records cash borrowed as Income'} checked={alsoLog} onChange={setAlsoLog} />
          )}
          {!isNew && <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={() => setDialog('delete')}>Delete Debt</button>}
        </div>
      </DimeAlertDialog>
      {dialog === 'date' && <DimeDatePickerDialog date={due ?? today + 7} startWeekOnMonday={settings.startWeekOnMonday} onDismiss={() => setDialog(null)} onSelect={setDue} />}
      {dialog === 'delete' && (
        <DeleteDialog title="Delete Debt?" message="This can't be undone." onDismiss={() => setDialog(null)} onDelete={() => { deleteDebt(initial.id, removeLinked); onDismiss(); }}>
          <SwitchCard title="Also undo linked Log entries & account changes" checked={removeLinked} onChange={setRemoveLinked} />
        </DeleteDialog>
      )}
    </>
  );
};

const PaymentDialog: React.FC<{ debt: Debt; full: boolean; onDismiss: () => void }> = ({ debt, full, onDismiss }) => {
  const { accounts, currency, recordDebtPayment } = useBarya();
  const remaining = debtRemaining(debt);
  const [amount, setAmount] = useState(full ? amountInputText(remaining) : '');
  const [accountId, setAccountId] = useState<number | null>(accounts[0]?.id ?? null);
  const [alsoLog, setAlsoLog] = useState(false);
  const value = parseAmountInput(amount) ?? 0;
  const half = Math.round(remaining * 50) / 100;
  const left = formatCurrency(remaining, currency);
  const lent = debt.direction === 'OWED_TO_ME';
  return (
    <DimeAlertDialog
      title={full ? 'Settle Debt' : 'Record Payment'}
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel={value >= remaining - 0.005 ? 'Mark Settled' : 'Record'}
      confirmDisabled={value <= 0}
      onConfirm={() => {
        recordDebtPayment(debt, Math.min(value, remaining), alsoLog || accountId != null, accountId);
        onDismiss();
      }}
    >
      <div className="form-stack">
        <div className="card-sub" style={{ textAlign: 'center' }}>{debt.personName} · {left} remaining</div>
        <AmountField label="Payment Amount" symbol={currency.symbol} value={amount} onChange={setAmount} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {half > 0 && <DimeChoicePill label="50%" selected={Math.abs(value - half) < 0.01} onClick={() => setAmount(amountInputText(half))} />}
          <DimeChoicePill label={`Full (${left})`} selected={Math.abs(value - remaining) < 0.01} onClick={() => setAmount(amountInputText(remaining))} />
        </div>
        {accounts.length > 0 ? (
          <AccountDropdown label={lent ? 'Received Into' : 'Paid From'} accounts={accounts} selectedId={accountId} noneLabel="Don't Log" onSelect={setAccountId} />
        ) : (
          <SwitchCard title="Also log in Transactions" detail={lent ? 'Logs repayment received as Income' : 'Logs your debt repayment as Expense'} checked={alsoLog} onChange={setAlsoLog} />
        )}
      </div>
    </DimeAlertDialog>
  );
};
