import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, ChevronsUpDown, Inbox, Repeat, Search, SlidersHorizontal, X } from 'lucide-react';
import { argbToCss, LogSummaryMode, TimePeriod, Transaction, TransactionType } from '../types';
import {
  buildUpcomingPreviewList,
  epochDayToYmd,
  filterByPeriod,
  formatCurrency,
  formatShortDate,
  isLoanEntry,
  splitCurrency
} from '../analytics';
import { useBarya } from '../store';

interface Props {
  onAdd: () => void;
  onEdit: (tx: Transaction) => void;
}

type LogFilterMode = 'ALL' | 'CATEGORY' | 'DATE' | 'TYPE' | 'RECURRING' | 'UPCOMING';

const FILTER_MODES: { value: LogFilterMode; label: string; tag: string }[] = [
  { value: 'ALL', label: 'All Logs', tag: '' },
  { value: 'CATEGORY', label: 'By Category', tag: 'by category' },
  { value: 'DATE', label: 'By Date', tag: 'by date' },
  { value: 'TYPE', label: 'By Type', tag: 'by type' },
  { value: 'RECURRING', label: 'Recurring', tag: 'recurring' },
  { value: 'UPCOMING', label: 'Upcoming', tag: 'upcoming' }
];

const TIME_PERIODS: { value: TimePeriod; label: string; dimeSubtitle: string }[] = [
  { value: 'TODAY', label: 'Today', dimeSubtitle: 'today' },
  { value: 'WEEK', label: 'This Week', dimeSubtitle: 'this week' },
  { value: 'MONTH', label: 'This Month', dimeSubtitle: 'this month' },
  { value: 'YEAR', label: 'This Year', dimeSubtitle: 'this year' },
  { value: 'ALL', label: 'All Time', dimeSubtitle: 'all time' }
];

const SUMMARY_MODES: { value: LogSummaryMode; heading: string; menuLabel: string }[] = [
  { value: 'TOTAL_SPENT', heading: 'Spent', menuLabel: 'Total Spent' },
  { value: 'TOTAL_INCOME', heading: 'Earned', menuLabel: 'Total Income' },
  { value: 'NET_TOTAL', heading: 'Net total', menuLabel: 'Net Total' }
];

const DAYS_UPPER = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function dimeDayHeaderText(epochDay: number, today: number): string {
  if (epochDay === today) return 'TODAY';
  if (epochDay === today - 1) return 'YESTERDAY';
  if (epochDay === today + 1) return 'TOMORROW';
  const d = epochDayToYmd(epochDay);
  const t = epochDayToYmd(today);
  if (d.year === t.year) return `${DAYS_UPPER[d.dow]}, ${d.day} ${MONTHS_UPPER[d.month - 1]}`;
  return `${d.day} ${MONTHS_UPPER[d.month - 1]} ${d.year}`;
}

export const LogScreen: React.FC<Props> = ({ onAdd, onEdit }) => {
  const {
    transactions,
    transactionsById,
    categories,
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

  const [searchMode, setSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<LogFilterMode>('ALL');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedDateFilter, setSelectedDateFilter] = useState<TimePeriod>('MONTH');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<TransactionType>('EXPENSE');

  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showTimeMenu, setShowTimeMenu] = useState(false);
  const [showSummaryMenu, setShowSummaryMenu] = useState(false);

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const effectiveMode: LogSummaryMode = settings.incomeTracking ? settings.logSummaryMode : 'TOTAL_SPENT';

  // Period totals for Hero
  const periodTxs = useMemo(
    () => filterByPeriod(transactions.filter((t) => t.dateEpochDay <= today), selectedPeriod, today, settings.startWeekOnMonday, 0),
    [transactions, selectedPeriod, today, settings.startWeekOnMonday]
  );

  const totalExpense = useMemo(
    () => periodTxs.filter((t) => t.type === 'EXPENSE' && !isLoanEntry(t, categoriesById)).reduce((s, t) => s + t.amount, 0),
    [periodTxs, categoriesById]
  );
  const totalIncome = useMemo(
    () => periodTxs.filter((t) => t.type === 'INCOME' && !isLoanEntry(t, categoriesById)).reduce((s, t) => s + t.amount, 0),
    [periodTxs, categoriesById]
  );
  const netTotal = totalIncome - totalExpense;

  const upcomingPreviews = useMemo(() => buildUpcomingPreviewList(transactions, today), [transactions, today]);

  const visibleTxs = useMemo(() => {
    if (filterMode === 'UPCOMING' && !searchMode) return upcomingPreviews;
    const base =
      !searchMode && filterMode === 'DATE'
        ? filterByPeriod(transactions.filter((t) => t.dateEpochDay <= today), selectedDateFilter, today, settings.startWeekOnMonday, 0)
        : transactions.filter((t) => t.dateEpochDay <= today);

    return base.filter((tx) => {
      if (searchMode) {
        if (!searchQuery.trim()) return false;
        const q = searchQuery.trim().toLowerCase();
        const catName = categoriesById.get(tx.categoryId)?.name.toLowerCase() ?? '';
        return tx.note.toLowerCase().includes(q) || catName.includes(q) || tx.amount.toFixed(2).includes(q);
      }
      if (filterMode === 'CATEGORY') return selectedCategoryId == null || tx.categoryId === selectedCategoryId;
      if (filterMode === 'TYPE') return tx.type === selectedTypeFilter;
      if (filterMode === 'RECURRING') return tx.repeatCycle !== 'NONE' || tx.templateId != null;
      return true;
    });
  }, [transactions, upcomingPreviews, searchMode, searchQuery, filterMode, selectedCategoryId, selectedDateFilter, selectedTypeFilter, categoriesById, today, settings.startWeekOnMonday]);

  const groupedDays = useMemo(() => {
    const map = new Map<number, { txs: Transaction[]; dayTransfers: typeof transfers }>();
    for (const tx of visibleTxs) {
      const g = map.get(tx.dateEpochDay) ?? { txs: [], dayTransfers: [] };
      g.txs.push(tx);
      map.set(tx.dateEpochDay, g);
    }
    if (!searchMode && (filterMode === 'ALL' || filterMode === 'DATE')) {
      for (const tr of transfers) {
        if (tr.dateEpochDay > today) continue;
        const g = map.get(tr.dateEpochDay) ?? { txs: [], dayTransfers: [] };
        g.dayTransfers.push(tr);
        map.set(tr.dateEpochDay, g);
      }
    }
    const entries = Array.from(map.entries());
    return !searchMode && filterMode === 'UPCOMING'
      ? entries.sort((a, b) => a[0] - b[0])
      : entries.sort((a, b) => b[0] - a[0]);
  }, [visibleTxs, transfers, searchMode, filterMode, today]);

  const netText = (list: Transaction[]): string => {
    const counted = list.filter((t) => !isLoanEntry(t, categoriesById));
    if (!counted.length) return '';
    const net = counted.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
    return formatCurrency(net, currency, net > 0.005);
  };

  const heroAmount =
    effectiveMode === 'TOTAL_SPENT' ? totalExpense : effectiveMode === 'TOTAL_INCOME' ? totalIncome : netTotal;
  const heroParts = splitCurrency(heroAmount, currency, effectiveMode === 'NET_TOTAL');
  const activeSummaryMeta = SUMMARY_MODES.find((m) => m.value === effectiveMode) ?? SUMMARY_MODES[0];
  const activePeriodMeta = TIME_PERIODS.find((p) => p.value === selectedPeriod) ?? TIME_PERIODS[0];
  const activeFilterMeta = FILTER_MODES.find((f) => f.value === filterMode);

  const cycleSummary = () => {
    if (!settings.incomeTracking) return;
    const next: LogSummaryMode =
      effectiveMode === 'TOTAL_SPENT' ? 'NET_TOTAL' : effectiveMode === 'NET_TOTAL' ? 'TOTAL_INCOME' : 'TOTAL_SPENT';
    updateSettings((s) => ({ ...s, logSummaryMode: next }));
  };

  const renderTxRow = (tx: Transaction, isFuture: boolean) => {
    const cat = categoriesById.get(tx.categoryId);
    const acc = tx.accountId != null ? accountsById.get(tx.accountId) : null;
    const editable = transactionsById.get(tx.id) ?? tx;
    const title = tx.note.trim() || cat?.name || 'Transaction';
    const subtitle = isFuture
      ? `${cat?.name ?? 'Scheduled'} · ${formatShortDate(tx.dateEpochDay)}`
      : acc
        ? `${cat?.name ?? 'Other'} · ${acc.name}`
        : cat?.name ?? 'Other';
    const amountText =
      (settings.showPlusMinusSign ? (tx.type === 'INCOME' ? '+' : '−') : '') + formatCurrency(tx.amount, currency);

    return (
      <button key={`${tx.id}-${tx.dateEpochDay}-${isFuture ? 'f' : 'p'}`} className="tx-row" onClick={() => onEdit(editable)}>
        <div className="cat-icon" style={{ background: argbToCss(cat?.colorHex ?? 0xFF279AF4, 0.2) }}>
          <span>{cat?.emoji ?? '📌'}</span>
          {(tx.repeatCycle !== 'NONE' || tx.templateId != null) && (
            <div className="repeat-badge">
              <div className="repeat-badge-inner">
                <Repeat size={10} strokeWidth={2.5} />
              </div>
            </div>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 17,
              fontWeight: 500,
              color: isFuture ? 'var(--text-sub)' : 'var(--text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: 15,
              fontWeight: 500,
              color: isFuture ? 'var(--text-lighter)' : 'var(--text-sub)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginTop: 1
            }}
          >
            {subtitle}
          </div>
        </div>

        <div
          className="tnum"
          style={{
            fontSize: 17,
            fontWeight: 600,
            color: isFuture ? 'var(--text-sub)' : tx.type === 'INCOME' ? 'var(--income)' : 'var(--text)',
            flexShrink: 0
          }}
        >
          {amountText}
        </div>
      </button>
    );
  };

  return (
    <div style={{ minHeight: '100dvh', paddingBottom: 112 }}>
      {/* Exact 1:1 Dime Top Header Row */}
      <div className="row" style={{ padding: '16px 16px 4px', gap: 8 }}>
        {searchMode ? (
          <div className="glass-capsule" style={{ flex: 1, height: 44, padding: '0 14px' }}>
            <Search size={18} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs..."
              autoFocus
              style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: 17 }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} aria-label="Clear">
                <X size={16} color="var(--text-sub)" />
              </button>
            )}
          </div>
        ) : (
          <>
            <button className="glass-circle" onClick={() => setSearchMode(true)} aria-label="Search">
              <Search size={19} />
            </button>
            <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
              {filterMode !== 'ALL' && activeFilterMeta && (
                <button
                  className="glass-capsule"
                  style={{ height: 44, fontSize: 16 }}
                  onClick={() => { setFilterMode('ALL'); setSelectedCategoryId(null); }}
                >
                  <span>{activeFilterMeta.tag}</span>
                  <X size={14} color="var(--text-sub)" />
                </button>
              )}
            </div>
          </>
        )}

        <div style={{ position: 'relative' }}>
          <button
            className="glass-circle"
            style={
              !searchMode && filterMode !== 'ALL'
                ? { background: 'color-mix(in srgb, var(--text) 20%, transparent)' }
                : undefined
            }
            onClick={() => {
              if (searchMode) {
                setSearchMode(false);
                setSearchQuery('');
              } else {
                setShowFilterMenu((v) => !v);
              }
            }}
            aria-label={searchMode ? 'Close search' : 'Filter'}
          >
            {searchMode ? <X size={19} /> : <SlidersHorizontal size={18} />}
          </button>

          {showFilterMenu && (
            <>
              <div className="popover-backdrop" onClick={() => setShowFilterMenu(false)} />
              <div className="popover-menu" style={{ right: 0, top: 50 }}>
                {FILTER_MODES.map((m) => {
                  if (m.value === 'TYPE' && !settings.incomeTracking) return null;
                  return (
                    <button
                      key={m.value}
                      className="popover-row"
                      onClick={() => {
                        setFilterMode(m.value);
                        if (m.value === 'CATEGORY' && selectedCategoryId == null) {
                          setSelectedCategoryId(categories[0]?.id ?? null);
                        }
                        setShowFilterMenu(false);
                      }}
                    >
                      <span>{m.label}</span>
                      {filterMode === m.value && <Check size={16} />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Supplemental Filter Strip */}
      {!searchMode && (filterMode === 'CATEGORY' || filterMode === 'DATE' || filterMode === 'TYPE') && (
        <div className="hscroll" style={{ padding: '6px 16px' }}>
          {filterMode === 'CATEGORY' &&
            categories.map((cat) => (
              <button
                key={cat.id}
                className={`pill ${selectedCategoryId === cat.id ? 'active' : ''}`}
                style={{ flexShrink: 0 }}
                onClick={() => setSelectedCategoryId(cat.id)}
              >
                {cat.emoji} {cat.name}
              </button>
            ))}
          {filterMode === 'DATE' &&
            TIME_PERIODS.slice(0, 4).map((p) => (
              <button
                key={p.value}
                className={`pill ${selectedDateFilter === p.value ? 'active' : ''}`}
                style={{ flexShrink: 0 }}
                onClick={() => setSelectedDateFilter(p.value)}
              >
                {p.label}
              </button>
            ))}
          {filterMode === 'TYPE' && (
            <div className="glass-seg">
              <button className={`glass-seg-item ${selectedTypeFilter === 'EXPENSE' ? 'active' : ''}`} onClick={() => setSelectedTypeFilter('EXPENSE')}>
                Expense
              </button>
              <button className={`glass-seg-item ${selectedTypeFilter === 'INCOME' ? 'active' : ''}`} onClick={() => setSelectedTypeFilter('INCOME')}>
                Income
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty States */}
      {transactions.length === 0 && transfers.length === 0 && !searchMode ? (
        <div style={{ minHeight: '68dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-sub)' }}>
          <Inbox size={44} strokeWidth={1.6} />
          <div style={{ fontSize: 19, fontWeight: 600, color: 'var(--text-sub)' }}>No transactions yet</div>
          <button className="pill active" style={{ marginTop: 6 }} onClick={onAdd}>Add Transaction</button>
        </div>
      ) : searchMode && !searchQuery.trim() ? (
        <div style={{ minHeight: '60dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-sub)' }}>
          <Search size={40} strokeWidth={1.6} />
          <div style={{ fontSize: 18, fontWeight: 600 }}>Search by note, category, or amount</div>
        </div>
      ) : (
        <div style={{ padding: '4px 20px 0' }}>
          {/* Exact 1:1 Dime Centered LogInsightsView Hero */}
          {!searchMode && filterMode === 'ALL' && (
            <div
              style={{
                minHeight: 225,
                paddingBottom: 20,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                <div style={{ position: 'relative' }}>
                  <button
                    style={{ fontSize: 20, fontWeight: 500, color: 'var(--text-sub)', padding: '4px' }}
                    onClick={() => settings.incomeTracking && setShowSummaryMenu((v) => !v)}
                  >
                    {activeSummaryMeta.heading}
                  </button>
                  {showSummaryMenu && (
                    <>
                      <div className="popover-backdrop" onClick={() => setShowSummaryMenu(false)} />
                      <div className="popover-menu" style={{ left: 0, top: 38 }}>
                        {SUMMARY_MODES.map((m) => (
                          <button
                            key={m.value}
                            className="popover-row"
                            onClick={() => {
                              updateSettings((s) => ({ ...s, logSummaryMode: m.value }));
                              setShowSummaryMenu(false);
                            }}
                          >
                            <span>{m.menuLabel}</span>
                            {effectiveMode === m.value && <Check size={16} />}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div style={{ position: 'relative' }}>
                  <button className="glass-capsule" style={{ fontSize: 19, height: 38 }} onClick={() => setShowTimeMenu((v) => !v)}>
                    <span>{activePeriodMeta.dimeSubtitle}</span>
                    <ChevronsUpDown size={15} color="var(--text-sub)" />
                  </button>
                  {showTimeMenu && (
                    <>
                      <div className="popover-backdrop" onClick={() => setShowTimeMenu(false)} />
                      <div className="popover-menu" style={{ left: 0, top: 44 }}>
                        {TIME_PERIODS.map((p) => (
                          <button
                            key={p.value}
                            className="popover-row"
                            onClick={() => {
                              setSelectedPeriod(p.value);
                              setShowTimeMenu(false);
                            }}
                          >
                            <span>{p.dimeSubtitle}</span>
                            {selectedPeriod === p.value && <Check size={16} />}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <button className="dual-amount" style={{ fontSize: 62, fontWeight: 500, letterSpacing: -1.4 }} onClick={cycleSummary}>
                <span className="dual-prefix">{heroParts.prefix}</span>
                <span>{heroParts.digits}</span>
              </button>

              {effectiveMode === 'NET_TOTAL' && (totalIncome > 0 || totalExpense > 0) && (
                <div className="row tnum" style={{ gap: 10, marginTop: 6, fontSize: 19, fontWeight: 500 }}>
                  <span style={{ color: 'var(--income)' }}>{formatCurrency(totalIncome, currency, true)}</span>
                  <div style={{ width: 1.7, height: 15, background: 'var(--outline)', borderRadius: 2 }} />
                  <span style={{ color: 'var(--danger)' }}>{formatCurrency(-totalExpense, currency)}</span>
                </div>
              )}
            </div>
          )}

          {/* Upcoming Section */}
          {!searchMode && filterMode === 'ALL' && settings.showUpcomingLogs && upcomingPreviews.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div className="day-header">
                <div className="day-header-row">
                  <span>UPCOMING</span>
                  <span className="tnum">{netText(upcomingPreviews)}</span>
                </div>
                <div className="day-header-rule" />
              </div>
              {upcomingPreviews.map((tx) => renderTxRow(tx, true))}
            </div>
          )}

          {/* Day-Grouped Flat Rows */}
          {groupedDays.map(([epochDay, { txs, dayTransfers }]) => {
            const sortedTxs = [...txs].sort((a, b) => b.createdAtMillis - a.createdAtMillis);
            const isFuture = epochDay > today;
            return (
              <div key={epochDay} style={{ marginBottom: 10 }}>
                <div className="day-header">
                  <div className="day-header-row">
                    <span>{dimeDayHeaderText(epochDay, today)}</span>
                    <span className="tnum">{netText(sortedTxs)}</span>
                  </div>
                  <div className="day-header-rule" />
                </div>

                {sortedTxs.map((tx) => renderTxRow(tx, isFuture))}

                {dayTransfers.map((tr) => {
                  const from = accountsById.get(tr.fromAccountId)?.name ?? 'Account';
                  const to = accountsById.get(tr.toAccountId)?.name ?? 'Account';
                  return (
                    <button
                      key={`tr-${tr.id}`}
                      className="tx-row"
                      onClick={() => {
                        if (window.confirm(`Undo transfer ${from} → ${to} (${formatCurrency(tr.amount, currency)})?`)) {
                          deleteTransfer(tr.id);
                          showToast('Transfer undone');
                        }
                      }}
                    >
                      <div className="cat-icon" style={{ background: 'var(--bg-secondary)' }}>
                        <ArrowLeftRight size={18} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 17, fontWeight: 500 }}>{from} → {to}</div>
                        <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--text-sub)' }}>Transfer</div>
                      </div>
                      <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>
                        {formatCurrency(tr.amount, currency)}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
