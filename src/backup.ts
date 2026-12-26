import {
  Account,
  accountTypeFromKey,
  accountTypeKey,
  AppSettings,
  Budget,
  budgetSourceKey,
  Category,
  Debt,
  DebtRepeat,
  DEFAULT_SETTINGS,
  Goal,
  GoalMove,
  MoneySource,
  RepeatCycle,
  Transfer,
  Transaction
} from './types';

export interface BackupSnapshot {
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  debts: Debt[];
  settings?: Partial<AppSettings>;
  accounts?: Account[];
  goals?: Goal[];
  transfers?: Transfer[];
  goalMoves?: GoalMove[];
}

const FORMAT = 'barya-backup';
/**
 * Format 3 marks accounts that hold someone else's money or are left out of the totals, and links entries to their debts.
 * Format 4 has debts that repeat, or budgets and entries that go by two days a month, which older versions would lose or
 * restore as monthly. A backup without any of them is still written as format 3.
 */
const VERSION = 4;

function versionFor(snapshot: BackupSnapshot): number {
  return snapshot.debts.some((d) => d.repeat != null) ||
    snapshot.budgets.some((b) => b.period === 'TWICE_MONTHLY') ||
    snapshot.transactions.some((t) => t.repeatCycle === 'TWICE_MONTHLY')
    ? VERSION
    : 3;
}

export function encodeBackup(snapshot: BackupSnapshot): string {
  const root: Record<string, unknown> = {
    format: FORMAT,
    version: versionFor(snapshot),
    exportedAt: Date.now(),
    categories: snapshot.categories.map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.emoji,
      colorHex: c.colorHex,
      type: c.type,
      isDefault: c.isDefault,
      ...(c.systemKey ? { systemKey: c.systemKey } : {})
    })),
    transactions: snapshot.transactions.map((t) => ({
      id: t.id,
      amount: t.amount,
      note: t.note,
      categoryId: t.categoryId,
      type: t.type,
      date: t.dateEpochDay,
      createdAt: t.createdAtMillis,
      repeat: t.repeatCycle,
      ...(t.templateId != null ? { templateId: t.templateId } : {}),
      ...(t.accountId != null ? { accountId: t.accountId } : {}),
      ...(t.lastGeneratedEpochDay != null ? { lastGenerated: t.lastGeneratedEpochDay } : {}),
      ...(t.debtId != null ? { debtId: t.debtId } : {}),
      ...(t.debtPart != null ? { debtPart: t.debtPart } : {}),
      ...(t.debtPair != null ? { debtPair: t.debtPair } : {}),
      ...(t.repeatFromEpochDay != null ? { repeatFrom: t.repeatFromEpochDay } : {})
    })),
    budgets: snapshot.budgets.map((b) => ({
      id: b.id,
      ...(b.categoryId != null ? { categoryId: b.categoryId } : {}),
      limit: b.limitAmount,
      period: b.period,
      anchor: b.cycleAnchor,
      ...(b.cycleDay != null ? { cycleDay: b.cycleDay } : {}),
      ...(b.customStartEpochDay != null ? { customStart: b.customStartEpochDay } : {}),
      source: budgetSourceKey(b)
    })),
    debts: snapshot.debts.map((d) => ({
      id: d.id,
      person: d.personName,
      note: d.note,
      emoji: d.emoji,
      colorHex: d.colorHex,
      total: d.totalAmount,
      paid: d.paidAmount,
      direction: d.direction,
      created: d.createdEpochDay,
      ...(d.dueEpochDay != null ? { due: d.dueEpochDay } : {}),
      settled: d.isSettled,
      ...(d.paidBeforeSettle != null ? { paidBeforeSettle: d.paidBeforeSettle } : {}),
      ...(d.managedAccountId != null ? { managedAccount: d.managedAccountId } : {}),
      ...(d.inSeries ? { inSeries: true } : {}),
      ...(d.repeat ? {
        repeat: {
          cycle: d.repeat.cycle,
          amount: d.repeat.amount,
          from: d.repeat.fromEpochDay,
          ...(d.repeat.dueFromEpochDay != null ? { dueFrom: d.repeat.dueFromEpochDay } : {}),
          count: d.repeat.count,
          ...(d.repeat.left != null ? { left: d.repeat.left } : {})
        }
      } : {})
    })),
    accounts: (snapshot.accounts ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      type: accountTypeKey(a.type),
      balance: a.balance,
      color: a.colorHex,
      digits: a.lastDigits,
      held: Boolean(a.isHeld),
      included: a.included !== false
    })),
    goals: (snapshot.goals ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      emoji: g.emoji,
      color: g.colorHex,
      target: g.targetAmount,
      saved: g.savedAmount,
      ...(g.dueEpochDay != null ? { due: g.dueEpochDay } : {}),
      ...(g.lastAccountId != null ? { lastAccount: g.lastAccountId } : {})
    })),
    transfers: (snapshot.transfers ?? []).map((t) => ({
      id: t.id,
      from: t.fromAccountId,
      to: t.toAccountId,
      amount: t.amount,
      date: t.dateEpochDay,
      createdAt: t.createdAtMillis,
      ...(t.debtId != null ? { debtId: t.debtId } : {})
    })),
    goalMoves: (snapshot.goalMoves ?? []).map((m) => ({
      id: m.id,
      goal: m.goalId,
      ...(m.accountId != null ? { account: m.accountId } : {}),
      amount: m.amount,
      date: m.dateEpochDay,
      createdAt: m.createdAtMillis
    }))
  };

  if (snapshot.settings) {
    root.settings = {
      currencyCode: snapshot.settings.currencyCode ?? DEFAULT_SETTINGS.currencyCode,
      startWeekOnMonday: snapshot.settings.startWeekOnMonday ?? DEFAULT_SETTINGS.startWeekOnMonday,
      incomeTracking: snapshot.settings.incomeTracking ?? DEFAULT_SETTINGS.incomeTracking,
      incomeAddsToBudget: snapshot.settings.incomeAddsToBudget ?? DEFAULT_SETTINGS.incomeAddsToBudget
    };
  }

  return JSON.stringify(root, null, 2);
}

export function decodeBackup(text: string): BackupSnapshot {
  let root: any;
  try {
    root = JSON.parse(text);
  } catch {
    throw new Error('Not a valid backup file');
  }
  if (root?.format !== FORMAT) throw new Error('Not a Barya backup file');
  if (typeof root.version !== 'number' || root.version < 1 || root.version > VERSION) {
    throw new Error('Backup was made by a newer Barya version');
  }

  const categories: Category[] = (root.categories ?? []).map((o: any) => ({
    id: Number(o.id),
    name: String(o.name ?? ''),
    emoji: String(o.emoji ?? '📌'),
    colorHex: Number(o.colorHex ?? 0xFF279AF4),
    type: o.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
    isDefault: Boolean(o.isDefault),
    systemKey: o.systemKey ?? null
  }));
  if (!categories.length) throw new Error('Backup contains no categories');

  const validCycles: RepeatCycle[] = ['NONE', 'DAILY', 'WEEKLY', 'TWICE_MONTHLY', 'MONTHLY', 'YEARLY'];
  const transactions: Transaction[] = (root.transactions ?? []).map((o: any) => {
    const amount = Number(o.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid transaction amount in backup');
    return {
      id: Number(o.id),
      amount,
      note: String(o.note ?? ''),
      categoryId: Number(o.categoryId),
      type: o.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
      dateEpochDay: Number(o.date),
      createdAtMillis: Number(o.createdAt ?? Date.now()),
      repeatCycle: validCycles.includes(o.repeat) ? o.repeat : 'NONE',
      templateId: o.templateId != null ? Number(o.templateId) : null,
      lastGeneratedEpochDay: o.lastGenerated != null ? Number(o.lastGenerated) : null,
      accountId: o.accountId != null ? Number(o.accountId) : null,
      debtId: o.debtId != null ? Number(o.debtId) : null,
      debtPart: ['ORIGIN', 'PAYMENT', 'RETURN'].includes(o.debtPart) ? o.debtPart : null,
      debtPair: o.debtPair != null ? Number(o.debtPair) : null,
      repeatFromEpochDay: o.repeatFrom != null ? Number(o.repeatFrom) : null
    };
  });

  const budgets: Budget[] = (root.budgets ?? []).map((o: any) => {
    const sourceRaw = String(o.source ?? 'CASH');
    const sourceAccountId = sourceRaw.startsWith('ACCOUNT:') ? Number(sourceRaw.slice(8)) : null;
    const source: MoneySource = ['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'E_WALLET', 'BANK', 'SAVINGS'].includes(sourceRaw)
      ? (sourceRaw as MoneySource)
      : 'CASH';
    return {
      id: Number(o.id),
      categoryId: o.categoryId != null ? Number(o.categoryId) : null,
      limitAmount: Number(o.limit),
      period: ['DAILY', 'WEEKLY', 'TWICE_MONTHLY', 'MONTHLY', 'YEARLY', 'CUSTOM'].includes(o.period) ? o.period : 'MONTHLY',
      cycleAnchor: o.anchor === 'ENDS_ON' ? 'ENDS_ON' : 'STARTS_ON',
      cycleDay: o.cycleDay != null ? Number(o.cycleDay) : null,
      customStartEpochDay: o.customStart != null ? Number(o.customStart) : null,
      source,
      sourceAccountId: Number.isFinite(sourceAccountId) ? sourceAccountId : null
    };
  });

  const decodeRepeat = (r: any): DebtRepeat | null => {
    if (!r || typeof r !== 'object') return null;
    const cycle: RepeatCycle = validCycles.includes(r.cycle) ? r.cycle : 'NONE';
    const amount = Number(r.amount);
    const from = Number(r.from);
    if (cycle === 'NONE' || !Number.isFinite(amount) || amount <= 0 || r.from == null || !Number.isFinite(from)) return null;
    const dueFrom = r.dueFrom != null ? Number(r.dueFrom) : null;
    const count = Math.max(0, Math.trunc(Number(r.count ?? 0)));
    const left = r.left != null && Number(r.left) > 0 ? Math.trunc(Number(r.left)) : null;
    if ((dueFrom != null && !Number.isFinite(dueFrom)) || !Number.isFinite(count) || (left != null && !Number.isFinite(left))) return null;
    return { cycle, amount, fromEpochDay: from, dueFromEpochDay: dueFrom, count, left };
  };

  const debts: Debt[] = (root.debts ?? []).map((o: any) => ({
    id: Number(o.id),
    personName: String(o.person ?? ''),
    note: String(o.note ?? ''),
    emoji: String(o.emoji ?? '🤝'),
    colorHex: Number(o.colorHex ?? 0xFF279AF4),
    totalAmount: Number(o.total),
    paidAmount: Number(o.paid ?? 0),
    direction: o.direction === 'I_OWE' ? 'I_OWE' : 'OWED_TO_ME',
    createdEpochDay: Number(o.created),
    dueEpochDay: o.due != null ? Number(o.due) : null,
    isSettled: Boolean(o.settled),
    paidBeforeSettle: o.paidBeforeSettle != null && Number(o.paidBeforeSettle) >= 0 ? Number(o.paidBeforeSettle) : null,
    managedAccountId: o.managedAccount != null ? Number(o.managedAccount) : null,
    inSeries: Boolean(o.inSeries),
    repeat: decodeRepeat(o.repeat)
  }));
  for (const d of debts) {
    if (!(d.totalAmount > 0) || !(d.paidAmount >= 0)) throw new Error('Invalid debt amount in backup');
  }

  const accounts: Account[] | undefined = Array.isArray(root.accounts)
    ? root.accounts.map((o: any) => ({
        id: Number(o.id),
        name: String(o.name ?? ''),
        type: accountTypeFromKey(o.type),
        balance: Number(o.balance ?? 0),
        colorHex: Number(o.color ?? 0xFF279AF4),
        lastDigits: String(o.digits ?? ''),
        isHeld: Boolean(o.held),
        included: o.included !== false
      }))
    : undefined;

  const goals: Goal[] | undefined = Array.isArray(root.goals)
    ? root.goals.map((o: any) => ({
        id: Number(o.id),
        name: String(o.name ?? ''),
        emoji: String(o.emoji ?? '🎯'),
        colorHex: Number(o.color ?? 0xFF279AF4),
        targetAmount: Number(o.target ?? 0),
        savedAmount: Number(o.saved ?? 0),
        dueEpochDay: o.due != null ? Number(o.due) : null,
        lastAccountId: o.lastAccount != null ? Number(o.lastAccount) : null
      }))
    : undefined;

  const transfers: Transfer[] | undefined = Array.isArray(root.transfers)
    ? root.transfers.map((o: any) => ({
        id: Number(o.id),
        fromAccountId: Number(o.from),
        toAccountId: Number(o.to),
        amount: Number(o.amount),
        dateEpochDay: Number(o.date),
        createdAtMillis: Number(o.createdAt ?? Date.now()),
        debtId: o.debtId != null ? Number(o.debtId) : null
      }))
    : undefined;

  const goalMoves: GoalMove[] | undefined = Array.isArray(root.goalMoves)
    ? root.goalMoves.map((o: any) => ({
        id: Number(o.id),
        goalId: Number(o.goal),
        accountId: o.account != null ? Number(o.account) : null,
        amount: Number(o.amount),
        dateEpochDay: Number(o.date),
        createdAtMillis: Number(o.createdAt ?? Date.now())
      }))
    : undefined;

  const settings: Partial<AppSettings> | undefined = root.settings
    ? {
        currencyCode: root.settings.currencyCode ?? 'PHP',
        startWeekOnMonday: Boolean(root.settings.startWeekOnMonday),
        incomeTracking: root.settings.incomeTracking !== false,
        incomeAddsToBudget: Boolean(root.settings.incomeAddsToBudget)
      }
    : undefined;

  // One broken number would spread through every total it touches.
  for (const row of [categories, transactions, budgets, debts, accounts, goals, transfers, goalMoves].flatMap((l): object[] => l ?? [])) {
    if (Object.values(row).some((v) => typeof v === 'number' && !Number.isFinite(v))) throw new Error('Backup has a damaged number in it');
  }

  return { categories, transactions, budgets, debts, settings, accounts, goals, transfers, goalMoves };
}
