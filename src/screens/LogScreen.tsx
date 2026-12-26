import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { Category, CurrencyOption, LogSummaryMode, SYSTEM_KEY_HELD, Transaction, TransactionType, Transfer, TimePeriod } from '../types';
import {
  buildUpcomingPreviewList,
  canLogAgain,
  epochDayToIso,
  epochDayToYmd,
  filterByPeriod,
  formatCurrency,
  formatDayHeading,
  formatFullDate,
  formatShortDate,
  groupThousands,
  isOwnEntry,
  MONTHS_LONG,
  periodRange,
  roundToCents,
  splitCurrency
} from '../analytics';
import { EmptyPage } from '../components/Cards';
import { PERIODS, REPEAT_SHORT, SUMMARY_MODES, TYPE_OPTIONS } from '../labels';
import { EntryRow, nameOf, OTHER_CATEGORY, UndoTransferDialog } from '../components/Entries';
import {
  CategoryIcon,
  DayHeader,
  DimeChoicePill,
  DimeDualAmountText,
  DimeEmptyState,
  DimeGlassCircleButton,
  GlassCapsuleButton,
  GlassPopoverMenu,
  GlassPopoverRow,
  GlassSegmentedPicker,
  NO_ACCOUNT,
  TransactionRow,
  DeleteDialog
} from '../components/DimePrimitives';

type Filter = 'ALL' | 'CATEGORY' | 'ACCOUNT' | 'DATE' | 'TYPE' | 'RECURRING' | 'UPCOMING';
const FILTERS: [Filter, string, string][] = [
  ['ALL', 'All Logs', ''],
  ['CATEGORY', 'By Category', 'by category'],
  ['ACCOUNT', 'By Account', 'by account'],
  ['DATE', 'By Date', 'by date'],
  ['TYPE', 'By Type', 'by type'],
  ['RECURRING', 'Recurring', 'recurring'],
  ['UPCOMING', 'Upcoming', 'upcoming']
];

const ON_NO_ACCOUNT = 0;
const MONTHS_LOWER = MONTHS_LONG.map((m) => m.toLowerCase());

interface TypedDate {
  month: number;
  day: number | null;
  year: string | null;
  /** "Jun", and nothing else. */
  isShortMonth: boolean;
}

/** A date as people write it, whatever the order: "Dec 5", "5 December", "December", "Dec 5, 2026". */
function parseTypedDate(text: string): TypedDate | null {
  const words = text.toLowerCase().match(/\d+|[a-z]+/g);
  if (!words?.length) return null;
  let month: string | null = null;
  let typedMonth = '';
  let day: number | null = null;
  let year: string | null = null;
  for (const word of words) {
    if (/^\d+$/.test(word)) {
      const n = Number(word);
      if (day == null && word.length <= 2 && n >= 1 && n <= 31) day = n;
      else if (year == null && word.length <= 4) year = word;
      else return null;
    } else if (day != null && (word === 'st' || word === 'nd' || word === 'rd' || word === 'th')) {
      // ordinal suffix
    } else if (month != null || word.length < 3) {
      return null;
    } else {
      const found = MONTHS_LOWER.find((m) => m.startsWith(word));
      if (!found) return null;
      month = found;
      typedMonth = word;
    }
  }
  if (!month) return null;
  return {
    month: MONTHS_LOWER.indexOf(month) + 1,
    day,
    year,
    isShortMonth: typedMonth !== month && day == null && year == null
  };
}

function matchesTypedDate(td: TypedDate, epochDay: number): boolean {
  const ymd = epochDayToYmd(epochDay);
  if (ymd.month !== td.month) return false;
  if (td.day != null && ymd.day !== td.day) return false;
  if (td.year != null) {
    const y = String(ymd.year);
    if (!y.startsWith(td.year) && !(td.year.length === 2 && y.endsWith(td.year))) return false;
  }
  return true;
}

const plainAmount = (amount: number) => Math.abs(amount).toFixed(2);

/** One entry in the log, with account subtitle when 2+ accounts exist and a long-press / context menu for Log Again & Delete. */
const LogEntryRow: React.FC<{
  tx: Transaction;
  category: Category;
  currency: CurrencyOption;
  showPlusMinusSign: boolean;
  hapticsEnabled: boolean;
  future?: boolean;
  accountName?: string;
  canLog?: boolean;
  canDelete?: boolean;
  canSwipe?: boolean;
  onEdit: (tx: Transaction) => void;
  onLogAgain: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  onSwipeDelete: (tx: Transaction, confirmed: boolean) => void;
}> = React.memo(({
  tx, category, currency, showPlusMinusSign, hapticsEnabled, future = false, accountName,
  canLog = false, canDelete = false, canSwipe = false, onEdit, onLogAgain, onDelete, onSwipeDelete
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const holdStart = useRef<[number, number] | null>(null);
  const suppressClick = useRef(false);

  const hasActions = !future && (canLog || canDelete);
  const clearHold = () => {
    if (holdTimer.current != null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    holdStart.current = null;
  };
  useEffect(() => clearHold, []);

  const displayTitle = tx.note.trim() || category.name;
  const recurring = tx.repeatCycle !== 'NONE' || tx.templateId != null;
  const income = tx.type === 'INCOME';
  const detail = future
    ? `${category.name} · ${formatShortDate(tx.dateEpochDay)}`
    : tx.note.trim()
      ? category.name
      : recurring
        ? tx.templateId != null ? 'Recurring' : REPEAT_SHORT[tx.repeatCycle]
        : category.name;
  const subtitle = !accountName || future
    ? detail
    : detail === displayTitle
      ? accountName
      : `${detail} · ${accountName}`;
  const amountColor = category.systemKey === SYSTEM_KEY_HELD
    ? 'var(--subtitle-text)'
    : income
      ? 'var(--income-green)'
      : 'var(--primary-text)';

  return (
    <div
      style={{ position: 'relative' }}
      onContextMenu={hasActions ? (e) => { e.preventDefault(); setMenuOpen(true); } : undefined}
      onTouchStart={hasActions ? (e) => {
        if (e.touches.length !== 1) return;
        holdStart.current = [e.touches[0].clientX, e.touches[0].clientY];
        suppressClick.current = false;
        holdTimer.current = window.setTimeout(() => {
          holdTimer.current = null;
          suppressClick.current = true;
          if (hapticsEnabled && navigator.vibrate) navigator.vibrate(10);
          setMenuOpen(true);
        }, 450);
      } : undefined}
      onTouchMove={hasActions ? (e) => {
        const start = holdStart.current;
        if (!start) return;
        if (Math.hypot(e.touches[0].clientX - start[0], e.touches[0].clientY - start[1]) > 8) clearHold();
      } : undefined}
      onTouchEnd={hasActions ? clearHold : undefined}
      onTouchCancel={hasActions ? clearHold : undefined}
    >
      <TransactionRow
        title={displayTitle}
        subtitle={subtitle}
        amount={showPlusMinusSign ? formatCurrency(income ? tx.amount : -tx.amount, currency, income) : formatCurrency(tx.amount, currency)}
        amountColor={amountColor}
        icon={<CategoryIcon category={category} future={future} repeating={recurring} />}
        future={future}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          onEdit(tx);
        }}
        onSwipeDelete={canSwipe ? (confirmed) => onSwipeDelete(tx, confirmed) : undefined}
      />
      {menuOpen && (
        <GlassPopoverMenu align="end" onDismiss={() => setMenuOpen(false)}>
          {canLog && <GlassPopoverRow title="Log Again" onClick={() => { setMenuOpen(false); onLogAgain(tx); }} />}
          {canDelete && <GlassPopoverRow title="Delete" destructive onClick={() => { setMenuOpen(false); onDelete(tx); }} />}
        </GlassPopoverMenu>
      )}
    </div>
  );
});

export const LogScreen: React.FC<{ onAdd: () => void; onEdit: (tx: Transaction) => void }> = ({ onAdd, onEdit }) => {
  const {
    transactions, transactionsById, categories, categoriesById, transfers, accounts, overallBudgetStatus,
    settings, updateSettings, currency, today, selectedPeriod, setSelectedPeriod, deleteTransaction, logAgain, showToast
  } = useBarya();
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const actionsRef = useRef({ deleteTransaction, logAgain, showToast, onEdit, transactionsById });
  actionsRef.current = { deleteTransaction, logAgain, showToast, onEdit, transactionsById };

  const deleteWithUndo = useCallback((t: Transaction) => {
    const { deleteTransaction: del, showToast: toast } = actionsRef.current;
    const undo = del(t.id);
    toast('Transaction deleted', undo ?? undefined);
  }, []);
  const handleLogAgain = useCallback((t: Transaction) => {
    const { transactionsById: byId, logAgain: again, deleteTransaction: del, showToast: toast } = actionsRef.current;
    const target = byId.get(t.id) ?? t;
    const newId = again(target);
    toast('Logged again', () => { del(newId); });
  }, []);
  const handleEdit = useCallback((t: Transaction) => {
    const { transactionsById: byId, onEdit: editTx } = actionsRef.current;
    editTx(byId.get(t.id) ?? t);
  }, []);
  const handleDeleteRow = useCallback((t: Transaction) => {
    const target = actionsRef.current.transactionsById.get(t.id) ?? t;
    if (target.debtId == null) deleteWithUndo(target);
    else setDeleting(target);
  }, [deleteWithUndo]);
  const handleSwipeDelete = useCallback((t: Transaction, sure: boolean) => {
    const target = actionsRef.current.transactionsById.get(t.id) ?? t;
    if (sure && target.debtId == null) deleteWithUndo(target);
    else setDeleting(target);
  }, [deleteWithUndo]);

  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<number | null>(null);
  const [accountFilterId, setAccountFilterId] = useState<number | null>(null);
  const [dateFilter, setDateFilter] = useState<TimePeriod>('MONTH');
  const [typeFilter, setTypeFilter] = useState<TransactionType>('EXPENSE');
  const [menu, setMenu] = useState<'filter' | 'mode' | 'period' | null>(null);
  const [undoing, setUndoing] = useState<Transfer | null>(null);

  useEffect(() => {
    if ((!settings.incomeTracking && filter === 'TYPE') || (accounts.length === 0 && filter === 'ACCOUNT')) {
      setFilter('ALL');
    }
  }, [settings.incomeTracking, accounts.length, filter]);

  const monday = settings.startWeekOnMonday;
  const startedBudget = overallBudgetStatus && !overallBudgetStatus.notStarted ? overallBudgetStatus : null;
  const summaryModes: LogSummaryMode[] = (['LEFT_TODAY', 'TOTAL_SPENT', 'NET_TOTAL', 'TOTAL_INCOME'] as LogSummaryMode[]).filter((m) => {
    if (m === 'LEFT_TODAY') return startedBudget != null;
    if (m === 'TOTAL_SPENT') return true;
    return settings.incomeTracking;
  });
  const mode: LogSummaryMode = summaryModes.includes(settings.logSummaryMode)
    ? settings.logSummaryMode
    : settings.incomeTracking ? 'NET_TOTAL' : 'TOTAL_SPENT';

  const q = query.trim().toLowerCase();
  const past = useMemo(() => transactions.filter((t) => t.dateEpochDay <= today), [transactions, today]);

  const { income, expense } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const t of filterByPeriod(past, selectedPeriod, today, monday)) {
      if (!isOwnEntry(t, categoriesById)) continue;
      if (t.type === 'INCOME') inc += t.amount;
      else exp += t.amount;
    }
    return { income: inc, expense: exp };
  }, [past, selectedPeriod, today, monday, categoriesById]);

  const upcoming = useMemo(() => buildUpcomingPreviewList(transactions, today), [transactions, today]);

  const accountFilter = accountFilterId != null && (accountFilterId === ON_NO_ACCOUNT || accounts.some((a) => a.id === accountFilterId))
    ? accountFilterId
    : (accounts[0]?.id ?? ON_NO_ACCOUNT);

  const searchMatcher = useMemo(() => {
    if (!searching || !q) return null;
    const categoryIds = new Set(categories.filter((c) => c.name.toLowerCase().includes(q)).map((c) => c.id));
    const accountIds = new Set(accounts.filter((a) => a.name.toLowerCase().includes(q)).map((a) => a.id));
    const stripped = q.replace(/,/g, '');
    const number = /\d/.test(stripped) && /^[\d.-]+$/.test(stripped) ? stripped : null;
    const isNumericDate = number != null && /^[\d-]+$/.test(q);
    const says = (tx: Transaction) =>
      tx.note.toLowerCase().includes(q) ||
      categoryIds.has(tx.categoryId) ||
      (tx.accountId != null && accountIds.has(tx.accountId));
    const parsedDate = parseTypedDate(q);
    const date = parsedDate && (!parsedDate.isShortMonth || !past.some(says)) ? parsedDate : null;
    const dayCache = new Map<number, boolean>();
    const isOn = (epochDay: number) => {
      if (!isNumericDate && !date) return false;
      const hit = dayCache.get(epochDay);
      if (hit !== undefined) return hit;
      const matched = (date != null && matchesTypedDate(date, epochDay)) || (isNumericDate && epochDayToIso(epochDay).includes(q));
      dayCache.set(epochDay, matched);
      return matched;
    };
    return {
      findsTx: (tx: Transaction) => says(tx) || isOn(tx.dateEpochDay) || (number != null && plainAmount(tx.amount).includes(number)),
      findsTransfer: (tr: Transfer) =>
        `transfer ${nameOf(accounts, tr.fromAccountId)} ${nameOf(accounts, tr.toAccountId)}`.toLowerCase().includes(q) ||
        isOn(tr.dateEpochDay) ||
        (number != null && plainAmount(tr.amount).includes(number))
    };
  }, [searching, q, categories, accounts, past]);

  const visible = useMemo(() => {
    if (searching) return searchMatcher ? past.filter(searchMatcher.findsTx) : [];
    switch (filter) {
      case 'UPCOMING': return upcoming;
      case 'DATE': return filterByPeriod(past, dateFilter, today, monday);
      case 'CATEGORY': return past.filter((t) => categoryFilter == null || t.categoryId === categoryFilter);
      case 'ACCOUNT': {
        const ids = new Set(accounts.map((a) => a.id));
        return past.filter((t) => (accountFilter === ON_NO_ACCOUNT ? t.accountId == null || !ids.has(t.accountId) : t.accountId === accountFilter));
      }
      case 'TYPE': return past.filter((t) => t.type === typeFilter);
      case 'RECURRING': return past.filter((t) => t.repeatCycle !== 'NONE' || t.templateId != null);
      default: return past;
    }
  }, [searching, searchMatcher, filter, past, upcoming, accounts, accountFilter, dateFilter, categoryFilter, typeFilter, today, monday]);

  const visibleTransfers = useMemo(() => {
    const done = transfers.filter((t) => t.dateEpochDay <= today);
    if (searching) return searchMatcher ? done.filter(searchMatcher.findsTransfer) : [];
    if (filter === 'ALL') return done;
    if (filter === 'ACCOUNT') return done.filter((t) => t.fromAccountId === accountFilter || t.toAccountId === accountFilter);
    if (filter !== 'DATE') return [];
    const range = periodRange(dateFilter, today, monday);
    return range ? done.filter((t) => t.dateEpochDay >= range[0] && t.dateEpochDay <= range[1]) : done;
  }, [transfers, searching, searchMatcher, filter, accountFilter, dateFilter, today, monday]);

  const isFiltered = searching || filter !== 'ALL';
  const found = useMemo(() => {
    if (!isFiltered) return null;
    const counted = (n: number, one: string, many: string) => (n === 0 ? null : `${groupThousands(String(n))} ${n === 1 ? one : many}`);
    const title = [counted(visible.length, 'entry', 'entries'), counted(visibleTransfers.length, 'transfer', 'transfers')].filter(Boolean).join(' · ');
    const own = visible.filter((t) => isOwnEntry(t, categoriesById));
    const isOwn = own.length > 0;
    const pool = isOwn ? own : visible;
    const foundIncome = roundToCents(pool.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : 0), 0));
    const foundSpent = roundToCents(pool.reduce((s, t) => s + (t.type === 'EXPENSE' ? t.amount : 0), 0));
    return { title, hasEntries: visible.length > 0, isOwn, income: foundIncome, spent: foundSpent };
  }, [isFiltered, visible, visibleTransfers.length, categoriesById]);

  // With one account there's nothing to tell apart, and the account filter already says which.
  const accountNames = useMemo(
    () => (accounts.length < 2 || (!searching && filter === 'ACCOUNT') ? new Map<number, string>() : new Map(accounts.map((a) => [a.id, a.name]))),
    [accounts, searching, filter]
  );

  const netText = useCallback((list: Transaction[]) => {
    const counted = list.filter((t) => isOwnEntry(t, categoriesById));
    if (!counted.length) return '';
    const net = counted.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
    return formatCurrency(net, currency, net > 0.005);
  }, [categoriesById, currency]);

  const days = useMemo(() => {
    const map = new Map<number, { items: Transaction[]; moves: Transfer[] }>();
    const at = (d: number) => {
      let day = map.get(d);
      if (!day) map.set(d, (day = { items: [], moves: [] }));
      return day;
    };
    visible.forEach((t) => at(t.dateEpochDay).items.push(t));
    visibleTransfers.forEach((t) => at(t.dateEpochDay).moves.push(t));
    const ascending = !searching && filter === 'UPCOMING';
    const todayYear = epochDayToYmd(today).year;
    return [...map.entries()]
      .sort((a, b) => (ascending ? a[0] - b[0] : b[0] - a[0]))
      .map(([day, group]) => ({
        day,
        title: (Math.abs(day - today) > 1 && epochDayToYmd(day).year !== todayYear ? formatFullDate(day) : formatDayHeading(day, today)).toUpperCase(),
        total: netText(group.items),
        items: group.items,
        moves: group.moves
      }));
  }, [visible, visibleTransfers, searching, filter, today, netText]);

  // Long histories are drawn in parts, so opening the tab stays quick.
  const [shownDays, setShownDays] = useState(40);
  useEffect(() => setShownDays(40), [searching, q, filter, categoryFilter, accountFilter, dateFilter, typeFilter]);
  useEffect(() => {
    if (shownDays >= days.length) return;
    const onScroll = () => {
      if (window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 1200) setShownDays((n) => n + 40);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [shownDays, days.length]);

  const leftToday = startedBudget?.leftToday ?? 0;
  const overToday = mode === 'LEFT_TODAY' && leftToday < 0;
  const heading = overToday ? 'Over for today' : SUMMARY_MODES.find((m) => m.key === mode)!.heading;
  const heroAmount =
    mode === 'LEFT_TODAY' ? Math.abs(leftToday)
    : mode === 'TOTAL_SPENT' ? expense
    : mode === 'TOTAL_INCOME' ? income
    : income - expense;
  const hero = splitCurrency(heroAmount, currency, mode === 'NET_TOTAL');
  const setMode = (next: LogSummaryMode) => updateSettings((s) => ({ ...s, logSummaryMode: next }));
  const showUpcoming = !searching && filter === 'ALL' && settings.showUpcomingLogs && upcoming.length > 0;

  const isPreview = (t: Transaction) => transactionsById.get(t.id)?.dateEpochDay !== t.dateEpochDay;
  const centered = (node: React.ReactNode) => (
    <div style={{ minHeight: 'calc(100dvh - 64px - env(safe-area-inset-top, 0px))', paddingBottom: 'calc(72px + env(safe-area-inset-bottom, 0px))', display: 'flex', alignItems: 'center' }}>{node}</div>
  );

  return (
    <div>
      <div className="dime-top-bar">
        <div className="row" style={{ gap: 8, padding: '16px 16px 4px' }}>
          {searching ? (
            <label className="dime-glass row" style={{ flex: 1, height: 44, borderRadius: 999, padding: '0 4px 0 12px', gap: 12 }}>
              <DimeIcon name="ic_search" size={20} />
              <input
                autoFocus
                className="dime-bare-input"
                style={{ flex: 1, fontSize: 17, fontWeight: 400, height: 42 }}
                placeholder="Search"
                aria-label="Search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" aria-label="Clear search" onClick={() => setQuery('')} style={{ width: 40, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <DimeIcon name="ic_sf_xmark_circle_fill" size={17} color="var(--subtitle-text)" />
                </button>
              )}
            </label>
          ) : (
            <>
              <DimeGlassCircleButton icon="ic_search" label="Search" onClick={() => setSearching(true)} />
              <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
                {filter !== 'ALL' && (
                  <button
                    type="button"
                    aria-label="Remove filter"
                    className="dime-glass row pressable"
                    style={{ height: 44, borderRadius: 999, padding: '0 16px', gap: 12, fontSize: 17, fontWeight: 500 }}
                    onClick={() => { setFilter('ALL'); setCategoryFilter(null); setAccountFilterId(null); }}
                  >
                    {FILTERS.find(([f]) => f === filter)![2]}
                    <DimeIcon name="ic_sf_xmark" size={12} color="var(--subtitle-text)" />
                  </button>
                )}
              </div>
            </>
          )}
          <div>
            <DimeGlassCircleButton
              icon={searching ? 'ic_sf_xmark' : 'ic_filter'}
              label={searching ? 'Close search' : 'Filter logs'}
              containerColor={!searching && filter !== 'ALL' ? 'color-mix(in srgb, var(--primary-text) 25%, transparent)' : undefined}
              onClick={() => {
                if (!searching) return setMenu('filter');
                setSearching(false);
                setQuery('');
              }}
            />
            {menu === 'filter' && (
              <GlassPopoverMenu align="end" onDismiss={() => setMenu(null)}>
                {FILTERS.filter(([f]) => (f !== 'TYPE' || settings.incomeTracking) && (f !== 'ACCOUNT' || accounts.length > 0)).map(([f, label]) => (
                  <GlassPopoverRow
                    key={f}
                    title={label}
                    selected={filter === f}
                    onClick={() => {
                      setFilter(f);
                      if (f === 'CATEGORY' && categoryFilter == null) setCategoryFilter(categories[0]?.id ?? null);
                      setMenu(null);
                    }}
                  />
                ))}
              </GlassPopoverMenu>
            )}
          </div>
        </div>

        {!searching && (filter === 'CATEGORY' || filter === 'ACCOUNT' || filter === 'DATE' || filter === 'TYPE') && (
          <div className="hscroll" style={{ padding: '4px 16px' }}>
            {filter === 'CATEGORY' && categories.map((c) => (
              <DimeChoicePill key={c.id} label={`${c.emoji} ${c.name}`} selected={categoryFilter === c.id} onClick={() => setCategoryFilter(c.id)} />
            ))}
            {filter === 'ACCOUNT' && (
              <>
                {accounts.map((a) => (
                  <DimeChoicePill key={a.id} label={`${a.type.emoji} ${a.name}`} selected={accountFilter === a.id} onClick={() => setAccountFilterId(a.id)} />
                ))}
                <DimeChoicePill label={NO_ACCOUNT} selected={accountFilter === ON_NO_ACCOUNT} onClick={() => setAccountFilterId(ON_NO_ACCOUNT)} />
              </>
            )}
            {filter === 'DATE' && PERIODS.filter((p) => p.key !== 'ALL').map((p) => (
              <DimeChoicePill key={p.key} label={p.label} selected={dateFilter === p.key} onClick={() => setDateFilter(p.key)} />
            ))}
            {filter === 'TYPE' && <GlassSegmentedPicker value={typeFilter} options={TYPE_OPTIONS} onSelect={setTypeFilter} />}
          </div>
        )}
      </div>

      {transactions.length === 0 && transfers.length === 0 && !searching ? (
        <EmptyPage icon="ic_sf_tray" title="No transactions yet" />
      ) : searching && !q ? (
        centered(<DimeEmptyState icon="ic_search" title="Search by note, category, amount or date" />)
      ) : (
        <div style={{ padding: '4px 20px var(--tab-clearance)' }}>
          {!isFiltered && (
            <div style={{ minHeight: 225, paddingBottom: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <div className="row" style={{ gap: 8 }}>
                <div>
                  {/* A button like the period beside it, unless there's nothing to switch to. */}
                  {summaryModes.length > 1 ? (
                    <GlassCapsuleButton
                      title={heading}
                      trailingIcon="ic_sf_chevron_up_chevron_down"
                      fontSize={20}
                      onClick={() => setMenu('mode')}
                    />
                  ) : (
                    <span style={{ fontSize: 20, fontWeight: 500, color: 'var(--subtitle-text)' }}>{heading}</span>
                  )}
                  {menu === 'mode' && (
                    <GlassPopoverMenu onDismiss={() => setMenu(null)}>
                      {SUMMARY_MODES.filter((m) => summaryModes.includes(m.key)).map((m) => (
                        <GlassPopoverRow key={m.key} title={m.menu} selected={m.key === mode} onClick={() => { setMode(m.key); setMenu(null); }} />
                      ))}
                    </GlassPopoverMenu>
                  )}
                </div>
                {mode !== 'LEFT_TODAY' && (
                  <div>
                    <GlassCapsuleButton
                      title={PERIODS.find((p) => p.key === selectedPeriod)!.subtitle}
                      trailingIcon="ic_sf_chevron_up_chevron_down"
                      fontSize={20}
                      onClick={() => setMenu('period')}
                    />
                    {menu === 'period' && (
                      <GlassPopoverMenu onDismiss={() => setMenu(null)}>
                        {PERIODS.map((p) => (
                          <GlassPopoverRow key={p.key} title={p.subtitle} selected={p.key === selectedPeriod} onClick={() => { setSelectedPeriod(p.key); setMenu(null); }} />
                        ))}
                      </GlassPopoverMenu>
                    )}
                  </div>
                )}
              </div>
              <DimeDualAmountText
                prefix={hero.prefix}
                digits={hero.digits}
                fontSize={65}
                digitColor={overToday ? 'var(--alert-red)' : 'var(--primary-text)'}
                onClick={() => summaryModes.length > 1 && setMode(summaryModes[(summaryModes.indexOf(mode) + 1) % summaryModes.length])}
              />
              {mode === 'NET_TOTAL' && (income > 0 || expense > 0) && (
                <div className="row" style={{ gap: 8, paddingBottom: 12, fontSize: 20, fontWeight: 500 }}>
                  <span style={{ color: 'var(--income-green)' }}>{formatCurrency(income, currency, true)}</span>
                  <span style={{ width: 1.7, height: 15, borderRadius: 9, background: 'var(--outline)' }} />
                  <span style={{ color: 'var(--alert-red)' }}>{formatCurrency(-expense, currency)}</span>
                </div>
              )}
              {startedBudget != null && mode === 'LEFT_TODAY' && startedBudget.cycleEnd > today && (
                <div className="ellipsis" style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)', paddingBottom: 12, maxWidth: '100%' }}>
                  {`${formatCurrency(Math.abs(startedBudget.remaining), currency)}${startedBudget.isOverBudget ? ' over budget' : ' left'} until ${formatShortDate(startedBudget.cycleEnd)}`}
                </div>
              )}
            </div>
          )}

          {found && days.length > 0 && (
            <div style={{ padding: '8px 0 12px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div className="ellipsis" style={{ fontSize: 20, fontWeight: 500, color: 'var(--subtitle-text)', maxWidth: '100%' }}>
                {found.title}
              </div>
              {found.hasEntries && (
                <DimeDualAmountText
                  {...splitCurrency(found.income - found.spent, currency, true)}
                  fontSize={44}
                  digitColor={found.isOwn ? 'var(--primary-text)' : 'var(--subtitle-text)'}
                />
              )}
              {found.income > 0 && found.spent > 0 && (
                <div className="row" style={{ gap: 8, fontSize: 20, fontWeight: 500 }}>
                  <span style={{ color: found.isOwn ? 'var(--income-green)' : 'var(--subtitle-text)' }}>{formatCurrency(found.income, currency, true)}</span>
                  <span style={{ width: 1.7, height: 15, borderRadius: 9, background: 'var(--outline)' }} />
                  <span style={{ color: found.isOwn ? 'var(--alert-red)' : 'var(--subtitle-text)' }}>{formatCurrency(-found.spent, currency)}</span>
                </div>
              )}
            </div>
          )}

          {showUpcoming && (
            <section style={{ marginBottom: 20 }}>
              <DayHeader title="UPCOMING" total={netText(upcoming)} style={{ padding: '12px 10px 0' }} />
              {upcoming.map((t) => (
                <EntryRow key={`${t.templateId ?? t.id}_${t.dateEpochDay}`} tx={t} future onClick={() => handleEdit(t)} />
              ))}
            </section>
          )}

          {days.length === 0 && !showUpcoming ? (
            <DimeEmptyState
              icon="ic_sf_tray"
              title={filter === 'UPCOMING' ? 'No upcoming transactions' : 'No transactions yet'}
              actionLabel={filter === 'ALL' ? 'Add Transaction' : undefined}
              onAction={onAdd}
            />
          ) : (
            days.slice(0, shownDays).map(({ day, title, total, items, moves }) => (
              <section key={day} style={{ marginBottom: 20 }}>
                <DayHeader title={title} total={total} style={{ padding: '12px 10px 0' }} />
                {items.map((t) => {
                  const target = transactionsById.get(t.id) ?? t;
                  const future = day > today;
                  const preview = isPreview(t);
                  return (
                    <LogEntryRow
                      key={`${t.id}_${t.dateEpochDay}`}
                      tx={t}
                      category={categoriesById.get(t.categoryId) ?? OTHER_CATEGORY}
                      currency={currency}
                      showPlusMinusSign={settings.showPlusMinusSign}
                      hapticsEnabled={settings.hapticsEnabled}
                      future={future}
                      accountName={t.accountId != null ? accountNames.get(t.accountId) : undefined}
                      canLog={!future && canLogAgain(target, categoriesById)}
                      canDelete={!future && !preview}
                      // A repeating entry's next date isn't an entry yet: swiping it would delete the one it repeats from.
                      canSwipe={!preview}
                      onEdit={handleEdit}
                      onLogAgain={handleLogAgain}
                      onDelete={handleDeleteRow}
                      onSwipeDelete={handleSwipeDelete}
                    />
                  );
                })}
                {moves.map((t) => (
                  <TransactionRow
                    key={`move_${t.id}`}
                    title={`${nameOf(accounts, t.fromAccountId)} → ${nameOf(accounts, t.toAccountId)}`}
                    subtitle="Transfer"
                    amount={formatCurrency(t.amount, currency)}
                    amountColor="var(--subtitle-text)"
                    icon={<CategoryIcon transfer />}
                    onClick={() => setUndoing(t)}
                  />
                ))}
              </section>
            ))
          )}
        </div>
      )}

      {deleting && (
        <DeleteDialog
          title={deleting.type === 'INCOME' ? 'Delete Income?' : 'Delete Expense?'}
          message={deleting.debtId != null ? 'It belongs to a debt, which changes with it. You can undo this right after deleting.' : 'You can undo this right after deleting.'}
          onDismiss={() => setDeleting(null)}
          onDelete={() => { const t = deleting; setDeleting(null); deleteWithUndo(t); }}
        />
      )}
      {undoing && <UndoTransferDialog transfer={undoing} onDismiss={() => setUndoing(null)} />}
    </div>
  );
};
