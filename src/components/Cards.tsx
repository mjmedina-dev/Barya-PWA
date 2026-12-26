import React, { useLayoutEffect, useRef, useState } from 'react';
import { DimeIcon, IconName } from '../icons';
import { EmptyActions } from './DimePrimitives';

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

/** How spending compares with the period before. */
export const ChangeLabel: React.FC<{ percent: number; previous: string }> = ({ percent, previous }) => (
  <div className="row" style={{ marginTop: 2, fontSize: 15, fontWeight: 500, color: percent > 0 ? 'var(--alert-red)' : 'var(--income-green)' }}>
    <DimeIcon name="ic_sf_arrow_up" size={13} style={{ width: 11, transform: percent > 0 ? undefined : 'rotate(180deg)' }} />
    <span className="ellipsis">&nbsp;{Math.abs(percent)}% {percent > 0 ? 'more' : 'less'} than {previous}</span>
  </div>
);

/**
 * A page with nothing on it yet. Its icon and message sit in the exact middle of the screen on every page, so
 * switching between them moves nothing. Buttons hang below without shifting it, and [above] (Budgets' accounts) sits
 * over it at the top; only if that reaches the middle does the message move down.
 */
export const EmptyPage: React.FC<{
  icon: IconName;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  above?: React.ReactNode;
}> = ({ icon, title, actionLabel, onAction, secondaryLabel, onSecondary, above }) => {
  const page = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const message = useRef<HTMLDivElement>(null);
  const [gap, setGap] = useState(0);
  useLayoutEffect(() => {
    const place = () => {
      // Where the page starts, taken from the layout so an entrance animation doesn't count.
      let start = 0;
      for (let el: HTMLElement | null = page.current; el; el = el.offsetParent as HTMLElement | null) start += el.offsetTop;
      const over = top.current?.offsetHeight ?? 0;
      const middle = (window.innerHeight - message.current!.offsetHeight) / 2 - start;
      setGap(Math.max(middle - over, over ? 20 : 0));
    };
    place();
    const watch = new ResizeObserver(place);
    [top.current, message.current].forEach((el) => el && watch.observe(el));
    window.addEventListener('resize', place);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);
  return (
    <div ref={page} style={{ paddingBottom: 'var(--tab-clearance)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {above && <div ref={top} style={{ width: '100%' }}>{above}</div>}
      <div ref={message} style={{ marginTop: gap, maxWidth: 280, padding: '0 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
        <DimeIcon name={icon} size={46} color="var(--subtitle-text)" />
        <div style={{ fontSize: 20, fontWeight: 500, color: 'var(--subtitle-text)' }}>{title}</div>
      </div>
      {actionLabel && onAction && (
        <div style={{ marginTop: 20 }}>
          <EmptyActions actionLabel={actionLabel} onAction={onAction} secondaryLabel={secondaryLabel} onSecondary={onSecondary} />
        </div>
      )}
    </div>
  );
};
