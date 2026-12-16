import React, { useMemo, useState } from 'react';
import { BarChart3, Calendar, Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { argbToCss, RepeatCycle, Transaction } from '../types';
import {
  calculateCategoryBreakdown,
  daysInMonth,
  epochDayToYmd,
  filterByPeriod,
  formatCurrency,
  formatPeriodStepperTitle,
  formatShortDate,
  isLoanEntry,
  nextRecurringDate,
  periodRange,
  splitCurrency,
  ymdToEpochDay
} from '../analytics';
import { useBarya } from '../store';

interface Props {
  onEdit: (tx: Transaction) => void;
}

type Frame = 'WEEK' | 'MONTH' | 'YEAR';
type SheetRoute =
  | { kind: 'ALL_CATEGORIES' }
  | { kind: 'CATEGORY'; categoryId: number }
  | { kind: 'LARGEST' }
  | { kind: 'RECURRING' }
  | { kind: 'BAR'; start: number; end: number; title: string };

const DAYS_NARROW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS_NARROW = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthlyCost(tx: Transaction): number {
  const c: RepeatCycle = tx.repeatCycle;
  if (c === 'DAILY') return (tx.amount * 365) / 12;
  if (c === 'WEEKLY') return (tx.amount * 52) / 12;
  if (c === 'MONTHLY') return tx.amount;
  if (c === 'YEARLY') return tx.amount / 12;
  return 0;
}

export const InsightsScreen: React.FC<Props> = ({ onEdit }) => {
  const { transactions, categoriesById, settings, currency, today } = useBarya();
  const [frame, setFrame] = useState<Frame>('WEEK');
  const [offset, setOffset] = useState(0);
  const [showFrameMenu, setShowFrameMenu] = useState(false);
  const [route, setRoute] = useState<SheetRoute | null>(null);

  const monday = settings.startWeekOnMonday;

  const past = useMemo(
    () => transactions.filter((t) => t.dateEpochDay <= today && !isLoanEntry(t, categoriesById)),
    [transactions, today, categoriesById]
  );

  const [start, end] = useMemo(
    () => periodRange(frame, today, monday, offset) ?? [today, today],
    [frame, today, monday, offset]
  );
  const [prevStart, prevEnd] = useMemo(
    () => periodRange(frame, today, monday, offset - 1) ?? [today, today],
    [frame, today, monday, offset]
  );

  const isCurrent = today >= start && today <= end;

  const current = useMemo(
    () => past.filter((t) => t.dateEpochDay >= start && t.dateEpochDay <= end),
    [past, start, end]
  );
  const previous = useMemo(
    () => past.filter((t) => t.dateEpochDay >= prevStart && t.dateEpochDay <= prevEnd),
    [past, prevStart, prevEnd]
  );

  const expenses = useMemo(() => current.filter((t) => t.type === 'EXPENSE'), [current]);
  const spent = useMemo(() => expenses.reduce((s, t) => s + t.amount, 0), [expenses]);
  const income = useMemo(() => current.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0), [current]);
  const prevSpent = useMemo(() => previous.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0), [previous]);

  // Bars: 7 days for Week, days of month for Month, 12 months for Year
  const bars = useMemo(() => {
    const byDay = new Map<number, number>();
    for (const tx of expenses) byDay.set(tx.dateEpochDay, (byDay.get(tx.dateEpochDay) ?? 0) + tx.amount);

    const out: { start: number; end: number; label: string; value: number; isCurrent: boolean }[] = [];
    if (frame === 'YEAR') {
      const y = epochDayToYmd(start).year;
      for (let m = 1; m <= 12; m++) {
        const s = ymdToEpochDay(y, m, 1);
        const e = ymdToEpochDay(y, m, daysInMonth(y, m));
        let sum = 0;
        for (let d = s; d <= e; d++) sum += byDay.get(d) ?? 0;
        out.push({ start: s, end: e, label: MONTHS_NARROW[m - 1], value: sum, isCurrent: today >= s && today <= e });
      }
    } else {
      let idx = 0;
      for (let d = start; d <= end; d++, idx++) {
        const ymd = epochDayToYmd(d);
        const label = frame === 'WEEK' ? DAYS_NARROW[ymd.dow] : idx % 7 === 0 ? String(ymd.day) : '';
        out.push({ start: d, end: d, label, value: byDay.get(d) ?? 0, isCurrent: d === today });
      }
    }
    return out;
  }, [expenses, frame, start, end, today]);

  const maxBar = Math.max(1, ...bars.map((b) => b.value));
  const elapsedUnits = Math.max(1, frame === 'YEAR' ? epochDayToYmd(Math.min(end, today)).month : Math.min(end, today) - start + 1);
  const average = spent / elapsedUnits;

  const breakdown = useMemo(() => calculateCategoryBreakdown(current, categoriesById, 'EXPENSE'), [current, categoriesById]);
  const largest = useMemo(() => [...expenses].sort((a, b) => b.amount - a.amount), [expenses]);
  const recurring = useMemo(() => {
    return transactions
      .filter((t) => t.repeatCycle !== 'NONE' && t.templateId == null && t.type === 'EXPENSE')
      .map((tx) => ({ tx, next: nextRecurringDate(tx, today) ?? tx.dateEpochDay }))
      .sort((a, b) => a.next - b.next || b.tx.amount - a.tx.amount);
  }, [transactions, today]);

  const spentChangePct = useMemo(() => {
    if (prevSpent <= 0.005 || spent <= 0.005) return null;
    const pct = Math.round(((spent - prevSpent) / prevSpent) * 100);
    return pct === 0 ? null : pct;
  }, [spent, prevSpent]);

  const title = formatPeriodStepperTitle(frame, today, monday, offset);
  const spentParts = splitCurrency(spent, currency);
  const incomeParts = splitCurrency(income, currency);
  const net = income - spent;
  const netParts = splitCurrency(Math.abs(net), currency);
  const perMonthRecurring = recurring.reduce((s, r) => s + monthlyCost(r.tx), 0);
  const recParts = splitCurrency(perMonthRecurring, currency);

  const sheetTransactions = useMemo(() => {
    if (!route) return [];
    if (route.kind === 'CATEGORY') return expenses.filter((t) => t.categoryId === route.categoryId).sort((a, b) => b.dateEpochDay - a.dateEpochDay);
    if (route.kind === 'LARGEST') return largest;
    if (route.kind === 'BAR') return expenses.filter((t) => t.dateEpochDay >= route.start && t.dateEpochDay <= route.end).sort((a, b) => b.amount - a.amount);
    return [];
  }, [route, expenses, largest]);

  return (
    <div style={{ minHeight: '100dvh', paddingBottom: 168 }}>
      {/* Exact Dime Header Fade */}
      <div className="header-fade">
        <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: -0.5 }}>Insights</div>
      </div>

      {past.length === 0 ? (
        <div style={{ minHeight: '64dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-sub)' }}>
          <BarChart3 size={44} strokeWidth={1.6} />
          <div style={{ fontSize: 19, fontWeight: 600 }}>No insights yet</div>
        </div>
      ) : (
        <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* 1. Dime Spent + Bar Chart Card */}
          <div className="dime-card">
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)' }}>Spent</div>
            <div className="dual-amount" style={{ fontSize: 34, fontWeight: 600, marginTop: 4 }}>
              <span className="dual-prefix">{spentParts.prefix}</span>
              <span>{spentParts.digits}</span>
            </div>
            {spentChangePct != null && (
              <div style={{ fontSize: 14, fontWeight: 500, marginTop: 2, color: spentChangePct > 0 ? 'var(--danger)' : 'var(--income)' }}>
                {spentChangePct > 0 ? `↑ ${spentChangePct}%` : `↓ ${Math.abs(spentChangePct)}%`} vs last {frame.toLowerCase()}
              </div>
            )}

            {/* Vertical Bar Chart with dashed average line */}
            <div style={{ marginTop: 18, position: 'relative' }}>
              {spent <= 0.005 ? (
                <div style={{ height: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-sub)', fontSize: 14 }}>
                  {isCurrent ? 'Nothing spent yet' : 'No spending in this period'}
                </div>
              ) : (
                <>
                  <div
                    style={{
                      position: 'relative',
                      height: 116,
                      display: 'flex',
                      alignItems: 'flex-end',
                      gap: frame === 'MONTH' ? 2 : 6
                    }}
                  >
                    {/* Dashed average line */}
                    {average > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: `${Math.min(96, (average / maxBar) * 100)}%`,
                          borderTop: '1.5px dashed var(--text-sub)',
                          opacity: 0.45,
                          pointerEvents: 'none'
                        }}
                      />
                    )}

                    {bars.map((b) => {
                      const hPct = b.value > 0 ? Math.max(6, (b.value / maxBar) * 100) : 3;
                      return (
                        <button
                          key={b.start}
                          onClick={() => {
                            if (b.value > 0) {
                              const heading =
                                b.start === b.end
                                  ? formatShortDate(b.start)
                                  : MONTHS_SHORT[epochDayToYmd(b.start).month - 1];
                              setRoute({ kind: 'BAR', start: b.start, end: b.end, title: heading });
                            }
                          }}
                          style={{
                            flex: 1,
                            height: '100%',
                            display: 'flex',
                            alignItems: 'flex-end',
                            justifyContent: 'center'
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              maxWidth: frame === 'WEEK' ? 26 : 16,
                              height: `${hPct}%`,
                              borderRadius: 6,
                              background: b.value > 0 ? (b.isCurrent ? 'var(--dark-bg)' : 'var(--text-sub)') : 'var(--bg-secondary)',
                              opacity: b.value > 0 ? (b.isCurrent ? 1 : 0.55) : 0.7,
                              transition: settings.animatedCharts ? 'height 0.3s ease' : 'none'
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Labels */}
                  <div style={{ display: 'flex', gap: frame === 'MONTH' ? 2 : 6, marginTop: 6 }}>
                    {bars.map((b) => (
                      <div key={`l-${b.start}`} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: 600, color: b.isCurrent ? 'var(--text)' : 'var(--text-sub)' }}>
                        {b.label}
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>
                    Avg {formatCurrency(average, currency)}/{frame === 'YEAR' ? 'month' : 'day'}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 2. Dime Cash Flow Card */}
          {settings.incomeTracking && income > 0 && (
            <div className="dime-card">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 4 }}>Income</div>
                  <div className="dual-amount" style={{ fontSize: 24, fontWeight: 600, color: 'var(--income)' }}>
                    <span className="dual-prefix">{incomeParts.prefix}</span>
                    <span>{incomeParts.digits}</span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 4 }}>Net</div>
                  <div className="dual-amount" style={{ fontSize: 24, fontWeight: 600, color: net >= 0 ? 'var(--income)' : 'var(--danger)' }}>
                    <span className="dual-prefix">{net < 0 ? '−' : '+'}{netParts.prefix}</span>
                    <span>{netParts.digits}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. Dime Top Categories Card with ShareBar */}
          {breakdown.length > 0 && (
            <div className="dime-card" style={{ padding: '16px 10px 10px' }}>
              <button style={{ width: '100%', textAlign: 'left', padding: '0 6px 12px' }} onClick={() => setRoute({ kind: 'ALL_CATEGORIES' })}>
                <div className="between" style={{ marginBottom: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)' }}>Top Categories</span>
                  <ChevronRight size={16} color="var(--text-sub)" />
                </div>
                {/* Exact Dime Horizontal ShareBar */}
                <div style={{ display: 'flex', gap: 3, height: 12, borderRadius: 99, overflow: 'hidden' }}>
                  {breakdown.map((item) => (
                    <div
                      key={item.category.id}
                      style={{
                        width: `${Math.max(2, item.percentage)}%`,
                        background: argbToCss(item.category.colorHex),
                        borderRadius: 4
                      }}
                    />
                  ))}
                </div>
              </button>

              {breakdown.slice(0, 3).map((item) => (
                <button
                  key={item.category.id}
                  className="tx-row"
                  onClick={() => setRoute({ kind: 'CATEGORY', categoryId: item.category.id })}
                >
                  <div className="cat-icon" style={{ background: argbToCss(item.category.colorHex, 0.2) }}>
                    {item.category.emoji}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 17, fontWeight: 500 }}>{item.category.name}</div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-sub)' }}>
                      {item.percentage.toFixed(0)}% · {item.transactionCount} {item.transactionCount === 1 ? 'log' : 'logs'}
                    </div>
                  </div>
                  <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>
                    {formatCurrency(item.totalAmount, currency)}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* 4. Dime Largest Expenses Card */}
          {largest.length > 0 && (
            <div className="dime-card" style={{ padding: '16px 10px 10px' }}>
              <button className="between" style={{ width: '100%', padding: '0 6px 10px' }} onClick={() => setRoute({ kind: 'LARGEST' })}>
                <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)' }}>Largest Expenses</span>
                <ChevronRight size={16} color="var(--text-sub)" />
              </button>
              {largest.slice(0, 3).map((tx) => {
                const cat = categoriesById.get(tx.categoryId);
                return (
                  <button key={tx.id} className="tx-row" onClick={() => onEdit(tx)}>
                    <div className="cat-icon" style={{ background: argbToCss(cat?.colorHex ?? 0xFF279AF4, 0.2) }}>
                      {cat?.emoji ?? '📌'}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 17, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {tx.note || cat?.name}
                      </div>
                      <div style={{ fontSize: 14, color: 'var(--text-sub)' }}>{formatShortDate(tx.dateEpochDay)}</div>
                    </div>
                    <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>
                      {formatCurrency(tx.amount, currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* 5. Dime Recurring Card */}
          {isCurrent && recurring.length > 0 && (
            <div className="dime-card" style={{ padding: '16px 10px 10px' }}>
              <button style={{ width: '100%', textAlign: 'left', padding: '0 6px 10px' }} onClick={() => setRoute({ kind: 'RECURRING' })}>
                <div className="between" style={{ marginBottom: 4 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)' }}>Recurring</span>
                  <span className="tnum" style={{ fontSize: 14, color: 'var(--text-sub)' }}>{formatCurrency(perMonthRecurring * 12, currency)}/year</span>
                </div>
                <div className="row" style={{ alignItems: 'baseline', gap: 3 }}>
                  <div className="dual-amount" style={{ fontSize: 22, fontWeight: 600 }}>
                    <span className="dual-prefix">{recParts.prefix}</span>
                    <span>{recParts.digits}</span>
                  </div>
                  <span style={{ fontSize: 16, color: 'var(--text-sub)' }}>/month</span>
                </div>
              </button>
              {recurring.slice(0, 3).map(({ tx, next }) => {
                const cat = categoriesById.get(tx.categoryId);
                return (
                  <button key={tx.id} className="tx-row" onClick={() => onEdit(tx)}>
                    <div className="cat-icon" style={{ background: argbToCss(cat?.colorHex ?? 0xFF279AF4, 0.2) }}>
                      {cat?.emoji ?? '📌'}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 17, fontWeight: 500 }}>{tx.note || cat?.name}</div>
                      <div style={{ fontSize: 14, color: 'var(--text-sub)' }}>Next {formatShortDate(next)}</div>
                    </div>
                    <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>
                      {formatCurrency(tx.amount, currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Exact Dime Floating Date Bar above the Tab Bar */}
      {past.length > 0 && (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))',
            zIndex: 35,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none'
          }}
        >
          <div className="row" style={{ gap: 8, pointerEvents: 'auto' }}>
            <div style={{ position: 'relative' }}>
              <button className="glass-circle" onClick={() => setShowFrameMenu((v) => !v)} aria-label="Time frame">
                <Calendar size={19} />
              </button>
              {showFrameMenu && (
                <>
                  <div className="popover-backdrop" onClick={() => setShowFrameMenu(false)} />
                  <div className="popover-menu" style={{ left: 0, bottom: 52 }}>
                    {(['WEEK', 'MONTH', 'YEAR'] as Frame[]).map((f) => (
                      <button
                        key={f}
                        className="popover-row"
                        onClick={() => { setFrame(f); setOffset(0); setShowFrameMenu(false); }}
                      >
                        <span>{f[0] + f.slice(1).toLowerCase()}</span>
                        {frame === f && <Check size={16} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="glass-capsule" style={{ height: 44, padding: '0 6px', gap: 6 }}>
              <button style={{ width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setOffset((o) => o - 1)} aria-label="Previous">
                <ChevronLeft size={18} />
              </button>
              <span className="tnum" style={{ minWidth: 138, textAlign: 'center', fontSize: 16, fontWeight: 600 }}>
                {title}
              </span>
              <button
                style={{ width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: offset >= 0 ? 0.3 : 1 }}
                disabled={offset >= 0}
                onClick={() => setOffset((o) => Math.min(0, o + 1))}
                aria-label="Next"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drill-Down Sheet */}
      {route && (
        <div className="sheet-backdrop" onClick={() => setRoute(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontSize: 20, fontWeight: 700 }}>
                {route.kind === 'ALL_CATEGORIES'
                  ? 'Categories'
                  : route.kind === 'CATEGORY'
                    ? categoriesById.get(route.categoryId)?.name ?? 'Category'
                    : route.kind === 'LARGEST'
                      ? 'Largest Expenses'
                      : route.kind === 'RECURRING'
                        ? 'Recurring'
                        : route.title}
              </span>
              <button className="glass-circle" style={{ width: 36, height: 36 }} onClick={() => setRoute(null)}>
                <X size={16} />
              </button>
            </div>

            {route.kind === 'ALL_CATEGORIES' && (
              <div>
                {breakdown.map((item) => (
                  <button
                    key={item.category.id}
                    className="tx-row"
                    onClick={() => setRoute({ kind: 'CATEGORY', categoryId: item.category.id })}
                  >
                    <div className="cat-icon" style={{ background: argbToCss(item.category.colorHex, 0.2) }}>{item.category.emoji}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 17, fontWeight: 500 }}>{item.category.name}</div>
                      <div style={{ fontSize: 14, color: 'var(--text-sub)' }}>{item.percentage.toFixed(1)}%</div>
                    </div>
                    <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>{formatCurrency(item.totalAmount, currency)}</div>
                  </button>
                ))}
              </div>
            )}

            {route.kind === 'RECURRING' && (
              <div>
                {recurring.map(({ tx, next }) => {
                  const cat = categoriesById.get(tx.categoryId);
                  return (
                    <button key={tx.id} className="tx-row" onClick={() => { setRoute(null); onEdit(tx); }}>
                      <div className="cat-icon" style={{ background: argbToCss(cat?.colorHex ?? 0xFF279AF4, 0.2) }}>{cat?.emoji ?? '📌'}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 17, fontWeight: 500 }}>{tx.note || cat?.name}</div>
                        <div style={{ fontSize: 14, color: 'var(--text-sub)' }}>Next {formatShortDate(next)}</div>
                      </div>
                      <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>{formatCurrency(tx.amount, currency)}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {(route.kind === 'CATEGORY' || route.kind === 'LARGEST' || route.kind === 'BAR') && (
              <div>
                {sheetTransactions.map((tx) => {
                  const cat = categoriesById.get(tx.categoryId);
                  return (
                    <button key={tx.id} className="tx-row" onClick={() => { setRoute(null); onEdit(tx); }}>
                      <div className="cat-icon" style={{ background: argbToCss(cat?.colorHex ?? 0xFF279AF4, 0.2) }}>{cat?.emoji ?? '📌'}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 17, fontWeight: 500 }}>{tx.note || cat?.name}</div>
                        <div style={{ fontSize: 14, color: 'var(--text-sub)' }}>{formatShortDate(tx.dateEpochDay)}</div>
                      </div>
                      <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>{formatCurrency(tx.amount, currency)}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
