import React from 'react';

/** The app's own icon, as a round launcher draws it: the middle two thirds of its layers, in a circle. */
export const BaryaIcon: React.FC<{ size: number; label?: string; style?: React.CSSProperties }> = ({ size, label, style }) => (
  <img
    src="./icon.svg"
    alt={label ?? ''}
    aria-hidden={label ? undefined : true}
    width={size}
    height={size}
    draggable={false}
    style={{ display: 'block', width: size, height: size, borderRadius: '50%', boxShadow: '0 6px 16px rgba(0, 0, 0, 0.3)', ...style }}
  />
);
