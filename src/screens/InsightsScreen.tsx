import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { argbToCss, TimePeriod, Transaction, TransactionType } from '../types';
import {
  calculateCategoryBreakdown,
  filterByPeriod,
  formatCurrency,
  formatPeriodStepperTitle,
  formatShortDate,
  isLoanEntry
} from '../analytics';
import { useBarya } from '../store';

interface Props {
  onEdit: (tx: Transaction) => void;
}

const PERIODS: { value: TimePeriod; label: string }[] = [
  { value: 'WEEK', label: 'Week' },
  { value: 'MONTH', label: 'Month' },
  { value: 'YEAR', label: 'Year' },
  { value: 'ALL', label: 'All' }
];

export const InsightsScreen: React.FC<Props> = ({ onEdit }) => {
  const { transactions, categoriesById, settings, currency, today } = useBarya();
  const [period, setPeriod] = useState<TimePeriod>('MONTH');
  const [offset, setOffset] = useState(0);
  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [selectedCatId, setSelectedCatId] = useState<number | null>(null);

  const periodTxs = useMemo(
    () =>
      filterByPeriod(transactions, period, today, settings.startWeekOnMonday, offset).filter(
        (t) => t.dateEpochDay <= today && !isLoanEntry(t, categoriesById)
      ),
    [transactions, period, today, settings.startWeekOnMonday, offset, categoriesById]
  );

  const breakdown = useMemo(
    () => calculateCategoryBreakdown(periodTxs, categoriesById, txType),
    [periodTxs, categoriesById, txType]
  );

  const totalSpent = useMemo(
    () => periodTxs.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0),
    [periodTxs]
  );
  const totalIncome = useMemo(
    () => periodTxs.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0),
    [periodTxs]
  );
  const activeTotal = txType === 'EXPENSE' ? totalSpent : totalIncome;

  // Daily bar buckets (last up to 14 active days in period)
  const bars = useMemo(() => {
    const map = new Map<number, number>();
    for (const tx of periodTxs) {
      if (tx.type !== txType) continue;
      map.set(tx.dateEpochDay, (map.get(tx.dateEpochDay) ?? 0) + tx.amount);
    }
    const entries = Array.from(map.entries()).sort((a, b) => a[0] - b[0]).slice(-14);
    const maxVal = Math.max(1, ...entries.map((e) => e[1]));
    return entries.map(([day, val]) => ({ day, val, pct: (val / maxVal) * 100 }));
  }, [periodTxs, txType]);

  const drilldownTxs = useMemo(() => {
    if (selectedCatId == null) return [];
    return periodTxs
      .filter((t) => t.type === txType && t.categoryId === selectedCatId)
      .sort((a, b) => b.dateEpochDay - a.dateEpochDay || b.createdAtMillis - a.createdAtMillis);
  }, [periodTxs, txType, selectedCatId]);

  const title = formatPeriodStepperTitle(period, today, settings.startWeekOnMonday, offset);

  // SVG Donut math
  const r = 64;
  const circ = 2 * Math.PI * r;
  let cumulative = 0;

  return (
    <div className="page">
      <h1 style={{ margin: '0 0 14px', fontSize: 26, letterSpacing: -0.5 }}>Insights</h1>

      {/* Period Picker */}
      <div className="seg-control" style={{ marginBottom: 12 }}>
        {PERIODS.map((p) => (
          <button
            key={p.value}
            className={`seg-btn ${period === p.value ? 'active' : ''}`}
            onClick={() => { setPeriod(p.value); setOffset(0); }}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Period Stepper */}
      <div className="between" style={{ marginBottom: 14 }}>
        <button
          className="pill"
          disabled={period === 'ALL'}
          style={{ opacity: period === 'ALL' ? 0.35 : 1 }}
          onClick={() => setOffset((o) => o - 1)}
          aria-label="Previous period"
        >
          <ChevronLeft size={16} />
        </button>
        <div style={{ fontWeight: 700, fontSize: 16 }}>{title}</div>
        <button
          className="pill"
          disabled={period === 'ALL' || offset >= 0}
          style={{ opacity: period === 'ALL' || offset >= 0 ? 0.35 : 1 }}
          onClick={() => setOffset((o) => Math.min(0, o + 1))}
          aria-label="Next period"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Summary Cards */}
      {settings.incomeTracking && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
          <button
            className="card"
            onClick={() => setTxType('EXPENSE')}
            style={{
              textAlign: 'left',
              borderColor: txType === 'EXPENSE' ? 'var(--accent)' : 'var(--outline)'
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>Spent</div>
            <div className="tnum" style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
              {formatCurrency(totalSpent, currency)}
            </div>
          </button>
          <button
            className="card"
            onClick={() => setTxType('INCOME')}
            style={{
              textAlign: 'left',
              borderColor: txType === 'INCOME' ? 'var(--income)' : 'var(--outline)'
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>Earned</div>
            <div className="tnum" style={{ fontSize: 20, fontWeight: 700, marginTop: 4, color: 'var(--income)' }}>
              {formatCurrency(totalIncome, currency)}
            </div>
          </button>
        </div>
      )}

      {/* Donut Chart Card */}
      <div className="card" style={{ marginBottom: 14, textAlign: 'center' }}>
        {breakdown.length === 0 ? (
          <div style={{ padding: '24px 0', color: 'var(--text-sub)', fontSize: 14 }}>
            No {txType === 'EXPENSE' ? 'expenses' : 'income'} recorded for this period.
          </div>
        ) : (
          <>
            <div style={{ position: 'relative', width: 170, height: 170, margin: '6px auto 12px' }}>
              <svg width="170" height="170" viewBox="0 0 170 170" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="85" cy="85" r={r} fill="none" stroke="var(--bg-secondary)" strokeWidth="20" />
                {breakdown.map((item) => {
                  const len = (item.percentage / 100) * circ;
                  const dashOffset = -cumulative;
                  cumulative += len;
                  return (
                    <circle
                      key={item.category.id}
                      cx="85"
                      cy="85"
                      r={r}
                      fill="none"
                      stroke={argbToCss(item.category.colorHex)}
                      strokeWidth="20"
                      strokeDasharray={`${Math.max(2, len - 2)} ${circ}`}
                      strokeDashoffset={dashOffset}
                      style={{ transition: settings.animatedCharts ? 'all 0.35s ease' : 'none', cursor: 'pointer' }}
                      onClick={() => setSelectedCatId(item.category.id)}
                    />
                  );
                })}
              </svg>
              <div
                style={{
                  position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', pointerEvents: 'none'
                }}
              >
                <div style={{ fontSize: 11, color: 'var(--text-sub)', fontWeight: 600 }}>
                  {txType === 'EXPENSE' ? 'Total Spent' : 'Total Earned'}
                </div>
                <div className="tnum" style={{ fontSize: 19, fontWeight: 700 }}>
                  {formatCurrency(activeTotal, currency)}
                </div>
              </div>
            </div>

            {/* Trend Bar Chart */}
            {bars.length > 1 && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--outline)' }}>
                <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600, textAlign: 'left', marginBottom: 8 }}>
                  Daily Trend
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: 64 }}>
                  {bars.map((b) => (
                    <div key={b.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 18,
                          height: `${Math.max(10, b.pct)}%`,
                          borderRadius: 6,
                          background: txType === 'INCOME' ? 'var(--income)' : 'var(--accent)',
                          opacity: 0.85,
                          transition: settings.animatedCharts ? 'height 0.3s ease' : 'none'
                        }}
                        title={`${formatShortDate(b.day)}: ${formatCurrency(b.val, currency)}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Category Breakdown List */}
      {breakdown.length > 0 && (
        <div className="card" style={{ padding: '6px 14px' }}>
          {breakdown.map((item, idx) => (
            <button
              key={item.category.id}
              onClick={() => setSelectedCatId(item.category.id)}
              style={{
                width: '100%',
                padding: '12px 0',
                textAlign: 'left',
                borderTop: idx > 0 ? '1px solid var(--outline)' : 'none'
              }}
            >
              <div className="between" style={{ marginBottom: 6 }}>
                <div className="row" style={{ gap: 10 }}>
                  <div className="cat-badge" style={{ width: 34, height: 34, fontSize: 16, background: argbToCss(item.category.colorHex, 0.18) }}>
                    {item.category.emoji}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{item.category.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                      {item.transactionCount} {item.transactionCount === 1 ? 'entry' : 'entries'} · {item.percentage.toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="tnum" style={{ fontWeight: 700, fontSize: 15 }}>
                  {formatCurrency(item.totalAmount, currency)}
                </div>
              </div>
              <div className="progress-track" style={{ height: 5 }}>
                <div
                  className="progress-fill"
                  style={{ width: `${Math.min(100, item.percentage)}%`, background: argbToCss(item.category.colorHex) }}
                />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Category Drilldown Sheet */}
      {selectedCatId != null && (
        <div className="sheet-backdrop" onClick={() => setSelectedCatId(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <div className="row" style={{ gap: 8, fontWeight: 700, fontSize: 18 }}>
                <span>{categoriesById.get(selectedCatId)?.emoji ?? '📌'}</span>
                <span>{categoriesById.get(selectedCatId)?.name ?? 'Category'}</span>
              </div>
              <button className="pill" onClick={() => setSelectedCatId(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {drilldownTxs.map((tx) => (
                <button
                  key={tx.id}
                  className="card between"
                  style={{ padding: '12px 14px', textAlign: 'left' }}
                  onClick={() => { setSelectedCatId(null); onEdit(tx); }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{tx.note || categoriesById.get(tx.categoryId)?.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{formatShortDate(tx.dateEpochDay)}</div>
                  </div>
                  <div className="tnum" style={{ fontWeight: 700 }}>{formatCurrency(tx.amount, currency)}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
