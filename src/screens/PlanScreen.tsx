import React, { useEffect, useState } from 'react';
import { useBarya } from '../store';
import { Account, Budget, Debt, Goal } from '../types';
import { formatCurrency } from '../analytics';
import { AccountEditor, AccountsCard, AccountsSheet, EMPTY_ACCOUNT, TransferDialog } from '../components/Accounts';
import { BudgetEditor, BudgetTile, OverallBudgetCard } from '../components/Budgets';
import { DebtEditor, DebtFilter, DebtsContent, newDebt } from '../components/Debts';
import { EMPTY_GOAL, GoalsContent } from '../components/Goals';
import { EmptyPage } from '../components/Cards';
import { GlassSegmentedPicker } from '../components/DimePrimitives';
import { DimeIcon } from '../icons';

type Section = 'BUDGETS' | 'DEBTS' | 'GOALS';
const SECTIONS: [Section, string][] = [['BUDGETS', 'Budgets'], ['DEBTS', 'Debts'], ['GOALS', 'Goals']];
const NEW_LABEL: Record<Section, string> = { BUDGETS: 'New Budget', DEBTS: 'New Debt', GOALS: 'New Goal' };

/** Where a notification sends Plan: a section, or straight to a new budget. */
export type PlanTarget = 'budgets' | 'debts' | 'new-budget';

export const PlanScreen: React.FC<{ target?: PlanTarget | null; onTargetHandled?: () => void }> = ({ target, onTargetHandled }) => {
  const {
    overallBudgetStatus: overall, categoryBudgetStatuses: perCategory, categories, accounts, currency, today,
    saveAccount, deleteAccount, moveMoney, deleteTransfer, borrowFromAccount, showToast, budgets, debts
  } = useBarya();
  const [narrow, setNarrow] = useState(() => window.innerWidth < 380);
  useEffect(() => {
    const resize = () => setNarrow(window.innerWidth < 380);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  /** What the user still owes a managed account. */
  const owedTo = (id: number) =>
    debts.filter((d) => d.managedAccountId === id && d.direction === 'I_OWE').reduce((s, d) => s + Math.max(0, d.totalAmount - d.paidAmount), 0);
  const [section, setSection] = useState<Section>('BUDGETS');
  const [debtFilter, setDebtFilter] = useState<DebtFilter>('OWED_TO_ME');
  const [budget, setBudget] = useState<Budget | null>(null);
  const [debt, setDebt] = useState<Debt | null>(null);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [showAccounts, setShowAccounts] = useState(false);
  const [moving, setMoving] = useState(false);

  const openNewBudget = () => {
    const free = overall ? categories.find((c) => c.type === 'EXPENSE' && !perCategory.some((s) => s.budget.categoryId === c.id)) : null;
    if (overall && !free) return showToast('Every category already has a budget. Edit one instead.');
    setBudget({
      id: 0,
      categoryId: free?.id ?? null,
      limitAmount: 0,
      period: overall?.budget.period ?? 'MONTHLY',
      cycleAnchor: overall?.budget.cycleAnchor ?? 'STARTS_ON',
      cycleDay: overall?.budget.cycleDay,
      customStartEpochDay: overall?.budget.customStartEpochDay ?? null,
      source: 'CASH'
    });
  };
  useEffect(() => {
    if (!target) return;
    setSection(target === 'debts' ? 'DEBTS' : 'BUDGETS');
    if (target === 'new-budget') openNewBudget();
    onTargetHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  const add = () => {
    if (section === 'BUDGETS') openNewBudget();
    else if (section === 'GOALS') setGoal(EMPTY_GOAL);
    else setDebt(newDebt(debtFilter === 'I_OWE' ? 'I_OWE' : 'OWED_TO_ME', today));
  };

  const accountsCard = <AccountsCard onOpen={() => setShowAccounts(true)} onNewAccount={() => setAccount(EMPTY_ACCOUNT)} onMoveMoney={() => setMoving(true)} />;

  return (
    <div>
      <div className="dime-top-bar">
        {/* The choices in their capsule on the left, "+ New" on the right. On a narrow phone the choices share the width
            left over, so each still reads in full. */}
        <div className="row" style={{ gap: 8, minHeight: 44, padding: '12px 16px' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>
            <GlassSegmentedPicker
              value={section}
              options={SECTIONS}
              segmentPadding={narrow ? 6 : 16}
              fill={narrow}
              style={narrow ? { width: '100%' } : undefined}
              onSelect={(s) => { setSection(s); window.scrollTo(0, 0); }}
            />
          </div>
          <button type="button" className="dime-glass-capsule pressable" aria-label={NEW_LABEL[section]} onClick={add} style={{ height: 44, padding: '0 16px 0 14px', gap: 6, flexShrink: 0, boxShadow: 'inset 0 0 0 0.5px var(--glass-border)' }}>
            <DimeIcon name="ic_sf_plus" size={15} />
            <span style={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>New</span>
          </button>
        </div>
      </div>

      <div key={section} className="dime-page">
        {section === 'GOALS' && <GoalsContent editing={goal} onEdit={setGoal} />}
        {section === 'DEBTS' && <DebtsContent filter={debtFilter} onFilter={setDebtFilter} onEdit={setDebt} />}
        {section === 'BUDGETS' && !overall && perCategory.length === 0 && (
          <EmptyPage
            icon="ic_dime_budget"
            title="No budgets yet"
            actionLabel="Create Budget"
            onAction={openNewBudget}
            above={<div style={{ padding: '10px 16px 0' }}>{accountsCard}</div>}
          />
        )}
        {section === 'BUDGETS' && (overall || perCategory.length > 0) && (
          <div className="plan-list">
            <div style={{ paddingBottom: 12 }}>{accountsCard}</div>
            {overall && <OverallBudgetCard status={overall} onClick={() => setBudget(overall.budget)} />}
            {perCategory.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                {perCategory.map((s) => <BudgetTile key={s.budget.id} status={s} onClick={() => setBudget(s.budget)} />)}
              </div>
            )}
          </div>
        )}
      </div>

      {showAccounts && <AccountsSheet onDismiss={() => setShowAccounts(false)} onEdit={setAccount} onMoveMoney={() => setMoving(true)} />}
      {moving && (
        <TransferDialog
          onDismiss={() => setMoving(false)}
          onMove={(from, to, amount, asDebt, date) => {
            setMoving(false);
            // Back to the page, where the confirmation and its Undo show.
            setShowAccounts(false);
            if (asDebt) {
              borrowFromAccount(from, amount, to.id, '');
              return;
            }
            const transfer = moveMoney(from.id, to.id, amount, date);
            if (transfer) showToast(`Moved ${formatCurrency(amount, currency)} to ${to.name}`, () => deleteTransfer(transfer.id));
          }}
        />
      )}
      {account && (
        <AccountEditor
          initial={account}
          others={accounts}
          onDismiss={() => setAccount(null)}
          budgetsOnIt={account.id ? budgets.filter((b) => b.sourceAccountId === account.id).length : 0}
          owedToIt={owedTo(account.id)}
          onSave={(a) => { saveAccount(a); setAccount(null); }}
          onDelete={account.id ? () => { deleteAccount(account.id); setAccount(null); } : undefined}
        />
      )}
      {budget && <BudgetEditor initial={budget} onDismiss={() => setBudget(null)} />}
      {debt && <DebtEditor initial={debt} onDismiss={() => setDebt(null)} />}
    </div>
  );
};
