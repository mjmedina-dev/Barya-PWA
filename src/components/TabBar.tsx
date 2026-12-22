import React, { useRef, useState } from 'react';
import { DimeIcon, IconName } from '../icons';
import { TransactionType } from '../types';
import { GlassPopoverMenu, GlassPopoverRow } from './DimePrimitives';

export type Tab = 'LOG' | 'INSIGHTS' | 'PLAN' | 'SETTINGS';

/** How long a press is held before it counts as a long press, as on Android. */
const LONG_PRESS_MS = 400;

const TabButton: React.FC<{ icon: IconName; label: string; selected: boolean; onClick: () => void }> = ({ icon, label, selected, onClick }) => (
  <button type="button" aria-current={selected ? 'page' : undefined} aria-label={label} className={`dime-tab-icon-btn ${selected ? 'selected' : ''}`} onClick={onClick}>
    <DimeIcon name={icon} size={28} />
  </button>
);

const PopoverIcon: React.FC<{ name: IconName }> = ({ name }) => <DimeIcon name={name} size={19} color="var(--subtitle-text)" />;

export const TabBar: React.FC<{
  tab: Tab;
  onSelect: (tab: Tab) => void;
  onAdd: (type: TransactionType) => void;
  /** With income tracking on, a long press on + asks whether it's an expense or income. */
  incomeTracking: boolean;
  onLongPress?: () => void;
}> = ({ tab, onSelect, onAdd, incomeTracking, onLongPress }) => {
  const [choosing, setChoosing] = useState(false);
  const timer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const cancel = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <nav className="dime-tabbar" aria-label="Main">
      <div className="dime-tabbar-inner">
        <TabButton icon="tab_log" label="Log tab" selected={tab === 'LOG'} onClick={() => onSelect('LOG')} />
        <TabButton icon="tab_insights" label="Insights tab" selected={tab === 'INSIGHTS'} onClick={() => onSelect('INSIGHTS')} />
        <button
          type="button"
          className="dime-tab-add-hit"
          aria-label="Add New Transaction"
          onPointerDown={() => {
            longPressed.current = false;
            if (!incomeTracking) return;
            cancel();
            timer.current = window.setTimeout(() => {
              longPressed.current = true;
              onLongPress?.();
              setChoosing(true);
            }, LONG_PRESS_MS);
          }}
          onPointerUp={cancel}
          onPointerLeave={cancel}
          onPointerCancel={cancel}
          onContextMenu={(e) => {
            // A long press or right click: the choice, not the browser's own menu.
            e.preventDefault();
            if (incomeTracking && !choosing) { cancel(); longPressed.current = true; setChoosing(true); }
          }}
          onClick={() => {
            if (longPressed.current) { longPressed.current = false; return; }
            onAdd('EXPENSE');
          }}
        >
          <span className="dime-tab-add-pill"><DimeIcon name="ic_plus_bold" size={20} /></span>
          {choosing && (
            <GlassPopoverMenu onDismiss={() => setChoosing(false)} above>
              <GlassPopoverRow title="Expense" icon={<PopoverIcon name="ic_sf_arrow_up_right" />} onClick={() => { setChoosing(false); onAdd('EXPENSE'); }} />
              <GlassPopoverRow title="Income" icon={<PopoverIcon name="ic_sf_arrow_down_left" />} onClick={() => { setChoosing(false); onAdd('INCOME'); }} />
            </GlassPopoverMenu>
          )}
        </button>
        <TabButton icon="tab_budget" label="Plan tab" selected={tab === 'PLAN'} onClick={() => onSelect('PLAN')} />
        <TabButton icon="tab_settings" label="Settings tab" selected={tab === 'SETTINGS'} onClick={() => onSelect('SETTINGS')} />
      </div>
    </nav>
  );
};
