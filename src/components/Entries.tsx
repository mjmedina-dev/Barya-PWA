import React from 'react';
import { useBarya } from '../store';
import { Account, Category, CATEGORY_COLORS, Transaction, Transfer } from '../types';
import { formatCurrency, formatShortDate } from '../analytics';
import { REPEAT_SHORT } from '../labels';
import { CategoryIcon, DeleteDialog, TransactionRow } from './DimePrimitives';

export const OTHER_CATEGORY: Category = { id: -1, name: 'Other', emoji: '📌', colorHex: CATEGORY_COLORS[0], type: 'EXPENSE', isDefault: false };

export const nameOf = (accounts: Account[], id: number) => accounts.find((a) => a.id === id)?.name ?? 'Deleted account';

/** One entry, as the Log shows it. */
export const EntryRow: React.FC<{ tx: Transaction; future?: boolean; onClick: () => void; onSwipeDelete?: (confirmed: boolean) => void }> = ({ tx, future = false, onClick, onSwipeDelete }) => {
  const { categoriesById, currency, settings } = useBarya();
  const category = categoriesById.get(tx.categoryId) ?? OTHER_CATEGORY;
  const recurring = tx.repeatCycle !== 'NONE' || tx.templateId != null;
  const income = tx.type === 'INCOME';
  const subtitle = future
    ? `${category.name} · ${formatShortDate(tx.dateEpochDay)}`
    : recurring && !tx.note.trim()
      ? tx.templateId != null ? 'Recurring' : REPEAT_SHORT[tx.repeatCycle]
      : category.name;
  return (
    <TransactionRow
      title={tx.note.trim() || category.name}
      subtitle={subtitle}
      amount={settings.showPlusMinusSign ? formatCurrency(income ? tx.amount : -tx.amount, currency, income) : formatCurrency(tx.amount, currency)}
      amountColor={income ? 'var(--income-green)' : 'var(--primary-text)'}
      icon={<CategoryIcon category={category} future={future} repeating={recurring} />}
      future={future}
      onClick={onClick}
      onSwipeDelete={onSwipeDelete}
    />
  );
};

export const UndoTransferDialog: React.FC<{ transfer: Transfer; onDismiss: () => void }> = ({ transfer, onDismiss }) => {
  const { accounts, currency, deleteTransfer } = useBarya();
  return (
    <DeleteDialog
      title="Undo Transfer?"
      message={`${formatCurrency(transfer.amount, currency)} goes back from ${nameOf(accounts, transfer.toAccountId)} to ${nameOf(accounts, transfer.fromAccountId)}, and the transfer is removed.${transfer.debtId != null ? ' The debt recorded with it and its payments are also removed.' : ''}`}
      confirmLabel="Undo"
      onDismiss={onDismiss}
      onDelete={() => {
        deleteTransfer(transfer.id);
        onDismiss();
      }}
    />
  );
};
