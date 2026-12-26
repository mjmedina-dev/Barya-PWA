import { addMonthsEpochDay, epochDayToYmd } from './analytics';
import { createInitialState, PersistedState } from './db';
import { withRepeat } from './debtLedger';
import { Account, Budget, Debt, Goal, RepeatCycle, SYSTEM_KEY_HELD, Transaction, TransactionType, Transfer } from './types';

/**
 * Test copy only (opened with ?seed): four months of sample entries with accounts, budgets, debts, goals and a
 * managed account, as the Android test copy loads. Replaces what is there; settings stay.
 */
export function buildSampleState(current: PersistedState, today: number, days = 120): PersistedState {
  const base = createInitialState();
  let nextId = base.nextId;
  const cats = base.categories;
  const cat = (name: string, type: TransactionType) => cats.find((c) => c.name === name && c.type === type)?.id;
  let seed = 42;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const between = (low: number, high: number) => low + rnd(high - low + 1);
  const at = (day: number, hour: number, minute = 0) => {
    const { year, month, day: d } = epochDayToYmd(day);
    return new Date(year, month - 1, d, hour, minute).getTime();
  };

  const account = (a: Omit<Account, 'id'>): Account => ({ ...a, id: nextId++ });
  const bank = account({ name: 'Sample Bank', type: { label: 'Bank', emoji: '🏦', source: 'BANK' }, balance: 22000, colorHex: 0xFF279AF4, lastDigits: '4821' });
  const wallet = account({ name: 'Sample Wallet', type: { label: 'Cash', emoji: '💵', source: 'CASH' }, balance: 5000, colorHex: 0xFF279AF4, lastDigits: '' });
  const fund = account({ name: 'Class Fund', type: { label: 'Cash', emoji: '💵', source: 'CASH' }, balance: 0, colorHex: 0xFF158AB1, lastDigits: '', isHeld: true, included: false });

  const txs: Transaction[] = [];
  const add = (daysAgo: number, amount: number, note: string, category: string, acc: number, hour: number, type: TransactionType = 'EXPENSE', repeat: RepeatCycle = 'NONE') => {
    const categoryId = cat(category, type);
    if (categoryId == null) return;
    const day = today - daysAgo;
    txs.push({ id: nextId++, amount, note, categoryId, type, dateEpochDay: day, createdAtMillis: at(day, hour, rnd(60)), repeatCycle: repeat, accountId: acc });
  };
  const habits: [string, string, number, number, number, number][] = [
    ['Jeep fare', 'Transport', 13, 30, 60, 8], ['Iced latte', 'Coffee', 95, 180, 35, 9],
    ['Lunch', 'Food', 85, 190, 75, 12], ['Milk tea', 'Food', 80, 140, 15, 15],
    ['Grab ride', 'Transport', 120, 320, 15, 18], ['Dinner', 'Food', 110, 380, 40, 19],
    ['Groceries', 'Groceries', 450, 1400, 13, 17], ['Shopee order', 'Shopping', 180, 1200, 8, 20],
    ['Movie night', 'Entertainment', 320, 650, 5, 21], ['Medicine', 'Health', 60, 420, 5, 16]
  ];
  add(0, 14, 'Jeep fare', 'Transport', wallet.id, 8);
  add(0, 145, 'Iced latte', 'Coffee', wallet.id, 9);
  add(0, 165, 'Lunch', 'Food', wallet.id, 12);
  add(0, 642.5, 'Groceries', 'Groceries', bank.id, 17);
  for (let d = 1; d < days; d++) {
    for (const [note, category, low, high, chance, hour] of habits) {
      if (rnd(100) < chance) add(d, between(low, high), note, category, high > 400 ? bank.id : wallet.id, hour);
    }
    switch (epochDayToYmd(today - d).day) {
      case 1: add(d, 4500, 'Rent share', 'Home', bank.id, 10); break;
      case 5: add(d, between(1400, 2100), 'Electric bill', 'Bills', bank.id, 10); break;
      case 10: add(d, 1299, 'Internet', 'Bills', bank.id, 10); break;
      case 15: case 30: add(d, 16000, 'Salary', 'Paycheck', bank.id, 9, 'INCOME'); break;
      case 22: add(d, between(1500, 4000), 'Logo design', 'Freelance', bank.id, 14, 'INCOME'); break;
    }
  }
  add(12, 549, 'Netflix', 'Subscriptions', bank.id, 11, 'EXPENSE', 'MONTHLY');

  const transfers: Transfer[] = [3, 18, 33, 48, 63, 78, 93, 108].map((d) => ({
    id: nextId++, fromAccountId: bank.id, toAccountId: wallet.id, amount: 5000, dateEpochDay: today - d, createdAtMillis: at(today - d, 10)
  }));

  const budgets: Budget[] = ([[null, 22000], ['Food', 6000], ['Coffee', 600], ['Transport', 2500]] as [string | null, number][]).map(([name, limit]) => ({
    id: nextId++, categoryId: name ? cat(name, 'EXPENSE') ?? null : null, limitAmount: limit, period: 'MONTHLY', cycleAnchor: 'STARTS_ON',
    cycleDay: null, customStartEpochDay: null, source: 'CASH', sourceAccountId: null
  }));

  const debt = (d: Partial<Debt> & Pick<Debt, 'personName' | 'totalAmount'>): Debt => ({
    id: nextId++, note: '', emoji: '🤝', colorHex: 0xFF279AF4, paidAmount: 0, direction: 'OWED_TO_ME', createdEpochDay: today,
    dueEpochDay: null, isSettled: false, paidBeforeSettle: null, managedAccountId: null, ...d
  });
  const loanFrom = addMonthsEpochDay(today, -1) - 3;
  const loan = withRepeat(
    debt({
      personName: 'Kuya Ben', note: 'Motorcycle', emoji: '🏍️', totalAmount: 2500, paidAmount: 2500,
      isSettled: true, paidBeforeSettle: 0, direction: 'I_OWE', createdEpochDay: loanFrom, dueEpochDay: loanFrom + 10
    }),
    'MONTHLY',
    12,
    loanFrom
  );
  const debts: Debt[] = [
    debt({ personName: 'Juan', note: 'Concert tickets', emoji: '🎫', totalAmount: 3500, paidAmount: 1000, createdEpochDay: today - 20, dueEpochDay: today + 10 }),
    debt({ personName: 'Maria', note: 'Dinner split', emoji: '🍜', totalAmount: 820, createdEpochDay: today - 12, dueEpochDay: today - 2 }),
    debt({ personName: 'Ate Liza', note: 'Rent help', emoji: '🏠', totalAmount: 5000, paidAmount: 2000, direction: 'I_OWE', createdEpochDay: today - 30, dueEpochDay: today + 20 }),
    loan,
    debt({ personName: 'Paolo', note: 'Gas money', emoji: '⛽', totalAmount: 600, paidAmount: 600, createdEpochDay: today - 40, isSettled: true })
  ];
  const goals: Goal[] = [
    { id: nextId++, name: 'Japan Trip', emoji: '✈️', colorHex: 0xFF279AF4, targetAmount: 60000, savedAmount: 18500, dueEpochDay: addMonthsEpochDay(today, 8), lastAccountId: null },
    { id: nextId++, name: 'Emergency Fund', emoji: '🛟', colorHex: 0xFF34C759, targetAmount: 50000, savedAmount: 32000, dueEpochDay: null, lastAccountId: null },
    { id: nextId++, name: 'New Headphones', emoji: '🎧', colorHex: 0xFFFE724E, targetAmount: 4500, savedAmount: 4500, dueEpochDay: null, lastAccountId: null }
  ];

  // The managed account: three sections pay in each month, payments go out, and ₱3,000 was borrowed into the wallet.
  const heldIn = cats.find((c) => c.systemKey === SYSTEM_KEY_HELD && c.type === 'INCOME')!.id;
  const heldOut = cats.find((c) => c.systemKey === SYSTEM_KEY_HELD && c.type === 'EXPENSE')!.id;
  const held = (daysAgo: number, amount: number, note: string, type: TransactionType) => {
    const day = today - daysAgo;
    txs.push({ id: nextId++, amount, note, categoryId: type === 'INCOME' ? heldIn : heldOut, type, dateEpochDay: day, createdAtMillis: at(day, 11), repeatCycle: 'NONE', accountId: fund.id });
  };
  for (const monthAgo of [2, 1]) {
    const b = monthAgo * 30;
    held(b + 3, 6000, 'Contributions, Section A', 'INCOME');
    held(b + 2, 5500, 'Contributions, Section B', 'INCOME');
    held(b + 1, 6500, 'Contributions, Section C', 'INCOME');
    held(b - 3, 18000, 'Paid to the event organizer', 'EXPENSE');
  }
  held(4, 6000, 'Contributions, Section A', 'INCOME');
  held(3, 5500, 'Contributions, Section B', 'INCOME');
  held(2, 6500, 'Contributions, Section C', 'INCOME');
  held(1, 1200, 'Printing and supplies', 'EXPENSE');
  const borrowed = debt({ personName: 'Class Fund', note: 'Short on cash', emoji: '💵', totalAmount: 3000, direction: 'I_OWE', createdEpochDay: today - 1, managedAccountId: fund.id });
  debts.push(borrowed);
  transfers.unshift({ id: nextId++, fromAccountId: fund.id, toAccountId: wallet.id, amount: 3000, dateEpochDay: today - 1, createdAtMillis: at(today - 1, 11) + 1, debtId: borrowed.id });

  return {
    ...base,
    categories: cats,
    transactions: txs.sort((a, b) => b.dateEpochDay - a.dateEpochDay || b.createdAtMillis - a.createdAtMillis),
    budgets,
    debts,
    accounts: [bank, wallet, fund],
    goals,
    transfers,
    goalMoves: [],
    settings: current.settings,
    nextId,
    hasCompletedWelcome: true
  };
}
