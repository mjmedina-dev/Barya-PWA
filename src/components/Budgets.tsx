import React, { useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { argbToCss, Budget, BudgetCycleAnchor, BudgetPeriod, BudgetStatus, CATEGORY_COLORS } from '../types';
import { amountInputText, budgetCycleRange, formatCurrency, formatCycleRange, formatOrdinalDay, parseAmountInput, splitCurrency } from '../analytics';
import { InsightsCard } from './Cards';
import {
  AccountDropdown,
  AmountField,
  DateRow,
  DeleteDialog,
  DimeAlertDialog,
  DimeBudgetMeter,
  DimeDatePickerDialog,
  DimeDualAmountText,
  DropdownRow,
  FormCard,
  FormDivider,
  FormNote,
  GlassPopoverRow,
  MonthDayGrid,
  NewCategoryDialog
} from './DimePrimitives';

const PERIOD_LABEL: Record<BudgetPeriod, string> = { DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly', CUSTOM: 'Date Range' };
const ANCHOR_LABEL: Record<BudgetCycleAnchor, string> = { STARTS_ON: 'Starts on', ENDS_ON: 'Ends on' };
/** 1 is Monday, as budgets store it. */
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const OverBadge: React.FC = () => (
  <span aria-label="Over budget" style={{ width: 18, height: 18, flexShrink: 0, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600, color: 'var(--budget-red)', background: 'color-mix(in srgb, var(--budget-red) 22%, transparent)' }}>!</span>
);

export const OverallBudgetCard: React.FC<{ status: BudgetStatus; onClick: () => void }> = ({ status, onClick }) => {
  const { currency } = useBarya();
  const over = status.isOverBudget;
  const days = status.daysRemainingInPeriod;
  const money = (v: number) => formatCurrency(v, currency);
  return (
    <InsightsCard onClick={onClick} label="Edit overall budget">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>Overall</span>
        <span className="row card-sub" style={{ gap: 6 }}>{days === 1 ? 'Last day' : `${days} days left`}{over && <OverBadge />}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, margin: '6px 0 12px' }}>
        <DimeDualAmountText {...splitCurrency(Math.abs(status.remaining), currency)} fontSize={34} fontWeight={600} digitColor={over ? 'var(--budget-red)' : undefined} style={{ lineHeight: 1.25 }} />
        <span style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>{over ? 'over' : 'left'}</span>
      </div>
      <DimeBudgetMeter progressRatio={status.progressRatio} fillColor={over ? 'var(--budget-red)' : 'var(--dark-bg)'} elapsedRatio={status.elapsedPeriodRatio} />
      <div className="card-sub" style={{ marginTop: 12 }}>{money(status.spent)} spent of {money(status.limit)}</div>
      {!over && days > 1 && <div className="card-sub" style={{ marginTop: 2 }}>{money(status.dailySafeAllowance)} a day for {days} days</div>}
    </InsightsCard>
  );
};

export const BudgetTile: React.FC<{ status: BudgetStatus; onClick: () => void }> = ({ status, onClick }) => {
  const { currency } = useBarya();
  const over = status.isOverBudget;
  const limit = formatCurrency(status.limit, currency);
  const name = status.category?.name ?? 'Category';
  return (
    <InsightsCard onClick={onClick} label={`Edit ${name} budget`} padding={14} style={{ minWidth: 0 }}>
      <div className="row" style={{ gap: 6, fontSize: 17 }}>
        <span>{status.category?.emoji ?? '📌'}</span>
        <span className="ellipsis" style={{ flex: 1, fontWeight: 600 }}>{name}</span>
        {over && <OverBadge />}
      </div>
      <DimeDualAmountText {...splitCurrency(Math.abs(status.remaining), currency)} fontSize={28} fontWeight={600} digitColor={over ? 'var(--budget-red)' : undefined} style={{ marginTop: 12, lineHeight: 1.25 }} />
      <div className="ellipsis card-sub" style={{ margin: '2px 0 12px' }}>{over ? 'over' : 'left of'} {limit}</div>
      <DimeBudgetMeter progressRatio={status.progressRatio} fillColor={over ? 'var(--budget-red)' : argbToCss(status.category?.colorHex ?? CATEGORY_COLORS[0])} elapsedRatio={status.elapsedPeriodRatio} />
    </InsightsCard>
  );
};

export const BudgetEditor: React.FC<{ initial: Budget; onDismiss: () => void }> = ({ initial, onDismiss }) => {
  const { budgets, categories, accounts, currency, settings, today, saveBudget, deleteBudget, addCategory } = useBarya();
  const monday = settings.startWeekOnMonday;
  const endsOn = initial.cycleAnchor === 'ENDS_ON';
  const [amount, setAmount] = useState(initial.id ? amountInputText(initial.limitAmount) : '');
  const [categoryId, setCategoryId] = useState<number | null>(initial.categoryId ?? null);
  const [accountId, setAccountId] = useState<number | null>(accounts.some((a) => a.id === initial.sourceAccountId) ? initial.sourceAccountId! : null);
  const [period, setPeriod] = useState(initial.period);
  const [anchor, setAnchor] = useState(initial.cycleAnchor);
  const [weekDay, setWeekDay] = useState(
    initial.period === 'WEEKLY' && initial.cycleDay != null ? clamp(initial.cycleDay, 1, 7) : endsOn ? (monday ? 7 : 6) : monday ? 1 : 7
  );
  const [monthDay, setMonthDay] = useState(initial.period === 'MONTHLY' && initial.cycleDay != null ? clamp(initial.cycleDay, 1, 31) : endsOn ? 31 : 1);
  const [start, setStart] = useState(initial.period === 'CUSTOM' && initial.customStartEpochDay != null ? initial.customStartEpochDay : today);
  const [length, setLength] = useState(initial.period === 'CUSTOM' ? Math.max(1, initial.cycleDay ?? 30) : 30);
  const [takenHint, setTakenHint] = useState(false);
  const [dialog, setDialog] = useState<'start' | 'end' | 'category' | 'delete' | null>(null);

  const others = budgets.filter((b) => b.id !== initial.id);
  const taken = (id: number | null) => others.some((b) => (b.categoryId ?? null) === id);
  const conflict = taken(categoryId);
  const limit = parseAmountInput(amount) ?? 0;
  const cycleDay = period === 'WEEKLY' ? weekDay : period === 'MONTHLY' ? monthDay : period === 'CUSTOM' ? length : null;
  const [from, to] = budgetCycleRange(period, anchor, cycleDay, today, monday, start);
  const daysLeft = Math.max(1, to - today + 1);
  const cycles = period === 'WEEKLY' || period === 'MONTHLY';
  const expense = categories.filter((c) => c.type === 'EXPENSE');
  const category = expense.find((c) => c.id === categoryId);
  const pick = (id: number | null) => {
    const isTaken = taken(id);
    setTakenHint(isTaken);
    if (!isTaken) setCategoryId(id);
  };
  const note = [
    `Now: ${formatCycleRange(from, to)} · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left.`,
    period === 'CUSTOM' && `Then a new ${length}-day cycle starts.`,
    period === 'MONTHLY' && monthDay >= 29 && 'Shorter months use their last day.',
    cycles && anchor !== initial.cycleAnchor && 'Changing the cycle changes which dates count.'
  ].filter(Boolean).join(' ');

  return (
    <>
      <DimeAlertDialog
        title={initial.id ? 'Edit Budget' : 'New Budget'}
        onDismiss={onDismiss}
        dismissLabel="Cancel"
        confirmLabel="Save"
        confirmDisabled={limit <= 0 || conflict}
        onConfirm={() => {
          saveBudget({
            ...initial,
            source: accounts.find((a) => a.id === accountId)?.type.source ?? initial.source,
            sourceAccountId: accountId,
            categoryId,
            limitAmount: limit,
            period,
            cycleAnchor: anchor,
            cycleDay,
            customStartEpochDay: period === 'CUSTOM' ? start : null
          });
          onDismiss();
        }}
      >
        <div className="form-stack">
          <AmountField label="Budget Limit" symbol={currency.symbol} value={amount} onChange={setAmount} error={amount !== '' && limit <= 0 ? 'Enter an amount greater than 0' : null} />
          <FormCard>
            <DropdownRow label="Category" value={category ? `${category.emoji} ${category.name}` : 'Overall'}>
              {(close) => (
                <>
                  <GlassPopoverRow title="Overall" selected={categoryId == null} onClick={() => { close(); pick(null); }} />
                  {expense.map((c) => (
                    <GlassPopoverRow key={c.id} title={`${c.emoji} ${c.name}`} selected={c.id === categoryId} onClick={() => { close(); pick(c.id); }} />
                  ))}
                  <GlassPopoverRow title="New Category" icon={<DimeIcon name="ic_sf_plus" size={19} color="var(--subtitle-text)" />} onClick={() => { close(); setDialog('category'); }} />
                </>
              )}
            </DropdownRow>
            {accounts.length > 0 && (
              <>
                <FormDivider />
                <AccountDropdown label="Account" accounts={accounts} selectedId={accountId} noneLabel="All Accounts" onSelect={setAccountId} />
              </>
            )}
          </FormCard>
          {(conflict || takenHint) && <FormNote error>A budget already exists for that selection. Edit it instead.</FormNote>}
          <FormCard>
            <DropdownRow label="Time Frame" value={PERIOD_LABEL[period]}>
              {(close) => (Object.keys(PERIOD_LABEL) as BudgetPeriod[]).map((p) => (
                <GlassPopoverRow key={p} title={PERIOD_LABEL[p]} selected={p === period} onClick={() => { close(); setPeriod(p); }} />
              ))}
            </DropdownRow>
            {cycles && (
              <>
                <FormDivider />
                <DropdownRow label="Cycle" value={ANCHOR_LABEL[anchor]}>
                  {(close) => (Object.keys(ANCHOR_LABEL) as BudgetCycleAnchor[]).map((a) => (
                    <GlassPopoverRow key={a} title={ANCHOR_LABEL[a]} selected={a === anchor} onClick={() => { close(); setAnchor(a); }} />
                  ))}
                </DropdownRow>
                <FormDivider />
              </>
            )}
            {period === 'WEEKLY' && (
              <DropdownRow label="Day" value={WEEKDAYS[weekDay - 1]}>
                {(close) => (monday ? [1, 2, 3, 4, 5, 6, 7] : [7, 1, 2, 3, 4, 5, 6]).map((d) => (
                  <GlassPopoverRow key={d} title={WEEKDAYS[d - 1]} selected={d === weekDay} onClick={() => { close(); setWeekDay(d); }} />
                ))}
              </DropdownRow>
            )}
            {period === 'MONTHLY' && (
              <DropdownRow label="Day" value={`The ${formatOrdinalDay(monthDay)}`}>
                {(close) => <MonthDayGrid selected={monthDay} onPick={(d) => { close(); setMonthDay(d); }} />}
              </DropdownRow>
            )}
            {period === 'CUSTOM' && (
              <>
                <FormDivider />
                <DateRow label="Start" date={start} onClick={() => setDialog('start')} />
                <FormDivider />
                <DateRow label="End" date={start + length - 1} onClick={() => setDialog('end')} />
              </>
            )}
          </FormCard>
          <FormNote>{note}</FormNote>
          {initial.id !== 0 && <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={() => setDialog('delete')}>Delete Budget</button>}
        </div>
      </DimeAlertDialog>
      {(dialog === 'start' || dialog === 'end') && (
        <DimeDatePickerDialog
          date={dialog === 'start' ? start : start + length - 1}
          startWeekOnMonday={monday}
          onDismiss={() => setDialog(null)}
          onSelect={(d) => (dialog === 'start' ? setStart(d) : setLength(Math.max(1, d - start + 1)))}
        />
      )}
      {dialog === 'delete' && (
        <DeleteDialog title="Delete Budget?" message="This can't be undone." onDismiss={() => setDialog(null)} onDelete={() => { deleteBudget(initial.id); onDismiss(); }} />
      )}
      {dialog === 'category' && (
        <NewCategoryDialog
          initialType="EXPENSE"
          onDismiss={() => setDialog(null)}
          onSave={(c) => {
            const id = addCategory(c);
            if (c.type === 'EXPENSE') {
              setTakenHint(false);
              setCategoryId(id);
            }
            setDialog(null);
          }}
        />
      )}
    </>
  );
};
