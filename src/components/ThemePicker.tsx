import React, { useContext, useEffect, useMemo, useState } from 'react';
import { THEMES } from '../labels';
import { LogScreen } from '../screens/LogScreen';
import { BaryaContext } from '../store';
import { DEFAULT_SETTINGS, defaultCategories, ThemeMode, Transaction } from '../types';
import { DropdownRow, FormCard, GlassPopoverRow } from './DimePrimitives';
import { TabBar } from './TabBar';

const PHONE = { width: 375, height: 740 };
const SCALE = 0.52;

/** [days ago, category, note, amount] */
const SAMPLE: [number, string, string, number][] = [
  [0, 'Coffee', 'Iced latte', 165],
  [0, 'Food', 'Lunch with friends', 320],
  [0, 'Transport', 'Ride home', 48],
  [1, 'Paycheck', 'Salary', 18500],
  [1, 'Groceries', 'Weekly groceries', 1240.5],
  [1, 'Subscriptions', 'Music', 149]
];

const noop = () => undefined;

function useSystemDark() {
  const [mq] = useState(() => window.matchMedia('(prefers-color-scheme: dark)'));
  const [dark, setDark] = useState(mq.matches);
  useEffect(() => {
    const update = () => setDark(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [mq]);
  return dark;
}

/** The real Log screen with made-up entries, shrunk onto a small phone. Nothing in it can be tapped. */
const ThemePreview: React.FC<{ mode: ThemeMode }> = ({ mode }) => {
  const app = useContext(BaryaContext)!;
  const systemDark = useSystemDark();
  const theme = mode === 'SYSTEM' ? (systemDark ? 'dark' : 'light') : mode.toLowerCase();

  const sample = useMemo(() => {
    const categories = defaultCategories().map((c, i) => ({ ...c, id: i + 1 }));
    const transactions: Transaction[] = SAMPLE.map(([ago, name, note, amount], i) => {
      const category = categories.find((c) => c.name === name)!;
      return {
        id: i + 1, amount, note, categoryId: category.id, type: category.type, dateEpochDay: app.today - ago,
        createdAtMillis: Date.now() - i * 3_600_000, repeatCycle: 'NONE'
      };
    });
    return {
      ...app,
      categories,
      categoriesById: new Map(categories.map((c) => [c.id, c])),
      transactions,
      transactionsById: new Map(transactions.map((t) => [t.id, t])),
      transfers: [],
      accounts: [],
      settings: { ...DEFAULT_SETTINGS, logSummaryMode: 'TOTAL_SPENT' as const },
      selectedPeriod: 'TODAY' as const
    };
  }, [app]);

  return (
    <div
      role="img"
      aria-label={`Preview of the ${THEMES.find(([k]) => k === mode)![1]} theme`}
      style={{
        boxSizing: 'content-box', width: PHONE.width * SCALE, height: PHONE.height * SCALE, flexShrink: 0, overflow: 'hidden',
        borderRadius: 34, border: '5px solid #17181b', boxShadow: '0 0 0 1px rgba(140, 140, 150, 0.45), 0 14px 34px rgba(0, 0, 0, 0.28)'
      }}
    >
      <div
        inert
        data-theme={theme}
        style={{
          // The transform also keeps the tab bar, which is fixed to the screen's bottom, inside the phone.
          width: PHONE.width, height: PHONE.height, transform: `scale(${SCALE})`, transformOrigin: '0 0', overflow: 'hidden',
          position: 'relative', background: 'var(--primary-bg)', color: 'var(--primary-text)', textAlign: 'left'
        }}
      >
        <div style={{ height: 46, padding: '10px 30px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 17, fontWeight: 600 }}>
          <span>9:41</span>
          <span style={{ width: 96, height: 28, borderRadius: 999, background: '#000' }} />
          <span style={{ width: 26, height: 13, borderRadius: 4, background: 'currentColor' }} />
        </div>
        <BaryaContext.Provider value={sample}>
          <LogScreen onAdd={noop} onEdit={noop} />
          <TabBar tab="LOG" onSelect={noop} onAdd={noop} />
        </BaryaContext.Provider>
      </div>
    </div>
  );
};

export const ThemePicker: React.FC<{ selected: ThemeMode; onSelect: (mode: ThemeMode) => void }> = ({ selected, onSelect }) => (
  <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
    <div style={{ width: '100%' }}>
      <FormCard>
        <DropdownRow label="Theme" value={THEMES.find(([k]) => k === selected)![1]}>
          {(close) => THEMES.map(([mode, label]) => (
            <GlassPopoverRow key={mode} title={label} selected={mode === selected} onClick={() => { onSelect(mode); close(); }} />
          ))}
        </DropdownRow>
      </FormCard>
    </div>
    <ThemePreview mode={selected} />
  </div>
);
