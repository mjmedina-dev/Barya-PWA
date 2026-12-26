import {
  Budget,
  BudgetCycleAnchor,
  BudgetPeriod,
  BudgetStatus,
  Category,
  CategoryBreakdownItem,
  CATEGORY_COLORS,
  CurrencyOption,
  Debt,
  DebtSummary,
  LogSummaryMode,
  RepeatCycle,
  SYSTEM_KEY_DEBT,
  SYSTEM_KEY_HELD,
  Account,
  TimePeriod,
  Transaction,
  TransactionType,
  Transfer
} from './types';

// ---- LocalDate <-> EpochDay helpers (timezone-safe UTC noon math) ----

const MS_PER_DAY = 86_400_000;

export function todayEpochDay(): number {
  const now = new Date();
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY);
}

export function ymdToEpochDay(year: number, month1: number, day: number): number {
  return Math.floor(Date.UTC(year, month1 - 1, day) / MS_PER_DAY);
}

export function epochDayToYmd(epochDay: number): { year: number; month: number; day: number; dow: number } {
  const d = new Date(epochDay * MS_PER_DAY);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    dow: d.getUTCDay() // 0=Sun..6=Sat
  };
}

export function epochDayToIso(epochDay: number): string {
  const { year, month, day } = epochDayToYmd(epochDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isoToEpochDay(iso: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.floor(dt.getTime() / MS_PER_DAY);
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function addMonthsEpochDay(epochDay: number, months: number): number {
  const { year, month, day } = epochDayToYmd(epochDay);
  const total = year * 12 + (month - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12 + 1;
  const nd = Math.min(day, daysInMonth(ny, nm));
  return ymdToEpochDay(ny, nm, nd);
}

export function addYearsEpochDay(epochDay: number, years: number): number {
  const { year, month, day } = epochDayToYmd(epochDay);
  const ny = year + years;
  const nd = Math.min(day, daysInMonth(ny, month));
  return ymdToEpochDay(ny, month, nd);
}

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatShortDate(epochDay: number): string {
  const { month, day } = epochDayToYmd(epochDay);
  return `${day} ${MONTHS_SHORT[month - 1]}`;
}

export function formatFullDate(epochDay: number): string {
  const { year, month, day } = epochDayToYmd(epochDay);
  return `${day} ${MONTHS_SHORT[month - 1]} ${year}`;
}

export function formatDayHeading(epochDay: number, today: number): string {
  if (epochDay === today) return 'Today';
  if (epochDay === today - 1) return 'Yesterday';
  if (epochDay === today + 1) return 'Tomorrow';
  const { year, month, day, dow } = epochDayToYmd(epochDay);
  const { year: todayYear } = epochDayToYmd(today);
  const base = `${DAYS_SHORT[dow]}, ${day} ${MONTHS_SHORT[month - 1]}`;
  return year === todayYear ? base : `${base} ${year}`;
}

export function formatCycleRange(start: number, end: number): string {
  const s = epochDayToYmd(start);
  const e = epochDayToYmd(end);
  if (s.year === e.year && s.month === e.month) {
    return `${s.day} – ${e.day} ${MONTHS_SHORT[e.month - 1]}`;
  }
  return `${s.day} ${MONTHS_SHORT[s.month - 1]} – ${e.day} ${MONTHS_SHORT[e.month - 1]}`;
}

// ---- Numbers & Currency ----

export function roundToCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  // Halves round away from zero, on the shortest decimal form (as BigDecimal.valueOf does on Android).
  const cents = Math.round(Number(`${Math.abs(amount)}e2`));
  const value = Number.isFinite(cents) ? cents / 100 : Math.round(Math.abs(amount) * 100) / 100;
  return amount < 0 ? -value || 0 : value;
}

export function splitCurrency(amount: number, currency: CurrencyOption, signed = false): { prefix: string; digits: string } {
  const absVal = Math.abs(amount);
  const hasCents = Math.round(absVal * 100) % 100 !== 0;
  const decimals = hasCents ? Math.max(2, currency.defaultDecimals) : 0;
  const digits = absVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  const signPrefix = amount < -0.0001 ? '-' : signed && amount > 0.0001 ? '+' : '';
  return { prefix: `${signPrefix}${currency.symbol}`, digits };
}

export function formatCurrency(amount: number, currency: CurrencyOption, signed = false): string {
  const parts = splitCurrency(amount, currency, signed);
  return parts.prefix + parts.digits;
}

export function groupThousands(text: string): string {
  // No lookbehind: iOS before 16.4 can't parse it.
  return text.replace(/([.,]?)(\d+)/g, (_m, mark: string, digits: string) =>
    mark ? mark + digits : digits.replace(/\B(?=(\d{3})+$)/g, ',')
  );
}

/** A stored amount as an amount field shows it: "1250.5", "40", "". */
export function amountInputText(amount: number): string {
  if (!Number.isFinite(amount)) return '';
  const plain = roundToCents(amount).toFixed(2);
  return plain.replace(/0+$/, '').replace(/\.$/, '');
}

export function isAmountInput(text: string, allowNegative = false): boolean {
  return text === '' || (allowNegative ? /^-?\d*[.,]?\d{0,2}$/ : /^\d*[.,]?\d{0,2}$/).test(text);
}

export function parseAmountInput(text: string): number | null {
  const t = text.replace(',', '.');
  if (!/\d/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th';
  return `${day}${suffix}`;
}

// ---- Calculator ----

export function evaluateCalculatorExpression(expr: string): number | null {
  const cleaned = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '')
    .replace(/[+\-*/]+$/, '');
  if (!cleaned) return null;

  const tokens: string[] = [];
  let buf = '';
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if ((ch >= '0' && ch <= '9') || ch === '.' || (ch === '-' && i === 0)) {
      buf += ch;
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      if (!buf) return null;
      tokens.push(buf, ch);
      buf = '';
    } else {
      return null;
    }
  }
  if (buf) tokens.push(buf);
  if (!tokens.length) return null;

  const pass1: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if ((tok === '*' || tok === '/') && pass1.length && i + 1 < tokens.length) {
      const lhs = Number(pass1.pop());
      const rhs = Number(tokens[i + 1]);
      if (!Number.isFinite(lhs) || !Number.isFinite(rhs)) return null;
      if (tok === '/' && Math.abs(rhs) < 1e-9) return null;
      pass1.push(String(tok === '*' ? lhs * rhs : lhs / rhs));
      i += 2;
    } else {
      pass1.push(tok);
      i++;
    }
  }

  let acc = Number(pass1[0]);
  if (!Number.isFinite(acc)) return null;
  for (let j = 1; j + 1 < pass1.length; j += 2) {
    const op = pass1[j];
    const rhs = Number(pass1[j + 1]);
    if (!Number.isFinite(rhs)) return null;
    acc = op === '+' ? acc + rhs : acc - rhs;
  }
  return Number.isFinite(acc) && acc >= 0 ? roundToCents(acc) : null;
}

// ---- Accounts & Flows ----

export function accountNetFlows(
  transactions: Transaction[],
  today: number,
  transfers: Transfer[] = []
): Map<number, number> {
  const flows = new Map<number, number>();
  for (const t of transactions) {
    if (t.accountId == null || t.dateEpochDay > today) continue;
    flows.set(t.accountId, (flows.get(t.accountId) ?? 0) + (t.type === 'INCOME' ? t.amount : -t.amount));
  }
  for (const tr of transfers) {
    if (tr.dateEpochDay > today) continue;
    flows.set(tr.fromAccountId, (flows.get(tr.fromAccountId) ?? 0) - tr.amount);
    flows.set(tr.toAccountId, (flows.get(tr.toAccountId) ?? 0) + tr.amount);
  }
  return flows;
}

export function isLoanEntry(tx: Transaction, categoriesById: Map<number, Category>): boolean {
  return categoriesById.get(tx.categoryId)?.systemKey === SYSTEM_KEY_DEBT;
}

/** Accounts left out of totals, budgets and insights (the eye switched off; managed money by default). Kept by the store. */
export let hiddenAccountIds: Set<number> = new Set();
export function setHiddenAccountIds(ids: Set<number>): void {
  hiddenAccountIds = ids;
}

/**
 * The user's own spending that a managed account paid for, recorded as a debt to it: it counts in budgets and
 * insights even though that account doesn't. Paying it back is a loan entry, so it counts once.
 */
export function isBorrowedSpending(tx: Transaction, categoriesById: Map<number, Category>): boolean {
  return tx.debtPart === 'ORIGIN' && tx.type === 'EXPENSE' && categoriesById.get(tx.categoryId)?.systemKey == null;
}

/**
 * Whether an entry is the user's own spending or income: not a loan moving, not on a hidden account, and not
 * logged under the managed-money category.
 */
export function isOwnEntry(tx: Transaction, categoriesById: Map<number, Category>): boolean {
  if (isBorrowedSpending(tx, categoriesById)) return true;
  if (tx.accountId != null && hiddenAccountIds.has(tx.accountId)) return false;
  const key = categoriesById.get(tx.categoryId)?.systemKey;
  return key !== SYSTEM_KEY_DEBT && key !== SYSTEM_KEY_HELD;
}

/** The note on a repayment as it arrives in the managed account it's owed to. */
export function managedRepaymentNote(debt: Debt): string {
  return `Repayment received (${debt.personName})`;
}

/**
 * The other side of [payment] on a debt to a managed account: what leaves the paying account goes into the managed
 * one, and a payment taken back leaves it again. Null when the debt isn't owed to a managed account, the payment
 * isn't on an account (unless [unlogged] ones count too), or it's on the managed account itself.
 */
export function managedCounterpart(payment: Transaction, debt: Debt, categoryId: number, unlogged = false): Transaction | null {
  const managed = debt.managedAccountId;
  if (managed == null) return null;
  if (debt.direction !== 'I_OWE' || (payment.accountId == null && !unlogged) || payment.accountId === managed) return null;
  const repaying = payment.type === 'EXPENSE';
  return {
    ...payment,
    id: 0,
    note: repaying ? managedRepaymentNote(debt) : payment.note,
    categoryId,
    type: repaying ? 'INCOME' : 'EXPENSE',
    accountId: managed
  };
}

/** Whether an account holds money that can run out: credit cards hold debt instead. */
export function canHoldMoney(account: Account): boolean {
  return account.type.source !== 'CREDIT_CARD';
}

/** The starting balance to store so that, with [netFlow] on top, an account shows [shownBalance]. */
export function startingBalance(shownBalance: number, netFlow: number): number {
  return roundToCents(shownBalance - netFlow);
}

/**
 * What moves when [requested] is put into a goal holding [saved] (positive) or taken out of it (negative):
 * never more out than it holds. In whole cents.
 */
export function goalMoneyMove(saved: number, requested: number): number {
  return roundToCents(requested < 0 ? -Math.min(-requested, Math.max(0, saved)) : requested);
}

/** Highest alert level (100, 80 or 50 percent) reached by a budget usage ratio, or null. */
export function budgetAlertLevel(progressRatio: number): number | null {
  return [100, 80, 50].find((l) => progressRatio >= l / 100 - 0.00001) ?? null;
}

// ---- Periods & Filtering ----

export function periodRange(
  period: TimePeriod,
  referenceDay: number,
  startWeekOnMonday = false,
  periodOffset = 0
): [number, number] | null {
  if (period === 'ALL') return null;
  if (period === 'TODAY') {
    const d = referenceDay + periodOffset;
    return [d, d];
  }
  if (period === 'WEEK') {
    const { dow } = epochDayToYmd(referenceDay);
    const diff = startWeekOnMonday ? (dow === 0 ? 6 : dow - 1) : dow;
    const start = referenceDay - diff + periodOffset * 7;
    return [start, start + 6];
  }
  if (period === 'MONTH') {
    const { year, month } = epochDayToYmd(referenceDay);
    const total = year * 12 + (month - 1) + periodOffset;
    const y = Math.floor(total / 12);
    const m = ((total % 12) + 12) % 12 + 1;
    return [ymdToEpochDay(y, m, 1), ymdToEpochDay(y, m, daysInMonth(y, m))];
  }
  const { year } = epochDayToYmd(referenceDay);
  const y = year + periodOffset;
  return [ymdToEpochDay(y, 1, 1), ymdToEpochDay(y, 12, 31)];
}

export function formatPeriodStepperTitle(
  period: TimePeriod,
  referenceDay: number,
  startWeekOnMonday = false,
  periodOffset = 0
): string {
  const range = periodRange(period, referenceDay, startWeekOnMonday, periodOffset);
  if (!range) return 'All Time';
  if (period === 'TODAY') return formatFullDate(range[0]);
  if (period === 'WEEK') return formatCycleRange(range[0], range[1]);
  if (period === 'MONTH') {
    const { year, month } = epochDayToYmd(range[0]);
    return `${MONTHS_LONG[month - 1]} ${year}`;
  }
  return String(epochDayToYmd(range[0]).year);
}

export function filterByPeriod(
  transactions: Transaction[],
  period: TimePeriod,
  referenceDay: number,
  startWeekOnMonday = false,
  periodOffset = 0
): Transaction[] {
  const range = periodRange(period, referenceDay, startWeekOnMonday, periodOffset);
  if (!range) return transactions;
  return transactions.filter((t) => t.dateEpochDay >= range[0] && t.dateEpochDay <= range[1]);
}

export function calculateCategoryBreakdown(
  transactions: Transaction[],
  categoriesById: Map<number, Category>,
  type: TransactionType = 'EXPENSE'
): CategoryBreakdownItem[] {
  const filtered = transactions.filter((t) => t.type === type);
  const total = filtered.reduce((s, t) => s + t.amount, 0);
  if (total <= 0) return [];
  const fallback: Category = { id: -1, name: 'Other', emoji: '📌', colorHex: CATEGORY_COLORS[0], type, isDefault: false };
  const grouped = new Map<number, Transaction[]>();
  for (const tx of filtered) {
    const cid = categoriesById.has(tx.categoryId) ? tx.categoryId : -1;
    const arr = grouped.get(cid) ?? [];
    arr.push(tx);
    grouped.set(cid, arr);
  }
  return Array.from(grouped.entries())
    .map(([cid, list]) => {
      const cat = categoriesById.get(cid) ?? fallback;
      const sum = list.reduce((s, t) => s + t.amount, 0);
      return { category: cat, totalAmount: sum, percentage: (sum / total) * 100, transactionCount: list.length };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

export function calculateSparklinePoints(periodTransactions: Transaction[], mode: LogSummaryMode): number[] {
  if (!periodTransactions.length) return [];
  const byDay = new Map<number, Transaction[]>();
  for (const t of periodTransactions) {
    const arr = byDay.get(t.dateEpochDay) ?? [];
    arr.push(t);
    byDay.set(t.dateEpochDay, arr);
  }
  const sortedDays = Array.from(byDay.keys()).sort((a, b) => a - b);
  if (mode === 'TOTAL_SPENT') {
    return sortedDays.map((d) => byDay.get(d)!.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0)).filter((v) => v > 0);
  }
  if (mode === 'TOTAL_INCOME') {
    return sortedDays.map((d) => byDay.get(d)!.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0)).filter((v) => v > 0);
  }
  let running = 0;
  return sortedDays.map((d) => {
    running += byDay.get(d)!.reduce((s, t) => s + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
    return running;
  });
}

// ---- Budgets ----

function clampedDayOfMonth(year: number, month1: number, desired: number): number {
  return ymdToEpochDay(year, month1, Math.max(1, Math.min(desired, daysInMonth(year, month1))));
}

export function budgetCycleRange(
  period: BudgetPeriod,
  cycleAnchor: BudgetCycleAnchor = 'STARTS_ON',
  cycleDay?: number | null,
  referenceDay = todayEpochDay(),
  startWeekOnMonday = false,
  customStartEpochDay?: number | null
): [number, number] {
  // Before a budget's first day, its cycle is the first one, still to come.
  if (customStartEpochDay != null && referenceDay < customStartEpochDay) {
    return budgetCycleRange(period, cycleAnchor, cycleDay, customStartEpochDay, startWeekOnMonday, customStartEpochDay);
  }
  if (period === 'DAILY') return [referenceDay, referenceDay];
  if (period === 'YEARLY') {
    const { year } = epochDayToYmd(referenceDay);
    return [ymdToEpochDay(year, 1, 1), ymdToEpochDay(year, 12, 31)];
  }
  if (period === 'CUSTOM') {
    const length = Math.max(1, cycleDay ?? 30);
    const anchor = customStartEpochDay ?? referenceDay;
    const cycles = Math.floor((referenceDay - anchor) / length);
    const start = anchor + cycles * length;
    return [start, start + length - 1];
  }
  if (period === 'WEEKLY') {
    // ISO day: 1=Mon..7=Sun
    const defaultIso = cycleAnchor === 'STARTS_ON' ? (startWeekOnMonday ? 1 : 7) : (startWeekOnMonday ? 7 : 6);
    const targetIso = Math.max(1, Math.min(7, cycleDay ?? defaultIso));
    const targetJsDow = targetIso % 7; // 0=Sun..6=Sat
    const { dow } = epochDayToYmd(referenceDay);
    if (cycleAnchor === 'STARTS_ON') {
      const back = (dow - targetJsDow + 7) % 7;
      const start = referenceDay - back;
      return [start, start + 6];
    } else {
      const fwd = (targetJsDow - dow + 7) % 7;
      const end = referenceDay + fwd;
      return [end - 6, end];
    }
  }
  // MONTHLY
  const desired = Math.max(1, Math.min(31, cycleDay ?? (cycleAnchor === 'STARTS_ON' ? 1 : 31)));
  const { year, month } = epochDayToYmd(referenceDay);
  const nextYm = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
  const prevYm = month === 1 ? { y: year - 1, m: 12 } : { y: year, m: month - 1 };

  if (cycleAnchor === 'STARTS_ON') {
    const thisStart = clampedDayOfMonth(year, month, desired);
    if (referenceDay >= thisStart) {
      return [thisStart, clampedDayOfMonth(nextYm.y, nextYm.m, desired) - 1];
    } else {
      return [clampedDayOfMonth(prevYm.y, prevYm.m, desired), thisStart - 1];
    }
  } else {
    const thisEnd = clampedDayOfMonth(year, month, desired);
    if (referenceDay <= thisEnd) {
      return [clampedDayOfMonth(prevYm.y, prevYm.m, desired) + 1, thisEnd];
    } else {
      return [thisEnd + 1, clampedDayOfMonth(nextYm.y, nextYm.m, desired)];
    }
  }
}

export function calculateBudgetStatus(
  budget: Budget,
  allTransactions: Transaction[],
  categoriesById: Map<number, Category>,
  referenceDay: number,
  startWeekOnMonday: boolean,
  allDebts: Debt[],
  incomeAddsToBudget: boolean
): BudgetStatus {
  const [start, end] = budgetCycleRange(
    budget.period,
    budget.cycleAnchor,
    budget.cycleDay,
    referenceDay,
    startWeekOnMonday,
    budget.customStartEpochDay
  );

  const inCycle = allTransactions.filter((tx) => {
    if (tx.type !== 'EXPENSE') return false;
    if (tx.dateEpochDay < start || tx.dateEpochDay > end) return false;
    if (budget.sourceAccountId != null && tx.accountId !== budget.sourceAccountId) return false;
    // Managed money and hidden accounts are never the user's spending.
    if (categoriesById.get(tx.categoryId)?.systemKey === SYSTEM_KEY_HELD) return false;
    if (tx.accountId != null && hiddenAccountIds.has(tx.accountId) && !isBorrowedSpending(tx, categoriesById)) return false;
    if (budget.categoryId != null) return tx.categoryId === budget.categoryId;
    return categoriesById.get(tx.categoryId)?.systemKey !== SYSTEM_KEY_DEBT;
  });

  const txSpent = inCycle.filter((t) => t.dateEpochDay <= referenceDay).reduce((s, t) => s + t.amount, 0);
  const scheduled = inCycle.filter((t) => t.dateEpochDay > referenceDay).reduce((s, t) => s + t.amount, 0);

  // A budget on one account counts only what was lent from it.
  const lentFromIt = budget.sourceAccountId != null
    ? new Set(allTransactions.filter((t) => t.debtPart === 'ORIGIN' && t.accountId === budget.sourceAccountId).map((t) => t.debtId))
    : null;
  const lentOut =
    budget.categoryId == null
      ? allDebts
          .filter(
            (d) =>
              (!lentFromIt || lentFromIt.has(d.id)) &&
              d.direction === 'OWED_TO_ME' &&
              !d.isSettled &&
              Math.max(0, d.totalAmount - d.paidAmount) > 0.005 &&
              d.createdEpochDay >= start &&
              d.createdEpochDay <= Math.min(end, referenceDay)
          )
          .reduce((s, d) => s + Math.max(0, d.totalAmount - d.paidAmount), 0)
      : 0;

  const spent = txSpent + lentOut;

  const addedIncome =
    incomeAddsToBudget && budget.categoryId == null
      ? allTransactions
          .filter(
            (tx) =>
              tx.type === 'INCOME' &&
              tx.dateEpochDay >= start &&
              tx.dateEpochDay <= Math.min(end, referenceDay) &&
              (budget.sourceAccountId == null || tx.accountId === budget.sourceAccountId) &&
              isOwnEntry(tx, categoriesById)
          )
          .reduce((s, t) => s + t.amount, 0)
      : 0;

  const limit = budget.limitAmount + addedIncome;
  const remaining = limit - spent;
  const totalDays = Math.max(1, end - start + 1);
  const notStarted = referenceDay < start;
  const elapsedDays = notStarted ? 0 : Math.max(1, Math.min(totalDays, referenceDay - start + 1));
  const elapsedPeriodRatio = Math.max(0, Math.min(1, elapsedDays / totalDays));
  const daysRemainingInPeriod = Math.max(1, end - (notStarted ? start : referenceDay) + 1);
  const dailySafeAllowance = remaining > 0 ? remaining / daysRemainingInPeriod : 0;
  const progressRatio = limit > 0 ? spent / limit : 0;

  return {
    budget,
    category: budget.categoryId != null ? categoriesById.get(budget.categoryId) ?? null : null,
    spent,
    limit,
    remaining,
    progressRatio,
    elapsedPeriodRatio,
    daysRemainingInPeriod,
    dailySafeAllowance,
    isOverBudget: spent > limit + 0.001,
    cycleStart: start,
    cycleEnd: end,
    cycleRangeLabel: formatCycleRange(start, end),
    scheduled,
    lentOut,
    addedIncome,
    notStarted
  };
}

export function budgetPace(status: BudgetStatus): 'ON_TRACK' | 'AHEAD' | 'OVER' {
  if (status.isOverBudget) return 'OVER';
  if (status.progressRatio > status.elapsedPeriodRatio + 0.1) return 'AHEAD';
  return 'ON_TRACK';
}

// ---- Debts ----

export function debtRemaining(d: Debt): number {
  return d.isSettled ? 0 : Math.max(0, d.totalAmount - d.paidAmount);
}

export function calculateDebtSummary(debts: Debt[]): DebtSummary {
  let totalOwedToMe = 0;
  let totalIOwe = 0;
  let activeCount = 0;
  let settledCount = 0;
  for (const d of debts) {
    const rem = debtRemaining(d);
    if (d.isSettled || rem <= 0.005) {
      settledCount++;
    } else {
      activeCount++;
      if (d.direction === 'OWED_TO_ME') totalOwedToMe += rem;
      else totalIOwe += rem;
    }
  }
  return { totalOwedToMe, totalIOwe, netPosition: totalOwedToMe - totalIOwe, activeCount, settledCount };
}

export function applyDebtPayment(debt: Debt, paymentAmount: number): Debt {
  if (paymentAmount <= 0) return debt;
  const nextPaid = Math.min(debt.totalAmount, roundToCents(debt.paidAmount + paymentAmount));
  const nowSettled = debt.totalAmount - nextPaid <= 0.005;
  return {
    ...debt,
    paidAmount: nowSettled ? debt.totalAmount : nextPaid,
    isSettled: nowSettled,
    paidBeforeSettle: !nowSettled ? null : debt.isSettled ? debt.paidBeforeSettle : debt.paidAmount
  };
}

export function reopenedPaidAmount(debt: Debt, loggedSettlingPayment: number | null = null): number {
  const before = debt.paidBeforeSettle;
  if (before != null && before < debt.totalAmount - 0.005) return Math.max(0, before);
  if (loggedSettlingPayment != null) return Math.max(0, roundToCents(debt.paidAmount - loggedSettlingPayment));
  return 0;
}

// ---- Recurring transactions ----

export function nthOccurrence(startEpochDay: number, cycle: RepeatCycle, n: number): number | null {
  if (cycle === 'NONE') return n === 0 ? startEpochDay : null;
  if (cycle === 'DAILY') return startEpochDay + n;
  if (cycle === 'WEEKLY') return startEpochDay + n * 7;
  if (cycle === 'MONTHLY') return addMonthsEpochDay(startEpochDay, n);
  return addYearsEpochDay(startEpochDay, n);
}

export function nextRecurringDate(root: Transaction, afterEpochDay: number): number | null {
  if (root.repeatCycle === 'NONE') return null;
  let n = 1;
  if (afterEpochDay >= root.dateEpochDay) {
    if (root.repeatCycle === 'DAILY') n = Math.max(1, afterEpochDay - root.dateEpochDay + 1);
    else if (root.repeatCycle === 'WEEKLY') n = Math.max(1, Math.floor((afterEpochDay - root.dateEpochDay) / 7) + 1);
    else if (root.repeatCycle === 'MONTHLY') {
      const s = epochDayToYmd(root.dateEpochDay);
      const a = epochDayToYmd(afterEpochDay);
      n = Math.max(1, (a.year - s.year) * 12 + (a.month - s.month));
    } else {
      n = Math.max(1, epochDayToYmd(afterEpochDay).year - epochDayToYmd(root.dateEpochDay).year);
    }
    while (n > 1 && (nthOccurrence(root.dateEpochDay, root.repeatCycle, n - 1) ?? 0) > afterEpochDay) n--;
    while ((nthOccurrence(root.dateEpochDay, root.repeatCycle, n) ?? Infinity) <= afterEpochDay) n++;
  }
  return nthOccurrence(root.dateEpochDay, root.repeatCycle, n);
}

export function findDueRecurringInstances(existing: Transaction[], today: number): { generated: Omit<Transaction, 'id'>[]; rootUpdates: Map<number, number> } {
  const roots = existing.filter((t) => t.repeatCycle !== 'NONE' && t.templateId == null);
  if (!roots.length) return { generated: [], rootUpdates: new Map() };

  const latestByRoot = new Map<number, number>();
  const keys = new Set<string>();
  for (const t of existing) {
    keys.add(`${t.templateId ?? t.id}:${t.dateEpochDay}`);
    if (t.templateId != null) {
      latestByRoot.set(t.templateId, Math.max(latestByRoot.get(t.templateId) ?? -Infinity, t.dateEpochDay));
    }
  }

  const generated: Omit<Transaction, 'id'>[] = [];
  const rootUpdates = new Map<number, number>();

  for (const root of roots) {
    let cursor = Math.max(
      root.dateEpochDay,
      root.lastGeneratedEpochDay ?? -Infinity,
      latestByRoot.get(root.id) ?? -Infinity
    );
    let safety = 0;
    while (safety++ < 5000) {
      const next = nextRecurringDate(root, cursor);
      if (next == null || next > today) break;
      cursor = next;
      const key = `${root.id}:${next}`;
      if (!keys.has(key)) {
        keys.add(key);
        generated.push({
          amount: root.amount,
          note: root.note,
          categoryId: root.categoryId,
          type: root.type,
          dateEpochDay: next,
          createdAtMillis: Date.now(),
          repeatCycle: 'NONE',
          templateId: root.id,
          accountId: root.accountId ?? null
        });
      }
    }
    if (root.dateEpochDay <= today && root.lastGeneratedEpochDay !== today && (cursor > root.dateEpochDay || root.lastGeneratedEpochDay != null)) {
      rootUpdates.set(root.id, Math.max(today, root.lastGeneratedEpochDay ?? -Infinity));
    }
  }
  return { generated, rootUpdates };
}

/** Charge dates of [root] after [after], up to [until]. */
export function recurringDatesBetween(root: Transaction, after: number, until: number, maxCount = 5000): number[] {
  const out: number[] = [];
  let next = nextRecurringDate(root, after);
  while (next != null && next <= until && out.length < maxCount) {
    out.push(next);
    next = nextRecurringDate(root, next);
  }
  return out;
}

export function chargesBetween(root: Transaction, from: number, to: number): number {
  const first = root.dateEpochDay >= from && root.dateEpochDay <= to ? 1 : 0;
  return first + recurringDatesBetween(root, from - 1, to).length;
}

/** A repeating entry's next charge: its first one after the last that was logged, or today onwards. */
export function nextCharge(root: Transaction, today: number): number {
  if (root.dateEpochDay > today) return root.dateEpochDay;
  return nextRecurringDate(root, Math.max(root.lastGeneratedEpochDay ?? root.dateEpochDay, today - 1)) ?? root.dateEpochDay;
}

/** What saving [tx], an instance of a series, does to it and to its [root] (null = root unchanged). */
export function repeatEdit(tx: Transaction, root: Transaction | null, today: number): [Transaction, Transaction | null] {
  if (tx.templateId == null || !tx.id) return [tx, null];
  if (root && root.repeatCycle !== 'NONE') {
    const entry: Transaction = { ...tx, repeatCycle: 'NONE', lastGeneratedEpochDay: null };
    if (tx.repeatCycle === root.repeatCycle) return [entry, null];
    return [entry, {
      ...root,
      repeatCycle: tx.repeatCycle,
      lastGeneratedEpochDay: Math.max(root.lastGeneratedEpochDay ?? root.dateEpochDay, today)
    }];
  }
  if (tx.repeatCycle === 'NONE') return [tx, null];
  return [{ ...tx, templateId: null, lastGeneratedEpochDay: Math.max(tx.dateEpochDay, today) }, null];
}

/** The likely total by [end], or null when there is too little to go on. */
export function forecastSpending(
  expenses: Transaction[], all: Transaction[], trackedFrom: number, today: number, end: number
): number | null {
  const elapsed = today - trackedFrom + 1;
  if (expenses.length < 3 || elapsed <= 2) return null;
  const daysLeft = Math.max(0, end - today);
  const sum = (list: Transaction[]) => list.reduce((s, t) => s + t.amount, 0);
  const dayToDay = sum(expenses.filter((t) => t.templateId == null && t.repeatCycle === 'NONE'));
  let coming = 0;
  for (const t of all) {
    if (t.type !== 'EXPENSE') continue;
    if (t.repeatCycle !== 'NONE' && t.templateId == null) coming += chargesBetween(t, today + 1, end) * t.amount;
    else if (t.dateEpochDay > today && t.dateEpochDay <= end) coming += t.amount;
  }
  return sum(expenses) + (dayToDay / elapsed) * daysLeft + coming;
}

export function buildUpcomingPreviewList(allTransactions: Transaction[], today: number): Transaction[] {
  const explicitFuture = allTransactions.filter((t) => t.dateEpochDay > today);
  const roots = allTransactions.filter((t) => t.repeatCycle !== 'NONE' && t.templateId == null && t.dateEpochDay <= today);
  const previews: Transaction[] = [];
  for (const root of roots) {
    const next = nextRecurringDate(root, today);
    if (next != null) previews.push({ ...root, dateEpochDay: next });
  }
  const seen = new Set<string>();
  const combined: Transaction[] = [];
  for (const tx of [...explicitFuture, ...previews]) {
    const key = `${tx.templateId ?? tx.id}:${tx.dateEpochDay}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(tx);
    }
  }
  return combined.sort((a, b) => a.dateEpochDay - b.dateEpochDay);
}

// ---- CSV Export & Import ----

export function csvCell(value: string): string {
  const safe = value && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportToCsv(transactions: Transaction[], categoriesById: Map<number, Category>, currencyCode: string): string {
  const lines = ['Date,Type,Category,Amount,Currency,Note,Recurring'];
  const sorted = [...transactions].sort((a, b) => b.dateEpochDay - a.dateEpochDay || b.createdAtMillis - a.createdAtMillis);
  for (const tx of sorted) {
    const catName = categoriesById.get(tx.categoryId)?.name ?? 'Other';
    const typeLabel = tx.type === 'EXPENSE' ? 'Expense' : 'Income';
    const repeatText = tx.templateId != null ? 'Auto-Generated' : tx.repeatCycle === 'NONE' ? 'None' : tx.repeatCycle[0] + tx.repeatCycle.slice(1).toLowerCase();
    lines.push(`${epochDayToIso(tx.dateEpochDay)},${typeLabel},${csvCell(catName)},${tx.amount.toFixed(2)},${currencyCode},${csvCell(tx.note)},${repeatText}`);
  }
  return '\uFEFF' + lines.join('\n');
}

export interface CsvImportRow {
  dateEpochDay: number;
  type: TransactionType;
  categoryName: string;
  amount: number;
  note: string;
}

export function parseCsvImport(text: string): { rows: CsvImportRow[]; skippedLines: number } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (row.some((c) => c.trim().length > 0)) rows.push(row.map((c) => c.replace(/\r\n/g, '\n').trim()));
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes && ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ',' && !inQuotes) { row.push(cell); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (cell.length || row.length) endRow();
  if (!rows.length) return { rows: [], skippedLines: 0 };

  const header = rows[0].map((h) => h.toLowerCase().replace(/^\uFEFF/, ''));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const dateCol = col('date');
  const typeCol = col('type');
  const catCol = col('category');
  const amountCol = col('amount');
  const noteCol = col('note', 'description', 'memo', 'notes');
  if (dateCol < 0 || amountCol < 0) return { rows: [], skippedLines: rows.length - 1 };

  let skippedLines = 0;
  const parsed: CsvImportRow[] = [];
  for (const cells of rows.slice(1)) {
    const rawDate = (cells[dateCol] ?? '').replace(/^'/, '').trim();
    const dateEpochDay = isoToEpochDay(rawDate) ?? (() => {
      const d = new Date(rawDate);
      return Number.isNaN(d.getTime()) ? null : ymdToEpochDay(d.getFullYear(), d.getMonth() + 1, d.getDate());
    })();
    const rawAmt = Number((cells[amountCol] ?? '').replace(/[^0-9.-]/g, ''));
    if (dateEpochDay == null || !Number.isFinite(rawAmt) || rawAmt === 0) {
      skippedLines++;
      continue;
    }
    const typeText = (cells[typeCol] ?? '').toLowerCase();
    const type: TransactionType = typeText.startsWith('inc')
      ? 'INCOME'
      : typeText.startsWith('exp')
        ? 'EXPENSE'
        : rawAmt > 0 && typeCol < 0
          ? 'INCOME'
          : 'EXPENSE';
    parsed.push({
      dateEpochDay,
      type,
      categoryName: (cells[catCol] ?? '').replace(/^'/, '').trim() || 'Imported',
      amount: roundToCents(Math.abs(rawAmt)),
      note: (cells[noteCol] ?? '').replace(/^'/, '')
    });
  }
  return { rows: parsed, skippedLines };
}

// ---- PIN Hashing (Web Crypto SHA-256) ----

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback for non-secure HTTP LAN testing
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export async function hashPin(pin: string): Promise<string> {
  const saltArr = new Uint8Array(8);
  crypto.getRandomValues(saltArr);
  const salt = Array.from(saltArr).map((b) => b.toString(16).padStart(2, '0')).join('');
  let out = `${salt}:${pin}`;
  for (let i = 0; i < 200; i++) out = await sha256Hex(out + salt);
  return `web1:${salt}:${out}`;
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  if (!stored) return true;
  if (!stored.startsWith('web1:')) return stored === pin;
  const [, salt, expected] = stored.split(':');
  if (!salt || !expected) return false;
  let out = `${salt}:${pin}`;
  for (let i = 0; i < 200; i++) out = await sha256Hex(out + salt);
  return out === expected;
}

export function triggerHaptic(enabled: boolean, ms = 10): void {
  if (enabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try { navigator.vibrate(ms); } catch { /* noop */ }
  }
}
