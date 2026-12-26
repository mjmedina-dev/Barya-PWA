import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Account,
  AppSettings,
  Budget,
  BudgetStatus,
  Category,
  CATEGORY_COLORS,
  CurrencyOption,
  Debt,
  DebtSummary,
  getCurrency,
  Goal,
  GoalMove,
  SYSTEM_KEY_DEBT,
  TimePeriod,
  Transaction,
  TransactionType,
  Transfer
} from './types';
import {
  accountNetFlows,
  applyDebtPayment,
  calculateBudgetStatus,
  calculateDebtSummary,
  debtRemaining,
  exportToCsv,
  findDueRecurringInstances,
  parseCsvImport,
  repeatEdit,
  roundToCents,
  setHiddenAccountIds,
  startingBalance,
  todayEpochDay
} from './analytics';
import * as DebtLedger from './debtLedger';
import { change as ledgerChange, isEmptyChange, Ledger, LedgerChange, NEW_DEBT } from './debtLedger';
import { decodeBackup, encodeBackup } from './backup';
import { createInitialState, loadPersistedState, PersistedState, savePersistedState } from './db';

interface BaryaContextValue {
  ready: boolean;
  today: number;
  categories: Category[];
  categoriesById: Map<number, Category>;
  transactions: Transaction[];
  transactionsById: Map<number, Transaction>;
  budgets: Budget[];
  overallBudgetStatus: BudgetStatus | null;
  categoryBudgetStatuses: BudgetStatus[];
  debts: Debt[];
  debtSummary: DebtSummary;
  accounts: Account[];
  goals: Goal[];
  goalMoves: GoalMove[];
  transfers: Transfer[];
  settings: AppSettings;
  currency: CurrencyOption;
  selectedPeriod: TimePeriod;
  setSelectedPeriod: (p: TimePeriod) => void;
  lastBackupAt: number;
  hasCompletedWelcome: boolean;
  completeWelcome: () => void;
  toast: { message: string; undo?: () => void } | null;
  showToast: (message: string, undo?: () => void) => void;
  clearToast: () => void;

  // Actions
  updateSettings: (updater: (s: AppSettings) => AppSettings) => void;
  saveTransaction: (tx: Omit<Transaction, 'id' | 'createdAtMillis'> & { id?: number; createdAtMillis?: number }) => void;
  /** Saves a new expense on a managed account and adds what it took as owed back to that account, under I Owe. */
  /** Saves an expense a managed account paid for as owed to it: a new debt, or added to the open one [ontoId]. */
  saveTransactionAsDebt: (tx: Omit<Transaction, 'id' | 'createdAtMillis'>, held: Account, ontoId: number | null) => void;
  /** Whether deleting [tx] takes the debt it belongs to with it. */
  deletesDebt: (tx: Transaction) => boolean;
  /** Deletes an entry with what is linked to it; the result brings it all back. */
  deleteTransaction: (id: number) => (() => void) | null;
  stopRepeating: (rootId: number) => void;
  addCategory: (cat: Omit<Category, 'id'>) => number;
  updateCategory: (cat: Category) => void;
  deleteCategory: (id: number) => boolean;
  saveBudget: (b: Omit<Budget, 'id'> & { id?: number }) => void;
  deleteBudget: (id: number) => void;
  saveDebt: (d: Omit<Debt, 'id'> & { id?: number }, alsoLogTx?: boolean, accountId?: number | null, managedSide?: boolean) => void;
  recordDebtPayment: (debt: Debt, amount: number, alsoLogTx: boolean, accountId?: number | null, returned?: boolean) => void;
  reopenDebt: (debt: Debt) => void;
  deleteDebt: (id: number, removeLinked?: boolean) => void;
  /** How a debt's money first moved: the account, whether it was an expense paid there, or the managed account it left. */
  debtOrigin: (debt: Debt) => DebtOrigin | null;
  /** Changes the account a debt's money came from or went into, after it was recorded. */
  setDebtAccount: (debt: Debt, accountId: number | null, deduct: boolean) => void;
  /** Takes [amount] out of a managed account into one of the user's own, as an I Owe debt to it. */
  borrowFromAccount: (held: Account, amount: number, intoAccountId: number, note: string) => void;
  saveAccount: (a: Omit<Account, 'id'> & { id?: number }) => void;
  deleteAccount: (id: number) => void;
  moveMoney: (fromId: number, toId: number, amount: number) => Transfer | null;
  deleteTransfer: (id: number) => void;
  restoreTransfer: (t: Transfer) => void;
  saveGoal: (g: Omit<Goal, 'id'> & { id?: number }, initialAccountId?: number | null) => void;
  moveGoalMoney: (goalId: number, amount: number, accountId?: number | null) => void;
  deleteGoal: (goalId: number, returnToAccountId?: number | null) => void;
  /** The first launch's setup, in one step; [replacing] are accounts an earlier pass saved. Returns the new account ids. */
  saveStartingSetup: (budget: Omit<Budget, 'id'> | null, accounts: Omit<Account, 'id'>[], replacing: number[]) => number[];
  /** Test copy only: sample entries, accounts, budgets, debts and goals. */
  loadSampleData: () => void;

  // Backup / CSV / Reset
  buildBackupJson: () => string;
  markBackupDone: () => void;
  restoreBackupJson: (json: string) => number;
  buildCsv: () => string;
  importCsv: (csvText: string) => { imported: number; skipped: number };
  clearAllData: () => void;
}

/** Newest first, the order Android reads entries in. */
function sortTransactions(txs: Transaction[]): Transaction[] {
  return [...txs].sort((a, b) => b.dateEpochDay - a.dateEpochDay || b.createdAtMillis - a.createdAtMillis || b.id - a.id);
}

/** Adds the repeating entries that have come due by [today]. */
function withDueRecurring(state: PersistedState, today: number): PersistedState {
  const { generated, rootUpdates } = findDueRecurringInstances(state.transactions, today);
  if (!generated.length && !rootUpdates.size) return state;
  let nextId = state.nextId;
  const txs = state.transactions.map((t) =>
    rootUpdates.has(t.id) ? { ...t, lastGeneratedEpochDay: rootUpdates.get(t.id) } : t
  );
  for (const g of generated) txs.push({ ...g, id: nextId++ });
  return { ...state, transactions: sortTransactions(txs), nextId };
}

export interface DebtOrigin {
  accountId: number | null;
  spent: boolean;
  transferFrom: number | null;
  /** The debt is made of more than one entry or transfer, so it has no one account. */
  several: boolean;
}

/** Saves a ledger change in one step: deletions first, then debts, then the entries and transfers linked to them. */
function applyLedgerTo(prev: PersistedState, c: LedgerChange): PersistedState {
  if (isEmptyChange(c)) return prev;
  let nextId = prev.nextId;
  let debts = prev.debts.filter((d) => !c.deletedDebtIds.has(d.id));
  let transactions = prev.transactions.filter((t) => !c.deletedTransactionIds.has(t.id));
  let transfers = prev.transfers.filter((t) => !c.deletedTransferIds.has(t.id));
  let newDebt: number | null = null;
  for (const d of c.debts) {
    const id = d.id > 0 ? d.id : nextId++;
    if (d.id <= 0) newDebt = id;
    const saved = { ...d, id, totalAmount: roundToCents(d.totalAmount), paidAmount: roundToCents(d.paidAmount) };
    debts = debts.some((x) => x.id === id) ? debts.map((x) => (x.id === id ? saved : x)) : [saved, ...debts];
  }
  const debtOf = (id: number | null | undefined) => (id === NEW_DEBT ? newDebt : id ?? null);
  // New entries go first in their day, in the order given.
  const latest = new Map<number, number>();
  for (const t of c.transactions) {
    let tx = { ...t, debtId: debtOf(t.debtId), amount: roundToCents(t.amount) };
    if (!t.id) {
      const last = latest.get(t.dateEpochDay) ??
        transactions.reduce((m, x) => (x.dateEpochDay === t.dateEpochDay ? Math.max(m, x.createdAtMillis) : m), 0);
      const at = Math.max(t.createdAtMillis || Date.now(), last + 1);
      latest.set(t.dateEpochDay, at);
      tx = { ...tx, id: nextId++, createdAtMillis: at };
    }
    transactions = transactions.some((x) => x.id === tx.id) ? transactions.map((x) => (x.id === tx.id ? tx : x)) : [...transactions, tx];
  }
  for (const t of c.transfers) {
    const tr = { ...t, id: t.id || nextId++, debtId: debtOf(t.debtId) };
    transfers = transfers.some((x) => x.id === tr.id) ? transfers.map((x) => (x.id === tr.id ? tr : x)) : [tr, ...transfers];
  }
  return { ...prev, debts, transactions: sortTransactions(transactions), transfers, nextId };
}

const ledgerOf = (s: PersistedState) => new Ledger(s.debts, s.transactions, s.transfers, s.categories, s.accounts);
const newPair = () => Math.floor(Math.random() * 2 ** 52) + 1;

export const BaryaContext = createContext<BaryaContextValue | null>(null);

export const BaryaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setReactState] = useState<PersistedState>(() => createInitialState());
  // Mirror of the latest state, so an action's result is known as soon as it returns.
  const stateRef = useRef(state);
  const setState = (next: PersistedState | ((prev: PersistedState) => PersistedState)) => {
    stateRef.current = typeof next === 'function' ? next(stateRef.current) : next;
    setReactState(stateRef.current);
  };
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState(() => todayEpochDay());
  const [selectedPeriod, setSelectedPeriod] = useState<TimePeriod>('TODAY');
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = (message: string, undo?: () => void) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ message, undo });
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 10_000 : 4000);
  };
  const clearToast = () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  };

  // Load persisted state + materialize due recurring transactions
  useEffect(() => {
    let mounted = true;
    loadPersistedState().then((loaded) => {
      if (!mounted) return;
      const t = todayEpochDay();
      // Debts recorded before entries were linked to them are linked once.
      const linked = loaded.debtsLinked ? loaded : { ...applyLedgerTo(loaded, DebtLedger.linkExisting(ledgerOf(loaded))), debtsLinked: true };
      const due = withDueRecurring(linked, t);
      if (due !== loaded) savePersistedState(due);
      setHiddenAccountIds(new Set(due.accounts.filter((a) => a.included === false).map((a) => a.id)));
      setState({ ...due, transactions: sortTransactions(due.transactions) });
      setToday(t);
      setReady(true);
    });
    return () => { mounted = false; };
  }, []);

  // Midnight / visibility date refresh
  useEffect(() => {
    const onVis = () => {
      if (ready && document.visibilityState === 'visible') {
        const t = todayEpochDay();
        if (t !== today) {
          setToday(t);
          setState((prev) => withDueRecurring(prev, t));
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const timer = window.setInterval(onVis, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(timer);
    };
  }, [today, ready]);

  // Persist on state changes
  const isFirstSave = useRef(true);
  useEffect(() => {
    if (!ready) return;
    if (isFirstSave.current) {
      isFirstSave.current = false;
      return;
    }
    savePersistedState(state);
  }, [state, ready]);

  // Apply theme & font CSS classes
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const mode = state.settings.themeMode;
      const resolved = mode === 'SYSTEM' ? (mq.matches ? 'dark' : 'light') : mode.toLowerCase();
      root.dataset.theme = resolved;
      root.dataset.font = state.settings.appFont.toLowerCase();
      const meta = document.getElementById('theme-color-meta');
      if (meta) {
        meta.setAttribute('content', ({ dark: '#000000', pink: '#FCF5EE', coastal: '#EAE0CF' } as Record<string, string>)[resolved] ?? '#E6E7EC');
      }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.settings.themeMode, state.settings.appFont]);

  const categoriesById = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const transactionsById = useMemo(() => new Map(state.transactions.map((t) => [t.id, t])), [state.transactions]);
  const currency = useMemo(() => getCurrency(state.settings.currencyCode), [state.settings.currencyCode]);

  const liveAccounts = useMemo(() => {
    const flows = accountNetFlows(state.transactions, today, state.transfers);
    return state.accounts.map((a) => ({ ...a, balance: roundToCents(a.balance + (flows.get(a.id) ?? 0)) }));
  }, [state.accounts, state.transactions, state.transfers, today]);

  const { overallBudgetStatus, categoryBudgetStatuses } = useMemo(() => {
    // Hiding or showing an account changes what budgets count.
    setHiddenAccountIds(new Set(state.accounts.filter((a) => a.included === false).map((a) => a.id)));
    const all = state.budgets.map((b) =>
      calculateBudgetStatus(
        b,
        state.transactions,
        categoriesById,
        today,
        state.settings.startWeekOnMonday,
        state.debts,
        state.settings.incomeAddsToBudget
      )
    );
    return {
      overallBudgetStatus: all.find((s) => s.budget.categoryId == null) ?? null,
      categoryBudgetStatuses: all.filter((s) => s.budget.categoryId != null)
    };
  }, [state.budgets, state.transactions, categoriesById, today, state.settings.startWeekOnMonday, state.debts, state.settings.incomeAddsToBudget, state.accounts]);

  const debtSummary = useMemo(() => calculateDebtSummary(state.debts), [state.debts]);

  const debtCategoryId = (cats: Category[], type: TransactionType): number | null => {
    const list = cats.filter((c) => c.type === type);
    return (list.find((c) => c.systemKey === SYSTEM_KEY_DEBT) ?? list[0])?.id ?? null;
  };

  const updateSettings = (updater: (s: AppSettings) => AppSettings) => {
    setState((prev) => ({ ...prev, settings: updater(prev.settings) }));
  };

  const completeWelcome = () => setState((prev) => ({ ...prev, hasCompletedWelcome: true }));

  const saveTransaction: BaryaContextValue['saveTransaction'] = (tx) => {
    const linked = tx.id ? stateRef.current.transactions.find((t) => t.id === tx.id) : undefined;
    if (linked && linked.debtId != null) {
      setState((prev) => {
        const old = prev.transactions.find((t) => t.id === tx.id)!;
        const edited: Transaction = { ...old, ...tx, id: old.id, amount: roundToCents(tx.amount), createdAtMillis: old.createdAtMillis };
        return applyLedgerTo(prev, DebtLedger.editEntry(ledgerOf(prev), edited, newPair()));
      });
      return;
    }
    setState((prev) => {
      let nextId = prev.nextId;
      let txs = [...prev.transactions];
      const amount = roundToCents(tx.amount);
      const old = tx.id ? txs.find((t) => t.id === tx.id) : undefined;
      if (old) {
        const root = old.templateId != null ? txs.find((t) => t.id === old.templateId) ?? null : null;
        const [entry, newRoot] = repeatEdit({ ...old, ...tx, id: old.id, amount, createdAtMillis: old.createdAtMillis }, root, today);
        txs = txs.map((t) => (t.id === entry.id ? entry : newRoot && t.id === newRoot.id ? newRoot : t));
      } else {
        // Never older than the day's latest entry, so a new one always lands on top of its day.
        const latest = txs.reduce((m, t) => (t.dateEpochDay === tx.dateEpochDay ? Math.max(m, t.createdAtMillis + 1) : m), 0);
        txs.push({ ...tx, id: nextId++, amount, createdAtMillis: Math.max(tx.createdAtMillis ?? Date.now(), latest) });
      }
      return withDueRecurring({ ...prev, transactions: sortTransactions(txs), nextId }, today);
    });
  };

  const saveTransactionAsDebt: BaryaContextValue['saveTransactionAsDebt'] = (tx, held, ontoId) => {
    setState((prev) => withDueRecurring(
      applyLedgerTo(prev, DebtLedger.spend(ledgerOf(prev), { ...tx, id: 0, createdAtMillis: Date.now() }, held, ontoId)), today
    ));
  };

  const deletesDebt = (tx: Transaction) => DebtLedger.deleteEntry(ledgerOf(stateRef.current), tx).deletedDebtIds.size > 0;

  const deleteTransaction = (id: number): (() => void) | null => {
    const now = stateRef.current;
    const tx = now.transactions.find((t) => t.id === id);
    if (!tx) return null;
    const ledger = ledgerOf(now);
    const c = DebtLedger.deleteEntry(ledger, tx);
    const back = DebtLedger.undo(ledger, c);
    setState((prev) => applyLedgerTo(prev, c));
    return () => setState((prev) => applyLedgerTo(prev, back));
  };

  const stopRepeating = (rootId: number) => {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.id === rootId ? { ...t, repeatCycle: 'NONE' } : t))
    }));
  };

  const addCategory = (cat: Omit<Category, 'id'>): number => {
    const createdId = stateRef.current.nextId;
    setState((prev) => ({
      ...prev,
      categories: [...prev.categories, { ...cat, id: createdId, name: cat.name.trim() }],
      nextId: createdId + 1
    }));
    return createdId;
  };

  const updateCategory = (cat: Category) => {
    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) => (c.id === cat.id && !c.systemKey ? { ...cat, name: cat.name.trim() } : c))
    }));
  };

  const deleteCategory = (id: number): boolean => {
    const now = stateRef.current;
    const target = now.categories.find((c) => c.id === id);
    if (!target || target.systemKey || now.transactions.some((t) => t.categoryId === id)) return false;
    setState((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== id),
      budgets: prev.budgets.filter((b) => b.categoryId !== id)
    }));
    return true;
  };

  const saveBudget: BaryaContextValue['saveBudget'] = (b) => {
    setState((prev) => {
      const limitAmount = roundToCents(b.limitAmount);
      // One budget per category (and one overall): saving a second replaces the first in place.
      const category = b.categoryId ?? null;
      const target = b.id || prev.budgets.find((x) => (x.categoryId ?? null) === category)?.id;
      if (target) {
        const before = prev.budgets.find((x) => x.id === target);
        const cycle = (x: Omit<Budget, 'id'>) => [x.period, x.cycleAnchor, x.cycleDay ?? '', x.customStartEpochDay ?? ''].join('|');
        // When the overall budget's cycle changes, category budgets that shared it follow; ones with their own keep it.
        const follows = (x: Budget) => category == null && x.categoryId != null && before != null && cycle(before) !== cycle(b) && cycle(x) === cycle(before);
        return {
          ...prev,
          budgets: prev.budgets
            .filter((x) => x.id === target || (x.categoryId ?? null) !== category)
            .map((x) => {
              if (x.id === target) return { ...b, id: x.id, limitAmount };
              return follows(x) ? { ...x, period: b.period, cycleAnchor: b.cycleAnchor, cycleDay: b.cycleDay, customStartEpochDay: b.customStartEpochDay } : x;
            })
        };
      }
      return { ...prev, budgets: [...prev.budgets, { ...b, id: prev.nextId, limitAmount }], nextId: prev.nextId + 1 };
    });
  };

  const deleteBudget = (id: number) => {
    setState((prev) => ({ ...prev, budgets: prev.budgets.filter((b) => b.id !== id) }));
  };

  const managedAccountFor = (st: PersistedState, debt: Debt | Omit<Debt, 'id'>): Account | undefined => {
    if (debt.direction !== 'I_OWE') return undefined;
    const managed = st.accounts.filter((a) => a.isHeld);
    return managed.find((a) => a.id === debt.managedAccountId) ??
      managed.find((a) => a.name.toLowerCase() === debt.personName.trim().toLowerCase());
  };

  /** Lending money out is cash leaving (Expense); borrowing money is cash received (Income). */
  const loanEntry = (ledger: Ledger, debt: Debt, amount: number, accountId: number | null, debtId: number): Transaction | null => {
    const lent = debt.direction === 'OWED_TO_ME';
    const type: TransactionType = lent ? 'EXPENSE' : 'INCOME';
    const categoryId = ledger.loanCategoryId(type);
    if (categoryId == null) return null;
    const suffix = debt.note.trim() ? ` (${debt.note})` : '';
    return {
      id: 0, amount: roundToCents(amount), note: `${lent ? 'Lent to' : 'Borrowed from'} ${debt.personName}${suffix}`,
      categoryId, type, dateEpochDay: debt.createdEpochDay, createdAtMillis: Date.now(), repeatCycle: 'NONE',
      accountId, debtId, debtPart: 'ORIGIN'
    };
  };

  const paymentNote = (debt: Debt) =>
    debt.direction === 'OWED_TO_ME' ? `Paid back by ${debt.personName}` : `Debt payment to ${debt.personName}`;

  /** A payment's entry, and its other side when the debt is owed to a managed account. */
  const paymentEntries = (ledger: Ledger, debt: Debt, amount: number, type: TransactionType, note: string, accountId: number | null, returned: boolean): Transaction[] => {
    const categoryId = ledger.loanCategoryId(type);
    if (categoryId == null) return [];
    const payment: Transaction = {
      id: 0, amount, note, categoryId, type, dateEpochDay: todayEpochDay(), createdAtMillis: Date.now(), repeatCycle: 'NONE', accountId
    };
    return DebtLedger.paymentEntries(ledger, debt, payment, newPair(), returned);
  };

  const saveDebt: BaryaContextValue['saveDebt'] = (input, alsoLogTx = false, accountId = null, managedSide = false) => {
    setState((prev) => {
      const ledger = ledgerOf(prev);
      const debt: Debt = {
        ...input,
        id: input.id && input.id > 0 ? input.id : 0,
        totalAmount: roundToCents(input.totalAmount),
        paidAmount: roundToCents(input.paidAmount)
      } as Debt;
      if (!debt.id) {
        // Owed to a managed account, picked or typed by its name: linked to it, so repayments return there.
        const managed = managedAccountFor(prev, debt);
        if (managed) {
          return applyLedgerTo(prev, DebtLedger.borrow(ledger, { ...debt, personName: managed.name, managedAccountId: managed.id }, accountId, managedSide));
        }
        // Only what is still owed changed hands as a loan: anything already paid back came back too.
        const outstanding = roundToCents(Math.max(0, debt.totalAmount - debt.paidAmount));
        const logged = alsoLogTx && !debt.isSettled && outstanding > 0.005 ? loanEntry(ledger, debt, outstanding, accountId, NEW_DEBT) : null;
        return applyLedgerTo(prev, ledgerChange({ debts: [debt], transactions: logged ? [logged] : [] }));
      }
      const previous = ledger.debt(debt.id);
      const paidDelta = roundToCents(debt.paidAmount - (previous?.paidAmount ?? debt.paidAmount));
      let entries: Transaction[] = [];
      if ((alsoLogTx || managedSide) && Math.abs(paidDelta) > 0.005) {
        const repaying = paidDelta > 0;
        const type: TransactionType = (debt.direction === 'OWED_TO_ME') === repaying ? 'INCOME' : 'EXPENSE';
        entries = paymentEntries(ledger, debt, Math.abs(paidDelta), type, repaying ? paymentNote(debt) : `Debt adjustment (${debt.personName})`, accountId, managedSide);
      }
      return applyLedgerTo(prev, ledgerChange({ debts: [debt], transactions: entries }));
    });
  };

  const recordDebtPayment: BaryaContextValue['recordDebtPayment'] = (debt, amount, alsoLogTx, accountId = null, returned = false) => {
    // Never more than is still owed, and nothing at all on a settled debt (no zero-amount logs).
    const applied = roundToCents(Math.min(amount, debtRemaining(debt)));
    if (applied <= 0.005) return;
    const updated = applyDebtPayment(debt, applied);
    // Receiving repayment from someone = Income; paying back your own debt = Expense
    const type: TransactionType = debt.direction === 'OWED_TO_ME' ? 'INCOME' : 'EXPENSE';
    setState((prev) => {
      const entries = alsoLogTx || returned ? paymentEntries(ledgerOf(prev), debt, applied, type, paymentNote(debt), accountId, returned) : [];
      return applyLedgerTo(prev, ledgerChange({ debts: [updated], transactions: entries }));
    });
  };

  const reopenDebt = (debt: Debt) => setState((prev) => applyLedgerTo(prev, DebtLedger.reopen(ledgerOf(prev), debt)));

  const deleteDebt = (id: number, removeLinked = false) => {
    setState((prev) => {
      const ledger = ledgerOf(prev);
      const debt = ledger.debt(id);
      return debt ? applyLedgerTo(prev, DebtLedger.deleteDebt(ledger, debt, removeLinked)) : prev;
    });
  };

  const debtOrigin = (debt: Debt): DebtOrigin | null => {
    const ledger = ledgerOf(stateRef.current);
    const several = ledger.startsOf(debt.id) > 1;
    const entry = ledger.originOf(debt.id);
    if (entry) {
      // Taken out of the managed account without saying where it went.
      if (debt.direction === 'I_OWE' && ledger.isLoan(entry) && entry.type === 'EXPENSE') {
        return { accountId: null, spent: false, transferFrom: entry.accountId ?? null, several };
      }
      return { accountId: entry.accountId ?? null, spent: !ledger.isLoan(entry), transferFrom: null, several };
    }
    const move = ledger.transfersOf(debt.id)[0];
    return move ? { accountId: move.toAccountId, spent: false, transferFrom: move.fromAccountId, several } : null;
  };

  const setDebtAccount = (debt: Debt, accountId: number | null, deduct: boolean) => {
    setState((prev) => {
      // [debt] may carry edits that are still being saved.
      const ledger = new Ledger(prev.debts.map((d) => (d.id === debt.id ? debt : d)), prev.transactions, prev.transfers, prev.categories, prev.accounts);
      const entry = ledger.originOf(debt.id);
      const transfer = ledger.transfersOf(debt.id)[0];
      if ((!entry || ledger.isLoan(entry)) && ledger.accounts.some((a) => a.id === debt.managedAccountId)) {
        return applyLedgerTo(prev, DebtLedger.setBorrowed(ledger, debt, accountId, deduct));
      }
      if (entry) return applyLedgerTo(prev, DebtLedger.editEntry(ledger, { ...entry, accountId }, newPair()));
      if (accountId == null) return prev;
      if (transfer) {
        return accountId !== transfer.fromAccountId ? applyLedgerTo(prev, ledgerChange({ transfers: [{ ...transfer, toAccountId: accountId }] })) : prev;
      }
      const loan = loanEntry(ledger, debt, debt.totalAmount, accountId, debt.id);
      return applyLedgerTo(prev, ledgerChange({ transactions: loan ? [loan] : [] }));
    });
  };

  const borrowFromAccount = (held: Account, amount: number, intoAccountId: number, note: string) => {
    const value = roundToCents(amount);
    if (value <= 0 || intoAccountId === held.id) return;
    setState((prev) => applyLedgerTo(prev, DebtLedger.borrow(ledgerOf(prev), {
      id: 0, personName: held.name, note: note.trim(), emoji: held.type.emoji, colorHex: 0xFF279AF4, totalAmount: value, paidAmount: 0,
      direction: 'I_OWE', createdEpochDay: todayEpochDay(), dueEpochDay: null, isSettled: false, paidBeforeSettle: null, managedAccountId: held.id
    }, intoAccountId, true)));
  };

  const saveAccount: BaryaContextValue['saveAccount'] = (a) => {
    setState((prev) => {
      const flows = accountNetFlows(prev.transactions, today, prev.transfers);
      if (a.id && a.id > 0) {
        const starting = startingBalance(a.balance, flows.get(a.id) ?? 0);
        return {
          ...prev,
          accounts: prev.accounts.map((x) => (x.id === a.id ? { ...a, id: x.id, balance: starting } : x))
        };
      }
      return {
        ...prev,
        accounts: [...prev.accounts, { ...a, id: prev.nextId, balance: roundToCents(a.balance) }],
        nextId: prev.nextId + 1
      };
    });
  };

  const deleteAccount = (id: number) => {
    setState((prev) => {
      // The budget keeps the kind of money it drew on (cash, e-wallet), as budgets made before accounts did.
      const kind = prev.accounts.find((a) => a.id === id)?.type.source ?? 'CASH';
      return {
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
        budgets: prev.budgets.map((b) => (b.sourceAccountId === id ? { ...b, sourceAccountId: null, source: kind } : b)),
        // Debts owed to it are no longer tied to it.
        debts: prev.debts.map((d) => (d.managedAccountId === id ? { ...d, managedAccountId: null } : d))
      };
    });
  };

  const moveMoney = (fromAccountId: number, toAccountId: number, amount: number): Transfer | null => {
    const clean = roundToCents(amount);
    if (clean <= 0 || fromAccountId === toAccountId) return null;
    const created: Transfer = {
      id: stateRef.current.nextId,
      fromAccountId,
      toAccountId,
      amount: clean,
      dateEpochDay: today,
      createdAtMillis: Date.now()
    };
    setState((prev) => ({ ...prev, transfers: [created, ...prev.transfers], nextId: created.id + 1 }));
    return created;
  };

  /** Undoes a transfer: the money goes back. One made by borrowing takes its debt with it. */
  const deleteTransfer = (id: number) => {
    setState((prev) => {
      const ledger = ledgerOf(prev);
      const transfer = prev.transfers.find((t) => t.id === id);
      return transfer ? applyLedgerTo(prev, DebtLedger.deleteTransfer(ledger, transfer)) : prev;
    });
  };

  const restoreTransfer = (t: Transfer) => {
    setState((prev) => (prev.transfers.some((x) => x.id === t.id) ? prev : { ...prev, transfers: [t, ...prev.transfers] }));
  };

  const saveGoal: BaryaContextValue['saveGoal'] = (g, initialAccountId = null) => {
    setState((prev) => {
      let nextId = prev.nextId;
      const old = g.id ? prev.goals.find((x) => x.id === g.id) : undefined;
      if (old) {
        const savedNow = roundToCents(g.savedAmount);
        const change = roundToCents(savedNow - old.savedAmount);
        const moved = Math.abs(change) >= 0.005;
        return {
          ...prev,
          goals: prev.goals.map((x) =>
            x.id === old.id
              ? {
                  ...g,
                  id: x.id,
                  targetAmount: roundToCents(g.targetAmount),
                  savedAmount: savedNow,
                  lastAccountId: moved ? initialAccountId ?? old.lastAccountId : old.lastAccountId
                }
              : x
          ),
          goalMoves: moved
            ? [{ id: nextId, goalId: old.id, accountId: initialAccountId, amount: change, dateEpochDay: today, createdAtMillis: Date.now() }, ...prev.goalMoves]
            : prev.goalMoves,
          accounts: moved && initialAccountId != null
            ? prev.accounts.map((a) => (a.id === initialAccountId ? { ...a, balance: roundToCents(a.balance - change) } : a))
            : prev.accounts,
          nextId: nextId + 1
        };
      }
      const goalId = nextId++;
      const saved = roundToCents(g.savedAmount);
      const newGoal: Goal = {
        ...g,
        id: goalId,
        targetAmount: roundToCents(g.targetAmount),
        savedAmount: saved,
        lastAccountId: initialAccountId ?? g.lastAccountId ?? null
      };
      const goalMoves = [...prev.goalMoves];
      const accounts = [...prev.accounts];
      if (saved > 0 && initialAccountId != null) {
        goalMoves.unshift({ id: nextId++, goalId, accountId: initialAccountId, amount: saved, dateEpochDay: today, createdAtMillis: Date.now() });
        const idx = accounts.findIndex((a) => a.id === initialAccountId);
        if (idx >= 0) accounts[idx] = { ...accounts[idx], balance: roundToCents(accounts[idx].balance - saved) };
      }
      return { ...prev, goals: [...prev.goals, newGoal], goalMoves, accounts, nextId };
    });
  };

  const moveGoalMoney = (goalId: number, requested: number, accountId: number | null = null) => {
    setState((prev) => {
      const goal = prev.goals.find((g) => g.id === goalId);
      if (!goal) return prev;
      const move = roundToCents(requested < 0 ? -Math.min(-requested, Math.max(0, goal.savedAmount)) : requested);
      if (Math.abs(move) < 0.005) return prev;
      const goals = prev.goals.map((g) =>
        g.id === goalId ? { ...g, savedAmount: roundToCents(g.savedAmount + move), lastAccountId: accountId ?? g.lastAccountId } : g
      );
      const accounts = accountId != null
        ? prev.accounts.map((a) => (a.id === accountId ? { ...a, balance: roundToCents(a.balance - move) } : a))
        : prev.accounts;
      const goalMoves: GoalMove[] = [
        { id: prev.nextId, goalId, accountId, amount: move, dateEpochDay: today, createdAtMillis: Date.now() },
        ...prev.goalMoves
      ];
      return { ...prev, goals, accounts, goalMoves, nextId: prev.nextId + 1 };
    });
  };

  const deleteGoal = (goalId: number, returnToAccountId: number | null = null) => {
    setState((prev) => {
      const goal = prev.goals.find((g) => g.id === goalId);
      const accounts =
        goal && goal.savedAmount > 0 && returnToAccountId != null
          ? prev.accounts.map((a) =>
              a.id === returnToAccountId ? { ...a, balance: roundToCents(a.balance + goal.savedAmount) } : a
            )
          : prev.accounts;
      return {
        ...prev,
        goals: prev.goals.filter((g) => g.id !== goalId),
        goalMoves: prev.goalMoves.filter((m) => m.goalId !== goalId),
        accounts
      };
    });
  };

  const saveStartingSetup: BaryaContextValue['saveStartingSetup'] = (budget, newAccounts, replacing) => {
    const firstId = stateRef.current.nextId;
    const ids = newAccounts.map((_, i) => firstId + i);
    setState((prev) => {
      let nextId = prev.nextId;
      const gone = new Set(replacing);
      const createdAccounts: Account[] = newAccounts.map((a) => ({ ...a, id: nextId++, balance: roundToCents(a.balance) }));
      let budgets = prev.budgets.filter((b) => b.sourceAccountId == null || !gone.has(b.sourceAccountId));
      if (budget && budget.limitAmount > 0) {
        // One overall budget: setting it up again replaces the first.
        const existing = budgets.find((b) => b.categoryId == null);
        const saved = { ...budget, id: existing?.id ?? nextId++, limitAmount: roundToCents(budget.limitAmount), sourceAccountId: null };
        budgets = existing ? budgets.map((b) => (b.id === existing.id ? saved : b)) : [...budgets, saved];
      }
      return {
        ...prev,
        accounts: [...prev.accounts.filter((a) => !gone.has(a.id)), ...createdAccounts],
        budgets,
        nextId
      };
    });
    return ids;
  };

  const loadSampleData = () => {
    import('./sampleData').then(({ buildSampleState }) => {
      const sample = buildSampleState(stateRef.current, todayEpochDay());
      setState({ ...sample, debtsLinked: true });
    });
  };

  const buildBackupJson = () =>
    encodeBackup({
      categories: state.categories,
      transactions: state.transactions,
      budgets: state.budgets,
      debts: state.debts,
      settings: state.settings,
      accounts: state.accounts,
      goals: state.goals,
      transfers: state.transfers,
      goalMoves: state.goalMoves
    });

  const markBackupDone = () => setState((prev) => ({ ...prev, lastBackupAt: Date.now() }));

  const restoreBackupJson = (json: string): number => {
    const snap = decodeBackup(json);
    const maxId = Math.max(
      10,
      ...snap.categories.map((c) => c.id),
      ...snap.transactions.map((t) => t.id),
      ...snap.budgets.map((b) => b.id),
      ...snap.debts.map((d) => d.id),
      ...(snap.accounts ?? []).map((a) => a.id),
      ...(snap.goals ?? []).map((g) => g.id),
      ...(snap.transfers ?? []).map((t) => t.id),
      ...(snap.goalMoves ?? []).map((m) => m.id)
    );
    setState((prev) => withDueRecurring({
      ...prev,
      categories: snap.categories,
      transactions: sortTransactions(snap.transactions),
      budgets: snap.budgets,
      debts: snap.debts,
      accounts: snap.accounts ?? prev.accounts,
      goals: snap.goals ?? prev.goals,
      transfers: snap.transfers ?? prev.transfers,
      goalMoves: snap.goalMoves ?? prev.goalMoves,
      settings: snap.settings ? { ...prev.settings, ...snap.settings } : prev.settings,
      nextId: Math.max(maxId + 1, prev.nextId),
      hasCompletedWelcome: true,
      // A backup from before entries were linked to their debts is linked now.
      debtsLinked: false
    }, today));
    setState((prev) => ({ ...applyLedgerTo(prev, DebtLedger.linkExisting(ledgerOf(prev))), debtsLinked: true }));
    return snap.transactions.length;
  };

  const buildCsv = () => exportToCsv(state.transactions, categoriesById, state.settings.currencyCode);

  const importCsv = (csvText: string) => {
    const { rows, skippedLines } = parseCsvImport(csvText);
    if (!rows.length) return { imported: 0, skipped: skippedLines };
    setState((prev) => {
      let nextId = prev.nextId;
      const cats = [...prev.categories];
      const txs = [...prev.transactions];
      for (const r of rows) {
        let cat = cats.find((c) => c.type === r.type && c.name.toLowerCase() === r.categoryName.toLowerCase());
        if (!cat) {
          cat = {
            id: nextId++,
            name: r.categoryName,
            emoji: r.type === 'INCOME' ? '💰' : '📌',
            colorHex: CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length],
            type: r.type,
            isDefault: false
          };
          cats.push(cat);
        }
        txs.unshift({
          id: nextId++,
          amount: r.amount,
          note: r.note,
          categoryId: cat.id,
          type: r.type,
          dateEpochDay: r.dateEpochDay,
          createdAtMillis: Date.now(),
          repeatCycle: 'NONE'
        });
      }
      return { ...prev, categories: cats, transactions: sortTransactions(txs), nextId };
    });
    return { imported: rows.length, skipped: skippedLines };
  };

  const clearAllData = () => {
    const fresh = createInitialState();
    fresh.hasCompletedWelcome = true;
    fresh.settings = stateRef.current.settings;
    setState(fresh);
  };

  return (
    <BaryaContext.Provider
      value={{
        ready,
        today,
        categories: state.categories,
        categoriesById,
        transactions: state.transactions,
        transactionsById,
        budgets: state.budgets,
        overallBudgetStatus,
        categoryBudgetStatuses,
        debts: state.debts,
        debtSummary,
        accounts: liveAccounts,
        goals: state.goals,
        goalMoves: state.goalMoves,
        transfers: state.transfers,
        settings: state.settings,
        currency,
        selectedPeriod,
        setSelectedPeriod,
        lastBackupAt: state.lastBackupAt,
        hasCompletedWelcome: state.hasCompletedWelcome,
        completeWelcome,
        toast,
        showToast,
        clearToast,
        updateSettings,
        saveTransaction,
        saveTransactionAsDebt,
        deletesDebt,
        deleteTransaction,
        stopRepeating,
        addCategory,
        updateCategory,
        deleteCategory,
        saveBudget,
        deleteBudget,
        saveDebt,
        recordDebtPayment,
        reopenDebt,
        deleteDebt,
        debtOrigin,
        setDebtAccount,
        borrowFromAccount,
        saveAccount,
        deleteAccount,
        moveMoney,
        deleteTransfer,
        restoreTransfer,
        saveGoal,
        moveGoalMoney,
        deleteGoal,
        saveStartingSetup,
        loadSampleData,
        buildBackupJson,
        markBackupDone,
        restoreBackupJson,
        buildCsv,
        importCsv,
        clearAllData
      }}
    >
      {children}
    </BaryaContext.Provider>
  );
};

export function useBarya(): BaryaContextValue {
  const ctx = useContext(BaryaContext);
  if (!ctx) throw new Error('useBarya must be used inside BaryaProvider');
  return ctx;
}
