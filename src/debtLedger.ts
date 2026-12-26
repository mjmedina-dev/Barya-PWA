import {
  findDueRecurringInstances,
  firstOccurrenceIndexAfter,
  managedCounterpart,
  managedRepaymentNote,
  nthOccurrence,
  reopenedPaidAmount,
  roundToCents
} from './analytics';
import { SeriesScope } from './series';
import {
  Account,
  Category,
  Debt,
  DebtPart,
  DebtRepeat,
  RepeatCycle,
  SYSTEM_KEY_DEBT,
  Transaction,
  TransactionType,
  Transfer
} from './types';

/**
 * Debts, transactions and transfers that change together. Saved in one step, so a debt and its entries never disagree.
 * An item with id 0 is new; one linked to [NEW_DEBT] belongs to the new debt in [debts]. Several new debts at once have
 * ids below zero instead, each its own, and what is linked to that id belongs to it.
 */
export interface LedgerChange {
  debts: Debt[];
  transactions: Transaction[];
  transfers: Transfer[];
  deletedDebtIds: Set<number>;
  deletedTransactionIds: Set<number>;
  deletedTransferIds: Set<number>;
}

export const NEW_DEBT = -1;

export function change(part: Partial<LedgerChange> = {}): LedgerChange {
  return {
    debts: [],
    transactions: [],
    transfers: [],
    deletedDebtIds: new Set(),
    deletedTransactionIds: new Set(),
    deletedTransferIds: new Set(),
    ...part
  };
}

export function isEmptyChange(c: LedgerChange): boolean {
  return !c.debts.length && !c.transactions.length && !c.transfers.length &&
    !c.deletedDebtIds.size && !c.deletedTransactionIds.size && !c.deletedTransferIds.size;
}

/** [a] and then [b], as one change. */
export function plus(a: LedgerChange, b: LedgerChange): LedgerChange {
  const kept = <T>(items: T[], later: T[], gone: Set<number>, id: (item: T) => number): T[] => {
    const replaced = new Set<number>(gone);
    for (const item of later) replaced.add(id(item));
    return [...items.filter((item) => id(item) === 0 || !replaced.has(id(item))), ...later];
  };
  const nextDebtIds = new Set(b.debts.map((d) => d.id));
  const nextTxIds = new Set(b.transactions.map((t) => t.id));
  const nextTrIds = new Set(b.transfers.map((t) => t.id));
  return {
    debts: kept(a.debts, b.debts, b.deletedDebtIds, (d) => d.id),
    transactions: kept(a.transactions, b.transactions, b.deletedTransactionIds, (t) => t.id),
    transfers: kept(a.transfers, b.transfers, b.deletedTransferIds, (t) => t.id),
    deletedDebtIds: new Set([...a.deletedDebtIds, ...b.deletedDebtIds].filter((id) => !nextDebtIds.has(id))),
    deletedTransactionIds: new Set([...a.deletedTransactionIds, ...b.deletedTransactionIds].filter((id) => !nextTxIds.has(id))),
    deletedTransferIds: new Set([...a.deletedTransferIds, ...b.deletedTransferIds].filter((id) => !nextTrIds.has(id)))
  };
}

/** The same change with its one new debt under [id], below zero, so it can be put together with others. */
function numbered(c: LedgerChange, id: number): LedgerChange {
  return {
    ...c,
    debts: c.debts.map((d) => (d.id === 0 ? { ...d, id } : d)),
    transactions: c.transactions.map((t) => (t.debtId === NEW_DEBT ? { ...t, debtId: id } : t)),
    transfers: c.transfers.map((t) => (t.debtId === NEW_DEBT ? { ...t, debtId: id } : t))
  };
}

/** Everything a debt operation looks at, as it stands before it. */
export class Ledger {
  constructor(
    readonly debts: Debt[],
    readonly transactions: Transaction[],
    readonly transfers: Transfer[],
    readonly categories: Category[],
    readonly accounts: Account[]
  ) {}

  debt(id: number | null | undefined): Debt | undefined {
    return id == null ? undefined : this.debts.find((d) => d.id === id);
  }
  entriesOf(debtId: number): Transaction[] {
    return this.transactions.filter((t) => t.debtId === debtId);
  }
  transfersOf(debtId: number): Transfer[] {
    return this.transfers.filter((t) => t.debtId === debtId);
  }
  /** Everything the debt is made of that was logged: a loan entry or transfer, and the expenses. */
  originsOf(debtId: number): Transaction[] {
    return this.entriesOf(debtId).filter((t) => t.debtPart === 'ORIGIN');
  }
  startsOf(debtId: number): number {
    return this.originsOf(debtId).length + this.transfersOf(debtId).length;
  }
  /** The entry the debt began with. Null when that was a transfer, or wasn't logged. */
  originOf(debtId: number): Transaction | null {
    const origins = this.originsOf(debtId);
    const loan = origins.find((t) => this.isLoan(t));
    if (loan) return loan;
    if (this.transfersOf(debtId).length) return null;
    return [...origins].sort((a, b) => a.dateEpochDay - b.dateEpochDay || a.createdAtMillis - b.createdAtMillis || a.id - b.id)[0] ?? null;
  }
  systemKey(tx: Transaction): string | null | undefined {
    return this.categories.find((c) => c.id === tx.categoryId)?.systemKey;
  }
  isLoan(tx: Transaction): boolean {
    return this.systemKey(tx) === SYSTEM_KEY_DEBT;
  }
  /** Everything as it is once [c] is saved. Its new debts have to be numbered below zero. */
  after(c: LedgerChange): Ledger {
    const merged = <T>(items: T[], saved: T[], gone: Set<number>, id: (item: T) => number): T[] => {
      const replaced = new Set<number>(gone);
      for (const item of saved) {
        const k = id(item);
        if (k !== 0) replaced.add(k);
      }
      return [...items.filter((item) => !replaced.has(id(item))), ...saved];
    };
    return new Ledger(
      merged(this.debts, c.debts, c.deletedDebtIds, (d) => d.id),
      merged(this.transactions, c.transactions, c.deletedTransactionIds, (t) => t.id),
      merged(this.transfers, c.transfers, c.deletedTransferIds, (t) => t.id),
      this.categories,
      this.accounts
    );
  }
  /** What an entry is called: its note, or its category. */
  label(tx: Transaction): string {
    return tx.note.trim() ? tx.note : this.categories.find((c) => c.id === tx.categoryId)?.name ?? '';
  }
  loanCategoryId(type: TransactionType): number | null {
    const list = this.categories.filter((c) => c.type === type);
    return (list.find((c) => c.systemKey === SYSTEM_KEY_DEBT) ?? list[0])?.id ?? null;
  }
}

const same = (a: number, b: number) => Math.abs(a - b) <= 0.005;
const repayType = (debt: Debt): TransactionType => (debt.direction === 'I_OWE' ? 'EXPENSE' : 'INCOME');

/** What a payment entry adds to what's been paid: negative when it's money taken back. */
function paidBy(payment: Transaction, debt: Debt): number {
  // Seen from the managed account, a repayment comes in and one taken back goes out.
  const repays = payment.debtPart === 'RETURN' ? payment.type !== repayType(debt) : payment.type === repayType(debt);
  return repays ? payment.amount : -payment.amount;
}

/** The entry that stands for a payment among [entries]: the payment, or what the managed account got back for it. */
function paymentIn(entries: Transaction[]): Transaction | undefined {
  return entries.find((e) => e.debtPart === 'PAYMENT') ?? entries.find((e) => e.debtPart === 'RETURN');
}

/** [debt] with [paid] of it paid, settled when that's all of it. */
export function withPaid(debt: Debt, paid: number): Debt {
  const next = roundToCents(Math.max(0, Math.min(debt.totalAmount, paid)));
  const settled = debt.totalAmount - next <= 0.005;
  return {
    ...debt,
    paidAmount: settled ? debt.totalAmount : next,
    isSettled: settled,
    paidBeforeSettle: settled && debt.isSettled ? debt.paidBeforeSettle : null
  };
}

/** [debt] owing [total] in all, never less than what's been paid. */
function withTotal(debt: Debt, total: number): Debt {
  return withPaid({ ...debt, totalAmount: Math.max(roundToCents(total), debt.paidAmount, 0.01) }, debt.paidAmount);
}

/** The unsettled debts to the managed account [accountId], which more can be added to. Newest first. */
export function openDebtsTo(debts: Debt[], accountId: number): Debt[] {
  return debts
    .filter((d) => d.direction === 'I_OWE' && d.managedAccountId === accountId && !d.isSettled)
    .sort((a, b) => b.createdEpochDay - a.createdEpochDay || b.id - a.id);
}

function debtFor(ledger: Ledger, expense: Transaction, held: Account): Debt {
  return {
    id: 0, personName: held.name, note: ledger.label(expense), emoji: held.type.emoji, colorHex: 0xFF279AF4,
    totalAmount: roundToCents(expense.amount), paidAmount: 0, direction: 'I_OWE', createdEpochDay: expense.dateEpochDay,
    dueEpochDay: null, isSettled: false, paidBeforeSettle: null, managedAccountId: held.id
  };
}

/**
 * What saves a new [expense] that the managed account [held] paid for: owed back to it as a new debt, or added to
 * the one with id [ontoId] while that is still open.
 */
export function spend(ledger: Ledger, expense: Transaction, held: Account, ontoId: number | null = null): LedgerChange {
  const onto = openDebtsTo(ledger.debts, held.id).find((d) => d.id === ontoId);
  return change({
    debts: [onto ? withTotal(onto, onto.totalAmount + expense.amount) : debtFor(ledger, expense, held)],
    transactions: [{ ...expense, debtId: onto?.id ?? NEW_DEBT, debtPart: 'ORIGIN', debtPair: null }]
  });
}

function counterpart(ledger: Ledger, debt: Debt, payment: Transaction, pair: number, unlogged = false): Transaction | null {
  if (!ledger.accounts.some((a) => a.id === debt.managedAccountId)) return null;
  const opposite: TransactionType = payment.type === 'EXPENSE' ? 'INCOME' : 'EXPENSE';
  const category = ledger.loanCategoryId(opposite);
  if (category == null) return null;
  const back = managedCounterpart(payment, debt, category, unlogged);
  return back ? { ...back, debtId: debt.id, debtPart: 'RETURN', debtPair: pair } : null;
}

/**
 * [payment] on [debt], with its other side when the debt is owed to a managed account that still exists. One on no
 * account isn't logged itself; the managed account still gets the money when [returned].
 */
export function paymentEntries(ledger: Ledger, debt: Debt, payment: Transaction, pair: number, returned = true): Transaction[] {
  if (payment.accountId == null && ledger.accounts.some((a) => a.id === debt.managedAccountId)) {
    if (!returned) return [];
    const back = counterpart(ledger, debt, payment, pair, true);
    return back ? [{ ...back, debtPair: null }] : [];
  }
  const linked: Transaction = { ...payment, debtId: debt.id, debtPart: 'PAYMENT', debtPair: null };
  const back = counterpart(ledger, debt, linked, pair);
  if (!back) return [linked];
  return [{ ...linked, debtPair: pair }, back];
}

function moneyOut(ledger: Ledger, debt: Debt, debtId: number, intoId: number | null, deduct: boolean): LedgerChange {
  const from = ledger.accounts.find((a) => a.id === debt.managedAccountId);
  if (!from) return change();
  const amount = roundToCents(debt.totalAmount);
  if (amount <= 0) return change();
  if (intoId != null && intoId !== from.id) {
    return change({
      transfers: [{ id: 0, fromAccountId: from.id, toAccountId: intoId, amount, dateEpochDay: debt.createdEpochDay, createdAtMillis: Date.now(), debtId }]
    });
  }
  const category = ledger.loanCategoryId('EXPENSE');
  if (!deduct || category == null) return change();
  return change({
    transactions: [{
      id: 0,
      amount,
      note: `Borrowed from ${debt.personName}` + (debt.note.trim() ? ` (${debt.note})` : ''),
      categoryId: category,
      type: 'EXPENSE',
      dateEpochDay: debt.createdEpochDay,
      createdAtMillis: Date.now(),
      repeatCycle: 'NONE',
      accountId: from.id,
      debtId,
      debtPart: 'ORIGIN'
    }]
  });
}

/**
 * What saves a new [debt] to a managed account: the money moves to [intoId], or, with no account to log it to, just
 * leaves the managed one when [deduct].
 */
export function borrow(ledger: Ledger, debt: Debt, intoId: number | null, deduct: boolean): LedgerChange {
  return { ...moneyOut(ledger, debt, NEW_DEBT, intoId, deduct), debts: [debt] };
}

/**
 * Records how an existing [debt]'s money left its managed account anew. One that began with an expense stays as it
 * is, and expenses added to it since aren't part of what was borrowed.
 */
export function setBorrowed(ledger: Ledger, debt: Debt, intoId: number | null, deduct: boolean): LedgerChange {
  const entry = ledger.originOf(debt.id);
  if (entry && !ledger.isLoan(entry)) return change();
  const moves = ledger.transfersOf(debt.id);
  const added = ledger.originsOf(debt.id).reduce((s, t) => (ledger.isLoan(t) ? s : s + t.amount), 0);
  const next = moneyOut(ledger, { ...debt, totalAmount: debt.totalAmount - added }, debt.id, intoId, deduct);
  const nextEntry = next.transactions.map((t) => (entry ? { ...t, id: entry.id, createdAtMillis: entry.createdAtMillis } : t));
  const nextMoves = next.transfers.map((t) => (moves[0] ? { ...t, id: moves[0].id, createdAtMillis: moves[0].createdAtMillis } : t));
  const kept = new Set(nextMoves.map((m) => m.id));
  return change({
    transactions: nextEntry,
    transfers: nextMoves,
    deletedTransactionIds: new Set(nextEntry.length === 0 && entry ? [entry.id] : []),
    deletedTransferIds: new Set(moves.map((m) => m.id).filter((id) => !kept.has(id)))
  });
}

/** A payment's entries: the payment and its other side. */
function paired(ledger: Ledger, tx: Transaction): Transaction[] {
  if (tx.debtPair == null) return [tx];
  const both = ledger.transactions.filter((t) => t.debtId === tx.debtId && t.debtPair === tx.debtPair);
  return both.length ? both : [tx];
}

function removeWithEntries(ledger: Ledger, debt: Debt): LedgerChange {
  return change({
    deletedDebtIds: new Set([debt.id]),
    deletedTransactionIds: new Set(ledger.entriesOf(debt.id).map((t) => t.id)),
    deletedTransferIds: new Set(ledger.transfersOf(debt.id).map((t) => t.id))
  });
}

/**
 * Deleting an entry. A payment goes with its other side, and what it paid is owed again. One of several things a
 * debt is made of is no longer owed; the only one goes with the debt and everything recorded for it.
 */
export function deleteEntry(ledger: Ledger, tx: Transaction): LedgerChange {
  const debt = ledger.debt(tx.debtId);
  if (!debt) return change({ deletedTransactionIds: new Set([tx.id]) });
  if (tx.debtPart === 'ORIGIN') {
    // More may be owed than was logged: an expense added to a debt recorded without an entry is only a part of it.
    const part = ledger.startsOf(debt.id) > 1 || (!ledger.isLoan(tx) && debt.totalAmount - tx.amount > 0.005);
    return part
      ? change({ debts: [withTotal(debt, debt.totalAmount - tx.amount)], deletedTransactionIds: new Set([tx.id]) })
      : removeWithEntries(ledger, debt);
  }
  const entries = paired(ledger, tx);
  const payment = paymentIn(entries);
  return change({
    debts: payment ? [withPaid(debt, debt.paidAmount - paidBy(payment, debt))] : [],
    deletedTransactionIds: new Set(entries.map((e) => e.id))
  });
}

/** Undoing a transfer: one made by borrowing takes its debt with it, except for expenses added to that since. */
export function deleteTransfer(ledger: Ledger, transfer: Transfer): LedgerChange {
  const debt = ledger.debt(transfer.debtId);
  if (!debt) return change({ deletedTransferIds: new Set([transfer.id]) });
  if (ledger.startsOf(debt.id) > 1) {
    return change({ debts: [withTotal(debt, debt.totalAmount - transfer.amount)], deletedTransferIds: new Set([transfer.id]) });
  }
  return removeWithEntries(ledger, debt);
}

/**
 * Deleting a debt. With [undoEntries] its loan entry or transfer and its payments go too; an expense it was
 * recorded from did happen, so it stays. Entries that stay are no longer linked.
 */
export function deleteDebt(ledger: Ledger, debt: Debt, undoEntries: boolean): LedgerChange {
  const entries = ledger.entriesOf(debt.id);
  const gone = entries.filter((e) => undoEntries && (e.debtPart !== 'ORIGIN' || ledger.isLoan(e)));
  const goneIds = new Set(gone.map((e) => e.id));
  const kept = entries.filter((e) => !goneIds.has(e.id));
  const moves = ledger.transfersOf(debt.id);
  return change({
    // An expense a managed account paid for keeps its part, so it goes on counting as the user's spending.
    transactions: kept.map((e) => ({ ...e, debtId: null, debtPart: e.debtPart === 'ORIGIN' && !ledger.isLoan(e) ? 'ORIGIN' : null, debtPair: null })),
    transfers: undoEntries ? [] : moves.map((m) => ({ ...m, debtId: null })),
    deletedDebtIds: new Set([debt.id]),
    deletedTransactionIds: goneIds,
    deletedTransferIds: new Set(undoEntries ? moves.map((m) => m.id) : [])
  });
}

/** Reopening a settled debt: the payment that settled it goes, with its other side. Earlier payments stay. */
export function reopen(ledger: Ledger, debt: Debt): LedgerChange {
  const settling = debt.paidBeforeSettle != null ? roundToCents(debt.paidAmount - debt.paidBeforeSettle) : null;
  const candidates = ledger.entriesOf(debt.id)
    .filter((e) => e.debtPart !== 'ORIGIN' && paymentIn(paired(ledger, e)) === e && paidBy(e, debt) > 0)
    .filter((e) => (settling != null ? same(e.amount, settling) : e.amount <= debt.paidAmount + 0.005));
  const payment = candidates.reduce<Transaction | undefined>((best, e) => {
    if (!best) return e;
    if (e.dateEpochDay !== best.dateEpochDay) return e.dateEpochDay > best.dateEpochDay ? e : best;
    if (e.createdAtMillis !== best.createdAtMillis) return e.createdAtMillis > best.createdAtMillis ? e : best;
    return e.id > best.id ? e : best;
  }, undefined);
  return change({
    debts: [{ ...debt, paidAmount: reopenedPaidAmount(debt, payment?.amount ?? null), isSettled: false, paidBeforeSettle: null }],
    deletedTransactionIds: new Set(payment ? paired(ledger, payment).map((e) => e.id) : [])
  });
}

function repaid(debt: Debt, before: Transaction, after: Transaction): Debt[] {
  const delta = paidBy(after, debt) - paidBy(before, debt);
  return Math.abs(delta) <= 0.005 ? [] : [withPaid(debt, debt.paidAmount + delta)];
}

function owedTo(ledger: Ledger, debt: Debt, fromId: number | null | undefined, toId: number | null | undefined): Debt {
  const from = ledger.accounts.find((a) => a.id === fromId);
  const to = ledger.accounts.find((a) => a.id === toId && a.isHeld);
  return {
    ...debt,
    managedAccountId: to?.id ?? null,
    personName: to && debt.personName === from?.name ? to.name : debt.personName
  };
}

function sameDebt(a: Debt, b: Debt): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Saving a changed entry: [edited] replaces the one with its id, and what is linked to it follows. A payment's
 * other side takes its amount and day, and the debt what it paid. The entry a debt began with passes on its
 * amount, day, note and account; one of several, only its amount, and moved to another account it leaves the debt.
 * [pair] links a payment to an other side it gains.
 */
export function editEntry(ledger: Ledger, edited: Transaction, pair: number): LedgerChange {
  const old = ledger.transactions.find((t) => t.id === edited.id);
  if (!old) return change({ transactions: [edited] });
  const tx: Transaction = { ...edited, debtId: old.debtId ?? null, debtPart: old.debtPart ?? null, debtPair: old.debtPair ?? null };
  const debt = ledger.debt(old.debtId);
  if (!debt) return change({ transactions: [tx] });
  if (old.debtPart === 'ORIGIN') {
    const alone = ledger.startsOf(debt.id) <= 1 && (ledger.isLoan(old) || debt.totalAmount - old.amount <= 0.005);
    if (!alone && (tx.accountId ?? null) !== (old.accountId ?? null) && !ledger.isLoan(old)) {
      // The rest is still owed to the account that paid for it; this is owed to the new one, if that's managed.
      const rest = withTotal(debt, debt.totalAmount - old.amount);
      const held = ledger.accounts.find((a) => a.id === tx.accountId && a.isHeld);
      return held
        ? change({ debts: [rest, debtFor(ledger, tx, held)], transactions: [{ ...tx, debtId: NEW_DEBT }] })
        : change({ debts: [rest], transactions: [{ ...tx, debtId: null, debtPart: null }] });
    }
    const total = Math.max(roundToCents(debt.totalAmount + tx.amount - old.amount), debt.paidAmount, 0.01);
    let next: Debt = {
      ...debt,
      totalAmount: total,
      createdEpochDay: alone ? tx.dateEpochDay : debt.createdEpochDay,
      note: alone && !ledger.isLoan(old) && debt.note === ledger.label(old) ? ledger.label(tx) : debt.note
    };
    if (!same(total, debt.totalAmount)) next = withPaid(next, debt.paidAmount);
    // An expense is owed back to the account that paid for it, if that one is managed.
    if ((tx.accountId ?? null) !== (old.accountId ?? null) && !ledger.isLoan(old)) next = owedTo(ledger, next, old.accountId, tx.accountId);
    return change({ debts: sameDebt(next, debt) ? [] : [next], transactions: [tx] });
  }
  const others = paired(ledger, old).filter((t) => t.id !== old.id);
  if (old.debtPart === 'RETURN') {
    const payment = others.find((t) => t.debtPart === 'PAYMENT');
    if (!payment) return change({ debts: repaid(debt, old, tx), transactions: [tx] });
    const moved = { ...payment, amount: tx.amount, dateEpochDay: tx.dateEpochDay };
    return change({ debts: repaid(debt, payment, moved), transactions: [tx, moved] });
  }
  const back = others.find((t) => t.debtPart === 'RETURN');
  const wanted = counterpart(ledger, debt, tx, old.debtPair ?? pair);
  const out: Transaction[] = [{ ...tx, debtPair: wanted ? old.debtPair ?? pair : null }];
  if (wanted) out.push(back ? { ...back, amount: tx.amount, dateEpochDay: tx.dateEpochDay } : wanted);
  return change({
    debts: repaid(debt, old, tx),
    transactions: out,
    deletedTransactionIds: new Set(!wanted && back ? [back.id] : [])
  });
}

/** Saves [edits] one after the other, each with what is linked to it. */
export function editEntries(ledger: Ledger, edits: Transaction[], newPair: () => number): LedgerChange {
  let now = ledger;
  let total = change();
  edits.forEach((tx, i) => {
    const step = numbered(editEntry(now, tx, newPair()), NEW_DEBT - 1 - i);
    now = now.after(step);
    total = plus(total, step);
  });
  return total;
}

// ------------------------------------------------------------ repeating debts

/** A daily one left alone for years stops filling in here. */
const MAX_REPEATS = 1_000;

function repeatDay(rule: DebtRepeat, fromEpochDay: number, n: number): number | null {
  return nthOccurrence(fromEpochDay, rule.cycle, n);
}

/**
 * [debt] coming back every [cycle], [howMany] times with this one (null: no end), or not at all. Set on a debt from
 * some time ago, it goes on from [today]: the days gone by aren't filled in.
 */
export function withRepeat(debt: Debt, cycle: RepeatCycle, howMany: number | null, today: number): Debt {
  const rule = debt.repeat ?? null;
  if (cycle === 'NONE' || (howMany != null && howMany <= 1)) {
    // The first of a series that never went on is a debt like any other.
    if (!rule) return debt;
    return { ...debt, repeat: null, inSeries: Boolean(debt.inSeries) && debt.createdEpochDay !== rule.fromEpochDay };
  }
  const left = howMany != null ? howMany - 1 : null;
  if (rule?.cycle === cycle) return { ...debt, repeat: { ...rule, left } };
  const next = firstOccurrenceIndexAfter(debt.createdEpochDay, cycle, today) ?? 1;
  return {
    ...debt,
    repeat: {
      cycle,
      amount: roundToCents(debt.totalAmount),
      fromEpochDay: debt.createdEpochDay,
      dueFromEpochDay: debt.dueEpochDay ?? null,
      count: next - 1,
      left
    },
    inSeries: true
  };
}

/** How many are still to come, this one included; null: no end. */
export function howMany(debt: Debt): number | null {
  return debt.repeat?.left != null ? debt.repeat.left + 1 : null;
}

/** The day the next debt of its series is added. */
export function nextRepeat(debt: Debt): number | null {
  return debt.repeat ? repeatDay(debt.repeat, debt.repeat.fromEpochDay, debt.repeat.count + 1) : null;
}

/** The day the last debt of its series is added, when it ends. */
export function lastRepeat(debt: Debt): number | null {
  const rule = debt.repeat;
  if (!rule || rule.left == null) return null;
  return repeatDay(rule, rule.fromEpochDay, rule.count + rule.left);
}

/** The days debts of its series are still to be added, later than [after] and no later than [until]. */
export function repeatDays(debt: Debt, after: number, until: number): number[] {
  const rule = debt.repeat;
  if (!rule) return [];
  const limit = Math.min(rule.left ?? MAX_REPEATS, MAX_REPEATS);
  const out: number[] = [];
  for (let i = 0; i < limit; i++) {
    const day = repeatDay(rule, rule.fromEpochDay, rule.count + 1 + i);
    if (day == null || day > until) break;
    if (day > after) out.push(day);
  }
  return out;
}

function dueFrom(debt: Debt, rule: DebtRepeat): DebtRepeat {
  const due = debt.dueEpochDay;
  if (due == null) return { ...rule, dueFromEpochDay: null };
  // How many steps from the rule's first day this debt is; the due date it goes with is that many back.
  const own = debt.createdEpochDay === rule.fromEpochDay ? 0 : rule.count;
  const first = repeatDay(rule, due, -own) ?? due;
  if (repeatDay(rule, first, own) === due) return { ...rule, dueFromEpochDay: first };
  // No such day that far back (the 31st): count from this debt on instead.
  return { ...rule, fromEpochDay: debt.createdEpochDay, dueFromEpochDay: due, count: 0 };
}

/** [edited] as saved over [old]: with 'LATER', the debts after it take its new amount and due date too. */
export function withLater(old: Debt, edited: Debt, scope: SeriesScope): Debt {
  const rule = edited.repeat;
  if (!rule) return edited;
  // A rhythm just picked already starts from what the debt is now.
  if (scope === 'THIS' || old.repeat?.cycle !== rule.cycle) return edited;
  let next = rule;
  if (!same(edited.totalAmount, old.totalAmount)) next = { ...next, amount: roundToCents(edited.totalAmount) };
  if ((edited.dueEpochDay ?? null) !== (old.dueEpochDay ?? null)) next = dueFrom(edited, next);
  return { ...edited, repeat: next };
}

/** Whether to ask if later debts change too. */
export function asksScope(old: Debt, edited: Debt): boolean {
  return !sameDebt(withLater(old, edited, 'LATER'), edited);
}

/** The debt after [debt] in its series, new and with nothing paid. */
function nextOf(debt: Debt): Debt | null {
  const rule = debt.repeat;
  if (!rule) return null;
  const n = rule.count + 1;
  const left = rule.left != null ? rule.left - 1 : null;
  const createdEpochDay = repeatDay(rule, rule.fromEpochDay, n);
  if (createdEpochDay == null) return null;
  return {
    ...debt,
    id: 0,
    totalAmount: rule.amount,
    paidAmount: 0,
    isSettled: false,
    paidBeforeSettle: null,
    createdEpochDay,
    dueEpochDay: rule.dueFromEpochDay != null ? repeatDay(rule, rule.dueFromEpochDay, n) : null,
    repeat: left == null || left > 0 ? { ...rule, count: n, left } : null,
    inSeries: true
  };
}

/** What the money of [debt] was recorded with, again for [next]: its loan entry, or the transfer it was borrowed with. */
function recordedAgain(ledger: Ledger, debt: Debt, next: Debt): LedgerChange {
  const exists = (accountId: number | null | undefined) => accountId != null && ledger.accounts.some((a) => a.id === accountId);
  const now = Date.now();
  const move = ledger.transfersOf(debt.id)[0];
  if (move) {
    if (!exists(move.fromAccountId) || !exists(move.toAccountId)) return change();
    return change({
      transfers: [{ ...move, id: 0, amount: next.totalAmount, dateEpochDay: next.createdEpochDay, createdAtMillis: now, debtId: NEW_DEBT }]
    });
  }
  const entry = ledger.originsOf(debt.id).find((t) => ledger.isLoan(t));
  if (!entry) return change();
  return change({
    transactions: [{
      id: 0,
      amount: next.totalAmount,
      note: entry.note,
      categoryId: entry.categoryId,
      type: entry.type,
      dateEpochDay: next.createdEpochDay,
      createdAtMillis: now,
      repeatCycle: 'NONE',
      accountId: exists(entry.accountId) ? entry.accountId : null,
      debtId: NEW_DEBT,
      debtPart: 'ORIGIN'
    }]
  });
}

/** A [charge] a repeating entry logs by itself: one a managed account pays for is owed back to it, as [root] was. */
function charged(ledger: Ledger, root: Transaction, charge: Transaction): LedgerChange {
  if (root.debtPart !== 'ORIGIN' || root.type !== 'EXPENSE' || ledger.systemKey(root) != null) {
    return change({ transactions: [charge] });
  }
  const held = ledger.accounts.find((a) => a.id === root.accountId && a.isHeld);
  if (!held) return change({ transactions: [charge] });
  // Its debt was deleted: still the user's spending, no longer owed.
  if (root.debtId == null) return change({ transactions: [{ ...charge, debtPart: 'ORIGIN' }] });
  const series = new Set(
    ledger.transactions.filter((t) => t.id === root.id || t.templateId === root.id).map((t) => t.debtId).filter((x): x is number => x != null)
  );
  const onto = openDebtsTo(ledger.debts, held.id).find((d) => series.has(d.id))?.id ?? null;
  return spend(ledger, charge, held, onto);
}

/**
 * What the app adds by itself up to [today]: the charges of repeating entries, and the debts that come back, each with
 * what records its money. Every new debt has its own id below zero.
 */
export function repeatsDue(ledger: Ledger, today: number): LedgerChange {
  let now = ledger;
  let total = change();
  let newest = NEW_DEBT;
  const add = (step: LedgerChange) => {
    now = now.after(step);
    total = plus(total, step);
  };
  const charges = findDueRecurringInstances(ledger.transactions, today).sort((a, b) => a.dateEpochDay - b.dateEpochDay);
  const roots = new Map(ledger.transactions.filter((t) => t.repeatCycle !== 'NONE').map((t) => [t.id, t]));
  for (const charge of charges) {
    const root = roots.get(charge.templateId!);
    if (root) add(numbered(charged(now, root, charge), --newest));
  }
  for (const first of ledger.debts.filter((d) => d.repeat != null)) {
    let last = first;
    for (let i = 0; i < MAX_REPEATS; i++) {
      const next = nextOf(last);
      if (!next || next.createdEpochDay > today) break;
      const id = --newest;
      add(numbered({ ...recordedAgain(now, last, next), debts: [{ ...last, repeat: null }, next] }, id));
      last = { ...next, id };
    }
  }
  return total;
}

/** What puts [c] back as it was in [ledger], for Undo after a delete. */
export function undo(ledger: Ledger, c: LedgerChange): LedgerChange {
  const debtIds = new Set([...c.deletedDebtIds, ...c.debts.map((d) => d.id)]);
  const txIds = new Set([...c.deletedTransactionIds, ...c.transactions.map((t) => t.id)]);
  const transferIds = new Set([...c.deletedTransferIds, ...c.transfers.map((t) => t.id)]);
  return change({
    debts: ledger.debts.filter((d) => debtIds.has(d.id)),
    transactions: ledger.transactions.filter((t) => txIds.has(t.id)),
    transfers: ledger.transfers.filter((t) => transferIds.has(t.id))
  });
}

/**
 * Links debts recorded before entries were linked, by what they have in common: names in the notes, amounts and
 * days. Oldest debt first, and an entry belongs to one debt only. Debts that already have links are left alone.
 */
export function linkExisting(ledger: Ledger): LedgerChange {
  const linkedDebts = new Set<number>([
    ...ledger.transactions.map((t) => t.debtId).filter((x): x is number => x != null),
    ...ledger.transfers.map((t) => t.debtId).filter((x): x is number => x != null)
  ]);
  const free = ledger.transactions.filter((t) => t.debtId == null)
    .sort((a, b) => a.dateEpochDay - b.dateEpochDay || a.createdAtMillis - b.createdAtMillis || a.id - b.id);
  const freeMoves = ledger.transfers.filter((t) => t.debtId == null).sort((a, b) => a.id - b.id);
  const outTx: Transaction[] = [];
  const outMoves: Transfer[] = [];
  const take = (tx: Transaction, debt: Debt, part: DebtPart, pair: number | null = null) => {
    free.splice(free.indexOf(tx), 1);
    outTx.push({ ...tx, debtId: debt.id, debtPart: part, debtPair: pair });
  };
  for (const debt of [...ledger.debts].sort((a, b) => a.id - b.id)) {
    if (linkedDebts.has(debt.id)) continue;
    const day = free.filter((t) => t.dateEpochDay === debt.createdEpochDay && t.templateId == null);
    const owedToMe = debt.direction === 'OWED_TO_ME';
    const loanNote = (owedToMe ? 'Lent to ' : 'Borrowed from ') + debt.personName + (debt.note.trim() ? ` (${debt.note})` : '');
    const spent = day.filter((t) =>
      !owedToMe && debt.managedAccountId != null && t.accountId === debt.managedAccountId &&
      t.type === 'EXPENSE' && ledger.systemKey(t) == null && same(t.amount, debt.totalAmount));
    const origin = day.find((t) => ledger.isLoan(t) && t.note === loanNote) ?? spent.find((t) => ledger.label(t) === debt.note);
    if (origin) take(origin, debt, 'ORIGIN');
    else {
      const move = freeMoves.find((m) =>
        debt.managedAccountId != null && m.fromAccountId === debt.managedAccountId &&
        m.dateEpochDay === debt.createdEpochDay && same(m.amount, debt.totalAmount));
      if (move) {
        freeMoves.splice(freeMoves.indexOf(move), 1);
        outMoves.push({ ...move, debtId: debt.id });
      }
    }
    const payNote = (owedToMe ? 'Paid back by ' : 'Debt payment to ') + debt.personName;
    let left = debt.paidAmount;
    const payments = free.filter((t) =>
      ledger.isLoan(t) && t.note === payNote && t.type === repayType(debt) && t.dateEpochDay >= debt.createdEpochDay);
    for (const payment of payments) {
      if (left <= 0.005 || payment.amount > left + 0.005) continue;
      left -= payment.amount;
      const back = free.find((t) =>
        debt.managedAccountId != null && t.accountId === debt.managedAccountId && t.id > payment.id &&
        t.type === 'INCOME' && t.dateEpochDay === payment.dateEpochDay &&
        t.note === managedRepaymentNote(debt) && same(t.amount, payment.amount));
      const pair = back ? payment.id : null;
      take(payment, debt, 'PAYMENT', pair);
      if (back) take(back, debt, 'RETURN', pair);
    }
  }
  return change({ transactions: outTx, transfers: outMoves });
}
