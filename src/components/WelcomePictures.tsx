import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { epochDayToYmd, formatCurrency, roundToCents, splitCurrency, triggerHaptic, ymdToEpochDay } from '../analytics';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { argbToCss, Category } from '../types';
import { ChangeLabel, InsightsCard } from './Cards';
import { ChartBucket, SpendingChart } from './Charts';
import { CategoryIcon, DayHeader, DimeBudgetMeter, DimeDualAmountText, TransactionRow } from './DimePrimitives';

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** An amount in the app's two tones that rolls over to its new value. */
const RollingAmount: React.FC<{ amount: number; size: number; weight?: number; start?: boolean }> = ({ amount, size, weight, start }) => {
  const { currency } = useBarya();
  const shown = useRef(amount);
  const [was, setWas] = useState<number | null>(null);
  const [rolled, setRolled] = useState(false);
  useLayoutEffect(() => {
    if (shown.current === amount) return;
    setWas(shown.current);
    setRolled(true);
    shown.current = amount;
    const t = window.setTimeout(() => setWas(null), 160);
    return () => window.clearTimeout(t);
  }, [amount]);
  const text = (v: number) => <DimeDualAmountText {...splitCurrency(v, currency)} fontSize={size} fontWeight={weight} />;
  return (
    <span className={`roll${start ? ' start' : ''}${rolled ? '' : ' still'}`}>
      {was != null && <span className="was">{text(was)}</span>}
      <span key={amount} className="now">{text(amount)}</span>
    </span>
  );
};

const COFFEE = 0xFFFDBC3B;
const FOOD = 0xFFFE724E;
const sample = (id: number, note: string, name: string, emoji: string, colorHex: number, amount: number) => ({
  note, amount, category: { id, name, emoji, colorHex, type: 'EXPENSE', isDefault: true } as Category
});
const SAMPLES = [
  sample(1, 'Iced latte', 'Coffee', '☕', COFFEE, 165),
  sample(2, 'Lunch with friends', 'Food', '🍔', FOOD, 320),
  sample(3, 'Ride home', 'Transport', '🚌', 0xFF279AF4, 48)
];

/** The Log screen: what was spent today over its entries, which come in quickly, one after another. */
export const LoggingPicture: React.FC<{ here: boolean }> = ({ here }) => {
  const { currency } = useBarya();
  const [count, setCount] = useState(() => (reducedMotion() ? SAMPLES.length : 0));
  useEffect(() => {
    if (!here || count >= SAMPLES.length) return;
    const t = window.setTimeout(() => setCount((n) => n + 1), count === 0 ? 120 : 350);
    return () => window.clearTimeout(t);
  }, [here, count]);
  const spent = SAMPLES.slice(0, count).reduce((s, e) => s + e.amount, 0);
  return (
    <div aria-hidden style={{ width: '100%', pointerEvents: 'none', textAlign: 'center' }}>
      <div style={{ fontSize: 20, fontWeight: 500, color: 'var(--subtitle-text)' }}>Spent today</div>
      <RollingAmount amount={spent} size={65} />
      <DayHeader title="TODAY" total={formatCurrency(-spent, currency)} style={{ padding: '0 10px' }} />
      {/* Room for all three is kept, so nothing jumps. */}
      <div style={{ height: 180, textAlign: 'left' }}>
        {SAMPLES.map((e, i) => (
          <div key={e.note} className={`welcome-entry${i < count ? ' in' : ''}`}>
            <div>
              <TransactionRow title={e.note} subtitle={e.category.name} amount={formatCurrency(-e.amount, currency)} amountColor="var(--primary-text)" icon={<CategoryIcon category={e.category} />} onClick={() => undefined} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/** This week and the one before, Monday to Sunday. */
const WEEKS = [
  [165, 320, 95, 540, 210, 680, 440],
  [240, 410, 380, 150, 620, 745, 255]
];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const sum = (list: number[]) => list.reduce((s, v) => s + v, 0);

/** The Insights card with its own chart. The arrows step between two weeks; a tap on a bar shows that day. */
export const InsightsPicture: React.FC<{ here: boolean }> = ({ here }) => {
  const { currency, settings, today } = useBarya();
  const [back, setBack] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // The bars wait at nothing until the page is here, then grow.
  const [grown, setGrown] = useState(reducedMotion);
  useEffect(() => { if (here) setGrown(true); }, [here]);
  const money = (v: number) => formatCurrency(v, currency);
  const tap = () => triggerHaptic(settings.hapticsEnabled, 8);
  const week = WEEKS[back];
  const { year, month, day: date } = epochDayToYmd(today);
  const monday = today - ((new Date(year, month - 1, date).getDay() + 6) % 7);
  const bars: ChartBucket[] = week.map((value, i) => {
    const at = monday - back * 7 + i;
    return { start: at, end: at, label: DAYS[i].slice(0, 3), value: grown ? value : 0, isCurrent: selected === i, isFuture: false };
  });
  const step = () => { tap(); setSelected(null); setBack((b) => 1 - b); };
  const chevron = (icon: 'ic_sf_chevron_left' | 'ic_sf_chevron_right', label: string) => (
    <button type="button" aria-label={label} className="insights-chevron pressable" onClick={step}><DimeIcon name={icon} size={14} /></button>
  );
  return (
    <div style={{ width: '100%', textAlign: 'center' }}>
      <InsightsCard style={{ textAlign: 'left' }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="ellipsis" style={{ flex: 1, fontSize: 17, fontWeight: 600 }}>{selected != null ? DAYS[selected] : back === 0 ? 'This Week' : 'Last Week'}</span>
          {chevron('ic_sf_chevron_left', 'Previous')}
          {chevron('ic_sf_chevron_right', 'Next')}
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
          <RollingAmount amount={selected != null ? week[selected] : sum(week)} size={44} weight={600} start />
          <span style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)', paddingBottom: 7, flexShrink: 0 }}>spent</span>
        </div>
        {selected == null && back === 0 ? (
          <ChangeLabel percent={Math.trunc((sum(WEEKS[0]) / sum(WEEKS[1]) - 1) * 100)} previous="last week" />
        ) : (
          <div className="card-sub" style={{ marginTop: 2 }}>
            {selected != null ? `of ${money(sum(week))} ${back === 0 ? 'this week' : 'last week'}` : `${money(sum(week) / 7)} a day`}
          </div>
        )}
        <SpendingChart bars={bars} average={grown ? sum(week) / 7 : 0} emptyText="" money={money} onSelect={(b) => { tap(); const i = b.start - bars[0].start; setSelected((s) => (s === i ? null : i)); }} />
      </InsightsCard>
      <div style={{ marginTop: 14, fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>Tap a day to look closer</div>
    </div>
  );
};

const OVERALL_LIMIT = 5000;
const FOOD_LIMIT = 2000;
const COFFEE_LIMIT = 800;
const FOOD_SPENT = 960;
const COFFEE_SPENT = 330;
const OTHER_SPENT = 950;
const DAYS_LEFT = 12;

/** The Budgets page: the overall budget over two of its categories. The bars fill up as the page arrives. */
export const BudgetPicture: React.FC<{ here: boolean }> = ({ here }) => {
  const { currency } = useBarya();
  const [started, setStarted] = useState(reducedMotion);
  useEffect(() => { if (here) setStarted(true); }, [here]);
  const money = (v: number) => formatCurrency(v, currency);
  const amount = (v: number, size: number) => <DimeDualAmountText {...splitCurrency(v, currency)} fontSize={size} fontWeight={600} />;
  const meter = (spent: number, limit: number, color: string) => (
    <DimeBudgetMeter progressRatio={started ? spent / limit : 0} fillColor={color} elapsedRatio={0.6} springy />
  );
  const spent = FOOD_SPENT + COFFEE_SPENT + OTHER_SPENT;
  const left = OVERALL_LIMIT - spent;
  const category = (emoji: string, name: string, color: number, used: number, limit: number) => (
    <InsightsCard padding={14} style={{ flex: '1 1 0', minWidth: 0 }}>
      <div className="row" style={{ gap: 6, fontSize: 17, fontWeight: 600 }}><span style={{ fontWeight: 500 }}>{emoji}</span>{name}</div>
      <div style={{ marginTop: 12 }}>{amount(limit - used, 28)}</div>
      <div className="card-sub ellipsis" style={{ margin: '2px 0 12px' }}>left of {money(limit)}</div>
      {meter(used, limit, argbToCss(color))}
    </InsightsCard>
  );
  return (
    <div aria-hidden style={{ width: '100%', pointerEvents: 'none' }}>
      <InsightsCard>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: 17, fontWeight: 600 }}>Overall</span>
          <span className="card-sub">{DAYS_LEFT} days left</span>
        </div>
        <div style={{ margin: '6px 0 12px', display: 'flex', alignItems: 'flex-end', gap: 6 }}>
          {amount(left, 34)}
          <span style={{ paddingBottom: 4, fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>left</span>
        </div>
        {meter(spent, OVERALL_LIMIT, 'var(--dark-bg)')}
        <div className="card-sub" style={{ marginTop: 12 }}>{money(spent)} spent of {money(OVERALL_LIMIT)}</div>
        <div className="card-sub" style={{ marginTop: 2 }}>{money(roundToCents(left / DAYS_LEFT))} a day for {DAYS_LEFT} days</div>
      </InsightsCard>
      <div style={{ marginTop: 12, display: 'flex', gap: 12 }}>
        {category('🍔', 'Food', FOOD, FOOD_SPENT, FOOD_LIMIT)}
        {category('☕', 'Coffee', COFFEE, COFFEE_SPENT, COFFEE_LIMIT)}
      </div>
    </div>
  );
};
