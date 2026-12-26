import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DimeIcon, IconName } from '../icons';
import { Account, argbToCss, Category, CATEGORY_COLORS, QUICK_EMOJIS, TransactionType } from '../types';
import { daysInMonth, epochDayToYmd, formatFullDate, groupThousands, isAmountInput, todayEpochDay, triggerHaptic, ymdToEpochDay } from '../analytics';

// ---- Glass & Buttons ----

export const DimeGlassCircleButton: React.FC<{
  icon: IconName;
  label: string;
  onClick: () => void;
  size?: number;
  iconSize?: number;
  containerColor?: string;
  iconColor?: string;
  disabled?: boolean;
  /** Held down, it acts again and again, faster and faster, like a keyboard's Delete. */
  repeatOnHold?: boolean;
  style?: React.CSSProperties;
}> = ({ icon, label, onClick, size = 44, iconSize = 20, containerColor, iconColor, disabled, repeatOnHold = false, style }) => {
  const hold = useHoldToRepeat(onClick, repeatOnHold && !disabled);
  return (
    <button
      type="button"
      className="dime-glass-circle"
      aria-label={label}
      disabled={disabled}
      {...(repeatOnHold ? hold : { onClick })}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        ...(repeatOnHold ? { touchAction: 'none' } : {}),
        ...(containerColor ? { background: containerColor } : {}),
        ...(iconColor ? { color: iconColor } : {}),
        ...(disabled ? { opacity: 0.4, cursor: 'default' } : {}),
        ...style
      }}
    >
      <DimeIcon name={icon} size={iconSize} />
    </button>
  );
};

export const GlassCapsuleButton: React.FC<{
  title: string;
  trailingIcon?: IconName;
  onClick: () => void;
  fontSize?: number;
  fontWeight?: number;
  style?: React.CSSProperties;
}> = ({ title, trailingIcon, onClick, fontSize = 17, fontWeight = 500, style }) => (
  <button
    type="button"
    className="dime-glass-capsule pressable"
    onClick={onClick}
    style={{ fontSize, fontWeight, ...style }}
  >
    <span>{title}</span>
    {trailingIcon && <DimeIcon name={trailingIcon} size={14} color="var(--subtitle-text)" />}
  </button>
);

/** iOS `GlassSegmentedPicker`: titled segments in a glass capsule; the highlight slides to the chosen one. */
export function GlassSegmentedPicker<T extends string>({
  value,
  options,
  onSelect,
  segmentPadding = 16,
  fill = false,
  style
}: {
  value: T;
  options: [T, string][];
  onSelect: (v: T) => void;
  segmentPadding?: number;
  /** Segments share the whole width equally, for a picker that spans the page. */
  fill?: boolean;
  style?: React.CSSProperties;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; width: number } | null>(null);
  // Where it starts: no slide in from the edge.
  const [gliding, setGliding] = useState(false);
  const chosen = options.findIndex(([v]) => v === value);
  useLayoutEffect(() => {
    const measure = () => {
      const el = row.current?.children[chosen + 1] as HTMLElement | undefined;
      if (!el) return;
      const next = { left: el.offsetLeft, width: el.offsetWidth };
      setSpot((prev) => (prev && prev.left === next.left && prev.width === next.width ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (row.current) ro.observe(row.current);
    return () => ro.disconnect();
  }, [chosen, options.length, fill]);
  useEffect(() => {
    if (spot && !gliding) requestAnimationFrame(() => setGliding(true));
  }, [spot, gliding]);
  return (
    <div ref={row} className={`dime-seg${fill ? ' fill' : ''}`} role="tablist" style={style}>
      <span
        aria-hidden
        className="dime-seg-highlight"
        style={{
          opacity: spot ? 1 : 0,
          transform: `translateX(${spot?.left ?? 0}px)`,
          width: spot?.width ?? 0,
          transition: gliding ? undefined : 'none'
        }}
      />
      {options.map(([val, label]) => {
        const selected = val === value;
        return (
          <button
            key={val}
            type="button"
            role="tab"
            aria-selected={selected}
            className={`dime-seg-item ${selected ? 'active' : ''}`}
            style={{ padding: `0 ${segmentPadding}px` }}
            onClick={() => onSelect(val)}
          >
            <SegmentLabel text={label} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * A segment's title, sized as Compose's TextAutoSize.StepBased(13.6–17 sp, step 0.5) sizes it on Android: its search
 * stops short of 17 and settles on 16.1 when the title fits, and goes down the same steps when it doesn't.
 */
const SEGMENT_SIZES = [16.1, 15.6, 15.1, 14.6, 14.1, 13.6];
const SegmentLabel: React.FC<{ text: string }> = ({ text }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(SEGMENT_SIZES[0]);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      const cs = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      let next = SEGMENT_SIZES[SEGMENT_SIZES.length - 1];
      for (const candidate of SEGMENT_SIZES) {
        el.style.fontSize = `${candidate}px`;
        if (el.scrollWidth <= room + 0.5) { next = candidate; break; }
      }
      el.style.fontSize = `${next}px`;
      setSize(next);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [text]);
  return <span ref={ref} className="ellipsis" style={{ fontSize: size, minWidth: 0 }}>{text}</span>;
};

// ---- Overlays ----

let openOverlays = 0;
/** Keeps the page behind a sheet still while one is open. */
export function useScrollLock() {
  useEffect(() => {
    if (openOverlays++ === 0) document.body.style.overflow = 'hidden';
    return () => {
      if (--openOverlays === 0) document.body.style.overflow = '';
    };
  }, []);
}

/** Pulling a sheet down from its top closes it. */
export function useSwipeDown(ref: React.RefObject<HTMLElement | null>, onDismiss: () => void, enabled = true) {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let startX = 0;
    let startY = 0;
    let pull = 0;
    let state: 'idle' | 'ready' | 'pulling' = 'idle';
    const start = (e: TouchEvent) => {
      let scrolled = false;
      for (let n = e.target as HTMLElement | null; n; n = n.parentElement) {
        if (n.scrollTop > 0) scrolled = true;
        if (n === el) break;
      }
      state = scrolled || !el.contains(e.target as Node) ? 'idle' : 'ready';
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pull = 0;
    };
    const move = (e: TouchEvent) => {
      if (state === 'idle') return;
      const dy = e.touches[0].clientY - startY;
      const dx = Math.abs(e.touches[0].clientX - startX);
      if (state === 'ready') {
        if (Math.abs(dy) < 8 && dx < 8) return;
        state = dy > dx ? 'pulling' : 'idle';
        if (state === 'idle') return;
      }
      pull = Math.max(0, dy);
      if (e.cancelable) e.preventDefault();
      el.style.transform = `translateY(${pull}px)`;
    };
    const end = () => {
      if (state !== 'pulling') return;
      state = 'idle';
      if (pull > 110) dismiss.current();
      else {
        el.style.transition = 'transform 0.2s ease';
        el.style.transform = '';
        window.setTimeout(() => { el.style.transition = ''; }, 200);
      }
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [ref, enabled]);
}

/** A menu anchored to the element it is placed in, drawn over everything else. */
/** Closes the menu a row is in, then does what the row is for. */
const MenuClose = React.createContext<(then: () => void) => void>((then) => then());

export const GlassPopoverMenu: React.FC<{
  onDismiss: () => void;
  align?: 'start' | 'center' | 'end';
  above?: boolean;
  children: React.ReactNode;
}> = ({ onDismiss, align = 'center', above = false, children }) => {
  const anchor = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({ visibility: 'hidden', top: 0, left: 0 });
  // Grows out of the control that opened it, and shrinks back before it goes (GlassPopoverMenu.kt).
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const close = useCallback((then: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.setTimeout(then, 130);
  }, []);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useLayoutEffect(() => {
    const box = anchor.current?.parentElement?.getBoundingClientRect();
    const el = menu.current;
    if (!box || !el) return;
    const gap = 10;
    const w = el.offsetWidth;
    const h = el.scrollHeight + 2;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const roomOver = box.top - gap - 8;
    const roomUnder = vh - box.bottom - gap - 8;
    const over = above ? h <= roomOver || roomOver > roomUnder : h > roomUnder && roomOver > roomUnder;
    const x = align === 'end' ? box.right - w : align === 'start' ? box.left : box.left + (box.width - w) / 2;
    const originX = align === 'start' ? '15%' : align === 'end' ? '85%' : '50%';
    setPos({
      left: Math.max(8, Math.min(x, vw - w - 8)),
      maxHeight: Math.max(120, over ? roomOver : roomUnder),
      transformOrigin: `${originX} ${over ? '100%' : '0%'}`,
      ...(over ? { bottom: vh - box.top + gap } : { top: box.bottom + gap })
    });
  }, [align, above]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close(() => dismiss.current());
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [close]);

  return (
    <>
      <span ref={anchor} hidden />
      {createPortal(
        <div onClick={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
          <div className="dime-popover-backdrop" onClick={() => close(() => dismiss.current())} />
          <MenuClose.Provider value={close}>
            <div ref={menu} className={`dime-popover${closing ? ' closing' : ''}`} style={pos} role="menu">
              {children}
            </div>
          </MenuClose.Provider>
        </div>,
        document.body
      )}
    </>
  );
};

export const GlassPopoverRow: React.FC<{
  title: string;
  /** A short note under the title, so a narrow menu never cuts the title to make room for it. */
  subtitle?: string;
  detail?: string;
  icon?: React.ReactNode;
  selected?: boolean;
  destructive?: boolean;
  onClick: () => void;
}> = ({ title, subtitle, detail, icon, selected = false, destructive = false, onClick }) => {
  const close = useContext(MenuClose);
  return (
  <button
    type="button"
    className="dime-popover-row"
    onClick={() => close(onClick)}
    style={destructive ? { color: 'var(--alert-red)' } : undefined}
  >
    {icon && <span style={{ width: 24, display: 'inline-flex', justifyContent: 'center', flexShrink: 0 }}>{icon}</span>}
    {subtitle ? (
      <span style={{ flex: 1, minWidth: 0, padding: '6px 0', display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--subtitle-text)', whiteSpace: 'normal' }}>{subtitle}</span>
      </span>
    ) : (
      <>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ flex: 1, minWidth: 16 }} />
      </>
    )}
    {detail && <span style={{ color: 'var(--subtitle-text)', fontSize: 17 }}>{detail}</span>}
    <span style={{ width: 15, opacity: selected ? 1 : 0, display: 'inline-flex', alignItems: 'center' }}>
      <DimeIcon name="ic_sf_checkmark" size={15} />
    </span>
  </button>
  );
};

// ---- DimeToggle (iOS-26 63x28 pill switch) ----

export const DimeToggle: React.FC<{
  checked: boolean;
  onChange?: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}> = ({ checked, onChange, disabled, label }) => (
  <button
    aria-label={label}
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    className={`dime-toggle ${checked ? 'checked' : ''}`}
    style={disabled ? { opacity: 0.5, cursor: 'default' } : undefined}
    onClick={(e) => {
      if (onChange) {
        e.stopPropagation();
        onChange(!checked);
      }
    }}
  >
    <div className="dime-toggle-thumb" />
  </button>
);

// ---- CategoryIcon, CategoryEmojiTile & RepeatBadge ----

export const RepeatBadge: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <div
    style={{
      width: 20,
      height: 20,
      borderRadius: 999,
      background: 'var(--primary-bg)',
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      ...style
    }}
  >
    <div
      style={{
        width: 20,
        height: 20,
        borderRadius: 999,
        background: 'color-mix(in srgb, var(--income-green) 25%, transparent)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--income-green)'
      }}
    >
      <DimeIcon name="ic_sf_repeat" size={12} />
    </div>
  </div>
);

export const CategoryIcon: React.FC<{
  category?: Category | null;
  income?: boolean;
  transfer?: boolean;
  future?: boolean;
  huge?: boolean;
  repeating?: boolean;
}> = ({ category, income = false, transfer = false, future = false, huge = false, repeating = false }) => {
  const size = huge ? 50 : 41;
  const radius = huge ? 18 : 12;
  const emojiSize = huge ? 28 : 20;
  const iconSize = huge ? 23 : 18;
  const isSymbol = transfer || !category;
  const hex = isSymbol ? 0xFF8E8E93 : category!.colorHex;

  const symbolName: IconName | null = transfer
    ? 'ic_sf_arrow_left_arrow_right'
    : !category
      ? income
        ? 'ic_sf_arrow_down_left'
        : 'ic_sf_arrow_up_right'
      : null;

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <div
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          opacity: future ? 0.6 : 1,
          background: future ? 'transparent' : argbToCss(hex, 0.25),
          border: future ? `2px solid ${argbToCss(hex, 0.73)}` : 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: emojiSize,
          lineHeight: 1,
          color: argbToCss(hex)
        }}
      >
        {symbolName ? <DimeIcon name={symbolName} size={iconSize} /> : category?.emoji}
      </div>
      {repeating && <RepeatBadge style={{ position: 'absolute', right: -5, bottom: -5 }} />}
    </div>
  );
};

export const CategoryEmojiTile: React.FC<{
  emoji: string;
  colorHex: number;
  size?: number;
  isSelected?: boolean;
  showRepeatBadge?: boolean;
}> = ({ emoji, colorHex, size = 44, isSelected = false, showRepeatBadge = false }) => {
  const radius = size * (12 / 41);
  const fontSize = size * (20 / 41);
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <div
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          background: argbToCss(colorHex, isSelected ? 0.35 : 0.25),
          border: isSelected ? `2px solid ${argbToCss(colorHex, 0.73)}` : 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize,
          lineHeight: 1
        }}
      >
        {emoji}
      </div>
      {showRepeatBadge && <RepeatBadge style={{ position: 'absolute', right: -5, bottom: -5 }} />}
    </div>
  );
};

// ---- DimeDualAmountText (1:1 identical fontSize & weight, only color differs!) ----

export const DimeDualAmountText: React.FC<{
  prefix: string;
  digits: string;
  fontSize: number;
  fontWeight?: number;
  symbolColor?: string;
  digitColor?: string;
  /** 2 lets a long sum go onto a second line before it gets small. */
  maxLines?: 1 | 2;
  style?: React.CSSProperties;
  onClick?: () => void;
}> = ({
  prefix,
  digits,
  fontSize,
  maxLines = 1,
  fontWeight = 500,
  symbolColor = 'var(--subtitle-text)',
  digitColor = 'var(--primary-text)',
  style,
  onClick
}) => {
  // A long amount shrinks, half a point at a time down to 10, until all of it fits; it's never cut short
  // (CommonComponents.kt: TextAutoSize.StepBased).
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    const fit = () => {
      let size = fontSize;
      el.style.fontSize = `${size}px`;
      while (size > 10 && (el.scrollWidth > el.clientWidth + 0.5 || el.scrollHeight > el.clientHeight + 1)) {
        size -= 0.5;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    if (el.parentElement) watch.observe(el.parentElement);
    return () => watch.disconnect();
  }, [prefix, digits, fontSize, maxLines]);
  const inner = (
    <span
      ref={text}
      style={{
        fontSize,
        fontWeight,
        // The font's own line height, as Compose uses it; aligned to the top so no room is left below it for descenders.
        lineHeight: 'normal',
        verticalAlign: 'top',
        overflow: 'hidden',
        maxWidth: '100%',
        ...(maxLines === 1
          ? { whiteSpace: 'nowrap', textOverflow: 'clip', display: 'inline-block' }
          : { whiteSpace: 'normal', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }),
        ...style
      }}
    >
      <span style={{ color: symbolColor }}>{prefix}</span>
      <span style={{ color: digitColor }}>{digits}</span>
    </span>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} style={{ maxWidth: '100%', padding: '0 8px', borderRadius: 14 }}>
        {inner}
      </button>
    );
  }
  return inner;
};

// ---- DimeBudgetMeter (14dp capsule + downward triangle pace notch at top edge!) ----

export const DimeBudgetMeter: React.FC<{
  progressRatio: number;
  fillColor: string;
  elapsedRatio?: number | null;
  height?: number;
  /** Fills with a slower spring, on the introduction's page. */
  springy?: boolean;
}> = ({ progressRatio, fillColor, elapsedRatio, height = 14, springy = false }) => {
  const clamped = Math.max(0, Math.min(1, progressRatio));

  // The pace arrow hangs over the bar's top edge from 3 above it, as wide as the bar is tall (at least 10), so the meter
  // is never taller than its bar (CommonComponents.kt DimeBudgetMeter).
  const w = Math.max(10, height);
  const tip = w * 0.46;
  const arrow = `M0 0 L${w} 0 L${w / 2} ${tip} Z`;
  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div
        style={{
          width: '100%',
          height,
          borderRadius: height / 2,
          background: 'var(--track-fill)',
          overflow: 'hidden',
          position: 'relative'
        }}
      >
        {(clamped > 0.005 || springy) && (
          <div
            style={{
              width: `${clamped * 100}%`,
              minWidth: springy ? 0 : height,
              height: '100%',
              borderRadius: height / 2,
              background: fillColor,
              transition: springy ? 'width 0.7s cubic-bezier(0.2, 0.9, 0.3, 1.05)' : 'width 0.3s ease'
            }}
          />
        )}
      </div>

      {elapsedRatio != null && (
        <svg
          width={w}
          height={tip}
          viewBox={`0 0 ${w} ${tip}`}
          overflow="visible"
          aria-hidden
          style={{
            position: 'absolute',
            top: -3,
            left: `clamp(${height / 2}px, ${Math.max(0, Math.min(1, elapsedRatio)) * 100}%, calc(100% - ${height / 2}px))`,
            transform: 'translateX(-50%)',
            pointerEvents: 'none'
          }}
        >
          {/* A soft shadow, so the arrow still shows over a bar of its own colour. */}
          {([[7, 0.18], [5, 0.28], [3, 0.45]] as const).map(([width, alpha]) => (
            <path key={width} d={arrow} fill="none" stroke="var(--meter-tick-shadow)" strokeOpacity={alpha} strokeWidth={width} strokeLinejoin="round" />
          ))}
          <path d={arrow} fill="var(--primary-text)" stroke="var(--primary-text)" strokeWidth={1.3} strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
};

// ---- DimeEmptyState ----

/** An empty page's one or two buttons. */
export const EmptyActions: React.FC<{ actionLabel: string; onAction: () => void; secondaryLabel?: string; onSecondary?: () => void }> = ({ actionLabel, onAction, secondaryLabel, onSecondary }) => (
  <div className="row" style={{ gap: 8 }}>
    <button
      type="button"
      className="pressable"
      onClick={onAction}
      style={{
        borderRadius: 999,
        background: 'var(--dark-bg)',
        color: 'var(--light-icon)',
        padding: '12px 20px',
        fontSize: 13.5,
        fontWeight: 600
      }}
    >
      {actionLabel}
    </button>
    {secondaryLabel && onSecondary && (
      <button
        type="button"
        className="pressable"
        onClick={onSecondary}
        style={{
          borderRadius: 999,
          background: 'var(--secondary-bg)',
          color: 'var(--primary-text)',
          padding: '12px 20px',
          fontSize: 13.5,
          fontWeight: 600
        }}
      >
        {secondaryLabel}
      </button>
    )}
  </div>
);

export const DimeEmptyState: React.FC<{
  icon: IconName;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}> = ({ icon, title, actionLabel, onAction, secondaryLabel, onSecondary }) => (
  <div
    style={{
      width: '100%',
      maxWidth: 280,
      margin: '0 auto',
      padding: '64px 20px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center'
    }}
  >
    <DimeIcon name={icon} size={46} color="var(--subtitle-text)" />
    <div style={{ height: 12 }} />
    <div style={{ fontSize: 20, fontWeight: 500, color: 'var(--subtitle-text)' }}>{title}</div>
    {actionLabel && onAction && (
      <div style={{ paddingTop: 20 }}>
        <EmptyActions actionLabel={actionLabel} onAction={onAction} secondaryLabel={secondaryLabel} onSecondary={onSecondary} />
      </div>
    )}
  </div>
);

// ---- DimeSheet, SheetHeader, DimeAlertDialog, DeleteDialog, ChoiceRow ----

export const DimeSheet: React.FC<{
  onDismiss: () => void;
  fullHeight?: boolean;
  swipe?: boolean;
  children: React.ReactNode;
}> = ({ onDismiss, fullHeight = false, swipe = true, children }) => {
  const card = useRef<HTMLDivElement>(null);
  useScrollLock();
  useSwipeDown(card, onDismiss, swipe);
  return createPortal(
    <div
      className="dime-sheet-scrim"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div ref={card} role="dialog" aria-modal="true" className="dime-sheet-card" style={fullHeight ? { height: '100%' } : undefined}>
        {children}
      </div>
    </div>,
    document.body
  );
};

export const SheetHeader: React.FC<{
  title: string;
  onClose: () => void;
  back?: boolean;
  trailing?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ title, onClose, back = false, trailing, style }) => (
  // The title wraps on a narrow phone rather than being cut; the buttons stay level with its middle.
  <div
    style={{
      position: 'relative',
      width: '100%',
      minHeight: 44,
      padding: '0 52px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      ...style
    }}
  >
    <div style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)' }}>
      <DimeGlassCircleButton
        icon={back ? 'ic_sf_chevron_left' : 'ic_sf_xmark'}
        label={back ? 'Back' : 'Close'}
        onClick={onClose}
      />
    </div>
    <div style={{ textAlign: 'center', fontSize: 20, fontWeight: 600, lineHeight: 1.25, color: 'var(--primary-text)', overflowWrap: 'anywhere' }}>
      {title}
    </div>
    {trailing && <div className="row" style={{ position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)', gap: 8 }}>{trailing}</div>}
  </div>
);

export const DimeAlertDialog: React.FC<{
  title?: string;
  onDismiss: () => void;
  confirmLabel?: string;
  onConfirm?: () => void;
  confirmDisabled?: boolean;
  destructive?: boolean;
  dismissLabel?: string;
  /** What the dismiss button does, when it's more than closing (a "No" that still saves). */
  onDismissButton?: () => void;
  children?: React.ReactNode;
}> = ({
  title,
  onDismiss,
  confirmLabel,
  onConfirm,
  confirmDisabled = false,
  destructive = false,
  dismissLabel,
  onDismissButton,
  children
}) => (
  <DimeSheet onDismiss={onDismiss} swipe={false}>
    <div style={{ padding: '20px 20px 12px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SheetHeader title={title ?? ''} onClose={onDismiss} />
      {children && (
        <div style={{ maxHeight: '70dvh', overflowY: 'auto', overscrollBehavior: 'contain', fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)' }}>
          {children}
        </div>
      )}
      {(dismissLabel || confirmLabel) && (
        <div className="row" style={{ gap: 12 }}>
          {dismissLabel && (
            <button type="button" className="dime-btn glass" style={{ flex: 1 }} onClick={onDismissButton ?? onDismiss}>
              {dismissLabel}
            </button>
          )}
          {confirmLabel && onConfirm && (
            <button
              type="button"
              disabled={confirmDisabled}
              className={`dime-btn ${destructive ? 'destructive' : 'primary'}`}
              style={{ flex: 1 }}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          )}
        </div>
      )}
    </div>
  </DimeSheet>
);

export const ChoiceRow: React.FC<{
  label: string;
  detail?: string;
  selected: boolean;
  onClick: () => void;
}> = ({ label, detail, selected, onClick }) => (
  <button type="button" className={`dime-choice-row ${selected ? 'selected' : ''}`} onClick={onClick}>
    <span style={{ flex: 1, fontSize: 17, fontWeight: selected ? 600 : 500, color: 'var(--primary-text)' }}>{label}</span>
    {detail && <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>{detail}</span>}
    <span style={{ width: 16, opacity: selected ? 1 : 0, display: 'inline-flex', alignItems: 'center', color: 'var(--primary-text)' }}>
      <DimeIcon name="ic_sf_checkmark" size={15} />
    </span>
  </button>
);

// ---- DimeNumberPad (Exact 1:1 from CommonComponents.kt) ----

/**
 * A key that, held down, repeats like a keyboard's Delete: once on the press, again after a short pause, then
 * faster and faster until let go. Spread the returned handlers on the button; a tap still acts once.
 */
export function useHoldToRepeat(action: () => void, enabled = true) {
  const latest = useRef(action);
  latest.current = action;
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const stop = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const start = (e: React.PointerEvent) => {
    if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stop();
    fired.current = true;
    latest.current();
    let gap = 100;
    const tick = () => {
      latest.current();
      gap = Math.max(40, gap - 10);
      timer.current = window.setTimeout(tick, gap);
    };
    timer.current = window.setTimeout(tick, 400);
  };
  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // A press already acted; a click from the keyboard (Enter, Space) still acts once.
    onClick: () => {
      if (fired.current) fired.current = false;
      else if (enabled) latest.current();
    }
  };
}

export const DimeNumberPad: React.FC<{
  showOperatorRow: boolean;
  centsShiftMode: boolean;
  allowDecimal?: boolean;
  submitEnabled: boolean;
  submitColor?: string;
  hapticsEnabled: boolean;
  /** The submit key's icon; null leaves its place empty. */
  submitIcon?: IconName | null;
  submitDescription?: string;
  /** The height of its four rows of digits; by default a share of the screen. */
  keysHeight?: number;
  onDigit: (d: string) => void;
  onOperator: (op: string) => void;
  onEquals: () => void;
  onBackspace: () => void;
  onSubmit: () => void;
}> = ({
  showOperatorRow,
  centsShiftMode,
  allowDecimal = true,
  submitEnabled,
  submitColor,
  hapticsEnabled,
  submitIcon = 'ic_sf_checkmark',
  submitDescription = 'Submit transaction',
  keysHeight,
  onDigit,
  onOperator,
  onEquals,
  onBackspace,
  onSubmit
}) => {
  const useBackspaceSlot = (centsShiftMode || !allowDecimal) && !showOperatorRow;
  const tap = (fn: () => void) => {
    triggerHaptic(hapticsEnabled, 8);
    fn();
  };
  // As Delete it repeats while held; as "." it types once.
  const deleteKey = useHoldToRepeat(() => tap(onBackspace), useBackspaceSlot);

  const pad = keysHeight != null ? `${keysHeight}px` : 'min(400px, var(--screen-h, 100dvh) / 2.5 - 15px)';
  const keyStyle: React.CSSProperties = {
    height: `calc(${pad} * 0.22)`,
    borderRadius: `calc(${pad} * 0.088)`,
    fontSize: 34,
    fontWeight: 500,
    color: 'var(--primary-text)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  };
  const gap = `calc(${pad} * 0.04)`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap, width: '100%' }}>
      {showOperatorRow && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
          {(['÷', '×', '−', '+'] as const).map((op) => (
            <button
              key={op}
              type="button"
              className="dime-glass pressable"
              style={{ height: 42, borderRadius: 999, fontSize: 20, fontWeight: 500 }}
              onClick={() => tap(() => onOperator(op))}
            >
              {op}
            </button>
          ))}
          <button
            type="button"
            className="dime-glass pressable"
            style={{ height: 42, borderRadius: 999, fontSize: 20, fontWeight: 500 }}
            onClick={() => tap(onEquals)}
          >
            =
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: `${gap} 8px` }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            className="dime-glass pressable"
            style={keyStyle}
            onClick={() => tap(() => onDigit(d))}
          >
            {d}
          </button>
        ))}

        {useBackspaceSlot ? (
          <button type="button" className="dime-glass pressable" style={{ ...keyStyle, touchAction: 'none' }} aria-label="Delete last digit" {...deleteKey}>
            <DimeIcon name="ic_tag_cross" size={32} />
          </button>
        ) : (
          <button type="button" className="dime-glass pressable" style={keyStyle} aria-label="Decimal point" onClick={() => tap(() => onDigit('.'))}>
            .
          </button>
        )}

        <button
          type="button"
          className="dime-glass pressable"
          style={keyStyle}
          onClick={() => tap(() => onDigit('0'))}
        >
          0
        </button>

        {submitIcon == null ? (
          <div style={keyStyle} />
        ) : (
          <button
            type="button"
            className="pressable"
            disabled={!submitEnabled}
            aria-label={submitDescription}
            onClick={() => tap(onSubmit)}
            style={{
              ...keyStyle,
              background: submitColor ?? 'var(--dark-bg)',
              color: submitColor ? '#ffffff' : 'var(--light-icon)',
              opacity: submitEnabled ? 1 : 0.35,
              cursor: submitEnabled ? 'pointer' : 'default'
            }}
          >
            <DimeIcon name={submitIcon} size={28} />
          </button>
        )}
      </div>
    </div>
  );
};

// ---- DimeCalendar (Exact 1:1 from DimeCalendar.kt) ----

const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const DimeCalendar: React.FC<{
  start: number | null;
  end?: number | null;
  maxDate?: number | null;
  startWeekOnMonday?: boolean;
  rangeMode?: boolean;
  onPick: (start: number, end: number | null) => void;
}> = ({ start, end, maxDate = null, startWeekOnMonday = false, rangeMode = false, onPick }) => {
  const today = todayEpochDay();
  const initialYmd = epochDayToYmd(start ?? today);
  const [viewYear, setViewYear] = useState(initialYmd.year);
  const [viewMonth, setViewMonth] = useState(initialYmd.month); // 1..12
  const [choosingYear, setChoosingYear] = useState(false);

  const maxYmd = maxDate != null ? epochDayToYmd(maxDate) : null;
  const canGoNext = !maxYmd || viewYear < maxYmd.year || (viewYear === maxYmd.year && viewMonth < maxYmd.month);

  const stepMonth = (delta: number) => {
    const total = viewYear * 12 + (viewMonth - 1) + delta;
    setViewYear(Math.floor(total / 12));
    setViewMonth(((total % 12) + 12) % 12 + 1);
  };

  const weekdayHeaders = startWeekOnMonday ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const cells = useMemo(() => {
    const firstEpoch = ymdToEpochDay(viewYear, viewMonth, 1);
    const firstDow = epochDayToYmd(firstEpoch).dow; // 0=Sun..6=Sat
    const leading = startWeekOnMonday ? (firstDow === 0 ? 6 : firstDow - 1) : firstDow;
    const count = daysInMonth(viewYear, viewMonth);
    const arr: (number | null)[] = [];
    for (let i = 0; i < leading; i++) arr.push(null);
    for (let d = 1; d <= count; d++) arr.push(ymdToEpochDay(viewYear, viewMonth, d));
    while (arr.length < 42) arr.push(null);
    return arr;
  }, [viewYear, viewMonth, startWeekOnMonday]);

  const lastYear = maxYmd ? maxYmd.year : epochDayToYmd(today).year + 6;
  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = lastYear - 11; y <= lastYear; y++) list.push(y);
    if (!list.includes(viewYear)) list.unshift(viewYear);
    return list;
  }, [lastYear, viewYear]);

  const handleTapDay = (day: number) => {
    if (!rangeMode) {
      onPick(day, day);
    } else if (start == null || end != null || day < start) {
      onPick(day, null);
    } else {
      onPick(start, day);
    }
  };

  const lastEndpoint = end ?? start;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="between">
        <button
          type="button"
          className="row"
          style={{ gap: 6, padding: '10px 6px', borderRadius: 14, fontSize: 17, fontWeight: 600, color: 'var(--primary-text)' }}
          aria-label="Choose year" aria-expanded={choosingYear}
          onClick={() => setChoosingYear((v) => !v)}
        >
          <span>{MONTHS_FULL[viewMonth - 1]} {viewYear}</span>
          <DimeIcon name="ic_sf_chevron_down" size={12} color="var(--subtitle-text)" />
        </button>

        {!choosingYear && (
          <div className="row" style={{ gap: 8 }}>
            <DimeGlassCircleButton icon="ic_sf_chevron_left" label="Previous month" onClick={() => stepMonth(-1)} />
            <DimeGlassCircleButton icon="ic_sf_chevron_right" label="Next month" disabled={!canGoNext} onClick={() => canGoNext && stepMonth(1)} />
          </div>
        )}
      </div>

      <div
        style={{
          width: '100%',
          height: 308,
          borderRadius: 14,
          background: 'var(--glass-tint)',
          padding: choosingYear ? '10px 6px' : '8px 6px',
          overflow: 'hidden'
        }}
      >
        {choosingYear ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, height: '100%', alignContent: 'center' }}>
            {years.slice(0, 12).map((y) => {
              const picked = y === viewYear;
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => {
                    setViewYear(y);
                    if (maxYmd && y === maxYmd.year && viewMonth > maxYmd.month) setViewMonth(maxYmd.month);
                    setChoosingYear(false);
                  }}
                  style={{
                    height: 40,
                    borderRadius: 999,
                    background: picked ? 'var(--dark-bg)' : 'transparent',
                    color: picked ? 'var(--light-icon)' : 'var(--primary-text)',
                    fontSize: 17,
                    fontWeight: 500
                  }}
                >
                  {y}
                </button>
              );
            })}
          </div>
        ) : (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', height: 28, alignItems: 'center' }}>
              {weekdayHeaders.map((w, i) => (
                <div key={i} style={{ textAlign: 'center', fontSize: 13, fontWeight: 500, color: 'var(--subtitle-text)' }}>
                  {w}
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
              {cells.map((day, idx) => {
                if (day == null) return <div key={idx} style={{ height: 44 }} />;
                const disabled = maxDate != null && day > maxDate;
                const picked = day === start || day === lastEndpoint;
                const between = start != null && lastEndpoint != null && day > start && day < lastEndpoint;
                const isToday = day === today;
                const dayNum = epochDayToYmd(day).day;

                return (
                  <div key={day} style={{ height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleTapDay(day)}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 999,
                        background: picked ? 'var(--dark-bg)' : between ? 'var(--track-fill)' : 'transparent',
                        border: isToday && !picked ? '1.5px solid var(--primary-text)' : 'none',
                        color: disabled
                          ? 'color-mix(in srgb, var(--subtitle-text) 45%, transparent)'
                          : picked
                            ? 'var(--light-icon)'
                            : 'var(--primary-text)',
                        fontSize: 15,
                        fontWeight: picked || isToday ? 600 : 500,
                        cursor: disabled ? 'default' : 'pointer'
                      }}
                    >
                      {dayNum}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ---- Form Primitives (Form.kt, DropdownRow.kt, EmojiPicker.kt) ----

const InFormCard = createContext(false);

/** Rows that belong together, on one rounded surface. */
export const FormCard: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <InFormCard.Provider value={true}>
    <div className="dime-form-card">{children}</div>
  </InFormCard.Provider>
);

export const FormDivider: React.FC = () => <div className="dime-form-divider" />;

/** A switch in a form card: its label, and the switch at the end. */
export const SwitchRow: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <div className="row" style={{ padding: '10px 16px', gap: 12, minHeight: 56, cursor: 'pointer' }} onClick={() => onChange(!checked)}>
    <span style={{ flex: 1, fontSize: 17, fontWeight: 400, color: 'var(--primary-text)' }}>{label}</span>
    <DimeToggle checked={checked} onChange={onChange} label={label} />
  </div>
);

export const FormNote: React.FC<{ error?: boolean; children: React.ReactNode }> = ({ error, children }) => (
  <div style={{ padding: '0 16px', fontSize: 15, fontWeight: 500, color: error ? 'var(--alert-red)' : 'var(--subtitle-text)' }}>
    {children}
  </div>
);

const rowLabel: React.CSSProperties = { fontSize: 17, fontWeight: 500, color: 'var(--subtitle-text)', whiteSpace: 'nowrap' };

/** Input props that show thousands marks while [value] stays a plain "1234.5". */
function useGroupedInput(value: string, onChange: (next: string) => void, allowNegative: boolean) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && caret.current != null && document.activeElement === el) {
      let left = caret.current;
      let i = 0;
      while (i < el.value.length && left > 0) if (el.value[i++] !== ',') left--;
      el.setSelectionRange(i, i);
    }
    caret.current = null;
  });
  return {
    ref,
    value: groupThousands(value),
    // iPhone's number pad has no minus key; AmountField offers a button for it instead.
    inputMode: 'decimal' as const,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const at = e.target.selectionStart ?? e.target.value.length;
      let raw = e.target.value;
      // A comma the person typed is their decimal mark; the others are thousands marks.
      if ((e.nativeEvent as InputEvent).data === ',' && raw[at - 1] === ',') raw = raw.slice(0, at - 1) + '.' + raw.slice(at);
      const plain = raw.replace(/,/g, '');
      if (!isAmountInput(plain, allowNegative)) return;
      caret.current = raw.slice(0, at).replace(/,/g, '').length;
      onChange(plain);
    }
  };
}

const doneOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
};

export const AmountField: React.FC<{
  label: string;
  symbol: string;
  value: string;
  onChange: (next: string) => void;
  allowNegative?: boolean;
  error?: string | null;
}> = ({ label, symbol, value, onChange, allowNegative = false, error }) => {
  const len = value.length + symbol.length;
  const font: React.CSSProperties = { fontSize: len <= 8 ? 56 : len <= 12 ? 40 : 26, fontWeight: 700, lineHeight: 1.2 };
  const input = useGroupedInput(value, onChange, allowNegative);

  return (
    <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 0', cursor: 'text' }}>
      <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--subtitle-text)' }}>{label}</span>
      <span className="row" style={{ height: 72, maxWidth: '100%', justifyContent: 'center' }}>
        <span style={{ ...font, color: 'var(--subtitle-text)', whiteSpace: 'pre' }}>{symbol}</span>
        <span style={{ display: 'inline-grid', minWidth: 30, ...font }}>
          <span aria-hidden style={{ gridArea: '1 / 1', whiteSpace: 'pre', color: 'var(--primary-text)', opacity: value ? 0 : 0.3 }}>
            {input.value || '0'}
          </span>
          <input
            {...input}
            type="text"
            size={1}
            aria-label={label}
            autoComplete="off"
            enterKeyHint="done"
            onKeyDown={doneOnEnter}
            className="dime-bare-input"
            style={{ gridArea: '1 / 1', width: 'calc(100% + 3px)', font: 'inherit' }}
          />
        </span>
      </span>
      {allowNegative && (
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => onChange(value.startsWith('-') ? value.slice(1) : `-${value}`)}
          style={{ minHeight: 44, padding: '0 16px', fontSize: 15, fontWeight: 600, color: 'var(--subtitle-text)' }}
        >
          {value.startsWith('-') ? 'Make Positive' : 'Make Negative'}
        </button>
      )}
      {error && <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--alert-red)', textAlign: 'center' }}>{error}</span>}
    </label>
  );
};

export const TextRow: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** An amount, with thousands marks. */
  numeric?: boolean;
  digits?: boolean;
  allowNegative?: boolean;
  maxLength?: number;
}> = ({ label, value, onChange, placeholder, numeric = false, digits = false, allowNegative = false, maxLength }) => {
  const grouped = useGroupedInput(value, onChange, allowNegative);
  const plain = {
    value,
    inputMode: (digits ? 'numeric' : 'text') as 'numeric' | 'text',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)
  };
  return (
    <label className="dime-form-row" style={{ cursor: 'text' }}>
      <span style={rowLabel}>{label}</span>
      <input
        {...(numeric ? grouped : plain)}
        type="text"
        autoComplete="off"
        enterKeyHint="done"
        onKeyDown={doneOnEnter}
        maxLength={maxLength}
        placeholder={placeholder}
        className="dime-bare-input"
        style={{ flex: 1, marginLeft: 16, textAlign: 'right', fontSize: 17, fontWeight: 600, height: 44 }}
      />
    </label>
  );
};

export const DropdownRow: React.FC<{
  label: string;
  value: string;
  above?: boolean;
  children: (close: () => void) => React.ReactNode;
}> = ({ label, value, above = false, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="dime-form-row" aria-haspopup="menu" onClick={() => setOpen(true)}>
        <span style={rowLabel}>{label}</span>
        <span
          className="ellipsis"
          style={{ flex: 1, marginLeft: 12, textAlign: 'right', fontSize: 17, fontWeight: 600, color: 'var(--primary-text)' }}
        >
          {value}
        </span>
        <DimeIcon name="ic_sf_chevron_up_chevron_down" size={13} color="var(--subtitle-text)" style={{ marginLeft: 6 }} />
      </button>
      {open && (
        <GlassPopoverMenu align="end" above={above} onDismiss={() => setOpen(false)}>
          {children(() => setOpen(false))}
        </GlassPopoverMenu>
      )}
    </div>
  );
};

export const DateRow: React.FC<{
  label: string;
  date: number | null;
  onClick: () => void;
  onClear?: () => void;
}> = ({ label, date, onClick, onClear }) => {
  const clearable = date != null && onClear != null;
  return (
    <div className="row dime-form-row" style={{ padding: clearable ? '0 4px 0 16px' : '0 16px' }}>
      <button type="button" className="row" style={{ flex: 1, minHeight: 56 }} onClick={onClick}>
        <span style={rowLabel}>{label}</span>
        <span style={{ flex: 1, paddingLeft: 12, textAlign: 'right', fontSize: 17, fontWeight: 600, color: date != null ? 'var(--primary-text)' : 'var(--subtitle-text)' }}>
          {date != null ? formatFullDate(date) : 'None'}
        </span>
        {!clearable && <DimeIcon name="ic_sf_calendar" size={16} color="var(--subtitle-text)" style={{ marginLeft: 8 }} />}
      </button>
      {clearable && (
        <button type="button" aria-label="Clear date" onClick={onClear} style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <DimeIcon name="ic_sf_xmark" size={13} color="var(--subtitle-text)" />
        </button>
      )}
    </div>
  );
};

/** "Icon" row that opens the emoji picker under it. */
export const EmojiRow: React.FC<{ emoji: string; choices: string[]; onPick: (e: string) => void }> = ({ emoji, choices, onPick }) => {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="dime-form-row" title="Choose icon" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span style={rowLabel}>Icon</span>
        <span className="row" style={{ fontSize: 20, gap: 8 }}>
          {emoji}
          <DimeIcon name="ic_sf_chevron_down" size={13} color="var(--subtitle-text)" style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }} />
        </span>
      </button>
      {open && (
        <div style={{ padding: '4px 16px 16px' }}>
          <EmojiPicker selected={emoji} emojis={choices} onSelect={onPick} />
        </div>
      )}
    </div>
  );
};

/** Who pays, or where money goes; [noneLabel] is the choice that touches no account. */
/** The choice of no account, wherever money could come from or go to one. */
export const NO_ACCOUNT = 'No Account';

export const AccountDropdown: React.FC<{
  label: string;
  accounts: Account[];
  selectedId: number | null;
  noneLabel?: string;
  /** Said under the "none" choice in the menu: what choosing it leaves out. */
  noneDetail?: string;
  balance?: (v: number) => string;
  onSelect: (id: number | null) => void;
}> = ({ label, accounts, selectedId, noneLabel = NO_ACCOUNT, noneDetail, balance, onSelect }) => {
  const account = accounts.find((a) => a.id === selectedId);
  return (
    <DropdownRow label={label} value={account ? `${account.type.emoji} ${account.name}` : noneLabel} above>
      {(close) => (
        <>
          {accounts.map((a) => (
            <GlassPopoverRow
              key={a.id}
              title={a.name}
              selected={a.id === account?.id}
              detail={balance?.(a.balance)}
              icon={a.type.emoji}
              onClick={() => { close(); onSelect(a.id); }}
            />
          ))}
          <GlassPopoverRow title={noneLabel} subtitle={noneDetail} selected={!account} onClick={() => { close(); onSelect(null); }} />
        </>
      )}
    </DropdownRow>
  );
};

export const DeleteDialog: React.FC<{
  title: string;
  message: string;
  confirmLabel?: string;
  onDismiss: () => void;
  onDelete: () => void;
  children?: React.ReactNode;
}> = ({ title, message, confirmLabel = 'Delete', onDismiss, onDelete, children }) => (
  <DimeAlertDialog title={title} onDismiss={onDismiss} dismissLabel="Cancel" confirmLabel={confirmLabel} destructive onConfirm={onDelete}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>{message}</div>
      {children}
    </div>
  </DimeAlertDialog>
);

export const DimeDatePickerDialog: React.FC<{
  date: number | null;
  startWeekOnMonday: boolean;
  maxDate?: number | null;
  onDismiss: () => void;
  onSelect: (date: number) => void;
}> = ({ date, startWeekOnMonday, maxDate, onDismiss, onSelect }) => {
  const [picked, setPicked] = useState(date);
  return (
    <DimeAlertDialog
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Select"
      onConfirm={() => {
        if (picked != null) onSelect(picked);
        onDismiss();
      }}
    >
      <DimeCalendar start={picked} maxDate={maxDate} startWeekOnMonday={startWeekOnMonday} onPick={(d) => setPicked(d)} />
    </DimeAlertDialog>
  );
};

export const DimeChoicePill: React.FC<{ label: string; selected: boolean; onClick: () => void }> = ({ label, selected, onClick }) => (
  <button type="button" aria-pressed={selected} className={`dime-choice-pill ${selected ? 'selected' : ''}`} onClick={onClick}>
    {label}
  </button>
);

export const DayHeader: React.FC<{ title: string; total: string; style?: React.CSSProperties }> = ({ title, total, style }) => (
  <div className="dime-day-header" style={style}>
    <div className="dime-day-header-row">
      <span>{title}</span>
      <span>{total}</span>
    </div>
    <div className="dime-day-header-rule-wrap">
      <div className="dime-day-header-rule" />
    </div>
  </div>
);

/**
 * A transaction's icon, title, subtitle and amount. Upcoming rows ([future]) are greyed out. With [onSwipeDelete],
 * swiping left reveals a delete button: letting go past a fifth of the screen asks first (`confirmed` false), and
 * past 42 % slides the row away and deletes straight away (`confirmed` true).
 */
export const TransactionRow: React.FC<{
  title: string;
  subtitle: string;
  amount: string;
  amountColor: string;
  icon: React.ReactNode;
  future?: boolean;
  onClick: () => void;
  onSwipeDelete?: (confirmed: boolean) => void;
}> = ({ title, subtitle, amount, amountColor, icon, future = false, onClick, onSwipeDelete }) => {
  const [offset, setOffset] = useState(0);
  const [settling, setSettling] = useState(false);
  const drag = useRef<{ x: number; y: number; id: number; active: boolean } | null>(null);
  const moved = useRef(false);
  const width = () => Math.max(1, window.innerWidth);
  const asks = Math.abs(offset) > width() * 0.2;
  const deletes = Math.abs(offset) > width() * 0.42;
  const lastStage = useRef(0);
  const stage = deletes ? 2 : asks ? 1 : 0;
  useEffect(() => {
    if (stage > lastStage.current && navigator.vibrate) navigator.vibrate(stage === 2 ? 12 : 6);
    lastStage.current = stage;
  }, [stage]);

  const handlers = onSwipeDelete ? {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, active: false };
      moved.current = false;
      setSettling(false);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.active) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; }
        if (dx < -10 && Math.abs(dx) > Math.abs(dy)) {
          d.active = true;
          moved.current = true;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer already went away */ }
        } else return;
      }
      setOffset(Math.min(0, dx));
    },
    onPointerUp: () => {
      const d = drag.current;
      drag.current = null;
      if (!d?.active) return;
      setSettling(true);
      const distance = Math.abs(offset);
      if (distance > width() * 0.42) {
        setOffset(-width());
        window.setTimeout(() => onSwipeDelete(true), 300);
      } else {
        if (distance > width() * 0.2) onSwipeDelete(false);
        setOffset(0);
      }
    },
    onPointerCancel: () => {
      drag.current = null;
      setSettling(true);
      setOffset(0);
    }
  } : {};

  const reveal = Math.min(1, Math.abs(offset) / (width() * 0.2));
  return (
    <div style={{ position: 'relative' }}>
      {onSwipeDelete && offset !== 0 && (
        <span
          aria-hidden
          style={{
            position: 'absolute', right: 10, top: '50%', width: 44, height: 44, marginTop: -22, borderRadius: 999,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: deletes ? 'color-mix(in srgb, var(--alert-red) 35%, transparent)' : 'var(--glass-tint)',
            color: deletes ? 'var(--alert-red)' : 'var(--primary-text)',
            opacity: reveal,
            transform: `translateX(${Math.max(0, 66 + offset)}px) scale(${(0.6 + 0.4 * reveal) * (deletes ? 1.08 : 1)})`,
            transition: 'transform 0.2s cubic-bezier(.3,1.4,.5,1), background 0.15s'
          }}
        >
          <DimeIcon name={deletes ? 'ic_sf_trash_fill' : 'ic_sf_trash'} size={20} />
        </span>
      )}
      <button
        type="button"
        className="dime-tx-row"
        onClick={() => { if (!moved.current) onClick(); moved.current = false; }}
        style={{
          transform: offset ? `translateX(${offset}px)` : undefined,
          transition: settling ? 'transform 0.3s ease' : undefined,
          touchAction: onSwipeDelete ? 'pan-y' : undefined
        }}
        {...handlers}
      >
        {icon}
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="ellipsis" style={{ fontSize: 17, fontWeight: 500, color: future ? 'var(--subtitle-text)' : 'var(--primary-text)' }}>{title}</span>
          <span className="ellipsis" style={{ fontSize: 15, fontWeight: 500, color: future ? 'var(--lighter-text)' : 'var(--subtitle-text)' }}>{subtitle}</span>
        </span>
        <span style={{ fontSize: amount.length > 15 ? 13 : 17, fontWeight: 600, whiteSpace: 'nowrap', color: future ? 'var(--subtitle-text)' : amountColor }}>{amount}</span>
      </button>
    </div>
  );
};

/** Makes a category, or edits [editing]. */
export const NewCategoryDialog: React.FC<{
  initialType: TransactionType;
  editing?: Category | null;
  onDismiss: () => void;
  onSave: (c: Omit<Category, 'id'> & { id?: number }) => void;
}> = ({ initialType, editing, onDismiss, onSave }) => {
  const [name, setName] = useState(editing?.name ?? '');
  const [type, setType] = useState<TransactionType>(editing?.type ?? initialType);
  const [emoji, setEmoji] = useState(editing?.emoji ?? (initialType === 'INCOME' ? '💰' : '🍔'));
  const [colorHex, setColorHex] = useState(editing?.colorHex ?? CATEGORY_COLORS[0]);
  return (
    <DimeAlertDialog
      title={editing ? 'Edit Category' : 'New Category'}
      onDismiss={onDismiss}
      dismissLabel="Cancel"
      confirmLabel="Save"
      confirmDisabled={!name.trim()}
      onConfirm={() => onSave({ id: editing?.id, name: name.trim(), emoji, colorHex, type, isDefault: editing?.isDefault ?? false, systemKey: editing?.systemKey ?? null })}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {!editing && (
          <div style={{ textAlign: 'center' }}>
            <GlassSegmentedPicker value={type} options={[['EXPENSE', 'Expense'], ['INCOME', 'Income']]} onSelect={setType} />
          </div>
        )}
        <div className="row" style={{ gap: 12 }}>
          <CategoryEmojiTile emoji={emoji} colorHex={colorHex} size={48} isSelected />
          <input className="dime-textfield" style={{ flex: 1 }} placeholder="Name" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <EmojiPicker selected={emoji} onSelect={setEmoji} emojis={QUICK_EMOJIS} rows={2} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span style={{ fontSize: 15 }}>Color</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {CATEGORY_COLORS.slice(0, 16).map((c, i) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${i + 1}`}
                aria-pressed={c === colorHex}
                onClick={() => setColorHex(c)}
                style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <span style={{ width: 36, height: 36, borderRadius: 999, background: argbToCss(c), border: c === colorHex ? '2.5px solid var(--primary-text)' : 'none' }} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </DimeAlertDialog>
  );
};

/** The last whole emoji in [text] that isn't plain letters or digits. */
function lastEmoji(text: string): string | null {
  const parts = 'Segmenter' in Intl
    ? Array.from(new (Intl as any).Segmenter().segment(text), (s: any) => s.segment as string)
    : Array.from(text);
  return parts.reverse().find((p) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(p)) ?? null;
}

export const EmojiPicker: React.FC<{
  selected: string;
  onSelect: (emoji: string) => void;
  emojis?: string[];
  rows?: number;
}> = ({ selected, onSelect, emojis = QUICK_EMOJIS, rows = 1 }) => {
  const size = Math.ceil(emojis.length / rows);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label className="dime-textfield" style={{ display: 'flex', flexDirection: 'column', padding: '8px 16px' }}>
        <span style={{ fontSize: 12, color: 'var(--subtitle-text)' }}>Emoji (tap to pick from keyboard)</span>
        <input
          className="dime-bare-input"
          style={{ fontSize: 17 }}
          value={selected}
          onChange={(e) => {
            const typed = e.target.value.startsWith(selected) ? e.target.value.slice(selected.length) : e.target.value.replace(selected, '');
            const next = lastEmoji(typed);
            if (next) onSelect(next);
          }}
        />
      </label>
      <div className="hscroll" style={{ flexDirection: 'column' }}>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} style={{ display: 'flex', gap: 8 }}>
            {emojis.slice(r * size, (r + 1) * size).map((em) => (
              <button
                key={em}
                type="button"
                aria-pressed={selected === em}
                onClick={() => onSelect(em)}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  fontSize: 20,
                  flexShrink: 0,
                  background: selected === em ? 'var(--dark-bg)' : 'var(--glass-tint)'
                }}
              >
                {em}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export const MonthDayGrid: React.FC<{
  selected: number;
  onPick: (day: number) => void;
}> = ({ selected, onPick }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, padding: '8px 12px' }}>
    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
      const picked = d === selected;
      return (
        <div key={d} style={{ display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={() => onPick(d)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 999,
              background: picked ? 'var(--dark-bg)' : 'transparent',
              color: picked ? 'var(--light-icon)' : 'var(--primary-text)',
              fontSize: 17,
              fontWeight: 500
            }}
          >
            {d}
          </button>
        </div>
      );
    })}
  </div>
);

// ---- TitleMenu (TitleMenu.kt): a page's title that is also its menu, a chevron beside it ----

export function TitleMenu<T extends string>({
  page,
  title,
  selection,
  options,
  onSelect
}: {
  page: string;
  title: string;
  selection: T;
  options: [T, string][];
  onSelect: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: 'relative', minWidth: 0 }}>
      <button
        type="button"
        aria-label={`${page}, ${title}`}
        aria-haspopup="menu"
        className="row"
        onClick={() => setOpen(true)}
        style={{ height: 44, gap: 8, color: 'var(--primary-text)', maxWidth: '100%' }}
      >
        <span role="heading" aria-level={1} className="ellipsis" style={{ fontSize: 28, fontWeight: 600 }}>{title}</span>
        <DimeIcon name="ic_sf_chevron_down" size={16} />
      </button>
      {open && (
        <GlassPopoverMenu align="start" onDismiss={() => setOpen(false)}>
          {options.map(([value, label]) => (
            <GlassPopoverRow key={value} title={label} selected={value === selection} onClick={() => { setOpen(false); onSelect(value); }} />
          ))}
        </GlassPopoverMenu>
      )}
    </div>
  );
}
