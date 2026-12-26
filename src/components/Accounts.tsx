import React, { useEffect, useMemo, useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { Account, AccountType, accountTypeKey, CATEGORY_COLORS, Goal, GoalMove, MONEY_SOURCES, SYSTEM_KEY_HELD, Transaction, TransactionType, Transfer } from '../types';
import { amountInputText, buildUpcomingPreviewList, epochDayToYmd, formatCurrency, formatDayHeading, formatShortDate, groupThousands, parseAmountInput, roundToCents, splitCurrency } from '../analytics';
import { REPEAT_SHORT } from '../labels';
import { AddTransactionSheet } from './AddTransactionSheet';
import { nameOf, OTHER_CATEGORY, UndoTransferDialog } from './Entries';
import {
  AmountField,
  CategoryEmojiTile,
  CategoryIcon,
  DateRow,
  DayHeader,
  DeleteDialog,
  DimeAlertDialog,
  DimeDatePickerDialog,
  DimeDualAmountText,
  DimeGlassCircleButton,
  DimeSheet,
  DropdownRow,
  EmojiPicker,
  FormCard,
  FormDivider,
  FormNote,
  GlassPopoverRow,
  SheetHeader,
  SwitchRow,
  TextRow,
  TransactionRow
} from './DimePrimitives';

const RECENT_TRANSFERS = 5;
const CARD_ACCOUNTS = 2;
const TYPE_EMOJIS = ['👛', '💼', '💰', '🪙', '💎', '📈', '🏠', '🚗', '✈️', '🎓', '🎁', '🧾'];
const tint = (pct: number) => `color-mix(in srgb, var(--primary-text) ${pct}%, transparent)`;

export const EMPTY_ACCOUNT: Account = { id: 0, name: '', type: { label: 'Cash', emoji: '💵', source: 'CASH' }, balance: 0, colorHex: 0xFF279AF4, lastDigits: '', isHeld: false, included: true };

/** Counted in the totals, budgets and insights: the eye wasn't closed on it. */
export const isIncluded = (a: Account) => a.included !== false;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function transferDay(day: number, today: number) {
  if (day === today) return 'Today';
  if (day === today - 1) return 'Yesterday';
  const d = epochDayToYmd(day);
  const t = epochDayToYmd(today);
  return d.year === t.year ? `${DAYS[d.dow]}, ${d.day} ${MONTHS[d.month - 1]}` : `${d.day} ${MONTHS[d.month - 1]} ${d.year}`;
}

const Tile: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ width: 44, height: 44, borderRadius: 14, background: tint(8), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>{children}</span>
);

/**
 * Budgets' small accounts card: the total, a shortcut to move money, and the first accounts. Tapping it opens
 * [AccountsSheet] with everything else.
 */
export const AccountsCard: React.FC<{ onOpen: () => void; onNewAccount: () => void; onMoveMoney: () => void }> = ({ onOpen, onNewAccount, onMoveMoney }) => {
  const { accounts, currency } = useBarya();
  if (!accounts.length) {
    return (
      <button type="button" className="dime-insights-card pressable-card row" style={{ padding: '12px 16px', gap: 12, textAlign: 'left' }} onClick={onNewAccount}>
        <Tile>👛</Tile>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="ellipsis" style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>Add an account</span>
          <span className="ellipsis" style={{ display: 'block', fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>Cash, cards and e-wallets</span>
        </span>
        <DimeIcon name="ic_sf_plus" size={16} color="var(--subtitle-text)" />
      </button>
    );
  }
  // The eye leaves an account out of the total; managed money is shown apart from the user's own.
  const counted = accounts.filter(isIncluded);
  const heldTotal = counted.filter((a) => a.isHeld).reduce((s, a) => s + a.balance, 0);
  const hiddenCount = accounts.length - counted.length;
  const parts: string[] = [];
  if (Math.abs(heldTotal) > 0.005) parts.push(`${formatCurrency(heldTotal, currency)} managed for others`);
  if (hiddenCount > 0) parts.push(hiddenCount === 1 ? '1 account excluded' : `${hiddenCount} accounts excluded`);
  const total = splitCurrency(counted.reduce((s, a) => s + a.balance, 0), currency);
  const chip: React.CSSProperties = { background: tint(6), borderRadius: 14 };
  return (
    <div className="dime-insights-card pressable-card" style={{ position: 'relative', padding: '12px 12px 12px 16px' }}>
      <button type="button" aria-label="Open accounts" onClick={onOpen} style={{ position: 'absolute', inset: 0, borderRadius: 22 }} />
      <div className="row" style={{ position: 'relative', pointerEvents: 'none' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 4, fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>
            Accounts <DimeIcon name="ic_sf_chevron_right" size={10} style={{ width: 6 }} />
          </div>
          <DimeDualAmountText {...total} fontSize={28} fontWeight={600}  />
          {parts.length > 0 && (
            <div className="ellipsis" style={{ fontSize: 14, fontWeight: 500, color: 'var(--subtitle-text)' }}>{parts.join(' · ')}</div>
          )}
        </div>
        {accounts.length > 1 ? (
          <DimeGlassCircleButton icon="ic_sf_arrow_left_arrow_right" label="Move Money" iconSize={18} style={{ pointerEvents: 'auto' }} onClick={onMoveMoney} />
        ) : (
          // With one account the total is its balance, so its name is enough.
          <span className="ellipsis" style={{ maxWidth: 160, padding: '0 4px 0 12px', fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>{accounts[0].type.emoji} {accounts[0].name}</span>
        )}
      </div>
      {accounts.length > 1 && (
        <div style={{ position: 'relative', pointerEvents: 'none', display: 'flex', gap: 8, padding: '12px 4px 0 0' }}>
          {accounts.slice(0, CARD_ACCOUNTS).map((a) => (
            <div key={a.id} className="row" style={{ ...chip, flex: 1, minWidth: 0, gap: 8, padding: '8px 10px' }}>
              <span style={{ fontSize: 17 }}>{a.type.emoji}</span>
              <span style={{ minWidth: 0 }}>
                <span className="ellipsis" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--subtitle-text)' }}>{a.name}</span>
                <span className="ellipsis" style={{ display: 'block', fontSize: 15, fontWeight: 600, color: a.balance < 0 ? 'var(--alert-red)' : undefined }}>{formatCurrency(a.balance, currency)}</span>
              </span>
            </div>
          ))}
          {accounts.length > CARD_ACCOUNTS && (
            <div className="row" style={{ ...chip, padding: '0 12px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>+{accounts.length - CARD_ACCOUNTS}</div>
          )}
        </div>
      )}
    </div>
  );
};

export const AccountRow: React.FC<{ account: Account; onClick: () => void; onToggleIncluded?: () => void }> = ({ account, onClick, onToggleIncluded }) => {
  const { currency } = useBarya();
  const included = isIncluded(account);
  const base = account.lastDigits ? `${account.type.label} •••• ${account.lastDigits}` : account.type.label;
  const sub = [base, ...(account.isHeld ? ['Managed'] : []), ...(included ? [] : ['Excluded'])].join(' · ');
  return (
    <div className="row" style={{ width: '100%' }}>
      <button type="button" className="row pressable-row" onClick={onClick} style={{ flex: 1, minWidth: 0, gap: 12, padding: onToggleIncluded ? '6px 0 6px 16px' : '6px 16px', minHeight: 64, textAlign: 'left', color: 'var(--primary-text)' }}>
        <Tile>{account.type.emoji}</Tile>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="ellipsis" style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>{account.name}</span>
          <span className="ellipsis" style={{ display: 'block', marginTop: 2, fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{sub}</span>
        </span>
        <span style={{ fontSize: 17, fontWeight: 600, whiteSpace: 'nowrap', color: !included ? 'var(--subtitle-text)' : account.balance < 0 ? 'var(--alert-red)' : undefined }}>
          {formatCurrency(account.balance, currency)}
        </span>
      </button>
      {onToggleIncluded && (
        <button
          type="button"
          className="pressable"
          aria-label={included ? 'Exclude from totals and budgets' : 'Include in totals and budgets'}
          onClick={onToggleIncluded}
          style={{ width: 48, height: 48, marginRight: 4, flexShrink: 0, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--subtitle-text)' }}
        >
          <DimeIcon name={included ? 'ic_sf_eye' : 'ic_sf_eye_slash'} size={22} />
        </button>
      )}
    </div>
  );
};

export const AddAccountRow: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button type="button" className="row" onClick={onClick} style={{ width: '100%', gap: 12, padding: '6px 16px', minHeight: 64, textAlign: 'left', color: 'var(--primary-text)' }}>
    <Tile><span style={{ fontSize: 28, fontWeight: 500 }}>+</span></Tile>
    <span style={{ fontSize: 17, fontWeight: 500 }}>Add Account</span>
  </button>
);

const Line: React.FC<{ start: number }> = ({ start }) => <div style={{ height: 0.5, marginLeft: start, background: 'var(--form-divider)' }} />;

/** Every account (tap one for its history), adding one, moving money, and the transfers made so far. */
export const AccountsSheet: React.FC<{ onDismiss: () => void; onEdit: (a: Account) => void; onMoveMoney: () => void }> = ({ onDismiss, onEdit, onMoveMoney }) => {
  const { accounts, transfers, goals, debtSummary, currency, today, saveAccount } = useBarya();
  const [undoing, setUndoing] = useState<Transfer | null>(null);
  const [all, setAll] = useState(false);
  // By id, so the open page follows changes to its account, and closes when it's deleted.
  const [openId, setOpenId] = useState<number | null>(null);
  const openAccount = openId != null ? accounts.find((a) => a.id === openId) ?? null : null;
  const money = (v: number) => formatCurrency(v, currency);
  const accountsTotal = accounts.filter(isIncluded).reduce((s, a) => s + a.balance, 0);
  const heldForOthers = accounts.filter((a) => a.isHeld && isIncluded(a)).reduce((s, a) => s + a.balance, 0);
  const inGoals = goals.reduce((s, g) => s + g.savedAmount, 0);
  const netDebts = debtSummary.netPosition;
  // Net Worth and what goes into it, one line each, amounts lined up on the right.
  const parts: [string, number][] = [];
  if (Math.abs(heldForOthers) > 0.005) parts.push(['Managed funds', -heldForOthers]);
  if (inGoals > 0.005) parts.push(['In goals', inGoals]);
  if (Math.abs(netDebts) > 0.005) parts.push(['Net debts', netDebts]);
  const netWorth = accountsTotal + parts.reduce((s, [, v]) => s + v, 0);
  const card: React.CSSProperties = { borderRadius: 22, background: tint(5), flexShrink: 0 };
  const shown = all ? transfers : transfers.slice(0, RECENT_TRANSFERS);
  const line = (label: string, value: number, strong: boolean, signed: boolean) => (
    <div className="row" style={{ gap: 12, fontSize: strong ? 17 : 15, fontWeight: strong ? 600 : 500 }}>
      <span style={{ flex: 1, color: strong ? 'var(--primary-text)' : 'var(--subtitle-text)' }}>{label}</span>
      <span style={{ whiteSpace: 'nowrap', color: strong ? 'var(--primary-text)' : value < 0 ? 'var(--alert-red)' : 'var(--subtitle-text)' }}>
        {signed ? formatCurrency(value, currency, true) : money(value)}
      </span>
    </div>
  );

  return (
    <DimeSheet onDismiss={onDismiss}>
      <div style={{ padding: '20px 20px 16px' }}>
        <SheetHeader title="Accounts" onClose={onDismiss} trailing={<DimeGlassCircleButton icon="ic_sf_plus" label="New Account" iconSize={18} onClick={() => onEdit(EMPTY_ACCOUNT)} />} />
        <div style={{ marginTop: 16, maxHeight: '65dvh', overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ padding: '0 4px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Total Balance</div>
            <DimeDualAmountText {...splitCurrency(accountsTotal, currency)} fontSize={34} fontWeight={600}  />
          </div>
          {parts.length > 0 && (
            <div style={{ ...card, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {line('Net Worth', netWorth, true, false)}
              <div style={{ height: 0.5, background: 'var(--form-divider)' }} />
              {line('Accounts', accountsTotal, false, false)}
              {parts.map(([label, value]) => <React.Fragment key={label}>{line(label, value, false, true)}</React.Fragment>)}
            </div>
          )}
          {accounts.length > 0 && (
            <div style={{ ...card, padding: '6px 0' }}>
              {accounts.map((a, i) => (
                <React.Fragment key={a.id}>
                  {i > 0 && <Line start={72} />}
                  <AccountRow account={a} onClick={() => setOpenId(a.id)} onToggleIncluded={() => saveAccount({ ...a, included: !isIncluded(a) })} />
                </React.Fragment>
              ))}
            </div>
          )}
          {accounts.length > 1 && <button type="button" className="dime-btn glass" style={{ flexShrink: 0 }} onClick={onMoveMoney}>Move Money</button>}
          {transfers.length > 0 && (
            <div style={{ ...card, padding: '16px 0 8px' }}>
              <div style={{ padding: '0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Transfers</div>
              {shown.map((t, i) => (
                <React.Fragment key={t.id}>
                  {i > 0 && <Line start={16} />}
                  <button type="button" className="row pressable-row" aria-label="Undo transfer" onClick={() => setUndoing(t)} style={{ width: '100%', gap: 12, minHeight: 60, padding: '6px 16px', textAlign: 'left' }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="ellipsis" style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>{nameOf(accounts, t.fromAccountId)} → {nameOf(accounts, t.toAccountId)}</span>
                      <span style={{ fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{transferDay(t.dateEpochDay, today)}</span>
                    </span>
                    <span style={{ fontSize: 17, fontWeight: 600 }}>{money(t.amount)}</span>
                  </button>
                </React.Fragment>
              ))}
              {transfers.length > RECENT_TRANSFERS && (
                <div style={{ padding: '6px 16px' }}>
                  <button type="button" className="dime-btn glass" onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${transfers.length}`}</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {openAccount && (
        <AccountPage
          account={openAccount}
          onDismiss={() => setOpenId(null)}
          onEdit={() => onEdit(openAccount)}
          onMoveMoney={onMoveMoney}
        />
      )}
      {undoing && <UndoTransferDialog transfer={undoing} onDismiss={() => setUndoing(null)} />}
    </DimeSheet>
  );
};

type AccountEvent =
  | { kind: 'entry'; key: string; epochDay: number; atMillis: number; amount: number; tx: Transaction }
  | { kind: 'transfer'; key: string; epochDay: number; atMillis: number; amount: number; transfer: Transfer; into: boolean }
  | { kind: 'goal'; key: string; epochDay: number; atMillis: number; amount: number; move: GoalMove };

function accountDetails(account: Account): string {
  const base = account.lastDigits ? `${account.type.label} •••• ${account.lastDigits}` : account.type.label;
  return [base, ...(account.isHeld ? ['Managed'] : []), ...(isIncluded(account) ? [] : ['Excluded'])].join(' · ');
}

/** One account: its balance, matching that with the real one, and everything that moved its money. */
const AccountPage: React.FC<{
  account: Account;
  onDismiss: () => void;
  onEdit: () => void;
  onMoveMoney: () => void;
}> = ({ account, onDismiss, onEdit, onMoveMoney }) => {
  const { accounts, transactions, transfers, goals, goalMoves, categoriesById, settings, currency, today } = useBarya();
  const [matching, setMatching] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [undoing, setUndoing] = useState<Transfer | null>(null);
  const signed = (v: number) => formatCurrency(v, currency, true);
  const goalsById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);

  const coming = useMemo(
    () => (settings.showUpcomingLogs ? buildUpcomingPreviewList(transactions, today).filter((t) => t.accountId === account.id) : []),
    [account.id, transactions, today, settings.showUpcomingLogs]
  );

  const days = useMemo(() => {
    const events: AccountEvent[] = [];
    for (const tx of transactions) {
      if (tx.accountId === account.id && tx.dateEpochDay <= today) {
        events.push({ kind: 'entry', key: `tx_${tx.id}`, epochDay: tx.dateEpochDay, atMillis: tx.createdAtMillis, amount: tx.type === 'INCOME' ? tx.amount : -tx.amount, tx });
      }
    }
    for (const tr of transfers) {
      if (tr.dateEpochDay > today) continue;
      if (tr.fromAccountId === account.id) {
        events.push({ kind: 'transfer', key: `out_${tr.id}`, epochDay: tr.dateEpochDay, atMillis: tr.createdAtMillis, amount: -tr.amount, transfer: tr, into: false });
      }
      if (tr.toAccountId === account.id) {
        events.push({ kind: 'transfer', key: `in_${tr.id}`, epochDay: tr.dateEpochDay, atMillis: tr.createdAtMillis, amount: tr.amount, transfer: tr, into: true });
      }
    }
    for (const move of goalMoves) {
      if (move.accountId === account.id && move.dateEpochDay <= today) {
        events.push({ kind: 'goal', key: `goal_${move.id}`, epochDay: move.dateEpochDay, atMillis: move.createdAtMillis, amount: -move.amount, move });
      }
    }
    events.sort((a, b) => b.epochDay - a.epochDay || b.atMillis - a.atMillis);
    const grouped: { epochDay: number; net: number; events: AccountEvent[] }[] = [];
    for (const ev of events) {
      const last = grouped[grouped.length - 1];
      if (last && last.epochDay === ev.epochDay) {
        last.events.push(ev);
        last.net = roundToCents(last.net + ev.amount);
      } else {
        grouped.push({ epochDay: ev.epochDay, net: roundToCents(ev.amount), events: [ev] });
      }
    }
    return grouped;
  }, [account.id, transactions, transfers, goalMoves, today]);

  const overdrawn = roundToCents(account.balance) < 0;
  const renderEntry = (tx: Transaction, future: boolean) => {
    const category = categoriesById.get(tx.categoryId) ?? OTHER_CATEGORY;
    const repeats = tx.repeatCycle !== 'NONE' || tx.templateId != null;
    const flow = tx.type === 'INCOME' ? tx.amount : -tx.amount;
    const subtitle = future
      ? `${category.name} · ${formatShortDate(tx.dateEpochDay)}`
      : repeats && !tx.note.trim()
        ? tx.templateId != null ? 'Recurring' : REPEAT_SHORT[tx.repeatCycle]
        : category.name;
    const amountColor = category.systemKey === SYSTEM_KEY_HELD
      ? 'var(--subtitle-text)'
      : tx.type === 'INCOME'
        ? 'var(--income-green)'
        : 'var(--primary-text)';
    return (
      <TransactionRow
        key={future ? `coming_${tx.id}_${tx.dateEpochDay}` : `tx_${tx.id}`}
        title={tx.note.trim() || category.name}
        subtitle={subtitle}
        amount={signed(flow)}
        amountColor={amountColor}
        icon={<CategoryIcon category={category} future={future} repeating={repeats} />}
        future={future}
        onClick={() => setEditingTx(future ? transactions.find((t) => t.id === tx.id) ?? tx : tx)}
      />
    );
  };

  return (
    <DimeSheet onDismiss={onDismiss}>
      <div style={{ padding: '20px 20px 16px' }}>
        <SheetHeader
          title={`${account.type.emoji} ${account.name}`}
          onClose={onDismiss}
          trailing={<DimeGlassCircleButton icon="ic_sf_pencil" label="Edit Account" iconSize={18} onClick={onEdit} />}
        />
        <div style={{ marginTop: 16, maxHeight: '68dvh', overflowY: 'auto', overscrollBehavior: 'contain' }}>
          <div style={{ padding: '0 4px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Balance</div>
            <DimeDualAmountText
              {...splitCurrency(account.balance, currency)}
              fontSize={34}
              fontWeight={600}
              symbolColor={overdrawn ? 'var(--alert-red)' : undefined}
              digitColor={overdrawn ? 'var(--alert-red)' : undefined}
            />
            <div className="ellipsis" style={{ fontSize: 15, color: 'var(--subtitle-text)' }}>{accountDetails(account)}</div>
          </div>
          <div className="row" style={{ gap: 12, marginTop: 16 }}>
            <button type="button" className="dime-btn glass" style={{ flex: 1 }} onClick={() => setMatching(true)}>Match Balance</button>
            {accounts.length > 1 && <button type="button" className="dime-btn glass" style={{ flex: 1 }} onClick={onMoveMoney}>Move Money</button>}
          </div>
          {coming.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <DayHeader title="UPCOMING" total={signed(coming.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : -t.amount), 0))} />
              {coming.map((tx) => renderEntry(tx, true))}
            </div>
          )}
          {days.map((day) => (
            <div key={day.epochDay} style={{ marginTop: 20 }}>
              <DayHeader title={formatDayHeading(day.epochDay, today).toUpperCase()} total={signed(day.net)} />
              {day.events.map((ev) => {
                if (ev.kind === 'entry') return renderEntry(ev.tx, false);
                if (ev.kind === 'transfer') {
                  return (
                    <TransactionRow
                      key={ev.key}
                      title={ev.into ? `From ${nameOf(accounts, ev.transfer.fromAccountId)}` : `To ${nameOf(accounts, ev.transfer.toAccountId)}`}
                      subtitle="Transfer"
                      amount={signed(ev.amount)}
                      amountColor="var(--subtitle-text)"
                      icon={<CategoryIcon transfer />}
                      onClick={() => setUndoing(ev.transfer)}
                    />
                  );
                }
                const goal: Goal | undefined = goalsById.get(ev.move.goalId);
                const goalName = goal?.name ?? 'Goal';
                return (
                  <div key={ev.key} className="dime-tx-row" style={{ cursor: 'default' }}>
                    <CategoryEmojiTile emoji={goal?.emoji ?? '🎯'} colorHex={goal?.colorHex ?? CATEGORY_COLORS[0]} size={41} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="ellipsis" style={{ fontSize: 17, fontWeight: 500, color: 'var(--primary-text)' }}>{ev.amount < 0 ? `To ${goalName}` : `From ${goalName}`}</div>
                      <div className="ellipsis" style={{ fontSize: 14, color: 'var(--subtitle-text)' }}>Goal</div>
                    </div>
                    <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--subtitle-text)', whiteSpace: 'nowrap' }}>{signed(ev.amount)}</span>
                  </div>
                );
              })}
            </div>
          ))}
          {days.length === 0 && coming.length === 0 && (
            <div style={{ padding: '32px 0', textAlign: 'center', fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>No activity yet</div>
          )}
        </div>
      </div>
      {matching && <MatchBalanceDialog account={account} onDismiss={() => setMatching(false)} />}
      {editingTx && <AddTransactionSheet editing={editingTx} onClose={() => setEditingTx(null)} />}
      {undoing && <UndoTransferDialog transfer={undoing} onDismiss={() => setUndoing(null)} />}
    </DimeSheet>
  );
};

/** Brings an account in line with what's really in it. */
const MatchBalanceDialog: React.FC<{ account: Account; onDismiss: () => void }> = ({ account, onDismiss }) => {
  const { categories, currency, matchBalance } = useBarya();
  const [typed, setTyped] = useState('');
  const [log, setLog] = useState(true);
  const money = (v: number) => formatCurrency(v, currency);
  const parsed = parseAmountInput(typed);
  const real = parsed != null ? roundToCents(parsed) : null;
  const difference = real != null ? roundToCents(real - account.balance) : 0;
  const less = difference < 0;

  let preview: string;
  if (real == null) {
    preview = `Barya shows ${money(account.balance)}.`;
  } else if (Math.abs(difference) <= 0.005) {
    preview = 'This matches what Barya shows.';
  } else {
    let suffix = '';
    if (log) {
      if (account.isHeld) {
        const type: TransactionType = less ? 'EXPENSE' : 'INCOME';
        const managed = categories.find((c) => c.systemKey === SYSTEM_KEY_HELD && c.type === type);
        suffix = ` It will be logged under ${managed?.name ?? 'Managed Funds'}.`;
      } else {
        suffix = less ? ' It will be logged as spending.' : ' It will be logged as income.';
      }
    }
    preview = `${money(Math.abs(difference))} ${less ? 'less' : 'more'} than Barya shows.${suffix}`;
  }

  return (
    <DimeAlertDialog
      title="Match Balance"
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Save"
      confirmDisabled={real == null || Math.abs(difference) <= 0.005}
      onConfirm={() => {
        if (real != null) matchBalance(account, real, log);
        onDismiss();
      }}
    >
      <div className="form-stack">
        <AmountField label="Real Balance" symbol={currency.symbol} value={typed} onChange={setTyped} allowNegative />
        <FormNote>{preview}</FormNote>
        <FormCard>
          <SwitchRow label="Log the Difference" checked={log} onChange={setLog} />
        </FormCard>
        {!log && <FormNote>The balance changes with no record.</FormNote>}
      </div>
    </DimeAlertDialog>
  );
};

const NewTypeDialog: React.FC<{ onDismiss: () => void; onCreate: (t: AccountType) => void }> = ({ onDismiss, onCreate }) => {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(TYPE_EMOJIS[0]);
  return (
    <DimeAlertDialog title="New Type" onDismiss={onDismiss} dismissLabel="Cancel" confirmLabel="Save" confirmDisabled={!name.trim()} onConfirm={() => onCreate({ label: name.trim(), emoji, source: null })}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <input className="dime-textfield" placeholder="Name" aria-label="Name" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
        <EmojiPicker selected={emoji} emojis={TYPE_EMOJIS} onSelect={setEmoji} />
      </div>
    </DimeAlertDialog>
  );
};

const moneyText = (value: number, symbol: string) =>
  `${value < -0.005 ? '-' : ''}${symbol}${groupThousands(amountInputText(Math.abs(value)))}`;

export const AccountEditor: React.FC<{
  initial: Account;
  /** The other accounts, whose own types can be picked again. */
  others: Account[];
  onDismiss: () => void;
  onSave: (a: Account) => void;
  onDelete?: () => void;
  /** Budgets that count this account alone; they count every account once it's deleted. */
  budgetsOnIt?: number;
  /** What the user still owes this managed account. */
  owedToIt?: number;
}> = ({ initial, others, onDismiss, onSave, onDelete, budgetsOnIt = 0, owedToIt = 0 }) => {
  const { accounts: savedAccounts, currency } = useBarya();
  // A saved account's balance follows its entries, and Match Balance corrects it. Welcome's accounts aren't saved yet,
  // so theirs can still be typed here.
  const saved = initial.id ? savedAccounts.find((a) => a.id === initial.id) : undefined;
  const [name, setName] = useState(initial.name);
  const [type, setType] = useState(initial.type);
  const [balance, setBalance] = useState(initial.id ? amountInputText(initial.balance) : '');
  const [digits, setDigits] = useState(initial.lastDigits);
  const [isHeld, setHeld] = useState(Boolean(initial.isHeld));
  // A new managed account starts left out of the totals and budgets; the user can count it.
  const [included, setIncluded] = useState(isIncluded(initial));
  const [dialog, setDialog] = useState<'type' | 'delete' | null>(null);
  const value = parseAmountInput(balance);
  const showsDigits = type.source === 'DEBIT_CARD' || type.source === 'CREDIT_CARD' || type.source === 'BANK';

  const types = new Map<string, AccountType>();
  for (const t of [...MONEY_SOURCES.map((m) => ({ label: m.label, emoji: m.emoji, source: m.key })), ...others.map((a) => a.type).filter((t) => !t.source), type]) {
    types.set(accountTypeKey(t), t);
  }
  const note = isHeld && !included
    ? 'Funds managed on behalf of another party. Transactions appear in the Log but are excluded from totals, budgets and insights.'
    : isHeld
      ? 'Funds managed on behalf of another party, included in totals and budgets.'
      : !included
        ? 'Excluded from totals, budgets and insights. Transactions still appear in the Log.'
        : 'Personal funds, included in totals and budgets.';
  const balanceWarning = Math.abs(initial.balance) > 0.005
    ? `${initial.name} still has a balance of ${moneyText(initial.balance, currency.symbol)}. Consider moving the money out first. Deleting removes it from Accounts while keeping your past transactions and transfers.`
    : 'This only removes it from Accounts. Your transactions and transfers stay.';
  const budgetNote = budgetsOnIt === 0 ? ''
    : budgetsOnIt === 1 ? ` The budget that counts only ${initial.name} will count all accounts instead.`
      : ` The ${budgetsOnIt} budgets that count only ${initial.name} will count all accounts instead.`;

  return (
    <>
      <DimeAlertDialog
        title={initial.id ? 'Edit Account' : 'New Account'}
        onDismiss={onDismiss}
        dismissLabel="Cancel"
        confirmLabel="Save"
        confirmDisabled={!name.trim() || (!saved && balance !== '' && value == null)}
        onConfirm={() => onSave({ ...initial, name: name.trim(), type, balance: saved ? saved.balance : (value ?? 0), lastDigits: showsDigits ? digits : '', isHeld, included })}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {!saved && <AmountField label="Balance" symbol={currency.symbol} value={balance} onChange={setBalance} allowNegative />}
          <FormCard>
            {saved && (
              <>
                <div className="dime-form-row">
                  <span style={{ fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>Balance</span>
                  <span style={{ flex: 1, marginLeft: 16, textAlign: 'right', fontSize: 17, fontWeight: 600, color: saved.balance < 0 ? 'var(--alert-red)' : 'var(--primary-text)' }}>
                    {formatCurrency(saved.balance, currency)}
                  </span>
                </div>
                <FormDivider />
              </>
            )}
            <TextRow label="Name" value={name} onChange={setName} placeholder="Account name" maxLength={30} />
            <FormDivider />
            <DropdownRow label="Type" value={`${type.emoji} ${type.label}`} above>
              {(close) => (
                <>
                  {[...types].map(([key, t]) => (
                    <GlassPopoverRow key={key} title={t.label} icon={t.emoji} selected={key === accountTypeKey(type)} onClick={() => { close(); setType(t); }} />
                  ))}
                  <GlassPopoverRow title="New Type" icon={<DimeIcon name="ic_sf_plus" size={19} color="var(--subtitle-text)" />} onClick={() => { close(); setDialog('type'); }} />
                </>
              )}
            </DropdownRow>
            {showsDigits && (
              <>
                <FormDivider />
                <TextRow label="Last 4 Digits" value={digits} onChange={(v) => /^\d{0,4}$/.test(v) && setDigits(v)} placeholder="Optional" digits />
              </>
            )}
          </FormCard>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <FormCard>
              <div className="row" role="radiogroup" aria-label="Ownership" style={{ padding: '10px 16px', gap: 8, minHeight: 56, flexWrap: 'wrap' }}>
                <span style={{ flex: '1 0 auto', fontSize: 17, fontWeight: 400, color: 'var(--primary-text)' }}>Ownership</span>
                <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                {([[false, 'Personal'], [true, 'Managed']] as const).map(([held, label]) => {
                  const on = isHeld === held;
                  return (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className="pressable"
                      onClick={() => {
                        if (isHeld !== held && !initial.id) setIncluded(!held);
                        setHeld(held);
                      }}
                      style={{ padding: '8px 11px', borderRadius: 12, fontSize: 15, fontWeight: 600, background: on ? 'var(--dark-bg)' : tint(8), color: on ? 'var(--light-icon)' : 'var(--primary-text)' }}
                    >
                      {label}
                    </button>
                  );
                })}
                </span>
              </div>
              <FormDivider />
              <SwitchRow label="Include in Totals and Budgets" checked={included} onChange={setIncluded} />
            </FormCard>
            <FormNote>{note}</FormNote>
          </div>
          {isHeld && initial.isHeld && initial.id !== 0 && (
            <FormCard>
              <div style={{ padding: '6px 0' }}>
                {([['In this account', initial.balance], ['Owed by you', owedToIt]] as const).map(([label, v]) => (
                  <div key={label} className="row" style={{ padding: '6px 16px', fontSize: 15, fontWeight: 500 }}>
                    <span style={{ flex: 1, color: 'var(--subtitle-text)' }}>{label}</span>
                    <span>{moneyText(v, currency.symbol)}</span>
                  </div>
                ))}
              </div>
            </FormCard>
          )}
          {onDelete && <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={() => setDialog('delete')}>Delete Account</button>}
        </div>
      </DimeAlertDialog>
      {dialog === 'type' && <NewTypeDialog onDismiss={() => setDialog(null)} onCreate={(t) => { setType(t); setDialog(null); }} />}
      {dialog === 'delete' && onDelete && (
        <DeleteDialog title="Delete Account?" message={balanceWarning + budgetNote + (isIncluded(initial) ? '' : ' Its past transactions will start counting in your totals and budgets.')} onDismiss={() => setDialog(null)} onDelete={onDelete} />
      )}
    </>
  );
};

/**
 * Moves money between two of the user's accounts (cash to GCash, bank to cash). Not spending or income, so it's kept
 * as a transfer rather than an entry in the Log. Out of a managed account into the user's own, it can be recorded as
 * owed back to it.
 */
export const TransferDialog: React.FC<{
  onDismiss: () => void;
  onMove: (from: Account, to: Account, amount: number, asDebt: boolean, date: number) => void;
}> = ({ onDismiss, onMove }) => {
  const { accounts, currency, debts, settings, today } = useBarya();
  const [fromId, setFromId] = useState(accounts[0]?.id);
  const [toId, setToId] = useState(accounts[1]?.id);
  const [amount, setAmount] = useState('');
  const [asDebt, setAsDebt] = useState(true);
  const [date, setDate] = useState(today);
  const [pickingDate, setPickingDate] = useState(false);
  const from = accounts.find((a) => a.id === fromId);
  const to = accounts.find((a) => a.id === toId);
  const value = parseAmountInput(amount) ?? 0;
  // Only reachable with two or more accounts; if one is deleted meanwhile, close.
  useEffect(() => { if (!from) onDismiss(); }, [from, onDismiss]);
  if (!from) return null;
  const owedTo = (id: number) =>
    debts.filter((d) => d.managedAccountId === id && d.direction === 'I_OWE').reduce((s, d) => s + Math.max(0, d.totalAmount - d.paidAmount), 0);

  const picker = (label: string, selected: Account | undefined, onPick: (id: number) => void) => (
    <DropdownRow label={label} value={selected ? `${selected.type.emoji} ${selected.name}` : 'Choose'} above>
      {(close) => accounts.map((a) => (
        <GlassPopoverRow key={a.id} title={a.name} detail={formatCurrency(a.balance, currency)} icon={a.type.emoji} selected={a.id === selected?.id} onClick={() => { close(); onPick(a.id); }} />
      ))}
    </DropdownRow>
  );
  const other = (id: number) => accounts.find((a) => a.id !== id)?.id;
  const borrowing = Boolean(from.isHeld && to && !to.isHeld);
  const recordsDebt = Boolean(borrowing && asDebt);

  return (
    <>
      <DimeAlertDialog
        title="Move Money"
        onDismiss={onDismiss}
        dismissLabel="Cancel"
        // The button names the exact amount, so what will move is never in doubt.
        confirmLabel={value > 0 ? `Move ${formatCurrency(value, currency)}` : 'Move'}
        confirmDisabled={!to || to.id === from.id || value <= 0}
        onConfirm={() => to && onMove(from, to, value, recordsDebt, recordsDebt ? today : date)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <AmountField label="Amount" symbol={currency.symbol} value={amount} onChange={setAmount} />
          <FormCard>
            {picker('From', from, (id) => { setFromId(id); if (toId === id) setToId(other(id)!); })}
            <FormDivider />
            {picker('To', to, (id) => { setToId(id); if (fromId === id) setFromId(other(id) ?? fromId); })}
            {!recordsDebt && (
              <>
                <FormDivider />
                <DateRow label="Date" date={date} onClick={() => setPickingDate(true)} />
              </>
            )}
          </FormCard>
          {from.type.source !== 'CREDIT_CARD' && value > from.balance + 0.005 && <FormNote error>This will bring {from.name} below {currency.symbol}0.</FormNote>}
          {borrowing && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <FormCard>
                <SwitchRow label="Record as Debt" checked={asDebt} onChange={setAsDebt} />
              </FormCard>
              <FormNote>
                {asDebt ? `This amount will be recorded as owed to ${from.name} under Debts › I Owe.` : `No debt will be recorded. ${from.name} will simply hold less.`}
              </FormNote>
            </div>
          )}
          {to && to.isHeld && !from.isHeld && owedTo(to.id) > 0.005 && (
            <FormNote>This does not reduce what you owe {to.name}. To repay a debt, record the payment under Debts.</FormNote>
          )}
        </div>
      </DimeAlertDialog>
      {pickingDate && (
        <DimeDatePickerDialog
          date={date}
          maxDate={today}
          startWeekOnMonday={settings.startWeekOnMonday}
          onDismiss={() => setPickingDate(false)}
          onSelect={setDate}
        />
      )}
    </>
  );
};
