/**
 * Barya's reminders, as on Android: the daily check-in, bills and debts due (each morning from 9:00), budget alerts
 * at 50, 80 and 100 percent, and a backup reminder once a month.
 *
 * A web app can't wake itself at a set time, so they are checked whenever Barya is open or brought back, and every
 * minute while it is.
 * Each is shown once: when it was shown is kept here.
 */
import { buildUpcomingPreviewList, budgetAlertLevel, calculateBudgetStatus, formatCurrency, formatShortDate, todayEpochDay } from './analytics';
import { REPEAT_SHORT } from './labels';
import { AppSettings, Budget, Category, Debt, getCurrency, Transaction } from './types';

const SHOWN_PREFIX = 'barya_notified_';
const ALERTED_PREFIX = 'barya_alerted_';
const RANDOM_TIME_KEY = 'barya_reminder_random';
const DIGEST_HOUR = 9;
const MONTH_MS = 30 * 86_400_000;

export function notificationsSupported(): boolean {
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export function notificationsAllowed(): boolean {
  return notificationsSupported() && Notification.permission === 'granted';
}

/** Asks to show notifications; true once allowed. */
export async function requestNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

async function post(tag: string, title: string, body: string, url: string, privately: boolean) {
  if (!notificationsAllowed()) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    // With a PIN, nothing about the user's money shows on the lock screen: only that Barya has something.
    await registration.showNotification(privately ? 'Barya' : title, {
      body: privately ? title : body,
      tag,
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: { url }
    });
  } catch { /* nothing to do */ }
}

const dayKey = (epochDay: number) => String(epochDay);
const shownOn = (name: string) => localStorage.getItem(SHOWN_PREFIX + name);
const markShown = (name: string, value: string) => localStorage.setItem(SHOWN_PREFIX + name, value);

export interface ReminderData {
  settings: AppSettings;
  budgets: Budget[];
  transactions: Transaction[];
  categoriesById: Map<number, Category>;
  debts: Debt[];
  lastBackupAt: number;
  widgetBudgetId?: number | null;
}

/** Today's time for the check-in, in minutes after midnight: the chosen one, or a random one kept for the day. */
function reminderMinuteOfDay(settings: AppSettings, today: number): number {
  if (!settings.reminderRandomTime) return settings.reminderHour * 60 + settings.reminderMinute;
  const [day, minute] = (localStorage.getItem(RANDOM_TIME_KEY) ?? '').split(':').map(Number);
  if (day === today && Number.isFinite(minute)) return minute;
  // Somewhere between 10:00 AM and 9:00 PM.
  const picked = 9 * 60 + Math.floor(Math.random() * 12 * 60);
  localStorage.setItem(RANDOM_TIME_KEY, `${today}:${picked}`);
  return picked;
}

/** Shows whatever has come due. */
export function checkReminders(data: ReminderData, now = new Date()) {
  if (!notificationsAllowed()) return;
  const { settings } = data;
  const today = todayEpochDay();
  const currency = getCurrency(settings.currencyCode);
  const privately = Boolean(settings.passcode);
  const minutes = now.getHours() * 60 + now.getMinutes();

  // The daily check-in.
  if (settings.reminderEnabled && shownOn('checkin') !== dayKey(today) && minutes >= reminderMinuteOfDay(settings, today)) {
    markShown('checkin', dayKey(today));
    if (!data.budgets.length) {
      void post('checkin', 'Set your Barya budget', 'Set a weekly or monthly spending limit to keep your finances on track.', './?open=new-budget', privately);
    } else {
      const primary = data.budgets.find((b) => b.categoryId == null) ?? data.budgets[0];
      const status = calculateBudgetStatus(primary, data.transactions, data.categoriesById, today, settings.startWeekOnMonday, data.debts, settings.incomeAddsToBudget);
      const name = status.category?.name ?? 'Overall';
      const rem = formatCurrency(Math.abs(status.remaining), currency);
      const body = status.notStarted
        ? `${name} budget starts on ${formatShortDate(status.cycleStart)}. Record today's expenses to stay on track.`
        : status.isOverBudget
          ? `${name} budget is ${rem} over limit (${status.cycleRangeLabel}). Tap to review or adjust.`
          : `${rem} left in ${name} (${formatCurrency(status.dailySafeAllowance, currency)}/day safe · ${status.daysRemainingInPeriod}d left). Record today's expenses to stay on track.`;
      void post('checkin', 'Barya Budget Check-In', body, './?open=budgets', privately);
    }
  }

  // Each morning: bills due tomorrow, and debts due soon or overdue.
  if (now.getHours() >= DIGEST_HOUR && shownOn('digest') !== dayKey(today)) {
    markShown('digest', dayKey(today));
    if (settings.billReminders) {
      const due = buildUpcomingPreviewList(data.transactions, today).filter((t) => t.dateEpochDay === today + 1 && t.type === 'EXPENSE');
      if (due.length) {
        const lines = due.map((t) => {
          const label = t.note.trim() || data.categoriesById.get(t.categoryId ?? -1)?.name || '';
          const repeat = t.repeatCycle !== 'NONE' ? ` · ${REPEAT_SHORT[t.repeatCycle]}` : '';
          return `${label} — ${formatCurrency(t.amount, currency)}${repeat}`;
        });
        void post('bills', `${lines.length} ${lines.length === 1 ? 'bill' : 'bills'} due tomorrow`, lines.join('\n'), './?open=log', privately);
      }
    }
    if (settings.debtReminders) {
      const relevant = data.debts.filter((d) => !d.isSettled && d.dueEpochDay != null && d.dueEpochDay <= today + 1);
      if (relevant.length) {
        const lines = relevant.map((d) => {
          const amount = formatCurrency(d.totalAmount - d.paidAmount, currency);
          const dueDay = d.dueEpochDay!;
          const when = dueDay < today ? `${today - dueDay}d overdue` : dueDay === today ? 'due today' : 'due tomorrow';
          const who = d.direction === 'OWED_TO_ME' ? `${d.personName} owes you ${amount}` : `You owe ${d.personName} ${amount}`;
          return `${who} · ${when}`;
        });
        void post('debts', `${lines.length} ${lines.length === 1 ? 'debt needs' : 'debts need'} attention`, lines.join('\n'), './?open=debts', privately);
      }
    }
  }

  // A budget passing 50, 80 or 100 percent, once each per cycle.
  if (settings.budgetAlerts) {
    for (const budget of data.budgets) {
      const status = calculateBudgetStatus(budget, data.transactions, data.categoriesById, today, settings.startWeekOnMonday, data.debts, settings.incomeAddsToBudget);
      const level = budgetAlertLevel(status.progressRatio);
      if (level == null) continue;
      const key = `${ALERTED_PREFIX}${budget.id}_${status.cycleStart}`;
      if (level <= Number(localStorage.getItem(key) ?? 0)) continue;
      localStorage.setItem(key, String(level));
      const name = status.category ? `${status.category.emoji} ${status.category.name}` : 'Overall';
      const title = level >= 100 ? `${name} budget exceeded` : `${name} budget is ${level}% used`;
      const body = status.isOverBudget
        ? `${formatCurrency(Math.abs(status.remaining), currency)} over the limit for ${status.cycleRangeLabel}`
        : `${formatCurrency(status.remaining, currency)} left · ${formatCurrency(status.dailySafeAllowance, currency)}/day for ${status.daysRemainingInPeriod} days`;
      void post(`budget-${budget.id}`, title, body, './?open=budgets', privately);
    }
  }

  // A month since the last backup, and something to back up.
  if (settings.backupReminder && data.lastBackupAt > 0 && data.transactions.length) {
    const last = Number(shownOn('backup') ?? 0);
    if (Date.now() - data.lastBackupAt >= MONTH_MS && Date.now() - last >= MONTH_MS) {
      markShown('backup', String(Date.now()));
      void post('backup', 'Backup Reminder', 'Your financial records are stored only on this device. Tap to create a backup in Settings.', './?open=settings', privately);
    }
  }
}
