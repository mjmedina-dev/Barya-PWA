import React, { useMemo, useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { argbToCss, CategoryBreakdownItem, RepeatCycle, Transaction, TransactionType } from '../types';
import {
  calculateCategoryBreakdown, epochDayToYmd, forecastSpending, formatCurrency, formatFullDate, formatPeriodStepperTitle, formatShortDate,
  isOwnEntry, MONTHS_LONG, MONTHS_SHORT, nextCharge, periodRange, splitCurrency, ymdToEpochDay
} from '../analytics';
import { REPEAT_SHORT } from '../labels';
import { ChangeLabel, EmptyPage, InsightsCard } from '../components/Cards';
import { CashFlowChart, CashPoint, ChartBucket, ShareBar, SpendingChart } from '../components/Charts';
import {
  CategoryIcon, DimeCalendar, DimeDualAmountText, DimeGlassCircleButton, DimeSheet, GlassSegmentedPicker, SheetHeader, TitleMenu, TransactionRow
} from '../components/DimePrimitives';

type Frame = 'WEEK' | 'MONTH' | 'YEAR' | 'CUSTOM';
const FRAME_LABEL: Record<Frame, string> = { WEEK: 'Week', MONTH: 'Month', YEAR: 'Year', CUSTOM: 'Custom Range' };
/** The title's menu: the custom range comes from the calendar button beside it. */
const FRAMES: [Exclude<Frame, 'CUSTOM'>, string][] = [['WEEK', 'Week'], ['MONTH', 'Month'], ['YEAR', 'Year']];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type Route =
  | { kind: 'categories' | 'largest' | 'recurring' }
  | { kind: 'category'; id: number }
  | { kind: 'bar'; start: number; end: number; title: string };

const monthOf = (day: number) => {
  const { year, month } = epochDayToYmd(day);
  return year * 12 + month - 1;
};
const monthStart = (index: number) => ymdToEpochDay(Math.floor(index / 12), (index % 12) + 1, 1);
const monthEnd = (index: number) => monthStart(index + 1) - 1;
const dayOf = (day: number) => DAYS[epochDayToYmd(day).dow];
const total = (list: Transaction[], type: TransactionType) => list.reduce((s, t) => (t.type === type ? s + t.amount : s), 0);
const inRange = (list: Transaction[], start: number, end: number) => list.filter((t) => t.dateEpochDay >= start && t.dateEpochDay <= end);
const byDateDesc = (a: Transaction, b: Transaction) => b.dateEpochDay - a.dateEpochDay;

function buildBuckets(frame: Frame, start: number, end: number, expenses: Transaction[], today: number): ChartBucket[] {
  const days = end - start + 1;
  const unit = frame === 'YEAR' ? 'MONTH' : frame !== 'CUSTOM' || days <= 31 ? 'DAY' : days <= 26 * 7 ? 'WEEK' : 'MONTH';
  const ranges: [number, number][] = [];
  for (let d = start; d <= end; ) {
    const e = unit === 'DAY' ? d : Math.min(end, unit === 'WEEK' ? d + 6 : monthEnd(monthOf(d)));
    ranges.push([d, e]);
    d = e + 1;
  }
  const every = frame === 'CUSTOM' ? Math.max(1, Math.floor((ranges.length + 7) / 8)) : 1;
  return ranges.map(([s, e], i) => {
    const { day, month } = epochDayToYmd(s);
    const label =
      frame === 'WEEK' ? dayOf(s)[0]
      : frame === 'MONTH' ? (i % 7 === 0 ? String(day) : '')
      : frame === 'YEAR' ? MONTHS_LONG[month - 1][0]
      : i % every !== 0 ? ''
      : unit === 'MONTH' ? MONTHS_SHORT[month - 1] : String(day);
    return { start: s, end: e, label, value: total(inRange(expenses, s, e), 'EXPENSE'), isCurrent: today >= s && today <= e, isFuture: s > today };
  });
}

const PER_MONTH: Record<RepeatCycle, number> = { DAILY: 365 / 12, WEEKLY: 52 / 12, TWICE_MONTHLY: 2, MONTHLY: 1, YEARLY: 1 / 12, NONE: 0 };
const monthly = (t: Transaction) => t.amount * PER_MONTH[t.repeatCycle];

function rangeTitle(start: number, end: number, today: number): string {
  const year = epochDayToYmd(today).year;
  const fmt = epochDayToYmd(start).year === year && epochDayToYmd(end).year === year ? formatShortDate : formatFullDate;
  return start !== end ? `${fmt(start)} – ${fmt(end)}` : start === today ? 'Today' : fmt(start);
}
function dueText(next: number, today: number): string {
  const days = next - today;
  return days > 30 ? formatShortDate(next) : days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

const CardTitle: React.FC<{ children: string; style?: React.CSSProperties }> = ({ children, style }) => (
  <div role="heading" aria-level={2} style={{ fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)', ...style }}>{children}</div>
);

const Amount: React.FC<{ value: number; size: number; style?: React.CSSProperties }> = ({ value, size, style }) => {
  const { currency } = useBarya();
  return <DimeDualAmountText {...splitCurrency(Math.abs(value), currency)} fontSize={size} fontWeight={600} style={{ ...style }} />;
};

const CategoryRow: React.FC<{ item: CategoryBreakdownItem; onClick: () => void }> = ({ item, onClick }) => {
  const { currency } = useBarya();
  return (
    <button type="button" className="row" onClick={onClick} style={{ width: '100%', minHeight: 60, padding: '4px 16px', gap: 12, textAlign: 'left', color: 'var(--primary-text)' }}>
      <CategoryIcon category={item.category} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="ellipsis" style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>{item.category.name}</span>
        <span style={{ fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{Math.round(item.percentage)}% of spending</span>
      </span>
      <span style={{ fontSize: 17, fontWeight: 600, whiteSpace: 'nowrap' }}>{formatCurrency(item.totalAmount, currency)}</span>
    </button>
  );
};

const TxRow: React.FC<{ tx: Transaction; subtitle?: string; onEdit: (t: Transaction) => void }> = ({ tx, subtitle, onEdit }) => {
  const { categoriesById, currency } = useBarya();
  const category = categoriesById.get(tx.categoryId);
  const income = tx.type === 'INCOME';
  return (
    <TransactionRow
      title={tx.note.trim() || category?.name || 'Other'}
      subtitle={subtitle ?? formatShortDate(tx.dateEpochDay)}
      amount={formatCurrency(income ? tx.amount : -tx.amount, currency, income)}
      amountColor={income ? 'var(--income-green)' : 'var(--primary-text)'}
      icon={<CategoryIcon category={category} income={income} repeating={tx.repeatCycle !== 'NONE' || tx.templateId != null} />}
      onClick={() => onEdit(tx)}
    />
  );
};

export const InsightsScreen: React.FC<{ onEdit: (tx: Transaction) => void }> = ({ onEdit }) => {
  const { transactions, categoriesById, settings, currency, today, selectedPeriod, setSelectedPeriod } = useBarya();
  const monday = settings.startWeekOnMonday;
  const money = (v: number) => formatCurrency(v, currency);

  const [frame, setFrame] = useState<Frame>(selectedPeriod === 'MONTH' || selectedPeriod === 'YEAR' ? selectedPeriod : 'WEEK');
  const [offset, setOffset] = useState(0);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [calendar, setCalendar] = useState<'DAY' | 'RANGE' | null>(null);
  // A sideways swipe on the Spent card steps to the period before or after, as its arrows do.
  const swipe = React.useRef<number | null>(null);

  const custom = frame === 'CUSTOM' && range != null;
  const frameRange = (o: number) => periodRange(frame === 'CUSTOM' ? 'YEAR' : frame, today, monday, o)!;
  const [start, end] = custom ? range : frameRange(offset);
  const length = end - start + 1;
  const isCurrent = today >= start && today <= end;
  const [prevStart, prevEnd] = custom ? [start - length, start - 1] : frameRange(offset - 1);

  const ownTransactions = useMemo(() => transactions.filter((t) => isOwnEntry(t, categoriesById)), [transactions, categoriesById]);
  const past = useMemo(() => ownTransactions.filter((t) => t.dateEpochDay <= today), [ownTransactions, today]);
  const firstDay = useMemo(() => past.reduce((m, t) => Math.min(m, t.dateEpochDay), Infinity), [past]);
  const current = useMemo(() => inRange(past, start, end), [past, start, end]);
  const expenses = useMemo(() => current.filter((t) => t.type === 'EXPENSE'), [current]);
  const bars = useMemo(() => buildBuckets(frame, start, end, expenses, today), [frame, start, end, expenses, today]);
  const breakdown = useMemo(() => calculateCategoryBreakdown(current, categoriesById, 'EXPENSE'), [current, categoriesById]);
  const largest = useMemo(() => [...expenses].sort((a, b) => b.amount - a.amount), [expenses]);
  const recurring = useMemo(() => {
    const charges = new Map<number, Transaction[]>();
    for (const t of transactions) {
      if (t.templateId != null) {
        const list = charges.get(t.templateId) ?? [];
        list.push(t);
        charges.set(t.templateId, list);
      }
    }
    return transactions
      .filter((t) => t.repeatCycle !== 'NONE' && t.templateId == null && t.type === 'EXPENSE' && isOwnEntry(t, categoriesById))
      .map((root) => {
        // What a tap opens: the one it repeats from may be months old, and changing that would rewrite an old record.
        const newest = [...(charges.get(root.id) ?? []), root].reduce((best, cur) =>
          cur.dateEpochDay > best.dateEpochDay || (cur.dateEpochDay === best.dateEpochDay && cur.id > best.id) ? cur : best
        );
        return { tx: root, next: nextCharge(root, today), newest };
      })
      .sort((a, b) => a.next - b.next || b.tx.amount - a.tx.amount);
  }, [transactions, today, categoriesById]);
  const perMonth = useMemo(() => recurring.reduce((s, r) => s + monthly(r.tx), 0), [recurring]);

  const spent = useMemo(() => total(current, 'EXPENSE'), [current]);
  const income = useMemo(() => total(current, 'INCOME'), [current]);
  const prevSpent = useMemo(() => total(inRange(past, prevStart, prevEnd), 'EXPENSE'), [past, prevStart, prevEnd]);
  const last = Math.min(end, today);
  const trackedFrom = Math.max(start, Number.isFinite(firstDay) ? firstDay : start);
  const units = useMemo(
    () =>
      frame === 'YEAR'
        ? monthOf(last) - monthOf(current.length ? Math.min(...current.map((t) => t.dateEpochDay)) : start) + 1
        : last - trackedFrom + 1,
    [frame, last, current, start, trackedFrom]
  );
  const average = spent / Math.max(1, units);
  const forecast = useMemo(
    () => (isCurrent && !custom ? forecastSpending(expenses, ownTransactions, trackedFrom, today, end) : null),
    [isCurrent, custom, expenses, ownTransactions, trackedFrom, today, end]
  );
  const compared = forecast ?? (today >= end && spent > 0.005 ? spent : null);
  const change = compared != null && prevSpent > 0.005 ? Math.round(((compared - prevSpent) / prevSpent) * 100) : 0;
  const frameName = frame.toLowerCase();
  const previousName = custom ? (length === 1 ? 'the day before' : `the ${length} days before`) : isCurrent ? `last ${frameName}` : `the ${frameName} before`;
  const title = custom ? rangeTitle(start, end, today) : formatPeriodStepperTitle(frame === 'CUSTOM' ? 'YEAR' : frame, today, monday, offset);

  const cashPoints = useMemo<CashPoint[]>(() => {
    if (!settings.incomeTracking || frame === 'CUSTOM' || !past.length) return [];
    const back = [5, 4, 3, 2, 1, 0];
    const periods = back.map((b) => periodRange(frame, today, monday, offset - b)!);
    const usesPeriods = periods.filter(([, e]) => e >= firstDay).length >= 5;
    let slots: [number, number, string][];
    if (usesPeriods) {
      slots = periods.map(([s, e]) => [s, e, frame === 'WEEK' ? formatShortDate(s) : frame === 'MONTH' ? MONTHS_SHORT[epochDayToYmd(s).month - 1] : String(epochDayToYmd(s).year)]);
    } else {
      const reference = frame === 'WEEK' || !isCurrent ? end : today;
      if (frame === 'WEEK') slots = [6, ...back].map((b) => [reference - b, reference - b, dayOf(reference - b).slice(0, 3)]);
      else if (frame === 'MONTH') {
        const week = periodRange('WEEK', reference, monday)![0];
        slots = back.map((b) => [week - b * 7, week - b * 7 + 6, formatShortDate(week - b * 7)]);
      } else slots = back.map((b) => monthOf(reference) - b).map((m) => [monthStart(m), monthEnd(m), MONTHS_SHORT[m % 12]]);
    }
    return slots.map(([s, e, label]) => {
      const items = inRange(past, s, e);
      return { label, income: total(items, 'INCOME'), spent: total(items, 'EXPENSE'), focus: usesPeriods ? s === start : e >= start && s <= end };
    });
  }, [past, firstDay, frame, offset, today, monday, settings.incomeTracking, isCurrent, start, end]);

  const openBar = (b: ChartBucket) => {
    const { year, month } = epochDayToYmd(b.start);
    const index = monthOf(b.start);
    const heading =
      b.start === b.end ? `${dayOf(b.start).slice(0, 3)}, ${formatShortDate(b.start)}`
      : b.start === monthStart(index) && b.end === monthEnd(index) ? `${MONTHS_LONG[month - 1]} ${year}`
      : rangeTitle(b.start, b.end, today);
    setRoute({ kind: 'bar', start: b.start, end: b.end, title: heading });
  };
  const signed = (sign: string, value: number) => {
    const parts = splitCurrency(Math.abs(value), currency);
    return <DimeDualAmountText prefix={sign + parts.prefix} digits={parts.digits} fontSize={20} fontWeight={600} style={{ marginTop: 6 }} />;
  };

  // InsightsScreen.kt's header: with entries, the title is the time frame's menu, and a calendar button picks dates.
  const header = (
    <div className="dime-header-fade" style={{ padding: 'env(safe-area-inset-top, 0px) 0 10px', marginTop: 'calc(-1 * env(safe-area-inset-top, 0px))' }}>
      <div className="row" style={{ gap: 8, minHeight: 44, padding: '12px 16px' }}>
        {!past.length ? (
          <h1 style={{ flex: 1, margin: 0, fontSize: 28, fontWeight: 600 }}>Insights</h1>
        ) : (
          <>
            <div style={{ flex: 1, minWidth: 0 }}>
              <TitleMenu
                page="Insights"
                title={FRAME_LABEL[frame]}
                selection={frame}
                options={FRAMES}
                onSelect={(f) => {
                  const picked = f as Exclude<Frame, 'CUSTOM'>;
                  setFrame(picked);
                  setOffset(0);
                  setSelectedPeriod(picked);
                }}
              />
            </div>
            <DimeGlassCircleButton
              icon="ic_sf_calendar"
              label="Choose dates"
              iconSize={20}
              containerColor={custom ? 'color-mix(in srgb, var(--primary-text) 30%, transparent)' : undefined}
              onClick={() => setCalendar('RANGE')}
            />
          </>
        )}
      </div>
    </div>
  );
  if (!past.length) {
    return (
      <div>
        {header}
        <EmptyPage icon="ic_sf_chart_bar" title="No insights yet" />
      </div>
    );
  }

  let heading = '';
  let items: Transaction[] = [];
  let sum: number | null = null;
  if (route?.kind === 'categories') heading = 'Categories';
  else if (route?.kind === 'largest') {
    heading = 'Largest Expenses';
    items = largest;
  } else if (route?.kind === 'recurring') {
    heading = 'Recurring';
    sum = perMonth;
  } else if (route?.kind === 'category') {
    heading = categoriesById.get(route.id)?.name ?? 'Category';
    items = expenses.filter((t) => t.categoryId === route.id).sort(byDateDesc);
    sum = total(items, 'EXPENSE');
  } else if (route?.kind === 'bar') {
    heading = route.title;
    items = inRange(past, route.start, route.end).filter((t) => t.type === 'EXPENSE').sort(byDateDesc);
    sum = total(items, 'EXPENSE');
  }

  return (
    <div>
      {header}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '0 16px var(--tab-clearance)' }}>
        {/* Dime's Spent card: the period and its arrows, the total, where it's heading and how that compares, then the chart. */}
        <div
          onPointerDown={(e) => { swipe.current = custom ? null : e.clientX; }}
          onPointerUp={(e) => {
            if (swipe.current == null) return;
            const moved = e.clientX - swipe.current;
            swipe.current = null;
            if (moved > 60) setOffset((o) => o - 1);
            else if (moved < -60) setOffset((o) => o + 1);
          }}
          onPointerCancel={() => { swipe.current = null; }}
          style={{ touchAction: 'pan-y' }}
        >
          <InsightsCard>
            <div className="row" style={{ gap: 8 }}>
              <span className="ellipsis" style={{ flex: 1, fontSize: 17, fontWeight: 600, fontFeatureSettings: '"tnum"' }}>{title}</span>
              {/* The arrows step through weeks, months and years, with or without entries in them; a custom range has no neighbours. */}
              {!custom && (
                <>
                  <button type="button" aria-label="Previous" className="insights-chevron pressable" onClick={() => setOffset((o) => o - 1)}><DimeIcon name="ic_sf_chevron_left" size={14} /></button>
                  <button type="button" aria-label="Next" className="insights-chevron pressable" onClick={() => setOffset((o) => o + 1)}><DimeIcon name="ic_sf_chevron_right" size={14} /></button>
                </>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
              <Amount value={spent} size={44} style={{ minWidth: 0 }} />
              <span style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)', paddingBottom: 7, flexShrink: 0 }}>spent</span>
            </div>
            {forecast != null && <div className="ellipsis card-sub" style={{ marginTop: 2 }}>On track for {money(forecast)}</div>}
            {change !== 0 && <ChangeLabel percent={change} previous={previousName} />}
            <SpendingChart bars={bars} average={average} emptyText={isCurrent ? 'Nothing spent yet' : 'No spending in this period'} money={money} onSelect={openBar} />
          </InsightsCard>
        </div>

        {(income > 0 || spent > 0) && cashPoints.some((p) => p.income > 0) && (
          <InsightsCard>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}><CardTitle>Income</CardTitle>{signed('', income)}</div>
              <div style={{ flex: 1, minWidth: 0 }}><CardTitle>Net</CardTitle>{signed(income < spent ? '−' : '+', income - spent)}</div>
            </div>
            <CashFlowChart points={cashPoints} money={money} />
          </InsightsCard>
        )}

        {breakdown.length > 0 && (
          <InsightsCard onClick={() => setRoute({ kind: 'categories' })} label="All categories" padding="0 0 12px">
            <div style={{ padding: '16px 16px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <CardTitle>Top Categories</CardTitle>
              <ShareBar segments={breakdown.map((b) => ({ share: b.percentage / 100, color: argbToCss(b.category.colorHex) }))} />
            </div>
            <div>{breakdown.slice(0, 3).map((b) => <CategoryRow key={b.category.id} item={b} onClick={() => setRoute({ kind: 'category', id: b.category.id })} />)}</div>
          </InsightsCard>
        )}

        {largest.length > 0 && (
          <InsightsCard onClick={() => setRoute({ kind: 'largest' })} label="All largest expenses" padding="0 0 12px">
            <CardTitle style={{ padding: '16px 16px 12px' }}>Largest Expenses</CardTitle>
            <div style={{ padding: '0 6px' }}>{largest.slice(0, 3).map((t) => <TxRow key={t.id} tx={t} onEdit={onEdit} />)}</div>
          </InsightsCard>
        )}

        {isCurrent && !custom && recurring.length > 0 && (
          <InsightsCard onClick={() => setRoute({ kind: 'recurring' })} label="All recurring expenses" padding="0 0 12px">
            <div style={{ padding: '16px 16px 12px' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><CardTitle>Recurring</CardTitle><span className="card-sub">{money(perMonth * 12)}/year</span></div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 2, marginTop: 6 }}><Amount value={perMonth} size={22} /><span style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>/month</span></div>
            </div>
            <div style={{ padding: '0 6px' }}>{recurring.slice(0, 3).map(({ tx, next, newest }) => <TxRow key={tx.id} tx={tx} subtitle={dueText(next, today)} onEdit={() => onEdit(newest)} />)}</div>
          </InsightsCard>
        )}
      </div>

      {calendar && (
        <CalendarSheet
          initialMode={calendar}
          initial={range}
          onDismiss={() => setCalendar(null)}
          onPick={(s, e) => { setRange([s, e]); setFrame('CUSTOM'); setCalendar(null); }}
        />
      )}
      {route && (
        <DimeSheet onDismiss={() => setRoute(null)}>
          <div style={{ padding: '20px 0 12px' }}>
            <SheetHeader title={heading} back={route.kind === 'category'} onClose={() => setRoute(route.kind === 'category' ? { kind: 'categories' } : null)} style={{ padding: '0 20px' }} />
            <div style={{ marginTop: 12, maxHeight: 'min(560px, 65dvh)', overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 10px' }}>
              {sum != null && <Amount value={sum} size={34} style={{ padding: '8px 6px' }} />}
              {route.kind === 'categories' && breakdown.map((b) => <CategoryRow key={b.category.id} item={b} onClick={() => setRoute({ kind: 'category', id: b.category.id })} />)}
              {items.map((t) => <TxRow key={t.id} tx={t} onEdit={onEdit} />)}
              {route.kind === 'recurring' && recurring.map(({ tx, next, newest }) => <TxRow key={tx.id} tx={tx} subtitle={`${dueText(next, today)} · ${REPEAT_SHORT[tx.repeatCycle]}`} onEdit={() => onEdit(newest)} />)}
            </div>
          </div>
        </DimeSheet>
      )}
    </div>
  );
};

const CalendarSheet: React.FC<{ initialMode: 'DAY' | 'RANGE'; initial: [number, number] | null; onDismiss: () => void; onPick: (s: number, e: number) => void }> = ({ initialMode, initial, onDismiss, onPick }) => {
  const { today, settings } = useBarya();
  const [mode, setMode] = useState(initialMode);
  const [start, setStart] = useState(initial?.[0] ?? today);
  const [end, setEnd] = useState<number | null>(initial?.[1] ?? today);
  return (
    <DimeSheet onDismiss={onDismiss}>
      <div style={{ padding: '20px 16px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SheetHeader title="Choose dates" onClose={onDismiss} />
        <div style={{ textAlign: 'center' }}>
          <GlassSegmentedPicker value={mode} options={[['DAY', 'Single Day'], ['RANGE', 'Date Range']]} onSelect={(m) => { setMode(m); if (m === 'DAY') setEnd(start); }} />
        </div>
        <DimeCalendar
          start={start}
          end={end}
          maxDate={today}
          startWeekOnMonday={settings.startWeekOnMonday}
          rangeMode={mode === 'RANGE'}
          onPick={(s, e) => { setStart(s); setEnd(mode === 'DAY' ? s : e); }}
        />
        <button type="button" className="dime-btn primary" onClick={() => onPick(start, end ?? start)}>Show</button>
      </div>
    </DimeSheet>
  );
};
