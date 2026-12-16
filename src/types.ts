export type TransactionType = 'EXPENSE' | 'INCOME';
export type DebtDirection = 'OWED_TO_ME' | 'I_OWE';
export type RepeatCycle = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type TimePeriod = 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL';
export type LogSummaryMode = 'TOTAL_SPENT' | 'TOTAL_INCOME' | 'NET_TOTAL';
export type NumberEntryMode = 'DECIMAL' | 'CENTS_SHIFT';
export type BudgetPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
export type BudgetCycleAnchor = 'STARTS_ON' | 'ENDS_ON';
export type ThemeMode = 'SYSTEM' | 'LIGHT' | 'DARK' | 'PINK';
export type AppFontChoice = 'ROUNDED' | 'ATKINSON' | 'SYSTEM';
export type MoneySource = 'CASH' | 'DEBIT_CARD' | 'CREDIT_CARD' | 'E_WALLET' | 'BANK' | 'SAVINGS';

export const SYSTEM_KEY_DEBT = 'DEBT';

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
  defaultDecimals: number;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  PHP: '₱', USD: '$', EUR: '€', GBP: '£', JPY: '¥', KRW: '₩', SGD: 'S$',
  AUD: 'A$', CAD: 'C$', NZD: 'NZ$', HKD: 'HK$', TWD: 'NT$', BRL: 'R$',
  MXN: 'MX$', CNY: 'CN¥', INR: '₹', IDR: 'Rp', MYR: 'RM', THB: '฿', VND: '₫',
  ILS: '₪', NGN: '₦', UAH: '₴', TRY: '₺', RUB: '₽', PLN: 'zł', CZK: 'Kč',
  HUF: 'Ft', ZAR: 'R', CHF: 'CHF ', SEK: 'kr', NOK: 'kr', DKK: 'kr', AED: 'AED ', SAR: 'SAR '
};

const ZERO_DEC_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'IDR', 'CLP', 'PYG', 'UGX', 'RWF', 'ISK', 'HUF']);

const CURRENCY_NAMES: Record<string, string> = {
  PHP: 'Philippine Peso', USD: 'US Dollar', EUR: 'Euro', GBP: 'British Pound',
  JPY: 'Japanese Yen', SGD: 'Singapore Dollar', AUD: 'Australian Dollar', KRW: 'South Korean Won',
  CAD: 'Canadian Dollar', NZD: 'New Zealand Dollar', HKD: 'Hong Kong Dollar', TWD: 'New Taiwan Dollar',
  CNY: 'Chinese Yuan', INR: 'Indian Rupee', IDR: 'Indonesian Rupiah', MYR: 'Malaysian Ringgit',
  THB: 'Thai Baht', VND: 'Vietnamese Dong', CHF: 'Swiss Franc', BRL: 'Brazilian Real',
  MXN: 'Mexican Peso', AED: 'UAE Dirham', SAR: 'Saudi Riyal', TRY: 'Turkish Lira',
  PLN: 'Polish Zloty', SEK: 'Swedish Krona', NOK: 'Norwegian Krone', ZAR: 'South African Rand'
};

export const CURRENCIES: CurrencyOption[] = Object.keys(CURRENCY_NAMES).map((code) => ({
  code,
  symbol: CURRENCY_SYMBOLS[code] ?? `${code} `,
  name: CURRENCY_NAMES[code],
  defaultDecimals: ZERO_DEC_CURRENCIES.has(code) ? 0 : 2
}));

export function getCurrency(code: string): CurrencyOption {
  const upper = (code || 'PHP').toUpperCase();
  return (
    CURRENCIES.find((c) => c.code === upper) ?? {
      code: upper,
      symbol: CURRENCY_SYMBOLS[upper] ?? `${upper} `,
      name: upper,
      defaultDecimals: ZERO_DEC_CURRENCIES.has(upper) ? 0 : 2
    }
  );
}

export const MONEY_SOURCES: { key: MoneySource; label: string; emoji: string }[] = [
  { key: 'CASH', label: 'Cash', emoji: '💵' },
  { key: 'DEBIT_CARD', label: 'Debit card', emoji: '💳' },
  { key: 'CREDIT_CARD', label: 'Credit card', emoji: '💳' },
  { key: 'E_WALLET', label: 'E-wallet', emoji: '📱' },
  { key: 'BANK', label: 'Bank', emoji: '🏦' },
  { key: 'SAVINGS', label: 'Savings', emoji: '🐷' }
];

export interface AccountType {
  label: string;
  emoji: string;
  source?: MoneySource | null;
}

export function accountTypeKey(t: AccountType): string {
  return t.source ? t.source : `CUSTOM|${t.emoji}|${t.label}`;
}

export function accountTypeFromKey(key?: string | null): AccountType {
  if (!key) return { label: 'Cash', emoji: '💵', source: 'CASH' };
  const parts = key.split('|');
  if (parts.length >= 3 && parts[0] === 'CUSTOM' && parts[2].trim()) {
    return { label: parts.slice(2).join('|'), emoji: parts[1] || '💼', source: null };
  }
  const found = MONEY_SOURCES.find((m) => m.key === key);
  return found ? { label: found.label, emoji: found.emoji, source: found.key } : { label: 'Cash', emoji: '💵', source: 'CASH' };
}

export interface Category {
  id: number;
  name: string;
  emoji: string;
  colorHex: number; // 0xFFRRGGBB
  type: TransactionType;
  isDefault: boolean;
  systemKey?: string | null;
}

export interface Transaction {
  id: number;
  amount: number;
  note: string;
  categoryId: number;
  type: TransactionType;
  dateEpochDay: number;
  createdAtMillis: number;
  repeatCycle: RepeatCycle;
  templateId?: number | null;
  lastGeneratedEpochDay?: number | null;
  accountId?: number | null;
}

export interface Budget {
  id: number;
  categoryId?: number | null;
  limitAmount: number;
  period: BudgetPeriod;
  cycleAnchor: BudgetCycleAnchor;
  cycleDay?: number | null;
  customStartEpochDay?: number | null;
  source: MoneySource;
  sourceAccountId?: number | null;
}

export function budgetSourceKey(b: Budget): string {
  return b.sourceAccountId != null ? `ACCOUNT:${b.sourceAccountId}` : b.source;
}

export interface Debt {
  id: number;
  personName: string;
  note: string;
  emoji: string;
  colorHex: number;
  totalAmount: number;
  paidAmount: number;
  direction: DebtDirection;
  createdEpochDay: number;
  dueEpochDay?: number | null;
  isSettled: boolean;
  paidBeforeSettle?: number | null;
}

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  /** Stored as startingBalance in DB; UI exposes live balance. */
  balance: number;
  colorHex: number;
  lastDigits: string;
}

export interface Goal {
  id: number;
  name: string;
  emoji: string;
  colorHex: number;
  targetAmount: number;
  savedAmount: number;
  dueEpochDay?: number | null;
  lastAccountId?: number | null;
}

export interface GoalMove {
  id: number;
  goalId: number;
  accountId?: number | null;
  amount: number;
  dateEpochDay: number;
  createdAtMillis: number;
}

export interface Transfer {
  id: number;
  fromAccountId: number;
  toAccountId: number;
  amount: number;
  dateEpochDay: number;
  createdAtMillis: number;
}

export interface AppSettings {
  currencyCode: string;
  themeMode: ThemeMode;
  appFont: AppFontChoice;
  numberEntryMode: NumberEntryMode;
  startWeekOnMonday: boolean;
  passcode: string;
  autoLockSeconds: number;
  incomeAddsToBudget: boolean;
  showPlusMinusSign: boolean;
  showCalculator: boolean;
  incomeTracking: boolean;
  showUpcomingLogs: boolean;
  animatedCharts: boolean;
  hapticsEnabled: boolean;
  logSummaryMode: LogSummaryMode;
}

export const DEFAULT_SETTINGS: AppSettings = {
  currencyCode: 'PHP',
  themeMode: 'SYSTEM',
  appFont: 'ROUNDED',
  numberEntryMode: 'DECIMAL',
  startWeekOnMonday: false,
  passcode: '',
  autoLockSeconds: 30,
  incomeAddsToBudget: false,
  showPlusMinusSign: true,
  showCalculator: true,
  incomeTracking: true,
  showUpcomingLogs: true,
  animatedCharts: true,
  hapticsEnabled: true,
  logSummaryMode: 'TOTAL_SPENT'
};

export interface DebtSummary {
  totalOwedToMe: number;
  totalIOwe: number;
  netPosition: number;
  activeCount: number;
  settledCount: number;
}

export interface CategoryBreakdownItem {
  category: Category;
  totalAmount: number;
  percentage: number;
  transactionCount: number;
}

export interface BudgetStatus {
  budget: Budget;
  category?: Category | null;
  spent: number;
  limit: number;
  remaining: number;
  progressRatio: number;
  elapsedPeriodRatio: number;
  daysRemainingInPeriod: number;
  dailySafeAllowance: number;
  isOverBudget: boolean;
  cycleStart: number; // epochDay
  cycleEnd: number;   // epochDay
  cycleRangeLabel: string;
  scheduled: number;
  lentOut: number;
  addedIncome: number;
}

export const CATEGORY_COLORS: number[] = [
  0xFF279AF4, 0xFFFE724E, 0xFFB1638B, 0xFFD364FE, 0xFF6A7CF9, 0xFFFDBC3B,
  0xFFFF78A3, 0xFFFDD011, 0xFFF73C60, 0xFF23CAFF, 0xFF7B01FE, 0xFFFE6663,
  0xFF77B6F1, 0xFF158AB1, 0xFFB0D7FE, 0xFF9DADFF, 0xFF6BB2AA, 0xFFFDD27D,
  0xFF859977, 0xFFFEAB84, 0xFF244C7F, 0xFF3BB19F, 0xFFE3667E, 0xFF9EC983
];

export const QUICK_EMOJIS: string[] = [
  '🍔', '🍕', '🍜', '🍚', '🍗', '🍣', '🥗', '🥐', '🍰', '🍦', '☕', '🧋', '🍺', '🥤',
  '🛒', '🛍️', '👕', '👟', '💄', '🧴', '🕶️', '⌚',
  '🚌', '🚕', '🚗', '🏍️', '🚲', '⛽', '🅿️', '🚆', '✈️', '🏨', '🏖️',
  '🏠', '🛋️', '⚡', '💧', '🌐', '📱', '💻', '🎧', '📷', '🔧', '🧹', '🧺',
  '💊', '🏥', '🦷', '🏋️', '🏃', '🧘', '✂️', '💅',
  '🎬', '🎮', '🎵', '📚', '🎨', '🎟️', '🎉', '🍻', '🎤',
  '💼', '💰', '💵', '💳', '🏦', '📈', '🧾', '🪙', '💎', '🤝',
  '🎓', '👶', '❤️', '🐾', '🐶', '🐱', '🌱', '🎁', '⛪', '📦', '📌', '⭐'
];

export const DEBT_EMOJIS: string[] = [
  '🤝', '👤', '💳', '🏦', '🍽️', '✈️', '🎟️', '🏠',
  '🚗', '📱', '🎓', '🛍️', '⚡', '💸', '🧾', '🎁'
];

export function argbToCss(colorHex: number, alpha?: number): string {
  const r = (colorHex >> 16) & 0xff;
  const g = (colorHex >> 8) & 0xff;
  const b = colorHex & 0xff;
  if (alpha !== undefined) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  return `rgb(${r}, ${g}, ${b})`;
}

export function defaultCategories(): Omit<Category, 'id'>[] {
  return [
    { name: 'Food', emoji: '🍔', colorHex: 0xFFFE724E, type: 'EXPENSE', isDefault: true },
    { name: 'Transport', emoji: '🚌', colorHex: 0xFF279AF4, type: 'EXPENSE', isDefault: true },
    { name: 'Groceries', emoji: '🛒', colorHex: 0xFF3BB19F, type: 'EXPENSE', isDefault: true },
    { name: 'Coffee', emoji: '☕', colorHex: 0xFFFDBC3B, type: 'EXPENSE', isDefault: true },
    { name: 'Shopping', emoji: '🛍️', colorHex: 0xFFFF78A3, type: 'EXPENSE', isDefault: true },
    { name: 'Bills', emoji: '⚡', colorHex: 0xFFFE6663, type: 'EXPENSE', isDefault: true },
    { name: 'Entertainment', emoji: '🎬', colorHex: 0xFFD364FE, type: 'EXPENSE', isDefault: true },
    { name: 'Subscriptions', emoji: '📱', colorHex: 0xFF6A7CF9, type: 'EXPENSE', isDefault: true },
    { name: 'Health', emoji: '💊', colorHex: 0xFF6BB2AA, type: 'EXPENSE', isDefault: true },
    { name: 'Home', emoji: '🏠', colorHex: 0xFF158AB1, type: 'EXPENSE', isDefault: true },
    { name: 'Paycheck', emoji: '💼', colorHex: 0xFF3BB19F, type: 'INCOME', isDefault: true },
    { name: 'Freelance', emoji: '💻', colorHex: 0xFF279AF4, type: 'INCOME', isDefault: true },
    { name: 'Allowance', emoji: '🎁', colorHex: 0xFFFDBC3B, type: 'INCOME', isDefault: true },
    { name: 'Investments', emoji: '📈', colorHex: 0xFF6A7CF9, type: 'INCOME', isDefault: true },
    { name: 'Debts & Loans', emoji: '🤝', colorHex: 0xFF859977, type: 'EXPENSE', isDefault: true, systemKey: SYSTEM_KEY_DEBT },
    { name: 'Debts & Loans', emoji: '🤝', colorHex: 0xFF859977, type: 'INCOME', isDefault: true, systemKey: SYSTEM_KEY_DEBT }
  ];
}
