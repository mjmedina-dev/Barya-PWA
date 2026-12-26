export type TransactionType = 'EXPENSE' | 'INCOME';
export type DebtDirection = 'OWED_TO_ME' | 'I_OWE';
export type RepeatCycle = 'NONE' | 'DAILY' | 'WEEKLY' | 'TWICE_MONTHLY' | 'MONTHLY' | 'YEARLY';
export type TimePeriod = 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL';
export type LogSummaryMode = 'LEFT_TODAY' | 'TOTAL_SPENT' | 'TOTAL_INCOME' | 'NET_TOTAL';
export type NumberEntryMode = 'DECIMAL' | 'CENTS_SHIFT';
export type BudgetPeriod = 'DAILY' | 'WEEKLY' | 'TWICE_MONTHLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
export type BudgetCycleAnchor = 'STARTS_ON' | 'ENDS_ON';
export type ThemeMode = 'LIGHT' | 'DARK' | 'PINK' | 'COASTAL' | 'SYSTEM';
export type AppFontChoice = 'ROUNDED' | 'ATKINSON' | 'SYSTEM';
export type MoneySource = 'CASH' | 'DEBIT_CARD' | 'CREDIT_CARD' | 'E_WALLET' | 'BANK' | 'SAVINGS';

export const SYSTEM_KEY_DEBT = 'DEBT';
/** Money kept for someone else (a group fund, collections, a client's money): never the user's spending or income. */
export const SYSTEM_KEY_HELD = 'HELD';
export const MANAGED_EMOJI = '🗂️';

/** What a transaction is to the debt it's linked to: how it began, a payment, or a payment's other side on a managed account. */
export type DebtPart = 'ORIGIN' | 'PAYMENT' | 'RETURN';

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
  defaultDecimals: number;
}

// Model.kt CurrencyOption: its own sign, else its code before the amount.
const CURRENCY_SYMBOLS: Record<string, string> = {
  PHP: '₱', USD: '$', EUR: '€', GBP: '£', JPY: '¥', KRW: '₩', SGD: 'S$',
  AUD: 'A$', CAD: 'C$', NZD: 'NZ$', HKD: 'HK$', TWD: 'NT$', BRL: 'R$',
  MXN: 'MX$', CNY: 'CN¥', INR: '₹', IDR: 'Rp', MYR: 'RM', THB: '฿', VND: '₫',
  ILS: '₪', NGN: '₦', UAH: '₴', TRY: '₺', RUB: '₽', KZT: '₸', GEL: '₾',
  AZN: '₼', BDT: '৳', PLN: 'zł', CZK: 'Kč', HUF: 'Ft', ZAR: 'R', CRC: '₡',
  PYG: '₲', GHS: 'GH₵', MNT: '₮', LAK: '₭', KHR: '៛', PEN: 'S/'
};

/** Currencies whose amounts have no cents (Java's default fraction digits, as Android uses them). */
const ZERO_DEC_CURRENCIES = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);

/** Dime's currencies, in its order, with the names Android shows (Java, Locale.US). */
const CURRENCY_NAMES: Record<string, string> = {
  AED: 'United Arab Emirates Dirham', AFN: 'Afghan Afghani', ALL: 'Albanian Lek', AMD: 'Armenian Dram',
  ANG: 'Netherlands Antillean Guilder', AOA: 'Angolan Kwanza', ARS: 'Argentine Peso', AUD: 'Australian Dollar',
  AWG: 'Aruban Florin', AZN: 'Azerbaijani Manat', BAM: 'Bosnia-Herzegovina Convertible Mark', BBD: 'Barbadian Dollar',
  BDT: 'Bangladeshi Taka', BGN: 'Bulgarian Lev', BHD: 'Bahraini Dinar', BIF: 'Burundian Franc',
  BMD: 'Bermudan Dollar', BND: 'Brunei Dollar', BOB: 'Bolivian Boliviano', BOV: 'Bolivian Mvdol',
  BRL: 'Brazilian Real', BSD: 'Bahamian Dollar', BTN: 'Bhutanese Ngultrum', BWP: 'Botswanan Pula',
  BYN: 'Belarusian Ruble', BZD: 'Belize Dollar', CAD: 'Canadian Dollar', CDF: 'Congolese Franc',
  CHE: 'WIR Euro', CHF: 'Swiss Franc', CHW: 'WIR Franc', CLF: 'Chilean Unit of Account (UF)',
  CLP: 'Chilean Peso', CNY: 'Chinese Yuan', COP: 'Colombian Peso', COU: 'Colombian Real Value Unit',
  CRC: 'Costa Rican Colón', CUC: 'Cuban Convertible Peso', CUP: 'Cuban Peso', CVE: 'Cape Verdean Escudo',
  CZK: 'Czech Koruna', DJF: 'Djiboutian Franc', DKK: 'Danish Krone', DOP: 'Dominican Peso',
  DZD: 'Algerian Dinar', EGP: 'Egyptian Pound', ERN: 'Eritrean Nakfa', ETB: 'Ethiopian Birr',
  EUR: 'Euro', FJD: 'Fijian Dollar', FKP: 'Falkland Islands Pound', GBP: 'British Pound',
  GEL: 'Georgian Lari', GHS: 'Ghanaian Cedi', GIP: 'Gibraltar Pound', GMD: 'Gambian Dalasi',
  GNF: 'Guinean Franc', GTQ: 'Guatemalan Quetzal', GYD: 'Guyanaese Dollar', HKD: 'Hong Kong Dollar',
  HNL: 'Honduran Lempira', HRK: 'Croatian Kuna', HTG: 'Haitian Gourde', HUF: 'Hungarian Forint',
  IDR: 'Indonesian Rupiah', ILS: 'Israeli New Shekel', INR: 'Indian Rupee', IQD: 'Iraqi Dinar',
  IRR: 'Iranian Rial', ISK: 'Icelandic Króna', JMD: 'Jamaican Dollar', JOD: 'Jordanian Dinar',
  JPY: 'Japanese Yen', KES: 'Kenyan Shilling', KGS: 'Kyrgystani Som', KHR: 'Cambodian Riel',
  KMF: 'Comorian Franc', KPW: 'North Korean Won', KRW: 'South Korean Won', KWD: 'Kuwaiti Dinar',
  KYD: 'Cayman Islands Dollar', KZT: 'Kazakhstani Tenge', LAK: 'Laotian Kip', LBP: 'Lebanese Pound',
  LKR: 'Sri Lankan Rupee', LRD: 'Liberian Dollar', LSL: 'Lesotho Loti', LTL: 'Lithuanian Litas',
  LVL: 'Latvian Lats', LYD: 'Libyan Dinar', MAD: 'Moroccan Dirham', MDL: 'Moldovan Leu',
  MGA: 'Malagasy Ariary', MKD: 'Macedonian Denar', MMK: 'Myanmar Kyat', MNT: 'Mongolian Tugrik',
  MOP: 'Macanese Pataca', MUR: 'Mauritian Rupee', MVR: 'Maldivian Rufiyaa', MWK: 'Malawian Kwacha',
  MXN: 'Mexican Peso', MXV: 'Mexican Investment Unit', MYR: 'Malaysian Ringgit', MZN: 'Mozambican Metical',
  NAD: 'Namibian Dollar', NGN: 'Nigerian Naira', NIO: 'Nicaraguan Córdoba', NOK: 'Norwegian Krone',
  NPR: 'Nepalese Rupee', NZD: 'New Zealand Dollar', OMR: 'Omani Rial', PAB: 'Panamanian Balboa',
  PEN: 'Peruvian Sol', PGK: 'Papua New Guinean Kina', PHP: 'Philippine Peso', PKR: 'Pakistani Rupee',
  PLN: 'Polish Zloty', PYG: 'Paraguayan Guarani', QAR: 'Qatari Riyal', RON: 'Romanian Leu',
  RSD: 'Serbian Dinar', RUB: 'Russian Ruble', RWF: 'Rwandan Franc', SAR: 'Saudi Riyal',
  SBD: 'Solomon Islands Dollar', SCR: 'Seychellois Rupee', SDG: 'Sudanese Pound', SEK: 'Swedish Krona',
  SGD: 'Singapore Dollar', SHP: 'St. Helena Pound', SLL: 'Sierra Leonean Leone (1964—2022)', SOS: 'Somali Shilling',
  SRD: 'Surinamese Dollar', SSP: 'South Sudanese Pound', STD: 'São Tomé & Príncipe Dobra (1977–2017)', SYP: 'Syrian Pound',
  SZL: 'Swazi Lilangeni', THB: 'Thai Baht', TJS: 'Tajikistani Somoni', TMT: 'Turkmenistani Manat',
  TND: 'Tunisian Dinar', TOP: 'Tongan Paʻanga', TRY: 'Turkish Lira', TTD: 'Trinidad & Tobago Dollar',
  TWD: 'New Taiwan Dollar', TZS: 'Tanzanian Shilling', UAH: 'Ukrainian Hryvnia', UGX: 'Ugandan Shilling',
  USD: 'US Dollar', UYU: 'Uruguayan Peso', UZS: 'Uzbekistani Som', VND: 'Vietnamese Dong',
  VUV: 'Vanuatu Vatu', WST: 'Samoan Tala', XAF: 'Central African CFA Franc', XAG: 'Silver',
  XAU: 'Gold', XBA: 'European Composite Unit', XBB: 'European Monetary Unit', XCD: 'East Caribbean Dollar',
  XDR: 'Special Drawing Rights', XFU: 'French UIC-Franc', XOF: 'West African CFA Franc', XPD: 'Palladium',
  XPF: 'CFP Franc', XPT: 'Platinum', YER: 'Yemeni Rial', ZAR: 'South African Rand',
  ZMW: 'Zambian Kwacha'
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
  /** The debt this entry belongs to, and what it is to it; null for any other entry. */
  debtId?: number | null;
  debtPart?: DebtPart | null;
  /** Shared by a payment and its other side on the managed account it repays. */
  debtPair?: number | null;
  /** Recurring roots only: the day the rhythm counts from, when it isn't the entry's own. */
  repeatFromEpochDay?: number | null;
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

/** How a debt comes back. The newest debt of a series carries it and hands it on to the next one. */
export interface DebtRepeat {
  cycle: RepeatCycle;
  /** What each new debt is for, whatever was changed on one of them or added to it. */
  amount: number;
  /** The day the rhythm counts from, and the due date that went with it. */
  fromEpochDay: number;
  dueFromEpochDay?: number | null;
  /** How many steps from there the series has come. */
  count: number;
  /** How many more are still to be added; null: no end. */
  left?: number | null;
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
  /** The managed account this money was taken from: repayments go back into it. */
  managedAccountId?: number | null;
  repeat?: DebtRepeat | null;
  /** One of a repeating series. Often what is due (rent, a share of a bill) rather than money lent out. */
  inSeries?: boolean;
}

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  /** Stored as startingBalance in DB; UI exposes live balance. */
  balance: number;
  colorHex: number;
  lastDigits: string;
  /** Money the user keeps for someone else (a group fund, collections, a client's money): never the user's own. */
  isHeld?: boolean;
  /** Counted in the accounts total and in budgets and insights; the eye on the account switches it. */
  included?: boolean;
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
  /** The debt this money was borrowed under; null for any other transfer. */
  debtId?: number | null;
}

export interface AppSettings {
  currencyCode: string;
  themeMode: ThemeMode;
  appFont: AppFontChoice;
  numberEntryMode: NumberEntryMode;
  startWeekOnMonday: boolean;
  passcode: string;
  /** Face ID / Touch ID / fingerprint, through the browser's own passkey prompt. */
  biometricUnlock: boolean;
  /** The passkey made for unlocking, as base64url. */
  biometricCredential: string;
  autoLockSeconds: number;
  budgetAlerts: boolean;
  billReminders: boolean;
  debtReminders: boolean;
  /** A notification when the last backup is a month old. */
  backupReminder: boolean;
  reminderEnabled: boolean;
  reminderRandomTime: boolean;
  reminderHour: number;
  reminderMinute: number;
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
  themeMode: 'LIGHT',
  appFont: 'ROUNDED',
  numberEntryMode: 'DECIMAL',
  startWeekOnMonday: false,
  passcode: '',
  biometricUnlock: false,
  biometricCredential: '',
  autoLockSeconds: 30,
  budgetAlerts: true,
  billReminders: true,
  debtReminders: true,
  backupReminder: true,
  reminderEnabled: false,
  reminderRandomTime: false,
  reminderHour: 20,
  reminderMinute: 0,
  incomeAddsToBudget: false,
  showPlusMinusSign: true,
  showCalculator: true,
  incomeTracking: true,
  showUpcomingLogs: true,
  animatedCharts: true,
  hapticsEnabled: true,
  logSummaryMode: 'NET_TOTAL'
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
  /** Its first cycle begins after the reference date, so nothing counts yet. */
  notStarted: boolean;
  /** What today's share still holds after what was spent today. Below zero when today went over it. */
  leftToday: number;
}

/** Something the user logs again and again, offered for one tap. [amount] is null when it differs every time. */
export interface UsualEntry {
  note: string;
  amount: number | null;
  categoryId: number;
  accountId: number | null;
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

const luminance = (r: number, g: number, b: number) => {
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const parseCss = (css: string): [number, number, number] => {
  const hex = css.trim().match(/^#([0-9a-f]{6})$/i);
  if (hex) { const n = parseInt(hex[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const rgb = css.match(/\d+(\.\d+)?/g)?.map(Number) ?? [0, 0, 0];
  return [rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0];
};

/** [colorHex], moved towards black or white just enough to read on [background] (a CSS colour): 4.5:1 or better. */
export function readableOn(colorHex: number, background: string): string {
  const bg = parseCss(background);
  const lb = luminance(...bg) + 0.05;
  const towards = lb - 0.05 > 0.4 ? 0 : 255;
  const r0 = (colorHex >> 16) & 0xff, g0 = (colorHex >> 8) & 0xff, b0 = colorHex & 0xff;
  let [r, g, b] = [r0, g0, b0];
  for (let step = 0; step < 1; ) {
    const lc = luminance(r, g, b) + 0.05;
    if (Math.max(lc, lb) / Math.min(lc, lb) >= 4.5) break;
    step += 0.05;
    [r, g, b] = [r0 + (towards - r0) * step, g0 + (towards - g0) * step, b0 + (towards - b0) * step].map(Math.round);
  }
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
    { name: 'Managed Funds', emoji: MANAGED_EMOJI, colorHex: 0xFF158AB1, type: 'EXPENSE', isDefault: true, systemKey: SYSTEM_KEY_HELD },
    { name: 'Managed Funds', emoji: MANAGED_EMOJI, colorHex: 0xFF158AB1, type: 'INCOME', isDefault: true, systemKey: SYSTEM_KEY_HELD },
    { name: 'Debts & Loans', emoji: '🤝', colorHex: 0xFF859977, type: 'EXPENSE', isDefault: true, systemKey: SYSTEM_KEY_DEBT },
    { name: 'Debts & Loans', emoji: '🤝', colorHex: 0xFF859977, type: 'INCOME', isDefault: true, systemKey: SYSTEM_KEY_DEBT }
  ];
}
