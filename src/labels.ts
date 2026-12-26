import type { BudgetPeriod, ThemeMode } from './types';
import { LogSummaryMode, RepeatCycle, TimePeriod, TransactionType } from './types';

export const TYPE_OPTIONS: [TransactionType, string][] = [['EXPENSE', 'Expense'], ['INCOME', 'Income']];

export const PERIODS: { key: TimePeriod; label: string; subtitle: string }[] = [
  { key: 'TODAY', label: 'Today', subtitle: 'today' },
  { key: 'WEEK', label: 'This Week', subtitle: 'this week' },
  { key: 'MONTH', label: 'This Month', subtitle: 'this month' },
  { key: 'YEAR', label: 'This Year', subtitle: 'this year' },
  { key: 'ALL', label: 'All Time', subtitle: 'all time' }
];

export const SUMMARY_MODES: { key: LogSummaryMode; heading: string; menu: string }[] = [
  { key: 'LEFT_TODAY', heading: 'Left to spend today', menu: 'Left to Spend Today' },
  { key: 'TOTAL_SPENT', heading: 'Spent', menu: 'Total Spent' },
  { key: 'TOTAL_INCOME', heading: 'Earned', menu: 'Total Income' },
  { key: 'NET_TOTAL', heading: 'Net total', menu: 'Net Total' }
];

export const BUDGET_PERIOD_LABEL: Record<BudgetPeriod, string> = {
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  TWICE_MONTHLY: 'Twice a Month',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  CUSTOM: 'Date Range'
};

export const REPEAT_LABEL: Record<RepeatCycle, string> = {
  NONE: 'Does not repeat',
  DAILY: 'Repeats Daily',
  WEEKLY: 'Repeats Weekly',
  TWICE_MONTHLY: 'Repeats Twice a Month',
  MONTHLY: 'Repeats Monthly',
  YEARLY: 'Repeats Yearly'
};
export const REPEAT_SHORT: Record<RepeatCycle, string> = {
  NONE: 'None',
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  TWICE_MONTHLY: 'Twice a Month',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly'
};
export const REPEAT_CYCLES = Object.keys(REPEAT_LABEL) as RepeatCycle[];

/** Follows the Android app's versionName. */
export const APP_VERSION = '25.21.11.14';

export const THEMES: [ThemeMode, string][] = [['LIGHT', 'Light'], ['DARK', 'Dark'], ['PINK', 'Pink'], ['COASTAL', 'Coastal'], ['SYSTEM', 'System']];
