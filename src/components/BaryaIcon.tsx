import React, { useId } from 'react';

const PESO = 'M46.5,37.4 H56.2 C62.2,37.4 66.4,41.5 66.4,47.5 C66.4,53.5 62.2,57.6 56.2,57.6 H50.7 V67.4 C50.7,68.3 50.0,69.0 49.1,69.0 H47.1 C46.2,69.0 45.5,68.3 45.5,67.4 V38.4 C45.5,37.8 45.9,37.4 46.5,37.4 Z M50.7,42.0 V53.0 H55.9 C59.2,53.0 61.2,50.8 61.2,47.5 C61.2,44.2 59.2,42.0 55.9,42.0 H50.7 Z';
const BARS = 'M41.6,44 H68.4 C69.0,44 69.5,44.5 69.5,45.1 C69.5,45.7 69.0,46.2 68.4,46.2 H41.6 C41.0,46.2 40.5,45.7 40.5,45.1 C40.5,44.5 41.0,44 41.6,44 Z M41.6,48.8 H68.4 C69.0,48.8 69.5,49.3 69.5,49.9 C69.5,50.5 69.0,51 68.4,51 H41.6 C41.0,51 40.5,50.5 40.5,49.9 C40.5,49.3 41.0,48.8 41.6,48.8 Z';
const ring = (y: number) => `M54,${y}m-28.5,0a28.5,28.5 0,1 1,57 0a28.5,28.5 0,1 1,-57 0M54,${y}m-22.6,0a22.6,22.6 0,1 0,45.2 0a22.6,22.6 0,1 0,-45.2 0`;
const stop = (offset: number, name: string) => <stop offset={offset} style={{ stopColor: `var(--icon-${name})` }} />;

/** The app's own icon in the theme's colours, as a round launcher draws it: the middle two thirds of its layers, in a circle. */
export const BaryaIcon: React.FC<{ size: number; label?: string; style?: React.CSSProperties }> = ({ size, label, style }) => {
  const id = useId();
  return (
    <svg
      viewBox="18 18 72 72"
      width={size}
      height={size}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ display: 'block', flexShrink: 0, borderRadius: '50%', boxShadow: '0 6px 16px rgba(0, 0, 0, 0.3)', ...style }}
    >
      <defs>
        <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1="54" y1="14" x2="54" y2="96">{stop(0, 'bg-from')}{stop(1, 'bg-to')}</linearGradient>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1="34" y1="28" x2="74" y2="78">{stop(0, 'face-from')}{stop(1, 'face-to')}</linearGradient>
        <linearGradient id={`${id}p`} gradientUnits="userSpaceOnUse" x1="35" y1="28.5" x2="75" y2="78.5">{stop(0, 'face-from')}{stop(1, 'face-to')}</linearGradient>
      </defs>
      <rect x="18" y="18" width="72" height="72" fill={`url(#${id}b)`} />
      <g fillRule="evenodd">
        <path d={ring(55.4)} style={{ fill: 'var(--icon-edge)' }} />
        <path d={ring(53.2)} fill={`url(#${id}r)`} />
        <g transform="translate(-1 0.6)" style={{ fill: 'var(--icon-edge)' }}><path d={PESO} /><path d={BARS} /></g>
        <g transform="translate(-1 -0.5)" fill={`url(#${id}p)`}><path d={PESO} /><path d={BARS} /></g>
      </g>
    </svg>
  );
};
