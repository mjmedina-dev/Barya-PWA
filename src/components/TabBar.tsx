import React from 'react';
import { DimeIcon, IconName } from '../icons';

export type Tab = 'LOG' | 'INSIGHTS' | 'PLAN' | 'SETTINGS';

const TabButton: React.FC<{ icon: IconName; label: string; selected: boolean; onClick: () => void }> = ({ icon, label, selected, onClick }) => (
  <button type="button" aria-current={selected ? 'page' : undefined} aria-label={label} className={`dime-tab-icon-btn ${selected ? 'selected' : ''}`} onClick={onClick}>
    <DimeIcon name={icon} size={28} />
  </button>
);

export const TabBar: React.FC<{ tab: Tab; onSelect: (tab: Tab) => void; onAdd: () => void }> = ({ tab, onSelect, onAdd }) => (
  <nav className="dime-tabbar" aria-label="Main">
    <div className="dime-tabbar-inner">
      <TabButton icon="tab_log" label="Log" selected={tab === 'LOG'} onClick={() => onSelect('LOG')} />
      <TabButton icon="tab_insights" label="Insights" selected={tab === 'INSIGHTS'} onClick={() => onSelect('INSIGHTS')} />
      <button type="button" className="dime-tab-add-hit" aria-label="Add transaction" onClick={onAdd}>
        <span className="dime-tab-add-pill"><DimeIcon name="ic_plus_bold" size={20} /></span>
      </button>
      <TabButton icon="tab_budget" label="Plan" selected={tab === 'PLAN'} onClick={() => onSelect('PLAN')} />
      <TabButton icon="tab_settings" label="Settings" selected={tab === 'SETTINGS'} onClick={() => onSelect('SETTINGS')} />
    </div>
  </nav>
);
