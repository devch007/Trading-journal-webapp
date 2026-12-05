import React, { useEffect, useId, useRef } from "react";
import { motion, animate } from "motion/react";

export const EASE = [0.2, 0.9, 0.3, 1] as const;

export const money = (v: number, digits = 2) =>
  `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const tone = (v: number) => (v > 0 ? 'ink-up' : v < 0 ? 'ink-down' : '');
export const signed = (v: number, suffix = '') => `${v > 0 ? '+' : ''}${v}${suffix}`;

export function fmtDuration(mins: number) {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60); const m = Math.round(mins % 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

/** Staggered entrance used by every card */
export function Rise({ i = 0, className, children }: { i?: number; className?: string; children: React.ReactNode }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: i * 0.05, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** Animated number that eases to its new value */
export function CountUp({ value, format, duration = 0.6 }: { value: number; format: (v: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useEffect(() => {
    const controls = animate(prev.current, value, { duration, ease: EASE, onUpdate: v => { if (ref.current) ref.current.textContent = format(v); } });
    prev.current = value;
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span ref={ref}>{format(value)}</span>;
}

/** Segmented control with a sliding pill */
export function Seg<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; className?: string }) {
  const id = useId();
  return (
    <div className={`ink-seg ${className || ''}`} role="tablist">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} data-on={value === v} onClick={() => onChange(v)}>
          {value === v && <motion.span layoutId={`seg-${id}`} className="ink-seg-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className || ''}`}>
      <span className="flex items-center justify-between mb-1.5"><span className="ink-label">{label}</span>{hint && <span className="text-[10px] ink-t4">{hint}</span>}</span>
      {children}
    </label>
  );
}

export function SideChip({ direction }: { direction: 'LONG' | 'SHORT' | string }) {
  return <span className={`ink-chip ${direction === 'LONG' ? 'ink-chip-up' : 'ink-chip-down'}`}>{direction === 'LONG' ? 'Long' : 'Short'}</span>;
}

/** Gradient fill for chart marks: a bright tip at the value end that fades toward the baseline */
export const grad = (color: string, to: 'top' | 'bottom' | 'left' | 'right' = 'top') =>
  `linear-gradient(to ${to}, color-mix(in srgb, ${color} 14%, transparent), color-mix(in srgb, ${color} 62%, transparent) 55%, ${color})`;
/** Soft glow under a chart mark */
export const glow = (color: string, px = 14) => `0 0 ${px}px color-mix(in srgb, ${color} 32%, transparent)`;
