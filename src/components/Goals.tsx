import React, { useState } from 'react';
import { useBarya } from '../store';
import { argbToCss, CATEGORY_COLORS, Goal, GoalMove } from '../types';
import { addMonthsEpochDay, amountInputText, epochDayToYmd, formatCurrency, formatFullDate, parseAmountInput, roundToCents, splitCurrency } from '../analytics';
import { nameOf } from './Entries';
import { CardChip, InsightsCard, EmptyPage } from './Cards';
import {
  AccountDropdown,
  AmountField,
  DateRow,
  DeleteDialog,
  DimeAlertDialog,
  DimeBudgetMeter,
  DimeDatePickerDialog,
  DimeDualAmountText,
  EmojiRow,
  FormCard,
  FormDivider,
  FormNote,
  GlassSegmentedPicker,
  TextRow
} from './DimePrimitives';

const GOAL_EMOJIS = ['🎯', '✈️', '🏠', '🚗', '💻', '📱', '🎓', '💍', '🏖️', '🛟'];
const RECENT_MOVES = 5;

export const EMPTY_GOAL: Goal = { id: 0, name: '', emoji: GOAL_EMOJIS[0], colorHex: CATEGORY_COLORS[0], targetAmount: 0, savedAmount: 0, dueEpochDay: null, lastAccountId: null };

const progressOf = (g: Goal) => (g.targetAmount > 0 ? Math.min(1, Math.max(0, g.savedAmount / g.targetAmount)) : 0);
const isReached = (g: Goal) => g.targetAmount > 0 && g.savedAmount >= g.targetAmount - 0.005;

export const GoalsContent: React.FC<{ editing: Goal | null; onEdit: (g: Goal | null) => void }> = ({ editing, onEdit }) => {
  const { goals, goalMoves, saveGoal, deleteGoal, moveGoalMoney } = useBarya();
  const [contributing, setContributing] = useState<{ id: number; takeOut: boolean } | null>(null);
  const target = contributing && goals.find((g) => g.id === contributing.id);
  return (
    <>
      {goals.length === 0 ? (
        <EmptyPage icon="ic_sf_plus" title="No savings goals yet" actionLabel="New Goal" onAction={() => onEdit(EMPTY_GOAL)} />
      ) : (
        <div className="plan-list">
          {goals.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              onClick={() => onEdit(g)}
              onAdd={() => setContributing({ id: g.id, takeOut: false })}
              onTakeOut={() => setContributing({ id: g.id, takeOut: true })}
            />
          ))}
        </div>
      )}
      {editing && (
        <GoalEditor
          key={editing.id}
          initial={editing}
          moves={goalMoves.filter((m) => m.goalId === editing.id)}
          onDismiss={() => onEdit(null)}
          onSave={(g, accountId) => { saveGoal(g, accountId); onEdit(null); }}
          onDelete={editing.id ? (returnTo) => { deleteGoal(editing.id, returnTo); onEdit(null); } : undefined}
        />
      )}
      {target && (
        <GoalContribution
          goal={target}
          startTakingOut={contributing!.takeOut}
          onDismiss={() => setContributing(null)}
          onMove={(amount, accountId) => { moveGoalMoney(target.id, amount, accountId); setContributing(null); }}
        />
      )}
    </>
  );
};

/** What to put in, and how often, to reach [goal] by [due]; or that the day has passed. */
function goalPlan(goal: Goal, due: number, today: number, money: (v: number) => string): string {
  const by = formatFullDate(due);
  if (due < today) return `Past its target date, ${by}`;
  const a = epochDayToYmd(today);
  const b = epochDayToYmd(due);
  let months = (b.year - a.year) * 12 + (b.month - a.month);
  if (b.day < a.day) months--;
  const weeks = Math.floor((due - today) / 7);
  const remaining = Math.max(0, goal.targetAmount - goal.savedAmount);
  // Rounded up, so the last one doesn't leave it a cent short.
  const each = (times: number) => Math.ceil(Math.round(roundToCents(remaining) * 100) / times) / 100;
  if (months >= 1) return `${money(each(months))} a month to reach it by ${by}`;
  if (weeks >= 1) return `${money(each(weeks))} a week to reach it by ${by}`;
  return `${money(each(1))} more to reach it by ${by}`;
}

const GoalCard: React.FC<{ goal: Goal; onClick: () => void; onAdd: () => void; onTakeOut: () => void }> = ({ goal, onClick, onAdd, onTakeOut }) => {
  const { currency, today } = useBarya();
  const reached = isReached(goal);
  const progress = progressOf(goal);
  const overdue = !reached && goal.dueEpochDay != null && goal.dueEpochDay < today;
  const sub = reached
    ? 'Goal reached 🎉'
    : goal.dueEpochDay != null
      ? goalPlan(goal, goal.dueEpochDay, today, (v) => formatCurrency(v, currency))
      : 'No target date';
  return (
    <InsightsCard onClick={onClick} label={`Edit ${goal.name}`}>
      <div className="row" style={{ gap: 12 }}>
        <span style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 14, fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', background: argbToCss(goal.colorHex, 0.25) }}>{goal.emoji}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="ellipsis" style={{ fontSize: 17, fontWeight: 600 }}>{goal.name}</div>
          <div className="card-sub" style={{ marginTop: 2, color: overdue ? 'var(--alert-red)' : undefined }}>{sub}</div>
        </div>
        <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--subtitle-text)' }}>{Math.floor(progress * 100 + 1e-9)}%</span>
      </div>
      <DimeDualAmountText {...splitCurrency(goal.savedAmount, currency)} fontSize={28} fontWeight={600} style={{ marginTop: 16 }} />
      <div className="ellipsis card-sub" style={{ margin: '2px 0 12px' }}>saved of {formatCurrency(goal.targetAmount, currency)}</div>
      <DimeBudgetMeter progressRatio={progress} fillColor={argbToCss(goal.colorHex)} />
      {(!reached || goal.savedAmount > 0.005) && (
        <div className="row" style={{ marginTop: 12, gap: 12 }}>
          <span className="ellipsis card-sub" style={{ flex: 1 }}>{reached ? 'Fully saved' : `${formatCurrency(Math.max(0, goal.targetAmount - goal.savedAmount), currency)} to go`}</span>
          {reached ? <CardChip label="Take Out" onClick={onTakeOut} /> : <CardChip label="Add Money" solid onClick={onAdd} />}
        </div>
      )}
    </InsightsCard>
  );
};

const GoalEditor: React.FC<{
  initial: Goal;
  moves: GoalMove[];
  onDismiss: () => void;
  onSave: (g: Goal, accountId: number | null) => void;
  onDelete?: (returnTo: number | null) => void;
}> = ({ initial, moves, onDismiss, onSave, onDelete }) => {
  const { accounts: allAccounts, currency, settings, today } = useBarya();
  // Goals are the user's own savings: managed accounts aren't offered.
  const accounts = allAccounts.filter((a) => !a.isHeld);
  const lastAccount = accounts.some((a) => a.id === initial.lastAccountId) ? initial.lastAccountId! : null;
  const [name, setName] = useState(initial.name);
  const [emoji, setEmoji] = useState(initial.emoji);
  const [target, setTarget] = useState(initial.targetAmount > 0 ? amountInputText(initial.targetAmount) : '');
  const [saved, setSaved] = useState(initial.savedAmount > 0 ? amountInputText(initial.savedAmount) : '');
  const [due, setDue] = useState<number | null>(initial.dueEpochDay ?? null);
  const [accountId, setAccountId] = useState<number | null>(initial.id ? lastAccount : accounts[0]?.id ?? null);
  const [returnTo, setReturnTo] = useState<number | null>(lastAccount);
  const [dialog, setDialog] = useState<'date' | 'delete' | null>(null);

  const targetValue = parseAmountInput(target) ?? 0;
  const savedValue = parseAmountInput(saved) ?? 0;
  const delta = roundToCents(savedValue - initial.savedAmount);
  const account = accounts.find((a) => a.id === accountId);
  const tooMuch = delta > 0 && !!account && delta > account.balance + 0.005;
  const holds = initial.savedAmount > 0.005 && accounts.length > 0;
  const money = (v: number) => formatCurrency(v, currency);

  return (
    <>
      <DimeAlertDialog
        title={initial.id ? 'Edit Goal' : 'New Goal'}
        onDismiss={onDismiss}
        dismissLabel="Cancel"
        confirmLabel="Save"
        confirmDisabled={!name.trim() || targetValue <= 0 || tooMuch}
        onConfirm={() =>
          onSave({ ...initial, name: name.trim(), emoji, targetAmount: targetValue, savedAmount: savedValue, dueEpochDay: due }, delta !== 0 ? account?.id ?? null : null)
        }
      >
        <div className="form-stack">
          <AmountField label="Target Amount" symbol={currency.symbol} value={target} onChange={setTarget} />
          <FormCard>
            <TextRow label="Saving For" value={name} onChange={setName} placeholder="Name" maxLength={40} />
            <FormDivider />
            <TextRow label={`Already Saved (${currency.symbol})`} value={saved} onChange={setSaved} placeholder="0" numeric />
          </FormCard>
          {accounts.length > 0 && delta !== 0 && (
            <AccountDropdown label={delta > 0 ? 'Take From' : 'Put Back Into'} accounts={accounts} selectedId={accountId} noneDetail="Goal only" balance={money} onSelect={setAccountId} />
          )}
          {tooMuch && <FormNote error>Not enough in {account!.name}</FormNote>}
          <FormCard>
            <DateRow label="Target Date" date={due} onClick={() => setDialog('date')} onClear={() => setDue(null)} />
            <FormDivider />
            <EmojiRow emoji={emoji} choices={GOAL_EMOJIS} onPick={setEmoji} />
          </FormCard>
          {initial.id !== 0 && moves.length > 0 && <GoalHistory moves={moves} />}
          {onDelete && <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={() => setDialog('delete')}>Delete Goal</button>}
        </div>
      </DimeAlertDialog>
      {dialog === 'date' && (
        <DimeDatePickerDialog date={due ?? addMonthsEpochDay(today, 3)} startWeekOnMonday={settings.startWeekOnMonday} onDismiss={() => setDialog(null)} onSelect={setDue} />
      )}
      {dialog === 'delete' && onDelete && (
        <DeleteDialog title="Delete Goal?" message="This action cannot be undone." onDismiss={() => setDialog(null)} onDelete={() => onDelete(holds ? returnTo : null)}>
          {holds && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span className="card-sub">Put the {money(initial.savedAmount)} it holds back into:</span>
              <AccountDropdown label="Account" accounts={accounts} selectedId={returnTo} noneDetail="Not returned" onSelect={setReturnTo} />
            </div>
          )}
        </DeleteDialog>
      )}
    </>
  );
};

const GoalHistory: React.FC<{ moves: GoalMove[] }> = ({ moves }) => {
  const { accounts, currency } = useBarya();
  const [all, setAll] = useState(false);
  return (
    <FormCard>
      <div style={{ padding: '16px 16px 4px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>History</div>
      {(all ? moves : moves.slice(0, RECENT_MOVES)).map((m) => {
        const added = m.amount > 0;
        const account = m.accountId != null ? ` ${added ? 'from' : 'to'} ${nameOf(accounts, m.accountId)}` : '';
        return (
          <div key={m.id} className="row" style={{ padding: '8px 16px', gap: 12, fontSize: 17, fontWeight: 500 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="ellipsis">{added ? 'Added' : 'Taken out'}{account}</div>
              <div className="card-sub" style={{ fontWeight: 400 }}>{formatFullDate(m.dateEpochDay)}</div>
            </div>
            <span style={{ whiteSpace: 'nowrap', color: added ? 'var(--income-green)' : undefined }}>{formatCurrency(m.amount, currency, added)}</span>
          </div>
        );
      })}
      {moves.length > RECENT_MOVES ? (
        <div style={{ padding: '6px 16px' }}>
          <button type="button" className="dime-btn glass" onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${moves.length}`}</button>
        </div>
      ) : (
        <div style={{ height: 6 }} />
      )}
    </FormCard>
  );
};

const GoalContribution: React.FC<{ goal: Goal; startTakingOut: boolean; onDismiss: () => void; onMove: (amount: number, accountId: number | null) => void }> = ({ goal, startTakingOut, onDismiss, onMove }) => {
  const { accounts: allAccounts, currency } = useBarya();
  const accounts = allAccounts.filter((a) => !a.isHeld);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'ADD' | 'OUT'>(startTakingOut ? 'OUT' : 'ADD');
  const [accountId, setAccountId] = useState<number | null>(() => (accounts.find((a) => a.id === goal.lastAccountId) ?? accounts[0])?.id ?? null);
  const out = mode === 'OUT';
  const account = accounts.find((a) => a.id === accountId);
  const value = parseAmountInput(amount) ?? 0;
  const tooMuch = !out && !!account && value > account.balance + 0.005;
  const moreThanSaved = out && value > goal.savedAmount + 0.005;
  const money = (v: number) => formatCurrency(v, currency);
  return (
    <DimeAlertDialog
      title={`${goal.emoji} ${goal.name}`}
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Save"
      confirmDisabled={value <= 0 || tooMuch || moreThanSaved}
      onConfirm={() => onMove(out ? -value : value, account?.id ?? null)}
    >
      <div className="form-stack">
        <div style={{ textAlign: 'center' }}>
          <GlassSegmentedPicker value={mode} options={[['ADD', 'Add'], ['OUT', 'Take Out']]} onSelect={setMode} />
        </div>
        <AmountField label="Amount" symbol={currency.symbol} value={amount} onChange={setAmount} error={moreThanSaved ? `This goal has only ${money(goal.savedAmount)} saved.` : null} />
        {accounts.length > 0 && (
          <AccountDropdown label={out ? 'Put Back Into' : 'Take From'} accounts={accounts} selectedId={accountId} noneDetail="Goal only" balance={money} onSelect={setAccountId} />
        )}
        {tooMuch && <FormNote error>Not enough in {account!.name}</FormNote>}
      </div>
    </DimeAlertDialog>
  );
};
