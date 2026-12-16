import React, { useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  Account,
  argbToCss,
  Budget,
  BudgetCycleAnchor,
  BudgetPeriod,
  CATEGORY_COLORS,
  Debt,
  DEBT_EMOJIS,
  DebtDirection,
  Goal,
  MONEY_SOURCES,
  QUICK_EMOJIS,
  SYSTEM_KEY_DEBT
} from '../types';
import {
  budgetPace,
  debtRemaining,
  epochDayToIso,
  formatCurrency,
  formatShortDate,
  isoToEpochDay
} from '../analytics';
import { useBarya } from '../store';

type PlanSection = 'BUDGETS' | 'DEBTS' | 'ACCOUNTS' | 'GOALS';

export const PlanScreen: React.FC = () => {
  const {
    categories,
    overallBudgetStatus,
    categoryBudgetStatuses,
    debts,
    debtSummary,
    accounts,
    goals,
    currency,
    today,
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
    showToast
  } = useBarya();

  const [section, setSection] = useState<PlanSection>('BUDGETS');

  // ---- Budget Modal State ----
  const [budgetModal, setBudgetModal] = useState<Partial<Budget> | null>(null);
  const [bCatId, setBCatId] = useState<string>('');
  const [bLimit, setBLimit] = useState('');
  const [bPeriod, setBPeriod] = useState<BudgetPeriod>('MONTHLY');
  const [bAnchor, setBAnchor] = useState<BudgetCycleAnchor>('STARTS_ON');
  const [bCycleDay, setBCycleDay] = useState('1');
  const [bCustomStart, setBCustomStart] = useState(epochDayToIso(today));
  const [bAccountId, setBAccountId] = useState('');

  const openBudgetModal = (existing?: Budget) => {
    setBudgetModal(existing ?? {});
    setBCatId(existing?.categoryId != null ? String(existing.categoryId) : '');
    setBLimit(existing ? String(existing.limitAmount) : '');
    setBPeriod(existing?.period ?? 'MONTHLY');
    setBAnchor(existing?.cycleAnchor ?? 'STARTS_ON');
    setBCycleDay(String(existing?.cycleDay ?? (existing?.period === 'CUSTOM' ? 30 : 1)));
    setBCustomStart(epochDayToIso(existing?.customStartEpochDay ?? today));
    setBAccountId(existing?.sourceAccountId != null ? String(existing.sourceAccountId) : '');
  };

  const submitBudget = () => {
    const limit = Number(bLimit);
    if (!Number.isFinite(limit) || limit <= 0) return showToast('Enter a valid budget limit');
    saveBudget({
      id: budgetModal?.id,
      categoryId: bCatId ? Number(bCatId) : null,
      limitAmount: limit,
      period: bPeriod,
      cycleAnchor: bAnchor,
      cycleDay: Number(bCycleDay) || 1,
      customStartEpochDay: bPeriod === 'CUSTOM' ? isoToEpochDay(bCustomStart) ?? today : null,
      source: 'CASH',
      sourceAccountId: bAccountId ? Number(bAccountId) : null
    });
    setBudgetModal(null);
  };

  // ---- Debt Modal State ----
  const [debtModal, setDebtModal] = useState<Partial<Debt> | null>(null);
  const [dName, setDName] = useState('');
  const [dNote, setDNote] = useState('');
  const [dTotal, setDTotal] = useState('');
  const [dPaid, setDPaid] = useState('');
  const [dDir, setDDir] = useState<DebtDirection>('OWED_TO_ME');
  const [dEmoji, setDEmoji] = useState('🤝');
  const [dDue, setDDue] = useState('');
  const [dLogTx, setDLogTx] = useState(true);
  const [dAccId, setDAccId] = useState('');

  const [payDebtModal, setPayDebtModal] = useState<Debt | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payLogTx, setPayLogTx] = useState(true);
  const [payAccId, setPayAccId] = useState('');

  const openDebtModal = (existing?: Debt) => {
    setDebtModal(existing ?? {});
    setDName(existing?.personName ?? '');
    setDNote(existing?.note ?? '');
    setDTotal(existing ? String(existing.totalAmount) : '');
    setDPaid(existing ? String(existing.paidAmount) : '0');
    setDDir(existing?.direction ?? 'OWED_TO_ME');
    setDEmoji(existing?.emoji ?? '🤝');
    setDDue(existing?.dueEpochDay != null ? epochDayToIso(existing.dueEpochDay) : '');
    setDLogTx(!existing);
    setDAccId(accounts[0]?.id ? String(accounts[0].id) : '');
  };

  const submitDebt = () => {
    const total = Number(dTotal);
    const paid = Number(dPaid) || 0;
    if (!dName.trim() || !Number.isFinite(total) || total <= 0) return showToast('Enter person name and amount');
    saveDebt(
      {
        id: debtModal?.id,
        personName: dName.trim(),
        note: dNote.trim(),
        emoji: dEmoji,
        colorHex: debtModal?.colorHex ?? CATEGORY_COLORS[0],
        totalAmount: total,
        paidAmount: Math.min(total, Math.max(0, paid)),
        direction: dDir,
        createdEpochDay: debtModal?.createdEpochDay ?? today,
        dueEpochDay: dDue ? isoToEpochDay(dDue) : null,
        isSettled: paid >= total - 0.005,
        paidBeforeSettle: debtModal?.paidBeforeSettle ?? null
      },
      dLogTx,
      dAccId ? Number(dAccId) : null
    );
    setDebtModal(null);
  };

  // ---- Account & Transfer State ----
  const [accModal, setAccModal] = useState<Partial<Account> | null>(null);
  const [aName, setAName] = useState('');
  const [aBal, setABal] = useState('');
  const [aSource, setASource] = useState(MONEY_SOURCES[0].key);
  const [aColor, setAColor] = useState(CATEGORY_COLORS[0]);
  const [aDigits, setADigits] = useState('');

  const [transferModal, setTransferModal] = useState(false);
  const [trFrom, setTrFrom] = useState('');
  const [trTo, setTrTo] = useState('');
  const [trAmt, setTrAmt] = useState('');

  const openAccModal = (existing?: Account) => {
    setAccModal(existing ?? {});
    setAName(existing?.name ?? '');
    setABal(existing ? String(existing.balance) : '');
    setASource(existing?.type.source ?? 'CASH');
    setAColor(existing?.colorHex ?? CATEGORY_COLORS[0]);
    setADigits(existing?.lastDigits ?? '');
  };

  const submitAccount = () => {
    if (!aName.trim()) return showToast('Enter account name');
    const ms = MONEY_SOURCES.find((m) => m.key === aSource) ?? MONEY_SOURCES[0];
    saveAccount({
      id: accModal?.id,
      name: aName.trim(),
      type: { label: ms.label, emoji: ms.emoji, source: ms.key },
      balance: Number(aBal) || 0,
      colorHex: aColor,
      lastDigits: aDigits.replace(/\D/g, '').slice(0, 4)
    });
    setAccModal(null);
  };

  const submitTransfer = () => {
    const amt = Number(trAmt);
    const fromId = Number(trFrom);
    const toId = Number(trTo);
    if (!fromId || !toId || fromId === toId || !Number.isFinite(amt) || amt <= 0) {
      return showToast('Pick two different accounts and a valid amount');
    }
    const created = moveMoney(fromId, toId, amt);
    setTransferModal(false);
    setTrAmt('');
    if (created) {
      showToast(`Moved ${formatCurrency(amt, currency)}`, () => deleteTransfer(created.id));
    }
  };

  // ---- Goal Modal State ----
  const [goalModal, setGoalModal] = useState<Partial<Goal> | null>(null);
  const [gName, setGName] = useState('');
  const [gEmoji, setGEmoji] = useState('🎯');
  const [gTarget, setGTarget] = useState('');
  const [gSaved, setGSaved] = useState('');
  const [gDue, setGDue] = useState('');
  const [gColor, setGColor] = useState(CATEGORY_COLORS[1]);

  const [goalMoveModal, setGoalMoveModal] = useState<Goal | null>(null);
  const [gmAmt, setGmAmt] = useState('');
  const [gmDir, setGmDir] = useState<'IN' | 'OUT'>('IN');
  const [gmAccId, setGmAccId] = useState('');

  const openGoalModal = (existing?: Goal) => {
    setGoalModal(existing ?? {});
    setGName(existing?.name ?? '');
    setGEmoji(existing?.emoji ?? '🎯');
    setGTarget(existing ? String(existing.targetAmount) : '');
    setGSaved(existing ? String(existing.savedAmount) : '0');
    setGDue(existing?.dueEpochDay != null ? epochDayToIso(existing.dueEpochDay) : '');
    setGColor(existing?.colorHex ?? CATEGORY_COLORS[1]);
  };

  const submitGoal = () => {
    const target = Number(gTarget);
    const saved = Number(gSaved) || 0;
    if (!gName.trim() || !Number.isFinite(target) || target <= 0) return showToast('Enter goal name and target');
    saveGoal({
      id: goalModal?.id,
      name: gName.trim(),
      emoji: gEmoji,
      colorHex: gColor,
      targetAmount: target,
      savedAmount: Math.max(0, saved),
      dueEpochDay: gDue ? isoToEpochDay(gDue) : null,
      lastAccountId: goalModal?.lastAccountId ?? null
    });
    setGoalModal(null);
  };

  const expenseCategories = categories.filter((c) => c.type === 'EXPENSE' && c.systemKey !== SYSTEM_KEY_DEBT);
  const activeDebts = debts.filter((d) => !d.isSettled);
  const settledDebts = debts.filter((d) => d.isSettled);
  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

  return (
    <div className="page">
      <h1 style={{ margin: '0 0 14px', fontSize: 26, letterSpacing: -0.5 }}>Plan</h1>

      <div className="seg-control" style={{ marginBottom: 16 }}>
        {(['BUDGETS', 'DEBTS', 'ACCOUNTS', 'GOALS'] as PlanSection[]).map((s) => (
          <button key={s} className={`seg-btn ${section === s ? 'active' : ''}`} onClick={() => setSection(s)}>
            {s[0] + s.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {/* ================= BUDGETS ================= */}
      {section === 'BUDGETS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {overallBudgetStatus ? (
            <button className="card" style={{ textAlign: 'left' }} onClick={() => openBudgetModal(overallBudgetStatus.budget)}>
              <div className="between" style={{ marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>
                    Overall Budget · {overallBudgetStatus.cycleRangeLabel}
                  </div>
                  <div className="tnum" style={{ fontSize: 28, fontWeight: 700, marginTop: 2, color: overallBudgetStatus.isOverBudget ? 'var(--danger)' : 'var(--text)' }}>
                    {overallBudgetStatus.isOverBudget
                      ? `${formatCurrency(Math.abs(overallBudgetStatus.remaining), currency)} over`
                      : `${formatCurrency(overallBudgetStatus.remaining, currency)} left`}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-sub)', fontWeight: 600 }}>Safe today</div>
                  <div className="tnum" style={{ fontSize: 17, fontWeight: 700, color: 'var(--income)' }}>
                    {formatCurrency(overallBudgetStatus.dailySafeAllowance, currency)}
                  </div>
                </div>
              </div>

              <div className="progress-track" style={{ height: 10, marginBottom: 8 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, overallBudgetStatus.progressRatio * 100)}%`,
                    background:
                      budgetPace(overallBudgetStatus) === 'OVER'
                        ? 'var(--danger)'
                        : budgetPace(overallBudgetStatus) === 'AHEAD'
                          ? 'var(--yellow)'
                          : 'var(--income)'
                  }}
                />
                {/* Elapsed pace marker */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${Math.min(100, overallBudgetStatus.elapsedPeriodRatio * 100)}%`,
                    width: 2,
                    background: 'var(--text)',
                    opacity: 0.45
                  }}
                />
              </div>

              <div className="between" style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                <span className="tnum">
                  Spent {formatCurrency(overallBudgetStatus.spent, currency)} of {formatCurrency(overallBudgetStatus.limit, currency)}
                </span>
                <span>{overallBudgetStatus.daysRemainingInPeriod}d left</span>
              </div>
              {(overallBudgetStatus.lentOut > 0 || overallBudgetStatus.scheduled > 0 || overallBudgetStatus.addedIncome > 0) && (
                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text-sub)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {overallBudgetStatus.lentOut > 0 && <span>Lent out: {formatCurrency(overallBudgetStatus.lentOut, currency)}</span>}
                  {overallBudgetStatus.scheduled > 0 && <span>Upcoming: {formatCurrency(overallBudgetStatus.scheduled, currency)}</span>}
                  {overallBudgetStatus.addedIncome > 0 && <span>+Income: {formatCurrency(overallBudgetStatus.addedIncome, currency)}</span>}
                </div>
              )}
            </button>
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: 24 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>No Overall Budget</div>
              <div style={{ fontSize: 13, color: 'var(--text-sub)', marginBottom: 12 }}>
                Set a weekly or monthly limit to see your daily safe-to-spend amount.
              </div>
              <button className="pill active" style={{ padding: '8px 16px' }} onClick={() => openBudgetModal()}>
                <Plus size={15} /> Create Budget
              </button>
            </div>
          )}

          {categoryBudgetStatuses.map((st) => (
            <button key={st.budget.id} className="card" style={{ textAlign: 'left' }} onClick={() => openBudgetModal(st.budget)}>
              <div className="between" style={{ marginBottom: 8 }}>
                <div className="row" style={{ gap: 10 }}>
                  <div className="cat-badge" style={{ width: 34, height: 34, fontSize: 16, background: argbToCss(st.category?.colorHex ?? 0xFF279AF4, 0.18) }}>
                    {st.category?.emoji ?? '📌'}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{st.category?.name ?? 'Category'}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{st.cycleRangeLabel}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="tnum" style={{ fontWeight: 700, color: st.isOverBudget ? 'var(--danger)' : 'var(--text)' }}>
                    {st.isOverBudget ? `${formatCurrency(Math.abs(st.remaining), currency)} over` : `${formatCurrency(st.remaining, currency)} left`}
                  </div>
                  <div className="tnum" style={{ fontSize: 11, color: 'var(--text-sub)' }}>
                    {formatCurrency(st.spent, currency)} / {formatCurrency(st.limit, currency)}
                  </div>
                </div>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, st.progressRatio * 100)}%`,
                    background: st.isOverBudget ? 'var(--danger)' : argbToCss(st.category?.colorHex ?? 0xFF279AF4)
                  }}
                />
              </div>
            </button>
          ))}

          <button className="btn-secondary" style={{ width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }} onClick={() => openBudgetModal()}>
            <Plus size={16} /> Add Budget
          </button>
        </div>
      )}

      {/* ================= DEBTS ================= */}
      {section === 'DEBTS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>They Owe Me</div>
              <div className="tnum" style={{ fontSize: 20, fontWeight: 700, color: 'var(--income)', marginTop: 4 }}>
                {formatCurrency(debtSummary.totalOwedToMe, currency)}
              </div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>I Owe</div>
              <div className="tnum" style={{ fontSize: 20, fontWeight: 700, color: 'var(--danger)', marginTop: 4 }}>
                {formatCurrency(debtSummary.totalIOwe, currency)}
              </div>
            </div>
          </div>

          <button className="btn-primary" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }} onClick={() => openDebtModal()}>
            <Plus size={16} /> Add Debt / Loan
          </button>

          {activeDebts.length === 0 && settledDebts.length === 0 && (
            <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)', fontSize: 14 }}>
              No debts tracked yet. Track money you lent or borrowed with partial payments and one-tap settle.
            </div>
          )}

          {activeDebts.map((d) => {
            const rem = debtRemaining(d);
            const pct = d.totalAmount > 0 ? Math.min(100, (d.paidAmount / d.totalAmount) * 100) : 0;
            const overdue = d.dueEpochDay != null && d.dueEpochDay < today;
            return (
              <div key={d.id} className="card">
                <div className="between" style={{ marginBottom: 8 }}>
                  <button className="row" style={{ gap: 10, textAlign: 'left' }} onClick={() => openDebtModal(d)}>
                    <div className="cat-badge" style={{ background: argbToCss(d.colorHex, 0.18) }}>{d.emoji}</div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{d.personName}</div>
                      <div style={{ fontSize: 12, color: overdue ? 'var(--danger)' : 'var(--text-sub)' }}>
                        {d.direction === 'OWED_TO_ME' ? 'Owed to you' : 'You owe'}
                        {d.dueEpochDay != null ? ` · Due ${formatShortDate(d.dueEpochDay)}` : ''}
                      </div>
                    </div>
                  </button>
                  <div style={{ textAlign: 'right' }}>
                    <div className="tnum" style={{ fontWeight: 700, fontSize: 16 }}>{formatCurrency(rem, currency)}</div>
                    <div className="tnum" style={{ fontSize: 11, color: 'var(--text-sub)' }}>of {formatCurrency(d.totalAmount, currency)}</div>
                  </div>
                </div>
                <div className="progress-track" style={{ marginBottom: 10 }}>
                  <div className="progress-fill" style={{ width: `${pct}%`, background: d.direction === 'OWED_TO_ME' ? 'var(--income)' : 'var(--danger)' }} />
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    className="btn-secondary"
                    style={{ flex: 1, padding: '8px 10px', fontSize: 13 }}
                    onClick={() => {
                      setPayDebtModal(d);
                      setPayAmt(String(rem));
                      setPayLogTx(true);
                      setPayAccId(accounts[0]?.id ? String(accounts[0].id) : '');
                    }}
                  >
                    Record Payment
                  </button>
                  <button
                    className="pill active"
                    style={{ padding: '8px 12px' }}
                    onClick={() => {
                      recordDebtPayment(d, rem, true, accounts[0]?.id ?? null);
                      showToast(`Settled ${d.personName}`);
                    }}
                  >
                    <CheckCircle2 size={14} /> Settle
                  </button>
                </div>
              </div>
            );
          })}

          {settledDebts.length > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginTop: 8 }}>Settled ({settledDebts.length})</div>
              {settledDebts.map((d) => (
                <div key={d.id} className="card between" style={{ opacity: 0.72 }}>
                  <div className="row" style={{ gap: 10 }}>
                    <span>{d.emoji}</span>
                    <div>
                      <div style={{ fontWeight: 600, textDecoration: 'line-through' }}>{d.personName}</div>
                      <div className="tnum" style={{ fontSize: 12, color: 'var(--text-sub)' }}>{formatCurrency(d.totalAmount, currency)}</div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button className="pill" onClick={() => reopenDebt(d)} title="Reopen"><RotateCcw size={14} /></button>
                    <button className="pill" style={{ color: 'var(--danger)' }} onClick={() => deleteDebt(d.id)} title="Delete"><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* ================= ACCOUNTS ================= */}
      {section === 'ACCOUNTS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card between">
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>Total Balance</div>
              <div className="tnum" style={{ fontSize: 28, fontWeight: 700, marginTop: 2 }}>{formatCurrency(totalBalance, currency)}</div>
            </div>
            {accounts.length >= 2 && (
              <button
                className="pill active"
                style={{ padding: '9px 14px' }}
                onClick={() => {
                  setTrFrom(String(accounts[0].id));
                  setTrTo(String(accounts[1].id));
                  setTrAmt('');
                  setTransferModal(true);
                }}
              >
                <ArrowLeftRight size={14} /> Transfer
              </button>
            )}
          </div>

          {accounts.map((a) => (
            <button key={a.id} className="card between" style={{ textAlign: 'left' }} onClick={() => openAccModal(a)}>
              <div className="row" style={{ gap: 12 }}>
                <div className="cat-badge" style={{ background: argbToCss(a.colorHex, 0.2) }}>{a.type.emoji}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {a.name} {a.lastDigits && <span style={{ color: 'var(--text-sub)', fontSize: 12 }}>••{a.lastDigits}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{a.type.label}</div>
                </div>
              </div>
              <div className="tnum" style={{ fontWeight: 700, fontSize: 17 }}>{formatCurrency(a.balance, currency)}</div>
            </button>
          ))}

          <button className="btn-secondary" style={{ width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }} onClick={() => openAccModal()}>
            <Plus size={16} /> Add Account
          </button>
        </div>
      )}

      {/* ================= GOALS ================= */}
      {section === 'GOALS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {goals.length === 0 && (
            <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)', fontSize: 14 }}>
              No savings goals yet. Create one to set money aside for trips, gadgets, or an emergency fund.
            </div>
          )}

          {goals.map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, (g.savedAmount / g.targetAmount) * 100) : 0;
            const reached = g.savedAmount >= g.targetAmount - 0.005;
            return (
              <div key={g.id} className="card">
                <div className="between" style={{ marginBottom: 8 }}>
                  <button className="row" style={{ gap: 10, textAlign: 'left' }} onClick={() => openGoalModal(g)}>
                    <div className="cat-badge" style={{ background: argbToCss(g.colorHex, 0.2) }}>{g.emoji}</div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{g.name} {reached && '🎉'}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                        {pct.toFixed(0)}% saved{g.dueEpochDay != null ? ` · Target ${formatShortDate(g.dueEpochDay)}` : ''}
                      </div>
                    </div>
                  </button>
                  <div style={{ textAlign: 'right' }}>
                    <div className="tnum" style={{ fontWeight: 700 }}>{formatCurrency(g.savedAmount, currency)}</div>
                    <div className="tnum" style={{ fontSize: 11, color: 'var(--text-sub)' }}>of {formatCurrency(g.targetAmount, currency)}</div>
                  </div>
                </div>
                <div className="progress-track" style={{ marginBottom: 10 }}>
                  <div className="progress-fill" style={{ width: `${pct}%`, background: argbToCss(g.colorHex) }} />
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    className="btn-secondary"
                    style={{ flex: 1, padding: '8px 10px', fontSize: 13 }}
                    onClick={() => {
                      setGoalMoveModal(g);
                      setGmDir('IN');
                      setGmAmt('');
                      setGmAccId(g.lastAccountId ? String(g.lastAccountId) : accounts[0]?.id ? String(accounts[0].id) : '');
                    }}
                  >
                    + Put In
                  </button>
                  <button
                    className="btn-secondary"
                    style={{ flex: 1, padding: '8px 10px', fontSize: 13 }}
                    onClick={() => {
                      setGoalMoveModal(g);
                      setGmDir('OUT');
                      setGmAmt('');
                      setGmAccId(g.lastAccountId ? String(g.lastAccountId) : accounts[0]?.id ? String(accounts[0].id) : '');
                    }}
                  >
                    − Take Out
                  </button>
                </div>
              </div>
            );
          })}

          <button className="btn-secondary" style={{ width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }} onClick={() => openGoalModal()}>
            <Plus size={16} /> Add Savings Goal
          </button>
        </div>
      )}

      {/* ---- Budget Modal ---- */}
      {budgetModal && (
        <div className="sheet-backdrop" onClick={() => setBudgetModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>{budgetModal.id ? 'Edit Budget' : 'New Budget'}</span>
              <button className="pill" onClick={() => setBudgetModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <select className="input" value={bCatId} onChange={(e) => setBCatId(e.target.value)}>
                <option value="">Overall Budget (All Categories)</option>
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
                ))}
              </select>
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Limit (${currency.symbol})`} value={bLimit} onChange={(e) => setBLimit(e.target.value)} />
              <select className="input" value={bPeriod} onChange={(e) => setBPeriod(e.target.value as BudgetPeriod)}>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
                <option value="CUSTOM">Custom Date Range</option>
              </select>
              {(bPeriod === 'MONTHLY' || bPeriod === 'WEEKLY') && (
                <div className="row" style={{ gap: 8 }}>
                  <select className="input" value={bAnchor} onChange={(e) => setBAnchor(e.target.value as BudgetCycleAnchor)}>
                    <option value="STARTS_ON">Starts on</option>
                    <option value="ENDS_ON">Ends on</option>
                  </select>
                  <input
                    className="input tnum"
                    type="number"
                    min={1}
                    max={bPeriod === 'WEEKLY' ? 7 : 31}
                    value={bCycleDay}
                    onChange={(e) => setBCycleDay(e.target.value)}
                    placeholder={bPeriod === 'WEEKLY' ? '1=Mon..7=Sun' : 'Day (1-31)'}
                  />
                </div>
              )}
              {bPeriod === 'CUSTOM' && (
                <div className="row" style={{ gap: 8 }}>
                  <input className="input" type="date" value={bCustomStart} onChange={(e) => setBCustomStart(e.target.value)} />
                  <input className="input tnum" type="number" min={1} value={bCycleDay} onChange={(e) => setBCycleDay(e.target.value)} placeholder="Days" />
                </div>
              )}
              {accounts.length > 0 && (
                <select className="input" value={bAccountId} onChange={(e) => setBAccountId(e.target.value)}>
                  <option value="">All accounts</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.type.emoji} {a.name}</option>)}
                </select>
              )}
              <button className="btn-primary" onClick={submitBudget}>Save Budget</button>
              {budgetModal.id && (
                <button className="btn-danger" onClick={() => { deleteBudget(budgetModal.id!); setBudgetModal(null); }}>Delete Budget</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---- Debt Modal ---- */}
      {debtModal && (
        <div className="sheet-backdrop" onClick={() => setDebtModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>{debtModal.id ? 'Edit Debt' : 'New Debt / Loan'}</span>
              <button className="pill" onClick={() => setDebtModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="seg-control">
                <button className={`seg-btn ${dDir === 'OWED_TO_ME' ? 'active' : ''}`} onClick={() => setDDir('OWED_TO_ME')}>They Owe Me</button>
                <button className={`seg-btn ${dDir === 'I_OWE' ? 'active' : ''}`} onClick={() => setDDir('I_OWE')}>I Owe</button>
              </div>
              <input className="input" placeholder="Person's name" value={dName} onChange={(e) => setDName(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Total amount (${currency.symbol})`} value={dTotal} onChange={(e) => setDTotal(e.target.value)} />
              {debtModal.id && (
                <input className="input tnum" type="number" inputMode="decimal" placeholder={`Paid so far (${currency.symbol})`} value={dPaid} onChange={(e) => setDPaid(e.target.value)} />
              )}
              <input className="input" placeholder="Note (optional)" value={dNote} onChange={(e) => setDNote(e.target.value)} />
              <div className="between">
                <span style={{ fontSize: 13, color: 'var(--text-sub)', fontWeight: 600 }}>Due date (optional)</span>
                <input className="input" type="date" style={{ width: 170 }} value={dDue} onChange={(e) => setDDue(e.target.value)} />
              </div>
              <div className="hscroll">
                {DEBT_EMOJIS.map((em) => (
                  <button key={em} className={`pill ${dEmoji === em ? 'active' : ''}`} style={{ flexShrink: 0 }} onClick={() => setDEmoji(em)}>{em}</button>
                ))}
              </div>
              <label className="between" style={{ padding: '4px 0', fontSize: 14 }}>
                <span>Also log in transactions</span>
                <input type="checkbox" checked={dLogTx} onChange={(e) => setDLogTx(e.target.checked)} />
              </label>
              {dLogTx && accounts.length > 0 && (
                <select className="input" value={dAccId} onChange={(e) => setDAccId(e.target.value)}>
                  <option value="">No account</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.type.emoji} {a.name}</option>)}
                </select>
              )}
              <button className="btn-primary" onClick={submitDebt}>Save</button>
              {debtModal.id && (
                <button className="btn-danger" onClick={() => { deleteDebt(debtModal.id!); setDebtModal(null); }}>Delete</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---- Record Debt Payment Modal ---- */}
      {payDebtModal && (
        <div className="sheet-backdrop" onClick={() => setPayDebtModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>Payment · {payDebtModal.personName}</span>
              <button className="pill" onClick={() => setPayDebtModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input tnum" type="number" inputMode="decimal" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="Payment amount" />
              <label className="between" style={{ fontSize: 14 }}>
                <span>Log payment in transactions</span>
                <input type="checkbox" checked={payLogTx} onChange={(e) => setPayLogTx(e.target.checked)} />
              </label>
              {payLogTx && accounts.length > 0 && (
                <select className="input" value={payAccId} onChange={(e) => setPayAccId(e.target.value)}>
                  <option value="">No account</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.type.emoji} {a.name}</option>)}
                </select>
              )}
              <button
                className="btn-primary"
                onClick={() => {
                  const val = Number(payAmt);
                  if (!Number.isFinite(val) || val <= 0) return showToast('Enter a valid amount');
                  recordDebtPayment(payDebtModal, val, payLogTx, payAccId ? Number(payAccId) : null);
                  setPayDebtModal(null);
                  showToast('Payment recorded');
                }}
              >
                Record Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Account Modal ---- */}
      {accModal && (
        <div className="sheet-backdrop" onClick={() => setAccModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>{accModal.id ? 'Edit Account' : 'New Account'}</span>
              <button className="pill" onClick={() => setAccModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input" placeholder="Account name (e.g. Cash, GCash, BPI)" value={aName} onChange={(e) => setAName(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Current balance (${currency.symbol})`} value={aBal} onChange={(e) => setABal(e.target.value)} />
              <select className="input" value={aSource} onChange={(e) => setASource(e.target.value as any)}>
                {MONEY_SOURCES.map((m) => <option key={m.key} value={m.key}>{m.emoji} {m.label}</option>)}
              </select>
              <input className="input tnum" placeholder="Last 4 digits (optional)" maxLength={4} value={aDigits} onChange={(e) => setADigits(e.target.value)} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {CATEGORY_COLORS.slice(0, 12).map((c) => (
                  <button key={c} onClick={() => setAColor(c)} style={{ width: 26, height: 26, borderRadius: 99, background: argbToCss(c), outline: aColor === c ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} />
                ))}
              </div>
              <button className="btn-primary" onClick={submitAccount}>Save Account</button>
              {accModal.id && <button className="btn-danger" onClick={() => { deleteAccount(accModal.id!); setAccModal(null); }}>Delete Account</button>}
            </div>
          </div>
        </div>
      )}

      {/* ---- Transfer Modal ---- */}
      {transferModal && (
        <div className="sheet-backdrop" onClick={() => setTransferModal(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>Transfer Money</span>
              <button className="pill" onClick={() => setTransferModal(false)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select className="input" value={trFrom} onChange={(e) => setTrFrom(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>From: {a.type.emoji} {a.name} ({formatCurrency(a.balance, currency)})</option>)}
              </select>
              <select className="input" value={trTo} onChange={(e) => setTrTo(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>To: {a.type.emoji} {a.name} ({formatCurrency(a.balance, currency)})</option>)}
              </select>
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Amount (${currency.symbol})`} value={trAmt} onChange={(e) => setTrAmt(e.target.value)} />
              <button className="btn-primary" onClick={submitTransfer}>Move Money</button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Goal Modal ---- */}
      {goalModal && (
        <div className="sheet-backdrop" onClick={() => setGoalModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>{goalModal.id ? 'Edit Goal' : 'New Savings Goal'}</span>
              <button className="pill" onClick={() => setGoalModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input" placeholder="Goal name (e.g. Japan Trip)" value={gName} onChange={(e) => setGName(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Target amount (${currency.symbol})`} value={gTarget} onChange={(e) => setGTarget(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Saved so far (${currency.symbol})`} value={gSaved} onChange={(e) => setGSaved(e.target.value)} />
              <div className="between">
                <span style={{ fontSize: 13, color: 'var(--text-sub)', fontWeight: 600 }}>Target date (optional)</span>
                <input className="input" type="date" style={{ width: 170 }} value={gDue} onChange={(e) => setGDue(e.target.value)} />
              </div>
              <div className="hscroll">
                {['🎯', '✈️', '💻', '🏠', '🚗', '🎓', '💍', '🛡️', ...QUICK_EMOJIS.slice(0, 12)].map((em) => (
                  <button key={em} className={`pill ${gEmoji === em ? 'active' : ''}`} style={{ flexShrink: 0 }} onClick={() => setGEmoji(em)}>{em}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {CATEGORY_COLORS.slice(0, 12).map((c) => (
                  <button key={c} onClick={() => setGColor(c)} style={{ width: 26, height: 26, borderRadius: 99, background: argbToCss(c), outline: gColor === c ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} />
                ))}
              </div>
              <button className="btn-primary" onClick={submitGoal}>Save Goal</button>
              {goalModal.id && (
                <button className="btn-danger" onClick={() => { deleteGoal(goalModal.id!, goalModal.lastAccountId ?? null); setGoalModal(null); }}>
                  Delete Goal
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---- Move Goal Money Modal ---- */}
      {goalMoveModal && (
        <div className="sheet-backdrop" onClick={() => setGoalMoveModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>
                {gmDir === 'IN' ? 'Put Into' : 'Take Out of'} {goalMoveModal.name}
              </span>
              <button className="pill" onClick={() => setGoalMoveModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Amount (${currency.symbol})`} value={gmAmt} onChange={(e) => setGmAmt(e.target.value)} />
              {accounts.length > 0 && (
                <select className="input" value={gmAccId} onChange={(e) => setGmAccId(e.target.value)}>
                  <option value="">Don't touch any account</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.type.emoji} {a.name}</option>)}
                </select>
              )}
              <button
                className="btn-primary"
                onClick={() => {
                  const val = Number(gmAmt);
                  if (!Number.isFinite(val) || val <= 0) return showToast('Enter a valid amount');
                  moveGoalMoney(goalMoveModal.id, gmDir === 'IN' ? val : -val, gmAccId ? Number(gmAccId) : null);
                  setGoalMoveModal(null);
                  showToast(gmDir === 'IN' ? 'Added to goal' : 'Withdrawn from goal');
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
