import React from 'react';

/** A card that opens something when tapped, and can still hold its own buttons. */
export const InsightsCard: React.FC<{ onClick?: () => void; label?: string; padding?: number | string; style?: React.CSSProperties; children: React.ReactNode }> = ({
  onClick, label, padding = 16, style, children
}) => (
  <div className={`dime-insights-card ${onClick ? 'pressable-card tappable' : ''}`} style={{ position: 'relative', padding, ...style }}>
    {onClick && <button type="button" aria-label={label} onClick={onClick} style={{ position: 'absolute', inset: 0, borderRadius: 22 }} />}
    {children}
  </div>
);

export const CardChip: React.FC<{ label: string; solid?: boolean; onClick: () => void }> = ({ label, solid, onClick }) => (
  <button type="button" onClick={onClick} style={{ minHeight: 48, display: 'flex', alignItems: 'center' }}>
    <span
      style={{
        padding: '8px 12px', borderRadius: 999, fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap',
        background: solid ? 'var(--dark-bg)' : 'var(--glass-tint)',
        color: solid ? 'var(--light-icon)' : 'var(--primary-text)'
      }}
    >
      {label}
    </span>
  </button>
);

export const PlanEmptyBox: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ minHeight: 'calc(100dvh - 72px - env(safe-area-inset-top, 0px))', paddingBottom: 'var(--tab-clearance)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    {children}
  </div>
);
