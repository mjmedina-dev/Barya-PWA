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
  reopenedPaidAmount,
  repeatEdit,
  roundToCents,
  todayEpochDay
} from './analytics';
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
  deleteTransaction: (id: number) => Transaction | null;
  restoreTransaction: (tx: Transaction) => void;
  stopRepeating: (rootId: number) => void;
  addCategory: (cat: Omit<Category, 'id'>) => number;
  updateCategory: (cat: Category) => void;
  deleteCategory: (id: number) => boolean;
  saveBudget: (b: Omit<Budget, 'id'> & { id?: number }) => void;
  deleteBudget: (id: number) => void;
  saveDebt: (d: Omit<Debt, 'id'> & { id?: number }, alsoLogTx?: boolean, accountId?: number | null) => void;
  recordDebtPayment: (debt: Debt, amount: number, alsoLogTx: boolean, accountId?: number | null) => void;
  reopenDebt: (debt: Debt) => void;
  deleteDebt: (id: number, removeLinked?: boolean) => void;
  saveAccount: (a: Omit<Account, 'id'> & { id?: number }) => void;
  deleteAccount: (id: number) => void;
  moveMoney: (fromId: number, toId: number, amount: number) => Transfer | null;
  deleteTransfer: (id: number) => void;
  saveGoal: (g: Omit<Goal, 'id'> & { id?: number }, initialAccountId?: number | null) => void;
  moveGoalMoney: (goalId: number, amount: number, accountId?: number | null) => void;
  deleteGoal: (goalId: number, returnToAccountId?: number | null) => void;
  saveStartingSetup: (budget: Omit<Budget, 'id'> | null, accounts: Omit<Account, 'id'>[]) => void;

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

const nearly = (a: number, b: number) => Math.abs(a - b) < 0.005;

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
      const due = withDueRecurring(loaded, t);
      if (due !== loaded) savePersistedState(due);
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
        meta.setAttribute('content', resolved === 'dark' ? '#000000' : resolved === 'pink' ? '#FCF5EE' : '#FFFFFF');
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
  }, [state.budgets, state.transactions, categoriesById, today, state.settings.startWeekOnMonday, state.debts, state.settings.incomeAddsToBudget]);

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

  const deleteTransaction = (id: number): Transaction | null => {
    const removed = stateRef.current.transactions.find((t) => t.id === id) ?? null;
    setState((prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }));
    return removed;
  };

  const restoreTransaction = (tx: Transaction) => {
    setState((prev) =>
      prev.transactions.some((t) => t.id === tx.id)
        ? prev
        : { ...prev, transactions: sortTransactions([tx, ...prev.transactions]) }
    );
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
        return {
          ...prev,
          budgets: prev.budgets
            .filter((x) => x.id === target || (x.categoryId ?? null) !== category)
            .map((x) => (x.id === target ? { ...b, id: x.id, limitAmount } : x))
        };
      }
      return { ...prev, budgets: [...prev.budgets, { ...b, id: prev.nextId, limitAmount }], nextId: prev.nextId + 1 };
    });
  };

  const deleteBudget = (id: number) => {
    setState((prev) => ({ ...prev, budgets: prev.budgets.filter((b) => b.id !== id) }));
  };

  const saveDebt: BaryaContextValue['saveDebt'] = (d, alsoLogTx = false, accountId = null) => {
    setState((prev) => {
      let nextId = prev.nextId;
      const isNew = !d.id || d.id <= 0;
      const previous = isNew ? null : prev.debts.find((x) => x.id === d.id) ?? null;
      const savedDebt: Debt = {
        ...d,
        id: isNew ? nextId++ : d.id!,
        totalAmount: roundToCents(d.totalAmount),
        paidAmount: roundToCents(d.paidAmount)
      };
      const debts = isNew ? [savedDebt, ...prev.debts] : prev.debts.map((x) => (x.id === savedDebt.id ? savedDebt : x));
      const transactions = [...prev.transactions];

      const outstanding = roundToCents(Math.max(0, savedDebt.totalAmount - savedDebt.paidAmount));
      if (alsoLogTx && isNew && !savedDebt.isSettled && outstanding > 0.005) {
        const txType: TransactionType = savedDebt.direction === 'OWED_TO_ME' ? 'EXPENSE' : 'INCOME';
        const cid = debtCategoryId(prev.categories, txType);
        if (cid != null) {
          const prefix = savedDebt.direction === 'OWED_TO_ME' ? 'Lent to' : 'Borrowed from';
          const suffix = savedDebt.note.trim() ? ` (${savedDebt.note.trim()})` : '';
          transactions.unshift({
            id: nextId++,
            amount: outstanding,
            note: `${prefix} ${savedDebt.personName}${suffix}`,
            categoryId: cid,
            type: txType,
            dateEpochDay: savedDebt.createdEpochDay,
            createdAtMillis: Date.now(),
            repeatCycle: 'NONE',
            accountId
          });
        }
      } else if (alsoLogTx && !isNew && previous) {
        const delta = roundToCents(savedDebt.paidAmount - previous.paidAmount);
        if (Math.abs(delta) > 0.005) {
          const inc = delta > 0;
          const txType: TransactionType =
            savedDebt.direction === 'OWED_TO_ME' ? (inc ? 'INCOME' : 'EXPENSE') : (inc ? 'EXPENSE' : 'INCOME');
          const cid = debtCategoryId(prev.categories, txType);
          if (cid != null) {
            const noteText = inc
              ? savedDebt.direction === 'OWED_TO_ME'
                ? `Paid back by ${savedDebt.personName}`
                : `Debt payment to ${savedDebt.personName}`
              : `Debt adjustment (${savedDebt.personName})`;
            transactions.unshift({
              id: nextId++,
              amount: Math.abs(delta),
              note: noteText,
              categoryId: cid,
              type: txType,
              dateEpochDay: today,
              createdAtMillis: Date.now(),
              repeatCycle: 'NONE',
              accountId
            });
          }
        }
      }

      return { ...prev, debts, transactions: sortTransactions(transactions), nextId };
    });
  };

  const recordDebtPayment: BaryaContextValue['recordDebtPayment'] = (debt, amount, alsoLogTx, accountId = null) => {
    const applied = roundToCents(Math.min(amount, debtRemaining(debt)));
    if (applied <= 0.005) return;
    const updated = applyDebtPayment(debt, applied);
    setState((prev) => {
      let nextId = prev.nextId;
      const debts = prev.debts.map((x) => (x.id === updated.id ? updated : x));
      const transactions = [...prev.transactions];
      if (alsoLogTx) {
        const txType: TransactionType = debt.direction === 'OWED_TO_ME' ? 'INCOME' : 'EXPENSE';
        const cid = debtCategoryId(prev.categories, txType);
        if (cid != null) {
          transactions.unshift({
            id: nextId++,
            amount: applied,
            note: debt.direction === 'OWED_TO_ME' ? `Paid back by ${debt.personName}` : `Debt payment to ${debt.personName}`,
            categoryId: cid,
            type: txType,
            dateEpochDay: today,
            createdAtMillis: Date.now(),
            repeatCycle: 'NONE',
            accountId
          });
        }
      }
      return { ...prev, debts, transactions: sortTransactions(transactions), nextId };
    });
  };

  const reopenDebt = (debt: Debt) => {
    setState((prev) => {
      const d = prev.debts.find((x) => x.id === debt.id);
      if (!d) return prev;
      // The payment that settled it, when it was logged, goes away with the reopening.
      const type: TransactionType = d.direction === 'OWED_TO_ME' ? 'INCOME' : 'EXPENSE';
      const note = d.direction === 'OWED_TO_ME' ? `Paid back by ${d.personName}` : `Debt payment to ${d.personName}`;
      const cid = debtCategoryId(prev.categories, type);
      const before = d.paidBeforeSettle;
      const logged = prev.transactions
        .filter((t) =>
          t.type === type && t.categoryId === cid && t.note === note && t.dateEpochDay >= d.createdEpochDay &&
          (before != null ? nearly(t.amount, d.paidAmount - before) : t.amount <= d.paidAmount + 0.005))
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis || b.id - a.id)[0];
      return {
        ...prev,
        transactions: logged ? prev.transactions.filter((t) => t.id !== logged.id) : prev.transactions,
        debts: prev.debts.map((x) =>
          x.id === d.id
            ? { ...d, isSettled: false, paidAmount: reopenedPaidAmount(d, logged?.amount ?? null), paidBeforeSettle: null }
            : x
        )
      };
    });
  };

  const deleteDebt = (id: number, removeLinked = false) => {
    setState((prev) => {
      const d = prev.debts.find((x) => x.id === id);
      const debts = prev.debts.filter((x) => x.id !== id);
      if (!d || !removeLinked) return { ...prev, debts };
      const suffix = d.note.trim() ? ` (${d.note.trim()})` : '';
      const owed = d.direction === 'OWED_TO_ME';
      const notes = new Set([
        `${owed ? 'Lent to' : 'Borrowed from'} ${d.personName}${suffix}`,
        owed ? `Paid back by ${d.personName}` : `Debt payment to ${d.personName}`,
        `Debt adjustment (${d.personName})`
      ]);
      const loans = new Set(prev.categories.filter((c) => c.systemKey === SYSTEM_KEY_DEBT).map((c) => c.id));
      return {
        ...prev,
        debts,
        transactions: prev.transactions.filter(
          (t) => !(loans.has(t.categoryId) && t.dateEpochDay >= d.createdEpochDay && notes.has(t.note))
        )
      };
    });
  };

  const saveAccount: BaryaContextValue['saveAccount'] = (a) => {
    setState((prev) => {
      const flows = accountNetFlows(prev.transactions, today, prev.transfers);
      if (a.id && a.id > 0) {
        const net = flows.get(a.id) ?? 0;
        const starting = roundToCents(a.balance - net);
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
    setState((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.id !== id) }));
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

  const deleteTransfer = (id: number) => {
    setState((prev) => ({ ...prev, transfers: prev.transfers.filter((t) => t.id !== id) }));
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

  const saveStartingSetup: BaryaContextValue['saveStartingSetup'] = (budget, newAccounts) => {
    setState((prev) => {
      let nextId = prev.nextId;
      const createdAccounts: Account[] = newAccounts.map((a) => ({
        ...a,
        id: nextId++,
        balance: roundToCents(a.balance)
      }));
      const budgets = [...prev.budgets];
      if (budget && budget.limitAmount > 0) {
        budgets.push({
          ...budget,
          id: nextId++,
          limitAmount: roundToCents(budget.limitAmount),
          sourceAccountId: null
        });
      }
      return {
        ...prev,
        accounts: [...prev.accounts, ...createdAccounts],
        budgets,
        hasCompletedWelcome: true,
        nextId
      };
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
      hasCompletedWelcome: true
    }, today));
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
        deleteTransaction,
        restoreTransaction,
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
        saveAccount,
        deleteAccount,
        moveMoney,
        deleteTransfer,
        saveGoal,
        moveGoalMoney,
        deleteGoal,
        saveStartingSetup,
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
