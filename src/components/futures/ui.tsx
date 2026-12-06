import React, { useEffect, useId, useRef } from "react";
import { motion, animate, AnimatePresence } from "motion/react";
import { play } from "../../lib/sound";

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

/** Sticky page header used by every page: mobile menu, title, optional middle and right content */
export function PageHeader({ title, sub, middle, children }: { title: React.ReactNode; sub?: React.ReactNode; middle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="ink-header">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-[72px] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button className="ink-icon-btn md:hidden -ml-1.5 shrink-0" onClick={() => document.dispatchEvent(new CustomEvent('toggleMobileSidebar'))} aria-label="Menu">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <div className="min-w-0">
            <h1 className="ink-title ink-grad truncate">{title}</h1>
            {sub && <p className="text-[12.5px] ink-t3 truncate mt-0.5 hidden sm:block">{sub}</p>}
          </div>
        </div>
        {middle && <div className="min-w-0 overflow-x-auto no-scrollbar">{middle}</div>}
        <div className="flex items-center gap-2 shrink-0">{children}</div>
      </div>
    </header>
  );
}

/** Centered dialog with the ink look. Closes on Escape and on a click outside. */
export function Modal({ open, onClose, title, sub, children, footer, width = 520 }: { open: boolean; onClose: () => void; title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    play('open');
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <div className="ink fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'transparent' }}>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 ink-backdrop" onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" initial={{ opacity: 0, y: 18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }} transition={{ duration: 0.32, ease: EASE }}
            className="ink-overlay relative w-full flex flex-col max-h-[92dvh] max-sm:rounded-b-none" style={{ maxWidth: width }}>
            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5 pb-4 shrink-0">
              <div className="min-w-0"><h2 className="text-[17px]">{title}</h2>{sub && <p className="text-[12.5px] ink-t3 mt-1">{sub}</p>}</div>
              <button className="ink-icon-btn shrink-0 -mr-1.5 -mt-1" onClick={onClose} aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
            </div>
            <div className="px-5 sm:px-6 pb-5 overflow-y-auto ink-scroll min-h-0">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-4 border-t shrink-0" style={{ borderColor: 'var(--i-line)' }}>{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** On/off switch */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="ink-switch" onClick={() => onChange(!on)} />;
}

/** Friendly empty state for a card or a page */
export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="py-12 px-6 text-center">
      <h3 className="text-[16px]">{title}</h3>
      {children && <p className="text-[13px] ink-t3 mt-1.5 max-w-md mx-auto">{children}</p>}
      {action && <div className="flex items-center justify-center gap-2 mt-5">{action}</div>}
    </div>
  );
}
