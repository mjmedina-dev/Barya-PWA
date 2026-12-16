import React, { useState } from 'react';
import { DimeIcon } from '../icons';
import { useBarya } from '../store';
import { Account, AccountType, accountTypeKey, MONEY_SOURCES, Transfer } from '../types';
import { amountInputText, formatCurrency, formatDayHeading, groupThousands, parseAmountInput, splitCurrency } from '../analytics';
import { nameOf, UndoTransferDialog } from './Entries';
import {
  AmountField,
  DeleteDialog,
  DimeAlertDialog,
  DimeDualAmountText,
  DimeGlassCircleButton,
  DimeSheet,
  DropdownRow,
  EmojiPicker,
  FormCard,
  FormDivider,
  FormNote,
  GlassPopoverRow,
  SheetHeader,
  TextRow
} from './DimePrimitives';

const RECENT_TRANSFERS = 5;
const CARD_ACCOUNTS = 2;
const TYPE_EMOJIS = ['👛', '💼', '💰', '🪙', '💎', '📈', '🏠', '🚗', '✈️', '🎓', '🎁', '🧾'];
const tint = (pct: number) => `color-mix(in srgb, var(--primary-text) ${pct}%, transparent)`;

export const EMPTY_ACCOUNT: Account = { id: 0, name: '', type: { label: 'Cash', emoji: '💵', source: 'CASH' }, balance: 0, colorHex: 0xFF279AF4, lastDigits: '' };

const Tile: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ width: 44, height: 44, borderRadius: 14, background: tint(8), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>{children}</span>
);

/** The accounts' total at the top of Plan. */
export const AccountsCard: React.FC<{ onOpen: () => void; onNewAccount: () => void; onMoveMoney: () => void }> = ({ onOpen, onNewAccount, onMoveMoney }) => {
  const { accounts, currency } = useBarya();
  if (!accounts.length) {
    return (
      <button type="button" className="dime-insights-card pressable-card row" style={{ padding: '12px 16px', gap: 12, textAlign: 'left' }} onClick={onNewAccount}>
        <Tile>👛</Tile>
        <span style={{ flex: 1 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>Add an account</span>
          <span style={{ fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>Cash, cards and e-wallets</span>
        </span>
        <DimeIcon name="ic_sf_plus" size={16} color="var(--subtitle-text)" />
      </button>
    );
  }
  const total = splitCurrency(accounts.reduce((s, a) => s + a.balance, 0), currency);
  const chip: React.CSSProperties = { background: tint(6), borderRadius: 14 };
  return (
    <div className="dime-insights-card pressable-card" style={{ position: 'relative', padding: '12px 12px 12px 16px' }}>
      <button type="button" aria-label="Open accounts" onClick={onOpen} style={{ position: 'absolute', inset: 0, borderRadius: 22 }} />
      <div className="row" style={{ position: 'relative', pointerEvents: 'none' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 4, fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>
            Accounts <DimeIcon name="ic_sf_chevron_right" size={10} style={{ width: 6 }} />
          </div>
          <DimeDualAmountText {...total} fontSize={28} fontWeight={600} style={{ lineHeight: 1.25 }} />
        </div>
        {accounts.length > 1 ? (
          <DimeGlassCircleButton icon="ic_sf_arrow_left_arrow_right" label="Move Money" iconSize={18} style={{ pointerEvents: 'auto' }} onClick={onMoveMoney} />
        ) : (
          <span className="ellipsis" style={{ maxWidth: 160, padding: '0 4px 0 12px', fontSize: 15, color: 'var(--subtitle-text)' }}>{accounts[0].type.emoji} {accounts[0].name}</span>
        )}
      </div>
      {accounts.length > 1 && (
        <div style={{ position: 'relative', pointerEvents: 'none', display: 'flex', gap: 8, padding: '12px 4px 0 0' }}>
          {accounts.slice(0, CARD_ACCOUNTS).map((a) => (
            <div key={a.id} className="row" style={{ ...chip, flex: 1, minWidth: 0, gap: 8, padding: '8px 10px' }}>
              <span style={{ fontSize: 17 }}>{a.type.emoji}</span>
              <span style={{ minWidth: 0 }}>
                <span className="ellipsis" style={{ display: 'block', fontSize: 13, color: 'var(--subtitle-text)' }}>{a.name}</span>
                <span className="ellipsis" style={{ display: 'block', fontSize: 15, fontWeight: 600, color: a.balance < 0 ? 'var(--alert-red)' : undefined }}>{formatCurrency(a.balance, currency)}</span>
              </span>
            </div>
          ))}
          {accounts.length > CARD_ACCOUNTS && (
            <div className="row" style={{ ...chip, padding: '0 12px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>+{accounts.length - CARD_ACCOUNTS}</div>
          )}
        </div>
      )}
    </div>
  );
};

export const AccountRow: React.FC<{ account: Account; onClick: () => void }> = ({ account, onClick }) => {
  const { currency } = useBarya();
  return (
    <button type="button" className="row" onClick={onClick} style={{ width: '100%', gap: 12, padding: '6px 16px', minHeight: 64, textAlign: 'left', color: 'var(--primary-text)' }}>
      <Tile>{account.type.emoji}</Tile>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="ellipsis" style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>{account.name}</span>
        <span className="ellipsis" style={{ display: 'block', marginTop: 2, fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>
          {account.type.label}{account.lastDigits && ` •••• ${account.lastDigits}`}
        </span>
      </span>
      <span style={{ fontSize: 17, fontWeight: 600, whiteSpace: 'nowrap', color: account.balance < 0 ? 'var(--alert-red)' : undefined }}>{formatCurrency(account.balance, currency)}</span>
    </button>
  );
};

export const AddAccountRow: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button type="button" className="row" onClick={onClick} style={{ width: '100%', gap: 12, padding: '6px 16px', minHeight: 64, textAlign: 'left', color: 'var(--primary-text)' }}>
    <Tile><span style={{ fontSize: 28, fontWeight: 500 }}>+</span></Tile>
    <span style={{ fontSize: 17, fontWeight: 500 }}>Add Account</span>
  </button>
);

const Line: React.FC<{ start: number }> = ({ start }) => <div style={{ height: 0.5, marginLeft: start, background: 'var(--form-divider)' }} />;

export const AccountsSheet: React.FC<{ onDismiss: () => void; onEdit: (a: Account) => void; onMoveMoney: () => void }> = ({ onDismiss, onEdit, onMoveMoney }) => {
  const { accounts, transfers, goals, debtSummary, currency, today } = useBarya();
  const [undoing, setUndoing] = useState<Transfer | null>(null);
  const [all, setAll] = useState(false);
  const money = (v: number) => formatCurrency(v, currency);
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const inGoals = goals.reduce((s, g) => s + g.savedAmount, 0);
  const debts = debtSummary.netPosition;
  const parts: string[] = [];
  if (inGoals > 0.005) parts.push(`${money(inGoals)} in goals`);
  if (Math.abs(debts) > 0.005) parts.push(`${debts > 0 ? '+\u2060' : ''}${money(debts)} net debts`);
  const card: React.CSSProperties = { borderRadius: 22, background: tint(5), flexShrink: 0 };
  const shown = all ? transfers : transfers.slice(0, RECENT_TRANSFERS);

  return (
    <DimeSheet onDismiss={onDismiss}>
      <div style={{ padding: '20px 20px 16px' }}>
        <SheetHeader title="Accounts" onClose={onDismiss} trailing={<DimeGlassCircleButton icon="ic_sf_plus" label="New Account" iconSize={18} onClick={() => onEdit(EMPTY_ACCOUNT)} />} />
        <div style={{ marginTop: 16, maxHeight: '65dvh', overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ padding: '0 4px' }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Total Balance</div>
            <DimeDualAmountText {...splitCurrency(total, currency)} fontSize={34} fontWeight={600} style={{ lineHeight: 1.25 }} />
            {parts.length > 0 && (
              <div style={{ fontSize: 14, color: 'var(--subtitle-text)' }}>Net Worth: {money(total + inGoals + debts)} ({parts.join(' · ')})</div>
            )}
          </div>
          {accounts.length > 0 && (
            <div style={{ ...card, padding: '6px 0' }}>
              {accounts.map((a, i) => (
                <React.Fragment key={a.id}>
                  {i > 0 && <Line start={72} />}
                  <AccountRow account={a} onClick={() => onEdit(a)} />
                </React.Fragment>
              ))}
            </div>
          )}
          {accounts.length > 1 && <button type="button" className="dime-btn glass" style={{ flexShrink: 0 }} onClick={onMoveMoney}>Move Money</button>}
          {transfers.length > 0 && (
            <div style={{ ...card, padding: '16px 0 8px' }}>
              <div style={{ padding: '0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}>Transfers</div>
              {shown.map((t, i) => (
                <React.Fragment key={t.id}>
                  {i > 0 && <Line start={16} />}
                  <button type="button" className="row" aria-label="Undo transfer" onClick={() => setUndoing(t)} style={{ width: '100%', gap: 12, minHeight: 60, padding: '6px 16px', textAlign: 'left' }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="ellipsis" style={{ display: 'block', fontSize: 17, fontWeight: 500 }}>{nameOf(accounts, t.fromAccountId)} → {nameOf(accounts, t.toAccountId)}</span>
                      <span style={{ fontSize: 15, fontWeight: 400, color: 'var(--subtitle-text)' }}>{formatDayHeading(t.dateEpochDay, today)}</span>
                    </span>
                    <span style={{ fontSize: 17, fontWeight: 600 }}>{money(t.amount)}</span>
                  </button>
                </React.Fragment>
              ))}
              {transfers.length > RECENT_TRANSFERS && (
                <div style={{ padding: '6px 16px' }}>
                  <button type="button" className="dime-btn glass" onClick={() => setAll((v) => !v)}>{all ? 'Show less' : `Show all ${transfers.length}`}</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {undoing && <UndoTransferDialog transfer={undoing} onDismiss={() => setUndoing(null)} />}
    </DimeSheet>
  );
};

const NewTypeDialog: React.FC<{ onDismiss: () => void; onCreate: (t: AccountType) => void }> = ({ onDismiss, onCreate }) => {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(TYPE_EMOJIS[0]);
  return (
    <DimeAlertDialog title="New Type" onDismiss={onDismiss} dismissLabel="Cancel" confirmLabel="Save" confirmDisabled={!name.trim()} onConfirm={() => onCreate({ label: name.trim(), emoji, source: null })}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <input className="dime-textfield" placeholder="Name" aria-label="Name" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
        <EmojiPicker selected={emoji} emojis={TYPE_EMOJIS} onSelect={setEmoji} />
      </div>
    </DimeAlertDialog>
  );
};

export const AccountEditor: React.FC<{
  initial: Account;
  /** The other accounts, whose own types can be picked again. */
  others: Account[];
  onDismiss: () => void;
  onSave: (a: Account) => void;
  onDelete?: () => void;
}> = ({ initial, others, onDismiss, onSave, onDelete }) => {
  const { currency } = useBarya();
  const [name, setName] = useState(initial.name);
  const [type, setType] = useState(initial.type);
  const [balance, setBalance] = useState(initial.id ? amountInputText(initial.balance) : '');
  const [digits, setDigits] = useState(initial.lastDigits);
  const [dialog, setDialog] = useState<'type' | 'delete' | null>(null);
  const value = parseAmountInput(balance);
  const showsDigits = type.source === 'DEBIT_CARD' || type.source === 'CREDIT_CARD' || type.source === 'BANK';

  const types = new Map<string, AccountType>();
  for (const t of [...MONEY_SOURCES.map((m) => ({ label: m.label, emoji: m.emoji, source: m.key })), ...others.map((a) => a.type).filter((t) => !t.source), type]) {
    types.set(accountTypeKey(t), t);
  }
  const held = `${initial.balance < 0 ? '-' : ''}${currency.symbol}${groupThousands(amountInputText(Math.abs(initial.balance)))}`;

  return (
    <>
      <DimeAlertDialog
        title={initial.id ? 'Edit Account' : 'New Account'}
        onDismiss={onDismiss}
        dismissLabel="Cancel"
        confirmLabel="Save"
        confirmDisabled={!name.trim() || (balance !== '' && value == null)}
        onConfirm={() => onSave({ ...initial, name: name.trim(), type, balance: value ?? 0, lastDigits: showsDigits ? digits : '' })}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <AmountField label="Balance" symbol={currency.symbol} value={balance} onChange={setBalance} allowNegative />
          <FormCard>
            <TextRow label="Name" value={name} onChange={setName} placeholder="Account name" maxLength={30} />
            <FormDivider />
            <DropdownRow label="Type" value={`${type.emoji} ${type.label}`} above>
              {(close) => (
                <>
                  {[...types].map(([key, t]) => (
                    <GlassPopoverRow key={key} title={t.label} icon={t.emoji} selected={key === accountTypeKey(type)} onClick={() => { close(); setType(t); }} />
                  ))}
                  <GlassPopoverRow title="New Type" icon={<DimeIcon name="ic_sf_plus" size={19} color="var(--subtitle-text)" />} onClick={() => { close(); setDialog('type'); }} />
                </>
              )}
            </DropdownRow>
            {showsDigits && (
              <>
                <FormDivider />
                <TextRow label="Last 4 Digits" value={digits} onChange={(v) => /^\d{0,4}$/.test(v) && setDigits(v)} placeholder="Optional" digits />
              </>
            )}
          </FormCard>
          {onDelete && <button type="button" className="dime-btn glass" style={{ color: 'var(--alert-red)' }} onClick={() => setDialog('delete')}>Delete Account</button>}
        </div>
      </DimeAlertDialog>
      {dialog === 'type' && <NewTypeDialog onDismiss={() => setDialog(null)} onCreate={(t) => { setType(t); setDialog(null); }} />}
      {dialog === 'delete' && onDelete && (
        <DeleteDialog
          title="Delete Account?"
          message={
            Math.abs(initial.balance) > 0.005
              ? `${initial.name} still has a balance of ${held}. Consider moving the money out first. Deleting removes it from Accounts while keeping your past transactions and transfers.`
              : 'This only removes it from Accounts. Your transactions and transfers stay.'
          }
          onDismiss={() => setDialog(null)}
          onDelete={onDelete}
        />
      )}
    </>
  );
};

export const TransferDialog: React.FC<{ onDismiss: () => void; onMove: (from: number, to: number, amount: number) => void }> = ({ onDismiss, onMove }) => {
  const { accounts, currency } = useBarya();
  const [fromId, setFromId] = useState(accounts[0]?.id);
  const [toId, setToId] = useState(accounts[1]?.id);
  const [amount, setAmount] = useState('');
  const from = accounts.find((a) => a.id === fromId);
  const to = accounts.find((a) => a.id === toId);
  const value = parseAmountInput(amount) ?? 0;
  if (!from) return null;

  const picker = (label: string, selected: Account | undefined, onPick: (id: number) => void) => (
    <DropdownRow label={label} value={selected ? `${selected.type.emoji} ${selected.name}` : 'Choose'} above>
      {(close) => accounts.map((a) => (
        <GlassPopoverRow key={a.id} title={a.name} detail={formatCurrency(a.balance, currency)} icon={a.type.emoji} selected={a.id === selected?.id} onClick={() => { close(); onPick(a.id); }} />
      ))}
    </DropdownRow>
  );
  const other = (id: number) => accounts.find((a) => a.id !== id)?.id;

  return (
    <DimeAlertDialog
      title="Move Money"
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel={value > 0 ? `Move ${formatCurrency(value, currency)}` : 'Move'}
      confirmDisabled={!to || to.id === from.id || value <= 0}
      onConfirm={() => to && onMove(from.id, to.id, value)}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <AmountField label="Amount" symbol={currency.symbol} value={amount} onChange={setAmount} />
        <FormCard>
          {picker('From', from, (id) => { setFromId(id); if (toId === id) setToId(other(id)!); })}
          <FormDivider />
          {picker('To', to, (id) => { setToId(id); if (fromId === id) setFromId(other(id) ?? fromId); })}
        </FormCard>
        {from.type.source !== 'CREDIT_CARD' && value > from.balance + 0.005 && <FormNote error>This will bring {from.name} below {currency.symbol}0.</FormNote>}
      </div>
    </DimeAlertDialog>
  );
};
