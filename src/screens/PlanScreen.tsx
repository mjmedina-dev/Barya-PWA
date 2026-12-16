import React, { useState } from 'react';
import { useBarya } from '../store';
import { Account, Budget, Debt, Goal } from '../types';
import { formatCurrency } from '../analytics';
import { AccountEditor, AccountsCard, AccountsSheet, EMPTY_ACCOUNT, TransferDialog } from '../components/Accounts';
import { BudgetEditor, BudgetTile, OverallBudgetCard } from '../components/Budgets';
import { DebtEditor, DebtFilter, DebtsContent, newDebt } from '../components/Debts';
import { EMPTY_GOAL, GoalsContent } from '../components/Goals';
import { DimeEmptyState, DimeGlassCircleButton, GlassSegmentedPicker } from '../components/DimePrimitives';

type Section = 'BUDGETS' | 'DEBTS' | 'GOALS';
const SECTIONS: [Section, string][] = [['BUDGETS', 'Budgets'], ['DEBTS', 'Debts'], ['GOALS', 'Goals']];
const NEW_LABEL: Record<Section, string> = { BUDGETS: 'New budget', DEBTS: 'New debt', GOALS: 'New goal' };

export const PlanScreen: React.FC = () => {
  const {
    overallBudgetStatus: overall, categoryBudgetStatuses: perCategory, categories, accounts, currency, today,
    saveAccount, deleteAccount, moveMoney, deleteTransfer, showToast
  } = useBarya();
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
      source: 'CASH'
    });
  };
  const add = () => {
    if (section === 'BUDGETS') openNewBudget();
    else if (section === 'GOALS') setGoal(EMPTY_GOAL);
    else setDebt(newDebt(debtFilter === 'I_OWE' ? 'I_OWE' : 'OWED_TO_ME', today));
  };

  return (
    <div>
      <div className="dime-top-bar">
        <div className="row" style={{ justifyContent: 'space-between', gap: 12, padding: '16px 16px 12px' }}>
          <GlassSegmentedPicker value={section} options={SECTIONS} segmentPadding={14} onSelect={(s) => { setSection(s); window.scrollTo(0, 0); }} />
          <DimeGlassCircleButton icon="ic_plus" label={NEW_LABEL[section]} onClick={add} />
        </div>
      </div>

      <div key={section} className="dime-page">
        {section === 'GOALS' && <GoalsContent editing={goal} onEdit={setGoal} />}
        {section === 'DEBTS' && <DebtsContent filter={debtFilter} onFilter={setDebtFilter} onEdit={setDebt} />}
        {section === 'BUDGETS' && (
          <div className="plan-list">
            <div style={{ paddingBottom: 12 }}>
              <AccountsCard onOpen={() => setShowAccounts(true)} onNewAccount={() => setAccount(EMPTY_ACCOUNT)} onMoveMoney={() => setMoving(true)} />
            </div>
            {!overall && perCategory.length === 0 && (
              <DimeEmptyState icon="ic_dime_budget" title="No budgets yet" actionLabel="Create Budget" onAction={openNewBudget} />
            )}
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
          onMove={(from, to, amount) => {
            const transfer = moveMoney(from, to, amount);
            setMoving(false);
            setShowAccounts(false);
            if (transfer) {
              const name = accounts.find((a) => a.id === to)?.name;
              showToast(`Moved ${formatCurrency(amount, currency)} to ${name}`, () => deleteTransfer(transfer.id));
            }
          }}
        />
      )}
      {account && (
        <AccountEditor
          initial={account}
          others={accounts}
          onDismiss={() => setAccount(null)}
          onSave={(a) => { saveAccount(a); setAccount(null); }}
          onDelete={account.id ? () => { deleteAccount(account.id); setAccount(null); } : undefined}
        />
      )}
      {budget && <BudgetEditor initial={budget} onDismiss={() => setBudget(null)} />}
      {debt && <DebtEditor initial={debt} onDismiss={() => setDebt(null)} />}
    </div>
  );
};
