import React, { useEffect, useMemo, useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { Transaction, TransactionType, Transfer, TimePeriod } from '../types';
import {
  buildUpcomingPreviewList,
  epochDayToIso,
  epochDayToYmd,
  filterByPeriod,
  formatCurrency,
  formatDayHeading,
  formatFullDate,
  isOwnEntry,
  periodRange,
  splitCurrency
} from '../analytics';
import { EmptyPage } from '../components/Cards';
import { PERIODS, SUMMARY_MODES, TYPE_OPTIONS } from '../labels';
import { EntryRow, nameOf, UndoTransferDialog } from '../components/Entries';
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
  TransactionRow,
  DeleteDialog
} from '../components/DimePrimitives';

type Filter = 'ALL' | 'CATEGORY' | 'DATE' | 'TYPE' | 'RECURRING' | 'UPCOMING';
const FILTERS: [Filter, string, string][] = [
  ['ALL', 'All Logs', ''],
  ['CATEGORY', 'By Category', 'by category'],
  ['DATE', 'By Date', 'by date'],
  ['TYPE', 'By Type', 'by type'],
  ['RECURRING', 'Recurring', 'recurring'],
  ['UPCOMING', 'Upcoming', 'upcoming']
];

export const LogScreen: React.FC<{ onAdd: () => void; onEdit: (tx: Transaction) => void }> = ({ onAdd, onEdit }) => {
  const {
    transactions, transactionsById, categories, categoriesById, transfers, accounts,
    settings, updateSettings, currency, today, selectedPeriod, setSelectedPeriod, deleteTransaction, showToast
  } = useBarya();
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const deleteWithUndo = (t: Transaction) => {
    const undo = deleteTransaction(t.id);
    showToast('Transaction deleted', undo ?? undefined);
  };

  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<number | null>(null);
  const [dateFilter, setDateFilter] = useState<TimePeriod>('MONTH');
  const [typeFilter, setTypeFilter] = useState<TransactionType>('EXPENSE');
  const [menu, setMenu] = useState<'filter' | 'mode' | 'period' | null>(null);
  const [undoing, setUndoing] = useState<Transfer | null>(null);

  const monday = settings.startWeekOnMonday;
  const mode = settings.incomeTracking ? settings.logSummaryMode : 'TOTAL_SPENT';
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

  const visible = useMemo(() => {
    if (searching) {
      if (!q) return [];
      const maybeAmount = /^[\d.-]+$/.test(q);
      const maybeDate = /^[\d-]+$/.test(q);
      return past.filter((t) =>
        t.note.toLowerCase().includes(q) ||
        (categoriesById.get(t.categoryId)?.name ?? '').toLowerCase().includes(q) ||
        (maybeAmount && t.amount.toFixed(2).includes(q)) ||
        (maybeDate && epochDayToIso(t.dateEpochDay).includes(q)));
    }
    switch (filter) {
      case 'UPCOMING': return upcoming;
      case 'DATE': return filterByPeriod(past, dateFilter, today, monday);
      case 'CATEGORY': return past.filter((t) => categoryFilter == null || t.categoryId === categoryFilter);
      case 'TYPE': return past.filter((t) => t.type === typeFilter);
      case 'RECURRING': return past.filter((t) => t.repeatCycle !== 'NONE' || t.templateId != null);
      default: return past;
    }
  }, [searching, q, filter, past, upcoming, categoriesById, dateFilter, categoryFilter, typeFilter, today, monday]);

  const visibleTransfers = useMemo(() => {
    const done = transfers.filter((t) => t.dateEpochDay <= today);
    if (searching) {
      return q ? done.filter((t) => `transfer ${nameOf(accounts, t.fromAccountId)} ${nameOf(accounts, t.toAccountId)}`.toLowerCase().includes(q)) : [];
    }
    if (filter === 'ALL') return done;
    if (filter !== 'DATE') return [];
    const range = periodRange(dateFilter, today, monday);
    return range ? done.filter((t) => t.dateEpochDay >= range[0] && t.dateEpochDay <= range[1]) : done;
  }, [transfers, accounts, searching, q, filter, dateFilter, today, monday]);

  const netText = (list: Transaction[]) => {
    const counted = list.filter((t) => isOwnEntry(t, categoriesById));
    if (!counted.length) return '';
    const net = counted.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
    return formatCurrency(net, currency, net > 0.005);
  };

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
    return [...map.entries()].sort((a, b) => (ascending ? a[0] - b[0] : b[0] - a[0]));
  }, [visible, visibleTransfers, searching, filter]);

  // Long histories are drawn in parts, so opening the tab stays quick.
  const [shownDays, setShownDays] = useState(40);
  useEffect(() => setShownDays(40), [searching, q, filter, categoryFilter, dateFilter, typeFilter]);
  useEffect(() => {
    if (shownDays >= days.length) return;
    const onScroll = () => {
      if (window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 1200) setShownDays((n) => n + 40);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [shownDays, days.length]);

  const dayTitle = (d: number) =>
    (Math.abs(d - today) > 1 && epochDayToYmd(d).year !== epochDayToYmd(today).year ? formatFullDate(d) : formatDayHeading(d, today)).toUpperCase();

  const edit = (t: Transaction) => onEdit(transactionsById.get(t.id) ?? t);

  const hero = splitCurrency(mode === 'TOTAL_SPENT' ? expense : mode === 'TOTAL_INCOME' ? income : income - expense, currency, mode === 'NET_TOTAL');
  const setMode = (next: typeof mode) => updateSettings((s) => ({ ...s, logSummaryMode: next }));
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
                    onClick={() => { setFilter('ALL'); setCategoryFilter(null); }}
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
                {FILTERS.filter(([f]) => f !== 'TYPE' || settings.incomeTracking).map(([f, label]) => (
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

        {!searching && (filter === 'CATEGORY' || filter === 'DATE' || filter === 'TYPE') && (
          <div className="hscroll" style={{ padding: '4px 16px' }}>
            {filter === 'CATEGORY' && categories.map((c) => (
              <DimeChoicePill key={c.id} label={`${c.emoji} ${c.name}`} selected={categoryFilter === c.id} onClick={() => setCategoryFilter(c.id)} />
            ))}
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
          {!searching && filter === 'ALL' && (
            <div style={{ minHeight: 225, paddingBottom: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <div className="row" style={{ gap: 8 }}>
                <div>
                  {/* A button like the period beside it; without income there's nothing to switch to. */}
                  {settings.incomeTracking ? (
                    <GlassCapsuleButton
                      title={SUMMARY_MODES.find((m) => m.key === mode)!.heading}
                      trailingIcon="ic_sf_chevron_up_chevron_down"
                      fontSize={20}
                      onClick={() => setMenu('mode')}
                    />
                  ) : (
                    <span style={{ fontSize: 20, fontWeight: 500, color: 'var(--subtitle-text)' }}>{SUMMARY_MODES.find((m) => m.key === mode)!.heading}</span>
                  )}
                  {menu === 'mode' && (
                    <GlassPopoverMenu onDismiss={() => setMenu(null)}>
                      {SUMMARY_MODES.map((m) => (
                        <GlassPopoverRow key={m.key} title={m.menu} selected={m.key === mode} onClick={() => { setMode(m.key); setMenu(null); }} />
                      ))}
                    </GlassPopoverMenu>
                  )}
                </div>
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
              </div>
              <DimeDualAmountText
                prefix={hero.prefix}
                digits={hero.digits}
                fontSize={65}
                onClick={() => settings.incomeTracking && setMode(mode === 'TOTAL_SPENT' ? 'NET_TOTAL' : mode === 'NET_TOTAL' ? 'TOTAL_INCOME' : 'TOTAL_SPENT')}
              />
              {mode === 'NET_TOTAL' && (income > 0 || expense > 0) && (
                <div className="row" style={{ gap: 8, paddingBottom: 12, fontSize: 20, fontWeight: 500 }}>
                  <span style={{ color: 'var(--income-green)' }}>{formatCurrency(income, currency, true)}</span>
                  <span style={{ width: 1.7, height: 15, borderRadius: 9, background: 'var(--outline)' }} />
                  <span style={{ color: 'var(--alert-red)' }}>{formatCurrency(-expense, currency)}</span>
                </div>
              )}
            </div>
          )}

          {showUpcoming && (
            <section style={{ marginBottom: 20 }}>
              <DayHeader title="UPCOMING" total={netText(upcoming)} style={{ padding: '12px 10px 0' }} />
              {upcoming.map((t) => (
                <EntryRow key={`${t.templateId ?? t.id}_${t.dateEpochDay}`} tx={t} future onClick={() => edit(t)} />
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
            days.slice(0, shownDays).map(([day, { items, moves }]) => (
              <section key={day} style={{ marginBottom: 20 }}>
                <DayHeader title={dayTitle(day)} total={netText(items)} style={{ padding: '12px 10px 0' }} />
                {items.map((t) => (
                  <EntryRow
                    key={t.id}
                    tx={t}
                    future={day > today}
                    onClick={() => edit(t)}
                    // A repeating entry's next date isn't an entry yet: swiping it would delete the one it repeats from.
                    onSwipeDelete={isPreview(t) ? undefined : (sure) => (sure && t.debtId == null ? deleteWithUndo(t) : setDeleting(t))}
                  />
                ))}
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
