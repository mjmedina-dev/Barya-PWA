import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { THEMES } from '../labels';
import { LogScreen } from '../screens/LogScreen';
import { BaryaContext } from '../store';
import { DEFAULT_SETTINGS, defaultCategories, ThemeMode, Transaction } from '../types';
import { DropdownRow, FormCard, GlassPopoverRow } from './DimePrimitives';
import { TabBar } from './TabBar';

/** How wide the phone in the preview thinks it is; a phone's 19.5:9. */
const PHONE = { width: 375, height: 375 * 19.5 / 9 };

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
const ThemePreview: React.FC<{ mode: ThemeMode; height: number }> = ({ mode, height }) => {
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

  const width = (height * 9) / 19.5;
  const scale = (width - 10) / PHONE.width;
  const radius = width * 0.16;
  // The volume and power buttons, just past the frame's edges.
  const side = (left: boolean, top: number, length: number) => (
    <div style={{ position: 'absolute', [left ? 'left' : 'right']: -2, top: height * top, width: 4, height: height * length, borderRadius: 2, background: '#55575e' }} />
  );

  return (
    <div style={{ position: 'relative', width, height, flexShrink: 0 }}>
      {side(true, 0.19, 0.07)}
      {side(true, 0.275, 0.07)}
      {side(false, 0.23, 0.11)}
      <div
        role="img"
        aria-label={`Preview of the ${THEMES.find(([k]) => k === mode)![1]} theme`}
        style={{
          position: 'relative', boxSizing: 'border-box', width, height, padding: 5, borderRadius: radius, background: '#17181b',
          border: '1px solid rgba(140, 140, 150, 0.45)', boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)'
        }}
      >
        <div style={{ width: '100%', height: '100%', overflow: 'hidden', borderRadius: radius - 5, position: 'relative' }}>
          <div
            inert
            data-theme={theme}
            style={{
              // The transform also keeps the tab bar, which is fixed to the screen's bottom, inside the phone.
              width: PHONE.width, height: (height - 10) / scale, transform: `scale(${scale})`, transformOrigin: '0 0', overflow: 'hidden',
              position: 'relative', background: 'var(--primary-bg)', color: 'var(--primary-text)', textAlign: 'left'
            }}
          >
            <div style={{ height: 46, padding: '10px 30px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 17, fontWeight: 600 }}>
              <span>9:41</span>
              <span style={{ width: 26, height: 13, borderRadius: 4, background: 'currentColor' }} />
            </div>
            <BaryaContext.Provider value={sample}>
              <LogScreen onAdd={noop} onEdit={noop} />
              <TabBar tab="LOG" onSelect={noop} onAdd={noop} incomeTracking={false} />
            </BaryaContext.Provider>
          </div>
        </div>
      </div>
    </div>
  );
};

/** The theme menu, and the real Log screen in that theme on a small phone that takes all the room there is. */
export const ThemePicker: React.FC<{ selected: ThemeMode; onSelect: (mode: ThemeMode) => void; fill?: boolean }> = ({ selected, onSelect, fill }) => {
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(385);
  useLayoutEffect(() => {
    if (!fill) return;
    const el = box.current!;
    const measure = () => {
      // Inside its 20px of padding above and below; a screen too short for it scrolls instead.
      const room = (window.innerHeight < 480 ? 480 : el.clientHeight) - 40;
      setHeight(Math.max(200, Math.min(room * 0.94, el.clientWidth * 1.7)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill]);
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: fill ? 0 : 24, flex: fill ? 1 : undefined, minHeight: fill ? 0 : undefined }}>
      <div style={{ width: '100%' }}>
        <FormCard>
          <DropdownRow label="Theme" value={THEMES.find(([k]) => k === selected)![1]}>
            {(close) => THEMES.map(([mode, label]) => (
              <GlassPopoverRow key={mode} title={label} selected={mode === selected} onClick={() => { onSelect(mode); close(); }} />
            ))}
          </DropdownRow>
        </FormCard>
      </div>
      {fill ? (
        <div ref={box} style={{ flex: 1, minHeight: window.innerHeight < 480 ? 480 : 0, width: '100%', padding: '16px 0 22px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ThemePreview mode={selected} height={height} />
        </div>
      ) : (
        <ThemePreview mode={selected} height={385} />
      )}
    </div>
  );
};
