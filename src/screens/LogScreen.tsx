import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CalendarClock, ChevronDown, Plus, Repeat, Search, Undo2, X } from 'lucide-react';
import { argbToCss, LogSummaryMode, TimePeriod, Transaction } from '../types';
import {
  buildUpcomingPreviewList,
  calculateSparklinePoints,
  filterByPeriod,
  formatCurrency,
  formatDayHeading,
  formatShortDate,
  isLoanEntry,
  splitCurrency
} from '../analytics';
import { useBarya } from '../store';

interface Props {
  onAdd: () => void;
  onEdit: (tx: Transaction) => void;
}

const PERIODS: { value: TimePeriod; label: string }[] = [
  { value: 'TODAY', label: 'Today' },
  { value: 'WEEK', label: 'Week' },
  { value: 'MONTH', label: 'Month' },
  { value: 'YEAR', label: 'Year' },
  { value: 'ALL', label: 'All' }
];

const SUMMARY_MODES: { value: LogSummaryMode; heading: string }[] = [
  { value: 'TOTAL_SPENT', heading: 'Spent' },
  { value: 'TOTAL_INCOME', heading: 'Earned' },
  { value: 'NET_TOTAL', heading: 'Net total' }
];

export const LogScreen: React.FC<Props> = ({ onAdd, onEdit }) => {
  const {
    transactions,
    categoriesById,
    accounts,
    transfers,
    settings,
    currency,
    selectedPeriod,
    setSelectedPeriod,
    updateSettings,
    deleteTransfer,
    today,
    showToast
  } = useBarya();

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [upcomingExpanded, setUpcomingExpanded] = useState(false);

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const periodTxs = useMemo(() => {
    const base = filterByPeriod(transactions, selectedPeriod, today, settings.startWeekOnMonday, 0)
      .filter((t) => t.dateEpochDay <= today);
    if (!query.trim()) return base;
    const q = query.trim().toLowerCase();
    return base.filter((t) => {
      const cat = categoriesById.get(t.categoryId);
      return t.note.toLowerCase().includes(q) || (cat?.name.toLowerCase().includes(q) ?? false);
    });
  }, [transactions, selectedPeriod, today, settings.startWeekOnMonday, query, categoriesById]);

  const summaryValue = useMemo(() => {
    const nonLoan = periodTxs.filter((t) => !isLoanEntry(t, categoriesById));
    if (settings.logSummaryMode === 'TOTAL_SPENT') {
      return nonLoan.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0);
    }
    if (settings.logSummaryMode === 'TOTAL_INCOME') {
      return nonLoan.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0);
    }
    return nonLoan.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
  }, [periodTxs, categoriesById, settings.logSummaryMode]);

  const sparkPoints = useMemo(() => calculateSparklinePoints(periodTxs, settings.logSummaryMode), [periodTxs, settings.logSummaryMode]);

  const upcoming = useMemo(
    () => (settings.showUpcomingLogs ? buildUpcomingPreviewList(transactions, today).slice(0, 8) : []),
    [transactions, today, settings.showUpcomingLogs]
  );

  // Group transactions + transfers by day
  const groupedDays = useMemo(() => {
    const map = new Map<number, { txs: Transaction[]; dayTransfers: typeof transfers }>();
    for (const tx of periodTxs) {
      const g = map.get(tx.dateEpochDay) ?? { txs: [], dayTransfers: [] };
      g.txs.push(tx);
      map.set(tx.dateEpochDay, g);
    }
    if (!query.trim()) {
      for (const tr of transfers) {
        if (tr.dateEpochDay > today) continue;
        // Include transfers in current period range
        const inPeriod = selectedPeriod === 'ALL' || filterByPeriod([{ ...tr, amount: tr.amount, note: '', categoryId: 0, type: 'EXPENSE', repeatCycle: 'NONE' }], selectedPeriod, today, settings.startWeekOnMonday, 0).length > 0;
        if (!inPeriod) continue;
        const g = map.get(tr.dateEpochDay) ?? { txs: [], dayTransfers: [] };
        g.dayTransfers.push(tr);
        map.set(tr.dateEpochDay, g);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
  }, [periodTxs, transfers, today, selectedPeriod, settings.startWeekOnMonday, query]);

  const cycleSummaryMode = () => {
    const idx = SUMMARY_MODES.findIndex((m) => m.value === settings.logSummaryMode);
    const next = SUMMARY_MODES[(idx + 1) % SUMMARY_MODES.length].value;
    updateSettings((s) => ({ ...s, logSummaryMode: next }));
  };

  const parts = splitCurrency(summaryValue, currency, settings.logSummaryMode === 'NET_TOTAL');
  const activeHeading = SUMMARY_MODES.find((m) => m.value === settings.logSummaryMode)?.heading ?? 'Spent';

  return (
    <div className="page">
      {/* Top Bar */}
      <div className="between" style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: 26, letterSpacing: -0.5 }}>Barya</h1>
        <button className="pill" onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setQuery(''); }} aria-label="Search">
          {searchOpen ? <X size={16} /> : <Search size={16} />}
        </button>
      </div>

      {searchOpen && (
        <input
          className="input"
          placeholder="Search notes or categories..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          style={{ marginBottom: 12 }}
        />
      )}

      {/* Period Picker */}
      <div className="seg-control" style={{ marginBottom: 16 }}>
        {PERIODS.map((p) => (
          <button
            key={p.value}
            className={`seg-btn ${selectedPeriod === p.value ? 'active' : ''}`}
            onClick={() => setSelectedPeriod(p.value)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Hero Summary Card */}
      <div className="card" style={{ marginBottom: 16, padding: '20px 18px' }}>
        <div className="between" style={{ marginBottom: 6 }}>
          <button className="row" style={{ gap: 4, color: 'var(--text-sub)', fontSize: 13, fontWeight: 600 }} onClick={cycleSummaryMode}>
            <span>{activeHeading}</span>
            <ChevronDown size={14} />
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>
            {periodTxs.length} {periodTxs.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div
            className="tnum"
            style={{
              fontSize: 40,
              fontWeight: 600,
              letterSpacing: -1,
              lineHeight: 1.1,
              color:
                settings.logSummaryMode === 'TOTAL_INCOME' || (settings.logSummaryMode === 'NET_TOTAL' && summaryValue > 0)
                  ? 'var(--income)'
                  : 'var(--text)'
            }}
          >
            <span style={{ opacity: 0.5, fontSize: '0.68em', marginRight: 2 }}>{parts.prefix}</span>
            {parts.digits}
          </div>

          {sparkPoints.length >= 2 && (
            <svg width="88" height="32" viewBox="0 0 88 32" style={{ overflow: 'visible' }}>
              {(() => {
                const min = Math.min(...sparkPoints);
                const max = Math.max(...sparkPoints);
                const span = max - min || 1;
                const d = sparkPoints
                  .map((v, i) => {
                    const x = (i / (sparkPoints.length - 1)) * 84 + 2;
                    const y = 28 - ((v - min) / span) * 24;
                    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <path
                    d={d}
                    fill="none"
                    stroke={settings.logSummaryMode === 'TOTAL_INCOME' ? 'var(--income)' : 'var(--accent)'}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })()}
            </svg>
          )}
        </div>
      </div>

      {/* Upcoming / Scheduled Preview */}
      {upcoming.length > 0 && (
        <div className="card" style={{ marginBottom: 16, padding: '12px 14px' }}>
          <button className="between" style={{ width: '100%' }} onClick={() => setUpcomingExpanded((v) => !v)}>
            <div className="row" style={{ gap: 8, fontWeight: 600, fontSize: 14 }}>
              <CalendarClock size={16} color="var(--text-sub)" />
              <span>Upcoming ({upcoming.length})</span>
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{upcomingExpanded ? 'Hide' : 'Show'}</span>
          </button>
          {upcomingExpanded && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {upcoming.map((tx, idx) => {
                const cat = categoriesById.get(tx.categoryId);
                return (
                  <div key={`${tx.id}-${tx.dateEpochDay}-${idx}`} className="between" style={{ fontSize: 14 }}>
                    <div className="row" style={{ gap: 10 }}>
                      <span>{cat?.emoji ?? '📌'}</span>
                      <div>
                        <div style={{ fontWeight: 600 }}>{tx.note || cat?.name || 'Scheduled'}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{formatShortDate(tx.dateEpochDay)}</div>
                      </div>
                    </div>
                    <div className="tnum" style={{ fontWeight: 600, color: tx.type === 'INCOME' ? 'var(--income)' : 'var(--text)' }}>
                      {formatCurrency(tx.amount, currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Day-Grouped Transaction List */}
      {groupedDays.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '44px 16px' }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>🪙</div>
          <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 4 }}>No entries yet</div>
          <div style={{ fontSize: 14, color: 'var(--text-sub)', marginBottom: 16 }}>
            Tap + to log your first expense or income.
          </div>
          <button className="pill active" onClick={onAdd} style={{ padding: '10px 18px' }}>
            <Plus size={16} /> Log Entry
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {groupedDays.map(([epochDay, { txs, dayTransfers }]) => {
            const daySpent = txs
              .filter((t) => t.type === 'EXPENSE' && !isLoanEntry(t, categoriesById))
              .reduce((s, t) => s + t.amount, 0);
            const sortedTxs = [...txs].sort((a, b) => b.createdAtMillis - a.createdAtMillis);

            return (
              <div key={epochDay}>
                <div className="between" style={{ padding: '0 4px 8px', fontSize: 13, fontWeight: 600, color: 'var(--text-sub)' }}>
                  <span>{formatDayHeading(epochDay, today)}</span>
                  {daySpent > 0 && <span className="tnum">−{formatCurrency(daySpent, currency)}</span>}
                </div>

                <div className="card" style={{ padding: '4px 12px', display: 'flex', flexDirection: 'column' }}>
                  {sortedTxs.map((tx, idx) => {
                    const cat = categoriesById.get(tx.categoryId);
                    const acc = tx.accountId != null ? accountsById.get(tx.accountId) : null;
                    return (
                      <button
                        key={tx.id}
                        onClick={() => onEdit(tx)}
                        className="between"
                        style={{
                          width: '100%',
                          padding: '11px 2px',
                          textAlign: 'left',
                          borderTop: idx > 0 ? '1px solid var(--outline)' : 'none'
                        }}
                      >
                        <div className="row" style={{ gap: 12, minWidth: 0 }}>
                          <div className="cat-badge" style={{ background: argbToCss(cat?.colorHex ?? 0xFF279AF4, 0.18) }}>
                            {cat?.emoji ?? '📌'}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {tx.note || cat?.name || 'Transaction'}
                            </div>
                            <div className="row" style={{ gap: 6, fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>
                              <span>{cat?.name ?? 'Other'}</span>
                              {acc && <span>· {acc.name}</span>}
                              {(tx.repeatCycle !== 'NONE' || tx.templateId != null) && <Repeat size={11} />}
                            </div>
                          </div>
                        </div>

                        <div
                          className="tnum"
                          style={{
                            fontWeight: 600,
                            fontSize: 16,
                            flexShrink: 0,
                            marginLeft: 10,
                            color: tx.type === 'INCOME' ? 'var(--income)' : 'var(--text)'
                          }}
                        >
                          {settings.showPlusMinusSign ? (tx.type === 'INCOME' ? '+' : '−') : ''}
                          {formatCurrency(tx.amount, currency)}
                        </div>
                      </button>
                    );
                  })}

                  {dayTransfers.map((tr) => {
                    const from = accountsById.get(tr.fromAccountId);
                    const to = accountsById.get(tr.toAccountId);
                    return (
                      <div
                        key={`tr-${tr.id}`}
                        className="between"
                        style={{
                          padding: '11px 2px',
                          borderTop: sortedTxs.length > 0 ? '1px solid var(--outline)' : 'none'
                        }}
                      >
                        <div className="row" style={{ gap: 12 }}>
                          <div className="cat-badge" style={{ background: 'var(--bg-secondary)' }}>
                            <ArrowLeftRight size={17} />
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>
                              {from?.name ?? 'Account'} → {to?.name ?? 'Account'}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Transfer</div>
                          </div>
                        </div>
                        <div className="row" style={{ gap: 8 }}>
                          <span className="tnum" style={{ fontWeight: 600, fontSize: 15 }}>
                            {formatCurrency(tr.amount, currency)}
                          </span>
                          <button
                            onClick={() => { deleteTransfer(tr.id); showToast('Transfer undone'); }}
                            className="pill"
                            style={{ padding: '4px 8px' }}
                            title="Undo transfer"
                          >
                            <Undo2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
