import React, { useEffect, useMemo, useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { Account, argbToCss, CATEGORY_COLORS, Debt, DebtDirection, DEBT_EMOJIS, RepeatCycle } from '../types';
import { amountInputText, canHoldMoney, debtRemaining, epochDayToYmd, formatCurrency, formatFullDate, formatShortDate, groupThousands, nthOccurrence, parseAmountInput, roundToCents, splitCurrency, twiceMonthlyLabel } from '../analytics';
import * as DebtLedger from '../debtLedger';
import { REPEAT_CYCLES, REPEAT_SHORT } from '../labels';
import { SeriesScope } from '../series';
import { CardChip, InsightsCard, EmptyPage } from './Cards';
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
  DropdownRow,
  EmojiRow,
  FormCard,
  FormDivider,
  FormNote,
  GlassPopoverRow,
  GlassSegmentedPicker,
  SwitchRow,
  TextRow
} from './DimePrimitives';

export type DebtFilter = DebtDirection | 'SETTLED';
const DIRECTION_LABEL: Record<DebtDirection, string> = { OWED_TO_ME: 'They Owe Me', I_OWE: 'I Owe' };
const BADGE_LABEL: Record<DebtDirection, string> = { OWED_TO_ME: 'Owed to you', I_OWE: 'You owe' };
const isDone = (d: Debt) => d.isSettled || debtRemaining(d) <= 0.005;
/** DimeDatabase.getAllDebts' order: open ones first, then those due soonest (undated last), then the newest. */
const debtOrder = (a: Debt, b: Debt) =>
  Number(a.isSettled) - Number(b.isSettled) ||
  Number(a.dueEpochDay == null) - Number(b.dueEpochDay == null) ||
  (a.dueEpochDay ?? 0) - (b.dueEpochDay ?? 0) ||
  b.id - a.id;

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

const shortDate = (day: number, today: number) =>
  epochDayToYmd(day).year === epochDayToYmd(today).year ? formatShortDate(day) : formatFullDate(day);

export const DebtsContent: React.FC<{ filter: DebtFilter; onFilter: (f: DebtFilter) => void; onEdit: (d: Debt) => void }> = ({ filter, onFilter, onEdit }) => {
  const { debts, debtSummary, currency, today, reopenDebt } = useBarya();
  const [paying, setPaying] = useState<{ debt: Debt; full: boolean } | null>(null);
  const [reopening, setReopening] = useState<Debt | null>(null);
  // Open on the side with open debts, They Owe Me first, when Debts is opened.
  useEffect(() => {
    if (filter !== 'OWED_TO_ME') return;
    const hasOpen = (side: DebtDirection) => debts.some((d) => d.direction === side && !isDone(d));
    if (!hasOpen('OWED_TO_ME') && hasOpen('I_OWE')) onFilter('I_OWE');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = useMemo(
    () => debts.filter((d) => (filter === 'SETTLED' ? isDone(d) : d.direction === filter && !isDone(d))).sort(debtOrder),
    [debts, filter]
  );

  if (!debts.length) {
    return (
      <EmptyPage
        icon="ic_sf_debt"
        title="No debts recorded"
        actionLabel="They Owe Me"
        onAction={() => onEdit(newDebt('OWED_TO_ME', today))}
        secondaryLabel="I Owe"
        onSecondary={() => onEdit(newDebt('I_OWE', today))}
      />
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
          style={{ margin: '6px 0 12px' }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          {side('OWED_TO_ME', debtSummary.totalOwedToMe, 'var(--income-green)')}
          {side('I_OWE', debtSummary.totalIOwe, 'var(--alert-red)')}
        </div>
      </InsightsCard>

      {(settled || debtSummary.settledCount > 0) && (
        <div className="row" style={{ justifyContent: 'space-between', padding: '0 8px 0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>
          <span>{settled ? 'Settled' : DIRECTION_LABEL[filter as DebtDirection]}</span>
          <button type="button" style={{ padding: '12px 8px', borderRadius: 14, fontSize: 15, fontWeight: 600, color: 'var(--primary-text)' }} onClick={() => onFilter(settled ? 'OWED_TO_ME' : 'SETTLED')}>
            {settled ? 'Show active' : `Settled (${debtSummary.settledCount})`}
          </button>
        </div>
      )}

      {shown.length === 0 ? (
        <DimeEmptyState
          icon="ic_sf_debt"
          title={filter === 'OWED_TO_ME' ? 'No outstanding receivables' : filter === 'I_OWE' ? 'No outstanding debts' : 'No settled debts'}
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

const DebtCard: React.FC<{ debt: Debt; onClick: () => void; onPay: (full: boolean) => void; onReopen: () => void }> = React.memo(({ debt, onClick, onPay, onReopen }) => {
  const { currency, today } = useBarya();
  const accent = debt.direction === 'OWED_TO_ME' ? 'var(--income-green)' : 'var(--alert-red)';
  const due = debt.dueEpochDay;
  const done = isDone(debt);
  const overdue = due != null && due < today && !done;
  // The debts of a series are alike but for their day, so every card shows one: when it's due, or else recorded.
  const dateText = due == null
    ? `From ${shortDate(debt.createdEpochDay, today)}`
    : debt.isSettled || due > today
      ? `Due ${shortDate(due, today)}`
      : due < today
        ? `Overdue · ${shortDate(due, today)}`
        : 'Due Today';
  const subtitle = debt.note.trim() ? `${dateText} · ${debt.note.trim()}` : dateText;
  const next = DebtLedger.nextRepeat(debt);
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
          <div className="card-sub" style={{ marginTop: 2, color: overdue ? 'var(--alert-red)' : undefined }}>{subtitle}</div>
        </div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={{ fontSize: 17, fontWeight: 600, color: done ? 'var(--income-green)' : accent }}>{done ? 'Settled' : money(debtRemaining(debt))}</div>
          <div className="card-sub">{done ? '' : 'of '}{money(debt.totalAmount)}</div>
        </div>
      </div>
      {next != null && debt.repeat && (
        <div className="row card-sub" style={{ marginTop: 8, gap: 6 }}>
          <DimeIcon name="ic_sf_repeat" size={14} color="var(--subtitle-text)" />
          <span className="ellipsis">{REPEAT_SHORT[debt.repeat.cycle]} · next {shortDate(next, today)}</span>
        </div>
      )}
      <div style={{ margin: '12px 0' }}>
        <DimeBudgetMeter
          progressRatio={debt.isSettled ? 1 : debt.totalAmount > 0 ? Math.min(1, debt.paidAmount / debt.totalAmount) : 0}
          fillColor={debt.isSettled ? 'var(--income-green)' : argbToCss(debt.colorHex)}
        />
      </div>
      <div className="row" style={{ gap: 8 }}>
        <span className="card-sub" style={{ flex: 1 }}>{debt.isSettled ? 'Paid in full' : debt.paidAmount > 0.005 ? `${money(debt.paidAmount)} paid so far` : 'No payments recorded'}</span>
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
});

const SwitchCard: React.FC<{ title: string; detail?: string; checked: boolean; onChange: (v: boolean) => void }> = ({ title, detail, checked, onChange }) => (
  <div className="row" onClick={() => onChange(!checked)} style={{ gap: 12, padding: '12px 16px', borderRadius: 16, textAlign: 'left', cursor: 'pointer', background: 'color-mix(in srgb, var(--primary-text) 6%, transparent)' }}>
    <span style={{ flex: 1, fontSize: 15, fontWeight: detail ? 600 : 500, color: 'var(--primary-text)' }}>
      {title}
      {detail && <span className="card-sub" style={{ display: 'block' }}>{detail}</span>}
    </span>
    <DimeToggle checked={checked} onChange={onChange} label={title} />
  </div>
);

/** The account used last for the user's own money; managed accounts are only ever picked on purpose. */
function useLastAccountId(): number | null {
  const { accounts, transactions } = useBarya();
  return useMemo(() => {
    const own = new Set(accounts.filter((a) => !a.isHeld).map((a) => a.id));
    let best: { id: number; key: number } | null = null;
    for (const t of transactions) {
      if (t.accountId == null || !own.has(t.accountId)) continue;
      const key = t.dateEpochDay * 1e13 + t.createdAtMillis;
      if (!best || key > best.key) best = { id: t.accountId, key };
    }
    return best?.id ?? null;
  }, [accounts, transactions]);
}

const DebtAccountPicker: React.FC<{ label: string; accounts: Account[]; selectedId: number | null; onSelect: (id: number | null) => void }> = (props) => (
  <AccountDropdown {...props} noneDetail="Debt only" />
);

export const DebtEditor: React.FC<{ initial: Debt; onDismiss: () => void }> = ({ initial, onDismiss }) => {
  const { debts, accounts, currency, settings, today, saveDebt, deleteDebt, debtOrigin, setDebtAccount } = useBarya();
  const isNew = initial.id === 0;
  const lastAccountId = useLastAccountId();
  const [origin] = useState(() => (isNew ? null : debtOrigin(initial)));
  const originAccountId = origin?.accountId ?? null;
  const [originAccount, setOriginAccount] = useState<number | null>(originAccountId);
  // Money borrowed from a managed account and logged nowhere else can still leave it; what's repaid can still return.
  const [originDeducted, setOriginDeducted] = useState(origin?.transferFrom != null);
  const [managedSide, setManagedSide] = useState(true);
  const [borrowFrom, setBorrowFrom] = useState<number | null>(null);
  const [direction, setDirection] = useState(initial.direction);
  const [person, setPerson] = useState(initial.personName);
  const [note, setNote] = useState(initial.note);
  const [emoji, setEmoji] = useState(initial.emoji);
  const [due, setDue] = useState<number | null>(initial.dueEpochDay ?? null);
  const [total, setTotal] = useState(initial.totalAmount > 0 ? amountInputText(initial.totalAmount) : '');
  const [paid, setPaid] = useState(initial.paidAmount > 0 ? amountInputText(initial.paidAmount) : '');
  const [alsoLog, setAlsoLog] = useState(false);
  // Starts on the account used last, as a new entry does. A debt to a managed account isn't repaid out of that same account.
  const [accountId, setAccountId] = useState<number | null>(() =>
    (lastAccountId != null && lastAccountId !== initial.managedAccountId ? lastAccountId : null) ??
    accounts.find((a) => a.id !== initial.managedAccountId)?.id ?? null
  );
  const [removeLinked, setRemoveLinked] = useState(!initial.isSettled);
  const [repeatCycle, setRepeatCycle] = useState<RepeatCycle>(initial.repeat?.cycle ?? 'NONE');
  const [howManyText, setHowManyText] = useState(() => {
    const n = DebtLedger.howMany(initial);
    return n != null ? String(n) : '';
  });
  const [askScope, setAskScope] = useState(false);
  const [dialog, setDialog] = useState<'date' | 'delete' | null>(null);

  const lent = direction === 'OWED_TO_ME';
  // A new debt can be to a managed account: picked, or typed by its name. An existing one keeps its link.
  const lenders = isNew && !lent ? accounts.filter((a) => a.isHeld) : [];
  const picked = lenders.find((a) => a.id === borrowFrom);
  const managed = isNew
    ? picked ?? lenders.find((a) => a.name.toLowerCase() === person.trim().toLowerCase())
    : accounts.find((a) => a.id === initial.managedAccountId);
  const people = useMemo(() => {
    const names = new Map<string, string>();
    for (const d of debts) {
      const name = d.personName.trim();
      if (name && !names.has(name.toLowerCase()) && !accounts.some((a) => a.isHeld && a.name.toLowerCase() === name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
    return [...names.values()].slice(0, 8);
  }, [debts, accounts]);

  const totalValue = parseAmountInput(total) ?? 0;
  const paidValue = Math.min(Math.max(parseAmountInput(paid) ?? 0, 0), Math.max(totalValue, 0));
  const paidDelta = isNew ? 0 : roundToCents(paidValue - initial.paidAmount);
  const paidChanged = Math.abs(paidDelta) > 0.005;
  const account = accounts.find((a) => a.id === accountId);
  const overdraft = isNew && lent && !!account && account.type.source !== 'CREDIT_CARD' && totalValue > account.balance + 0.005;
  const amountText = (v: number) => currency.symbol + groupThousands(amountInputText(v));
  const spent = origin?.spent === true;
  const chosen = accounts.find((a) => a.id === originAccount);
  // A debt that began with an expense comes back through that entry, which has its own rhythm.
  const canRepeat = !spent || initial.repeat != null;
  const settled = !isNew && totalValue - paidValue <= 0.005;
  const edited: Debt = {
    ...initial,
    personName: picked?.name ?? person.trim(),
    managedAccountId: isNew ? managed?.id ?? null : initial.managedAccountId,
    note: note.trim(),
    emoji,
    totalAmount: totalValue,
    paidAmount: isNew ? 0 : settled ? totalValue : paidValue,
    direction,
    dueEpochDay: due,
    isSettled: settled,
    // Settled here: reopening goes back to what was paid before this edit settled it.
    paidBeforeSettle: !settled ? null : initial.isSettled ? initial.paidBeforeSettle : initial.paidAmount
  };
  const howManyValue = howManyText ? parseInt(howManyText, 10) : null;
  const saved = canRepeat ? DebtLedger.withRepeat(edited, repeatCycle, howManyValue, today) : edited;
  const recordedOn = accounts.find((a) => a.id === (isNew ? accountId : originAccount));
  const recordedAgain = spent
    ? null
    : recordedOn
      ? `recorded on ${recordedOn.name}`
      : managed && (isNew ? managedSide : originDeducted)
        ? `deducted from ${managed.name}`
        : alsoLog || (origin != null && originAccount == null && origin.transferFrom == null)
          ? 'logged in Transactions'
          : null;

  const doSave = (scope: SeriesScope) => {
    const deducted = (originAccount != null && origin?.transferFrom != null) || (originAccount == null && originDeducted);
    saveDebt(
      saved,
      alsoLog || (isNew && accountId != null) || (!isNew && paidChanged && accountId != null),
      accountId,
      managed != null && account == null && managedSide,
      scope
    );
    // What left a managed account follows the amount owed to it.
    const resized = saved.managedAccountId != null && !spent && saved.totalAmount !== initial.totalAmount;
    if (!isNew && (originAccount !== originAccountId || deducted !== (origin?.transferFrom != null) || resized)) {
      setDebtAccount(DebtLedger.withLater(initial, saved, scope), originAccount, deducted);
    }
    onDismiss();
  };

  const save = () => {
    if (DebtLedger.asksScope(initial, saved)) setAskScope(true);
    else doSave('LATER');
  };

  const originNote = !isNew && originAccount !== originAccountId && (chosen || spent)
    ? spent && chosen?.isHeld
      ? `The original transaction will be moved to ${chosen.name}. Repayments will be returned there.`
      : spent && managed
        ? `The original transaction will be moved, so ${managed.name} no longer paid for it. Repayments will not be returned to ${managed.name}.`
        : !spent && managed
          ? `The original amount will be transferred from ${managed.name} to this account.`
          : origin == null
            ? 'The original amount will be recorded on this account.'
            : 'The original transaction will be moved to this account.'
    : null;
  const paidLabel = paidDelta > 0 ? (lent ? 'Received Into' : 'Paid From') : lent ? 'Take Back From' : 'Put Back Into';

  return (
    <>
      <DimeAlertDialog title={isNew ? 'Log Debt' : 'Edit Debt'} onDismiss={onDismiss} dismissLabel="Cancel" confirmLabel="Save" confirmDisabled={!(picked || person.trim()) || totalValue <= 0} onConfirm={save}>
        <div className="form-stack">
          {/* Once money is recorded for it, turning a debt around would leave its entries going the wrong way. */}
          {(isNew || (!origin && initial.paidAmount <= 0.005)) && (
            <div style={{ textAlign: 'center' }}>
              <GlassSegmentedPicker value={direction} options={[['OWED_TO_ME', 'They Owe Me'], ['I_OWE', 'I Owe']]} onSelect={setDirection} />
            </div>
          )}
          <AmountField label="Total Amount" symbol={currency.symbol} value={total} onChange={setTotal} />
          <FormCard>
            {lenders.length > 0 && (
              <>
                <AccountDropdown label="Borrow From" accounts={lenders} selectedId={borrowFrom} noneLabel="Someone Else" onSelect={setBorrowFrom} />
                <FormDivider />
              </>
            )}
            {!picked && <TextRow label={lent ? 'Who Owes You' : 'Who You Owe'} value={person} onChange={setPerson} placeholder="Name" maxLength={50} />}
            {!picked && isNew && people.length > 0 && !people.some((p) => p.toLowerCase() === person.toLowerCase()) && (
              <div className="hscroll" style={{ padding: '0 16px 16px' }}>
                {people.map((p) => <DimeChoicePill key={p} label={p} selected={false} onClick={() => setPerson(p)} />)}
              </div>
            )}
            {!picked && <FormDivider />}
            <TextRow label="What For" value={note} onChange={setNote} placeholder="Optional" maxLength={80} />
            {!isNew && (
              <>
                <FormDivider />
                <TextRow label={`Already Paid (${currency.symbol})`} value={paid} onChange={setPaid} placeholder="0" numeric />
              </>
            )}
          </FormCard>
          {/* An existing debt: where its money came from (lent) or went into (borrowed) can still be changed.
              Not once more was added to it: each of those entries has its own. */}
          {!isNew && accounts.length > 0 && !origin?.several && (
            <>
              <FormCard>
                <DebtAccountPicker
                  label={lent ? 'Lent From' : spent ? 'Paid From' : 'Received Into'}
                  // Money borrowed from a managed account can't have gone into that same account.
                  accounts={spent ? accounts : accounts.filter((a) => a.id !== initial.managedAccountId)}
                  selectedId={originAccount}
                  onSelect={(id) => { if (id != null || managed || origin?.transferFrom == null) setOriginAccount(id); }}
                />
                {managed && !spent && originAccount == null && (
                  <>
                    <FormDivider />
                    <SwitchRow label={`Deduct from ${managed.name}`} checked={originDeducted} onChange={setOriginDeducted} />
                  </>
                )}
              </FormCard>
              {originNote && <FormNote>{originNote}</FormNote>}
            </>
          )}
          <FormCard>
            {isNew && accounts.length > 0 && (
              <>
                <DebtAccountPicker label={lent ? 'Lent From' : 'Received Into'} accounts={accounts.filter((a) => a.id !== managed?.id)} selectedId={accountId} onSelect={setAccountId} />
                <FormDivider />
                {managed && !account && (
                  <>
                    <SwitchRow label={`Deduct from ${managed.name}`} checked={managedSide} onChange={setManagedSide} />
                    <FormDivider />
                  </>
                )}
              </>
            )}
            {!isNew && accounts.length > 0 && paidChanged && (
              <>
                <DebtAccountPicker label={paidLabel} accounts={accounts.filter((a) => a.id !== initial.managedAccountId)} selectedId={accountId} onSelect={setAccountId} />
                <FormDivider />
                {managed && !account && (
                  <>
                    <SwitchRow label={paidDelta > 0 ? `Return to ${managed.name}` : `Take Back from ${managed.name}`} checked={managedSide} onChange={setManagedSide} />
                    <FormDivider />
                  </>
                )}
              </>
            )}
            <DateRow label="Due Date" date={due} onClick={() => setDialog('date')} onClear={() => setDue(null)} />
            <FormDivider />
            {canRepeat && (
              <>
                <DropdownRow label="Repeats" value={repeatCycle === 'NONE' ? 'Never' : REPEAT_SHORT[repeatCycle]} above>
                  {(close) => REPEAT_CYCLES.map((c) => (
                    <GlassPopoverRow key={c} title={c === 'NONE' ? 'Never' : REPEAT_SHORT[c]} selected={c === repeatCycle} onClick={() => { close(); setRepeatCycle(c); }} />
                  ))}
                </DropdownRow>
                <FormDivider />
                {repeatCycle !== 'NONE' && (
                  <>
                    <TextRow
                      label="How Many"
                      value={howManyText}
                      onChange={(v) => setHowManyText(v.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3))}
                      placeholder="No end"
                      digits
                    />
                    <FormDivider />
                  </>
                )}
              </>
            )}
            <EmojiRow emoji={emoji} choices={DEBT_EMOJIS} onPick={setEmoji} />
          </FormCard>
          {isNew && managed && (
            <FormNote>
              {account
                ? `The amount will be transferred from ${managed.name} to ${account.name}.`
                : managedSide ? `The amount will be deducted from ${managed.name}.` : 'Only the debt will be recorded. No balance will change.'}
            </FormNote>
          )}
          {isNew && managed && (account || managedSide) && canHoldMoney(managed) && totalValue > managed.balance + 0.005 && (
            <FormNote error>{managed.name} only has {amountText(Math.max(0, managed.balance))}.</FormNote>
          )}
          {overdraft && <FormNote error>This will bring {account!.name} below {currency.symbol}0.</FormNote>}
          {(repeatCycle !== 'NONE' || initial.repeat != null) && (
            <FormNote>
              {repeatCycle === 'NONE'
                ? 'No more will be added. The debts already recorded are kept.'
                : !saved.repeat
                  ? 'No more will be added after this one.'
                  : repeatNote(DebtLedger.withLater(initial, saved, 'LATER'), today, amountText) +
                    (recordedAgain ? ` Each one is also ${recordedAgain}.` : '')}
            </FormNote>
          )}
          {isNew && accounts.length === 0 && (
            <SwitchCard title="Also log in Transactions" detail={lent ? 'Records cash lent out as an Expense' : 'Records cash borrowed as Income'} checked={alsoLog} onChange={setAlsoLog} />
          )}
          {!isNew && <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={() => setDialog('delete')}>Delete Debt</button>}
        </div>
      </DimeAlertDialog>
      {dialog === 'date' && <DimeDatePickerDialog date={due ?? today + 7} startWeekOnMonday={settings.startWeekOnMonday} onDismiss={() => setDialog(null)} onSelect={setDue} />}
      {askScope && (
        <DimeAlertDialog
          title="Change Later Ones Too?"
          onDismiss={() => setAskScope(false)}
          dismissLabel="Only This One"
          onDismissButton={() => { setAskScope(false); doSave('THIS'); }}
          confirmLabel="This and Later Ones"
          onConfirm={() => { setAskScope(false); doSave('LATER'); }}
        >
          This repeats {REPEAT_SHORT[repeatCycle].toLowerCase()}. Change only this one, or this one and the ones after it?
        </DimeAlertDialog>
      )}
      {dialog === 'delete' && (
        <DeleteDialog
          title="Delete Debt?"
          message={`${initial.repeat ? `This debt repeats ${REPEAT_SHORT[initial.repeat.cycle].toLowerCase()}, and no more will be added. ` : ''}This action cannot be undone.`}
          onDismiss={() => setDialog(null)}
          onDelete={() => { deleteDebt(initial.id, removeLinked); onDismiss(); }}
        >
          <SwitchCard title="Also undo its loan entry, transfers and payments" checked={removeLinked} onChange={setRemoveLinked} />
        </DeleteDialog>
      )}
    </>
  );
};

/** What a repeating [debt] brings by itself: how often, the next one, and the last one if it ends. */
function repeatNote(debt: Debt, today: number, money: (v: number) => string): string {
  const rule = debt.repeat;
  if (!rule) return '';
  const next = DebtLedger.nextRepeat(debt);
  if (next == null) return '';
  const last = DebtLedger.lastRepeat(debt);
  const due = rule.dueFromEpochDay != null ? nthOccurrence(rule.dueFromEpochDay, rule.cycle, rule.count + 1) : null;
  const often =
    rule.cycle === 'DAILY' ? 'every day'
      : rule.cycle === 'WEEKLY' ? 'every week'
        : rule.cycle === 'TWICE_MONTHLY'
          ? (() => {
              const day = epochDayToYmd(rule.fromEpochDay).day;
              return `twice a month, on the ${twiceMonthlyLabel(day <= 15 ? day : day - 15)}`;
            })()
          : rule.cycle === 'MONTHLY' ? 'every month'
            : rule.cycle === 'YEARLY' ? 'every year' : '';
  if (!often) return '';
  let out = rule.amount > 0 ? `A new debt of ${money(rule.amount)} is added ${often}.` : `A new debt is added ${often}.`;
  out += ` Next: ${shortDate(next, today)}`;
  if (due != null) out += `, due ${shortDate(due, today)}`;
  out += '.';
  if (last === next) out += ' That is the last one.';
  else if (last != null) out += ` The last one is added on ${formatFullDate(last)}.`;
  return out;
}

const PaymentDialog: React.FC<{ debt: Debt; full: boolean; onDismiss: () => void }> = ({ debt, full, onDismiss }) => {
  const { accounts: allAccounts, currency, recordDebtPayment } = useBarya();
  const lastAccountId = useLastAccountId();
  // Money owed to a managed account can't be repaid out of that same account.
  const managedAccount = allAccounts.find((a) => a.id === debt.managedAccountId);
  const accounts = allAccounts.filter((a) => a.id !== managedAccount?.id);
  const remaining = debtRemaining(debt);
  const [amount, setAmount] = useState(full ? amountInputText(remaining) : '');
  const [accountId, setAccountId] = useState<number | null>(() =>
    (lastAccountId != null && accounts.some((a) => a.id === lastAccountId) ? lastAccountId : null) ?? accounts[0]?.id ?? null
  );
  // A payment that isn't logged can still put the money back where it was borrowed from.
  const [returned, setReturned] = useState(true);
  const [alsoLog, setAlsoLog] = useState(false);
  const value = parseAmountInput(amount) ?? 0;
  const half = Math.round(remaining * 50) / 100;
  const left = formatCurrency(remaining, currency);
  const lent = debt.direction === 'OWED_TO_ME';
  const from = accounts.find((a) => a.id === accountId);
  return (
    <DimeAlertDialog
      title={full ? 'Settle Debt' : 'Record Payment'}
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel={value >= remaining - 0.005 ? 'Mark Settled' : 'Record'}
      confirmDisabled={value <= 0}
      onConfirm={() => {
        recordDebtPayment(debt, Math.min(value, remaining), alsoLog || accountId != null, accountId, managedAccount != null && accountId == null && returned);
        onDismiss();
      }}
    >
      <div className="form-stack">
        <div className="card-sub" style={{ textAlign: 'center' }}>{debt.personName} · {left} remaining</div>
        <AmountField label="Payment Amount" symbol={currency.symbol} value={amount} onChange={setAmount} />
        <div className="hscroll" style={{ gap: 8, justifyContent: 'center' }}>
          {half > 0 && <DimeChoicePill label="50%" selected={Math.abs(value - half) < 0.01} onClick={() => setAmount(amountInputText(half))} />}
          <DimeChoicePill label={`Full (${left})`} selected={Math.abs(value - remaining) < 0.01} onClick={() => setAmount(amountInputText(remaining))} />
        </div>
        {accounts.length > 0 || managedAccount ? (
          <>
            <FormCard>
              <DebtAccountPicker label={lent ? 'Received Into' : 'Paid From'} accounts={accounts} selectedId={accountId} onSelect={setAccountId} />
              {managedAccount && accountId == null && (
                <>
                  <FormDivider />
                  <SwitchRow label={`Return to ${managedAccount.name}`} checked={returned} onChange={setReturned} />
                </>
              )}
            </FormCard>
            {/* Paying a debt back can overdraw the account it comes from, as lending can. */}
            {!lent && from && canHoldMoney(from) && Math.min(value, remaining) > from.balance + 0.005 && (
              <FormNote error>This will bring {from.name} below {currency.symbol}0.</FormNote>
            )}
            {managedAccount && (
              <FormNote>
                {from || returned ? `The payment will be returned to ${managedAccount.name}.` : 'Only the debt will be updated. No balance will change.'}
              </FormNote>
            )}
          </>
        ) : (
          <SwitchCard title="Also log in Transactions" detail={lent ? 'Logs repayment received as Income' : 'Logs your debt repayment as Expense'} checked={alsoLog} onChange={setAlsoLog} />
        )}
      </div>
    </DimeAlertDialog>
  );
};
