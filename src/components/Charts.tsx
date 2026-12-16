import React from 'react';
import { formatShortDate } from '../analytics';

export interface ChartBucket { start: number; end: number; label: string; value: number; isCurrent: boolean; isFuture: boolean }
export interface CashPoint { label: string; income: number; spent: number; focus: boolean }

const HEIGHT = 150;
const ink = (pct: number) => `color-mix(in srgb, var(--primary-text) ${pct}%, transparent)`;
const labelStyle = (strong: boolean): React.CSSProperties => ({
  flex: '1 1 0', minWidth: 0, display: 'flex', justifyContent: 'center', whiteSpace: 'nowrap', overflow: 'visible',
  fontSize: 13, fontWeight: strong ? 600 : 500, color: strong ? 'var(--primary-text)' : 'var(--subtitle-text)'
});

export const SpendingChart: React.FC<{ bars: ChartBucket[]; average: number; emptyText: string; money: (v: number) => string; onSelect: (b: ChartBucket) => void }> = ({ bars, average, emptyText, money, onSelect }) => {
  const n = bars.length;
  const gap = n > 20 ? 3 : n > 8 ? 5 : n > 5 ? 8 : 10;
  const radius = n > 20 ? 3 : n > 8 ? 7 : n > 5 ? 12 : 14;
  const max = Math.max(average, ...bars.map((b) => b.value)) * 1.12 || 1;
  const withData = bars.filter((b) => b.value > 0).length;
  const showsAverage = average > 0 && withData > 1 && withData >= bars.filter((b) => !b.isFuture).length * 0.25;
  const track = n > 20 ? 5.5 : 7;
  const hasCurrent = bars.some((b) => b.isCurrent);
  const avgY = HEIGHT - HEIGHT * (average / max);
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ position: 'relative', height: HEIGHT }}>
        {showsAverage && (
          <svg aria-hidden width="100%" height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
            <line x1="0" x2="100%" y1={avgY} y2={avgY} stroke="var(--subtitle-text)" strokeWidth={1} strokeLinecap="round" strokeDasharray="3 3" />
          </svg>
        )}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
          {bars.map((b, i) => {
            const h = b.value > 0 ? Math.max(8, HEIGHT * (b.value / max)) : 0;
            return (
              <button
                key={b.start}
                type="button"
                aria-label={`${formatShortDate(b.start)}, ${money(b.value)}`}
                onClick={() => onSelect(b)}
                style={{ flex: '1 1 0', minWidth: 0, padding: 0, position: 'relative', overflow: 'hidden', borderRadius: radius, background: ink(b.isFuture ? track / 2 : track) }}
              >
                {h > 0 && (
                  <span className="chart-bar" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: h, borderRadius: radius, background: 'var(--settings-bg)', animationDelay: `${i * 18}ms` }}>
                    <span style={{ position: 'absolute', inset: 0, borderRadius: radius, background: ink(hasCurrent && !b.isCurrent ? 70 : 100) }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {showsAverage && (
          <span style={{ position: 'absolute', right: 0, top: avgY >= 25 ? avgY - 25 : Math.min(avgY + 3, HEIGHT - 22), padding: '2px 6px', borderRadius: 999, fontSize: 13, fontWeight: 500, pointerEvents: 'none', color: 'var(--subtitle-text)', background: 'color-mix(in srgb, var(--settings-bg) 90%, transparent)' }}>
            avg {money(average)}
          </span>
        )}
        {withData === 0 && <span className="card-sub" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>{emptyText}</span>}
      </div>
      <div aria-hidden style={{ display: 'flex', gap, marginTop: 8, minHeight: 17 }}>
        {bars.map((b) => <span key={b.start} style={labelStyle(b.isCurrent)}>{b.label}</span>)}
      </div>
    </div>
  );
};

export const CashFlowChart: React.FC<{ points: CashPoint[]; money: (v: number) => string }> = ({ points, money }) => {
  const max = Math.max(...points.map((p) => Math.max(p.income, p.spent))) * 1.1 || 1;
  const bar = (value: number, color: string, focus: boolean) => (
    <span style={{ width: 12, borderRadius: 4, background: color, height: value > 0 ? Math.max(4, 64 * (value / max)) : 4, opacity: (value > 0 ? 1 : 0.3) * (focus ? 1 : 0.45) }} />
  );
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', height: 64 }}>
        {points.map((p, i) => (
          <div key={i} role="img" aria-label={`${p.label}: income ${money(p.income)}, spent ${money(p.spent)}`} style={{ flex: '1 1 0', display: 'flex', gap: 3, alignItems: 'flex-end', justifyContent: 'center' }}>
            {(p.income > 0 || p.spent > 0) && <>{bar(p.income, 'var(--income-green)', p.focus)}{bar(p.spent, 'var(--primary-text)', p.focus)}</>}
          </div>
        ))}
      </div>
      <div aria-hidden style={{ display: 'flex', marginTop: 8 }}>
        {points.map((p, i) => <span key={i} style={labelStyle(i === points.length - 1)}>{p.label}</span>)}
      </div>
    </div>
  );
};

export const ShareBar: React.FC<{ segments: { share: number; color: string }[] }> = ({ segments }) => (
  <div aria-hidden style={{ display: 'flex', gap: 2, height: 14, borderRadius: 7, overflow: 'hidden' }}>
    {segments.filter((s) => s.share >= 0.01).map((s, i) => <span key={i} style={{ flex: `${s.share} 1 0`, minWidth: 6, background: s.color }} />)}
  </div>
);
