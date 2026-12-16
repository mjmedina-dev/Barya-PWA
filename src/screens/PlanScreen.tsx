import React, { useState } from 'react';
import { ArrowLeftRight, CheckCircle2, ChevronRight, Plus, RotateCcw, Trash2, X } from 'lucide-react';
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
  debtRemaining,
  epochDayToIso,
  formatCurrency,
  formatShortDate,
  isoToEpochDay,
  splitCurrency
} from '../analytics';
import { useBarya } from '../store';

type PlanSection = 'BUDGETS' | 'DEBTS' | 'GOALS';
type DebtFilter = 'OWED_TO_ME' | 'I_OWE' | 'SETTLED';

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
  const [debtFilter, setDebtFilter] = useState<DebtFilter>('OWED_TO_ME');
  const [showAccountsSheet, setShowAccountsSheet] = useState(false);

  // Budget Modal
  const [budgetModal, setBudgetModal] = useState<Partial<Budget> | null>(null);
  const [bCatId, setBCatId] = useState('');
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

  // Debt Modal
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
    setDDir(existing?.direction ?? (debtFilter === 'I_OWE' ? 'I_OWE' : 'OWED_TO_ME'));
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
        colorHex: debtModal?.colorHex ?? (dDir === 'OWED_TO_ME' ? CATEGORY_COLORS[21] : CATEGORY_COLORS[1]),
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

  // Account & Transfer Modals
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
    setShowAccountsSheet(false);
    setTrAmt('');
    if (created) showToast(`Moved ${formatCurrency(amt, currency)}`, () => deleteTransfer(created.id));
  };

  // Goal Modals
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
  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  const filteredDebts = debts.filter((d) => {
    const rem = debtRemaining(d);
    if (debtFilter === 'OWED_TO_ME') return d.direction === 'OWED_TO_ME' && !d.isSettled && rem > 0.005;
    if (debtFilter === 'I_OWE') return d.direction === 'I_OWE' && !d.isSettled && rem > 0.005;
    return d.isSettled || rem <= 0.005;
  });

  const handleHeaderPlus = () => {
    if (section === 'BUDGETS') openBudgetModal();
    else if (section === 'DEBTS') openDebtModal();
    else openGoalModal();
  };

  return (
    <div style={{ minHeight: '100dvh', paddingBottom: 112 }}>
      {/* Exact Barya Plan Header: GlassSegmentedPicker (Budgets | Debts | Goals) + Glass Circle "+" */}
      <div className="between" style={{ padding: '16px 16px 12px', gap: 12 }}>
        <div className="glass-seg">
          {(['BUDGETS', 'DEBTS', 'GOALS'] as PlanSection[]).map((s) => (
            <button key={s} className={`glass-seg-item ${section === s ? 'active' : ''}`} onClick={() => setSection(s)}>
              {s[0] + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <button className="glass-circle" onClick={handleHeaderPlus} aria-label="Add">
          <Plus size={20} strokeWidth={2.4} />
        </button>
      </div>

      {/* ================= BUDGETS (with AccountsCard + Overall + 2-col Category Tiles) ================= */}
      {section === 'BUDGETS' && (
        <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* AccountsCard */}
          <div className="dime-card" style={{ marginBottom: 8 }}>
            <div className="between" style={{ marginBottom: accounts.length ? 10 : 0 }}>
              <button style={{ textAlign: 'left', flex: 1 }} onClick={() => setShowAccountsSheet(true)}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-sub)' }}>Accounts</div>
                <div className="dual-amount" style={{ fontSize: 26, fontWeight: 600, marginTop: 2 }}>
                  <span className="dual-prefix">{splitCurrency(totalBalance, currency).prefix}</span>
                  <span>{splitCurrency(totalBalance, currency).digits}</span>
                </div>
              </button>
              <div className="row" style={{ gap: 6 }}>
                {accounts.length >= 2 && (
                  <button
                    className="glass-circle"
                    style={{ width: 38, height: 38 }}
                    onClick={() => {
                      setTrFrom(String(accounts[0].id));
                      setTrTo(String(accounts[1].id));
                      setTrAmt('');
                      setTransferModal(true);
                    }}
                    aria-label="Move money"
                  >
                    <ArrowLeftRight size={16} />
                  </button>
                )}
                <button className="glass-circle" style={{ width: 38, height: 38 }} onClick={() => openAccModal()} aria-label="Add account">
                  <Plus size={17} />
                </button>
              </div>
            </div>

            {accounts.length > 0 && (
              <div className="hscroll">
                {accounts.map((a) => (
                  <button
                    key={a.id}
                    className="pill"
                    style={{ flexShrink: 0, background: argbToCss(a.colorHex, 0.14) }}
                    onClick={() => openAccModal(a)}
                  >
                    <span>{a.type.emoji}</span>
                    <span>{a.name}</span>
                    <span className="tnum" style={{ opacity: 0.75 }}>{formatCurrency(a.balance, currency)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Overall Budget Card */}
          {overallBudgetStatus ? (
            <button className="dime-card" style={{ textAlign: 'left' }} onClick={() => openBudgetModal(overallBudgetStatus.budget)}>
              <div className="between" style={{ marginBottom: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-sub)' }}>Overall</span>
                <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-sub)' }}>{overallBudgetStatus.cycleRangeLabel}</span>
              </div>

              <div className="between" style={{ alignItems: 'baseline', marginBottom: 10 }}>
                <div className="row" style={{ alignItems: 'baseline', gap: 5 }}>
                  <div
                    className="dual-amount"
                    style={{
                      fontSize: 34,
                      fontWeight: 600,
                      color: overallBudgetStatus.isOverBudget ? 'var(--budget-red)' : 'var(--text)'
                    }}
                  >
                    <span className="dual-prefix">{splitCurrency(Math.abs(overallBudgetStatus.remaining), currency).prefix}</span>
                    <span>{splitCurrency(Math.abs(overallBudgetStatus.remaining), currency).digits}</span>
                  </div>
                  <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--text-sub)' }}>
                    {overallBudgetStatus.isOverBudget ? 'over' : 'left'}
                  </span>
                </div>
                <span className="tnum" style={{ fontSize: 13, fontWeight: 600, color: 'var(--income)' }}>
                  {formatCurrency(overallBudgetStatus.dailySafeAllowance, currency)}/day
                </span>
              </div>

              <div className="budget-meter" style={{ marginBottom: 8 }}>
                <div
                  className="budget-meter-fill"
                  style={{
                    width: `${Math.min(100, overallBudgetStatus.progressRatio * 100)}%`,
                    background: overallBudgetStatus.isOverBudget ? 'var(--budget-red)' : 'var(--dark-bg)'
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${Math.min(100, overallBudgetStatus.elapsedPeriodRatio * 100)}%`,
                    width: 2,
                    background: 'var(--text-sub)',
                    opacity: 0.6
                  }}
                />
              </div>

              <div className="between tnum" style={{ fontSize: 13, color: 'var(--text-sub)' }}>
                <span>{formatCurrency(overallBudgetStatus.spent, currency)} spent</span>
                <span>{formatCurrency(overallBudgetStatus.limit, currency)} budget</span>
              </div>
            </button>
          ) : (
            categoryBudgetStatuses.length === 0 && (
              <div className="dime-card" style={{ textAlign: 'center', padding: '28px 16px' }}>
                <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 4 }}>No budgets yet</div>
                <div style={{ fontSize: 14, color: 'var(--text-sub)', marginBottom: 14 }}>
                  Set an overall or category budget to track your daily safe-to-spend.
                </div>
                <button className="pill active" onClick={() => openBudgetModal()}>Create Budget</button>
              </div>
            )
          )}

          {/* Exact Barya 2-Column Category Budget Tiles */}
          {categoryBudgetStatuses.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {categoryBudgetStatuses.map((st) => {
                const catColor = argbToCss(st.category?.colorHex ?? 0xFF279AF4);
                return (
                  <button
                    key={st.budget.id}
                    className="dime-card"
                    style={{ textAlign: 'left', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
                    onClick={() => openBudgetModal(st.budget)}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      <div className="cat-icon" style={{ width: 32, height: 32, fontSize: 16, borderRadius: 10, background: argbToCss(st.category?.colorHex ?? 0xFF279AF4, 0.2) }}>
                        {st.category?.emoji ?? '📌'}
                      </div>
                      <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {st.category?.name ?? 'Category'}
                      </span>
                    </div>
                    <div>
                      <div className="tnum" style={{ fontSize: 19, fontWeight: 600, color: st.isOverBudget ? 'var(--budget-red)' : 'var(--text)' }}>
                        {formatCurrency(Math.abs(st.remaining), currency)}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                        {st.isOverBudget ? 'over' : 'left'} of {formatCurrency(st.limit, currency)}
                      </div>
                    </div>
                    <div className="budget-meter" style={{ height: 7 }}>
                      <div
                        className="budget-meter-fill"
                        style={{ width: `${Math.min(100, st.progressRatio * 100)}%`, background: st.isOverBudget ? 'var(--budget-red)' : catColor }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= DEBTS ================= */}
      {section === 'DEBTS' && (
        <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="dime-card">
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-sub)' }}>They Owe Me</div>
              <div className="tnum" style={{ fontSize: 22, fontWeight: 600, color: 'var(--income)', marginTop: 4 }}>
                {formatCurrency(debtSummary.totalOwedToMe, currency)}
              </div>
            </div>
            <div className="dime-card">
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-sub)' }}>I Owe</div>
              <div className="tnum" style={{ fontSize: 22, fontWeight: 600, color: 'var(--danger)', marginTop: 4 }}>
                {formatCurrency(debtSummary.totalIOwe, currency)}
              </div>
            </div>
          </div>

          <div className="hscroll">
            {([
              { id: 'OWED_TO_ME', label: 'They Owe Me' },
              { id: 'I_OWE', label: 'I Owe' },
              { id: 'SETTLED', label: 'Settled' }
            ] as { id: DebtFilter; label: string }[]).map((f) => (
              <button key={f.id} className={`pill ${debtFilter === f.id ? 'active' : ''}`} style={{ flexShrink: 0 }} onClick={() => setDebtFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>

          {filteredDebts.length === 0 ? (
            <div className="dime-card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-sub)', fontSize: 15 }}>
              No entries here. Tap + to add a debt or loan.
            </div>
          ) : (
            filteredDebts.map((d) => {
              const rem = debtRemaining(d);
              const pct = d.totalAmount > 0 ? Math.min(100, (d.paidAmount / d.totalAmount) * 100) : 0;
              const overdue = !d.isSettled && d.dueEpochDay != null && d.dueEpochDay < today;
              return (
                <div key={d.id} className="dime-card">
                  <div className="between" style={{ marginBottom: 10 }}>
                    <button className="row" style={{ gap: 10, textAlign: 'left' }} onClick={() => openDebtModal(d)}>
                      <div className="cat-icon" style={{ background: argbToCss(d.colorHex, 0.2) }}>{d.emoji}</div>
                      <div>
                        <div style={{ fontSize: 17, fontWeight: 600 }}>{d.personName}</div>
                        <div style={{ fontSize: 13, color: overdue ? 'var(--danger)' : 'var(--text-sub)' }}>
                          {d.note || (d.direction === 'OWED_TO_ME' ? 'Owed to you' : 'You owe')}
                          {d.dueEpochDay != null ? ` · Due ${formatShortDate(d.dueEpochDay)}` : ''}
                        </div>
                      </div>
                    </button>
                    <div style={{ textAlign: 'right' }}>
                      <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>{formatCurrency(d.isSettled ? d.totalAmount : rem, currency)}</div>
                      {!d.isSettled && <div className="tnum" style={{ fontSize: 12, color: 'var(--text-sub)' }}>of {formatCurrency(d.totalAmount, currency)}</div>}
                    </div>
                  </div>
                  {!d.isSettled ? (
                    <>
                      <div className="budget-meter" style={{ height: 7, marginBottom: 10 }}>
                        <div className="budget-meter-fill" style={{ width: `${pct}%`, background: d.direction === 'OWED_TO_ME' ? 'var(--income)' : 'var(--danger)' }} />
                      </div>
                      <div className="row" style={{ gap: 8 }}>
                        <button
                          className="btn-secondary"
                          style={{ flex: 1, padding: '8px 10px', fontSize: 14 }}
                          onClick={() => { setPayDebtModal(d); setPayAmt(String(rem)); setPayLogTx(true); setPayAccId(accounts[0]?.id ? String(accounts[0].id) : ''); }}
                        >
                          Pay Partial
                        </button>
                        <button
                          className="pill active"
                          style={{ padding: '8px 14px' }}
                          onClick={() => { recordDebtPayment(d, rem, true, accounts[0]?.id ?? null); showToast(`Settled ${d.personName}`); }}
                        >
                          <CheckCircle2 size={14} /> Settle
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                      <button className="pill" onClick={() => reopenDebt(d)}><RotateCcw size={14} /> Reopen</button>
                      <button className="pill" style={{ color: 'var(--danger)' }} onClick={() => deleteDebt(d.id)}><Trash2 size={14} /></button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ================= GOALS ================= */}
      {section === 'GOALS' && (
        <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {goals.length === 0 ? (
            <div className="dime-card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-sub)', fontSize: 15 }}>
              No savings goals yet. Tap + to create one.
            </div>
          ) : (
            goals.map((g) => {
              const pct = g.targetAmount > 0 ? Math.min(100, (g.savedAmount / g.targetAmount) * 100) : 0;
              return (
                <div key={g.id} className="dime-card">
                  <div className="between" style={{ marginBottom: 10 }}>
                    <button className="row" style={{ gap: 10, textAlign: 'left' }} onClick={() => openGoalModal(g)}>
                      <div className="cat-icon" style={{ background: argbToCss(g.colorHex, 0.2) }}>{g.emoji}</div>
                      <div>
                        <div style={{ fontSize: 17, fontWeight: 600 }}>{g.name}</div>
                        <div style={{ fontSize: 13, color: 'var(--text-sub)' }}>
                          {pct.toFixed(0)}% saved{g.dueEpochDay != null ? ` · ${formatShortDate(g.dueEpochDay)}` : ''}
                        </div>
                      </div>
                    </button>
                    <div style={{ textAlign: 'right' }}>
                      <div className="tnum" style={{ fontSize: 17, fontWeight: 600 }}>{formatCurrency(g.savedAmount, currency)}</div>
                      <div className="tnum" style={{ fontSize: 12, color: 'var(--text-sub)' }}>of {formatCurrency(g.targetAmount, currency)}</div>
                    </div>
                  </div>
                  <div className="budget-meter" style={{ height: 8, marginBottom: 10 }}>
                    <div className="budget-meter-fill" style={{ width: `${pct}%`, background: argbToCss(g.colorHex) }} />
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      className="btn-secondary"
                      style={{ flex: 1, padding: '8px 10px', fontSize: 14 }}
                      onClick={() => { setGoalMoveModal(g); setGmDir('IN'); setGmAmt(''); setGmAccId(g.lastAccountId ? String(g.lastAccountId) : accounts[0]?.id ? String(accounts[0].id) : ''); }}
                    >
                      + Put In
                    </button>
                    <button
                      className="btn-secondary"
                      style={{ flex: 1, padding: '8px 10px', fontSize: 14 }}
                      onClick={() => { setGoalMoveModal(g); setGmDir('OUT'); setGmAmt(''); setGmAccId(g.lastAccountId ? String(g.lastAccountId) : accounts[0]?.id ? String(accounts[0].id) : ''); }}
                    >
                      − Take Out
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ---- Accounts Sheet ---- */}
      {showAccountsSheet && (
        <div className="sheet-backdrop" onClick={() => setShowAccountsSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontSize: 20, fontWeight: 700 }}>Accounts</span>
              <button className="glass-circle" style={{ width: 36, height: 36 }} onClick={() => setShowAccountsSheet(false)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
              {accounts.map((a) => (
                <button key={a.id} className="dime-card between" style={{ textAlign: 'left' }} onClick={() => openAccModal(a)}>
                  <div className="row" style={{ gap: 10 }}>
                    <div className="cat-icon" style={{ background: argbToCss(a.colorHex, 0.2) }}>{a.type.emoji}</div>
                    <div>
                      <div style={{ fontWeight: 600 }}>{a.name} {a.lastDigits && `••${a.lastDigits}`}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-sub)' }}>{a.type.label}</div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="tnum" style={{ fontWeight: 600 }}>{formatCurrency(a.balance, currency)}</span>
                    <ChevronRight size={15} color="var(--text-sub)" />
                  </div>
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: 10 }}>
              <button className="btn-primary" style={{ flex: 1 }} onClick={() => openAccModal()}>+ Add Account</button>
              {accounts.length >= 2 && (
                <button
                  className="btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => { setTrFrom(String(accounts[0].id)); setTrTo(String(accounts[1].id)); setTrAmt(''); setTransferModal(true); }}
                >
                  Transfer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---- Budget Modal ---- */}
      {budgetModal && (
        <div className="sheet-backdrop" onClick={() => setBudgetModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 19 }}>{budgetModal.id ? 'Edit Budget' : 'New Budget'}</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setBudgetModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <select className="input" value={bCatId} onChange={(e) => setBCatId(e.target.value)}>
                <option value="">Overall Budget</option>
                {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
              </select>
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Limit (${currency.symbol})`} value={bLimit} onChange={(e) => setBLimit(e.target.value)} />
              <select className="input" value={bPeriod} onChange={(e) => setBPeriod(e.target.value as BudgetPeriod)}>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
                <option value="CUSTOM">Date Range</option>
              </select>
              {(bPeriod === 'MONTHLY' || bPeriod === 'WEEKLY') && (
                <div className="row" style={{ gap: 8 }}>
                  <select className="input" value={bAnchor} onChange={(e) => setBAnchor(e.target.value as BudgetCycleAnchor)}>
                    <option value="STARTS_ON">Starts on</option>
                    <option value="ENDS_ON">Ends on</option>
                  </select>
                  <input className="input tnum" type="number" min={1} max={bPeriod === 'WEEKLY' ? 7 : 31} value={bCycleDay} onChange={(e) => setBCycleDay(e.target.value)} />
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
              {budgetModal.id && <button className="btn-danger" onClick={() => { deleteBudget(budgetModal.id!); setBudgetModal(null); }}>Delete Budget</button>}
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
              <span style={{ fontWeight: 700, fontSize: 19 }}>{debtModal.id ? 'Edit Debt' : 'New Debt'}</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setDebtModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="glass-seg" style={{ width: '100%' }}>
                <button className={`glass-seg-item ${dDir === 'OWED_TO_ME' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setDDir('OWED_TO_ME')}>They Owe Me</button>
                <button className={`glass-seg-item ${dDir === 'I_OWE' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setDDir('I_OWE')}>I Owe</button>
              </div>
              <input className="input" placeholder="Person's name" value={dName} onChange={(e) => setDName(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Total amount (${currency.symbol})`} value={dTotal} onChange={(e) => setDTotal(e.target.value)} />
              {debtModal.id && <input className="input tnum" type="number" inputMode="decimal" placeholder="Paid so far" value={dPaid} onChange={(e) => setDPaid(e.target.value)} />}
              <input className="input" placeholder="Note (optional)" value={dNote} onChange={(e) => setDNote(e.target.value)} />
              <div className="between">
                <span style={{ fontSize: 14, color: 'var(--text-sub)', fontWeight: 600 }}>Due date</span>
                <input className="input" type="date" style={{ width: 170 }} value={dDue} onChange={(e) => setDDue(e.target.value)} />
              </div>
              <div className="hscroll">
                {DEBT_EMOJIS.map((em) => (
                  <button key={em} className={`pill ${dEmoji === em ? 'active' : ''}`} style={{ flexShrink: 0 }} onClick={() => setDEmoji(em)}>{em}</button>
                ))}
              </div>
              <label className="between" style={{ fontSize: 15 }}>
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
              {debtModal.id && <button className="btn-danger" onClick={() => { deleteDebt(debtModal.id!); setDebtModal(null); }}>Delete</button>}
            </div>
          </div>
        </div>
      )}

      {/* ---- Pay Debt Modal ---- */}
      {payDebtModal && (
        <div className="sheet-backdrop" onClick={() => setPayDebtModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 19 }}>Payment · {payDebtModal.personName}</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setPayDebtModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input tnum" type="number" inputMode="decimal" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} />
              <label className="between" style={{ fontSize: 15 }}>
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
              <span style={{ fontWeight: 700, fontSize: 19 }}>{accModal.id ? 'Edit Account' : 'New Account'}</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setAccModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input" placeholder="Account name" value={aName} onChange={(e) => setAName(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Balance (${currency.symbol})`} value={aBal} onChange={(e) => setABal(e.target.value)} />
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
              <span style={{ fontWeight: 700, fontSize: 19 }}>Move Money</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setTransferModal(false)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select className="input" value={trFrom} onChange={(e) => setTrFrom(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>From: {a.type.emoji} {a.name} ({formatCurrency(a.balance, currency)})</option>)}
              </select>
              <select className="input" value={trTo} onChange={(e) => setTrTo(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>To: {a.type.emoji} {a.name} ({formatCurrency(a.balance, currency)})</option>)}
              </select>
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Amount (${currency.symbol})`} value={trAmt} onChange={(e) => setTrAmt(e.target.value)} />
              <button className="btn-primary" onClick={submitTransfer}>Transfer</button>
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
              <span style={{ fontWeight: 700, fontSize: 19 }}>{goalModal.id ? 'Edit Goal' : 'New Goal'}</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setGoalModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input" placeholder="Goal name" value={gName} onChange={(e) => setGName(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Target (${currency.symbol})`} value={gTarget} onChange={(e) => setGTarget(e.target.value)} />
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Saved (${currency.symbol})`} value={gSaved} onChange={(e) => setGSaved(e.target.value)} />
              <div className="between">
                <span style={{ fontSize: 14, color: 'var(--text-sub)', fontWeight: 600 }}>Target date</span>
                <input className="input" type="date" style={{ width: 170 }} value={gDue} onChange={(e) => setGDue(e.target.value)} />
              </div>
              <div className="hscroll">
                {['🎯', '✈️', '💻', '🏠', '🚗', '🎓', '💍', '🛡️', ...QUICK_EMOJIS.slice(0, 10)].map((em) => (
                  <button key={em} className={`pill ${gEmoji === em ? 'active' : ''}`} style={{ flexShrink: 0 }} onClick={() => setGEmoji(em)}>{em}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {CATEGORY_COLORS.slice(0, 12).map((c) => (
                  <button key={c} onClick={() => setGColor(c)} style={{ width: 26, height: 26, borderRadius: 99, background: argbToCss(c), outline: gColor === c ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} />
                ))}
              </div>
              <button className="btn-primary" onClick={submitGoal}>Save Goal</button>
              {goalModal.id && <button className="btn-danger" onClick={() => { deleteGoal(goalModal.id!, goalModal.lastAccountId ?? null); setGoalModal(null); }}>Delete Goal</button>}
            </div>
          </div>
        </div>
      )}

      {/* ---- Goal Move Modal ---- */}
      {goalMoveModal && (
        <div className="sheet-backdrop" onClick={() => setGoalMoveModal(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="between" style={{ marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 19 }}>{gmDir === 'IN' ? 'Put Into' : 'Take Out of'} {goalMoveModal.name}</span>
              <button className="glass-circle" style={{ width: 34, height: 34 }} onClick={() => setGoalMoveModal(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="input tnum" type="number" inputMode="decimal" placeholder={`Amount (${currency.symbol})`} value={gmAmt} onChange={(e) => setGmAmt(e.target.value)} />
              {accounts.length > 0 && (
                <select className="input" value={gmAccId} onChange={(e) => setGmAccId(e.target.value)}>
                  <option value="">No account</option>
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
