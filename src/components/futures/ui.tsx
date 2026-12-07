import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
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
  // Drawn at the top of the page, so the sidebar can never cover part of it
  return createPortal(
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
    </AnimatePresence>,
    document.body
  );
}

/** On/off switch */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="ink-switch" onClick={() => onChange(!on)} />;
}

/** A small ghost chart for empty states: faint bars, a dashed curve drawing in and a spark at its end */
export function EmptyArt({ size = 132, small = false }: { size?: number; small?: boolean }) {
  const id = useId();
  const bars = [14, 22, 17, 30, 24, 38, 46];
  if (small) return (
    <svg width="54" height="26" viewBox="0 0 54 26" aria-hidden className="mx-auto mb-2 block">
      {[8, 14, 10, 19, 13, 24].map((h, i) => <rect key={i} x={i * 9 + 1} y={26 - h} width="6" height={h} rx="2" fill="rgb(var(--i-hi) / .09)" />)}
    </svg>
  );
  return (
    <div className="relative mx-auto mb-5" style={{ width: size, height: size * 0.62 }} aria-hidden>
      <span className="absolute inset-x-4 bottom-0 top-3 rounded-full" style={{ background: "var(--i-violet)", opacity: 0.16, filter: "blur(26px)" }} />
      <svg viewBox="0 0 132 82" className="relative w-full h-full block overflow-visible">
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--i-violet)" /><stop offset="1" stopColor="var(--i-up)" /></linearGradient></defs>
        <line x1="6" x2="126" y1="74" y2="74" stroke="rgb(var(--i-hi) / .14)" />
        {bars.map((h, i) => (
          <motion.rect key={i} x={12 + i * 16} width="10" rx="3" fill="rgb(var(--i-hi) / .08)" initial={{ height: 0, y: 74 }} animate={{ height: h, y: 74 - h }} transition={{ duration: 0.6, delay: 0.05 * i, ease: EASE }} />
        ))}
        <motion.path d="M10 62 C 30 60, 36 46, 52 48 S 76 30, 90 28 S 112 14, 122 10" fill="none" stroke={`url(#${id})`} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 7"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7, delay: 0.35 }} />
        <motion.circle cx="122" cy="10" r="4" fill="var(--i-up)" initial={{ scale: 0 }} animate={{ scale: [1, 1.25, 1] }} transition={{ duration: 2.2, repeat: Infinity, delay: 0.8 }} style={{ transformOrigin: "122px 10px", filter: "drop-shadow(0 0 6px var(--i-up))" }} />
      </svg>
    </div>
  );
}

/** Friendly empty state for a card or a page */
export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="py-12 px-6 text-center">
      <EmptyArt />
      <h3 className="text-[16px]">{title}</h3>
      {children && <p className="text-[13px] ink-t3 mt-1.5 max-w-md mx-auto">{children}</p>}
      {action && <div className="flex items-center justify-center gap-2 mt-5 flex-wrap">{action}</div>}
    </div>
  );
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The strip on top of one day's trades: a date tile, how many were won, each trade as a small bar and the day's result */
export function DayHeader({ day, pnls, maxAbs, lead, action }: { day: string; pnls: number[]; maxAbs: number; lead?: React.ReactNode; action?: React.ReactNode }) {
  const d = new Date(`${day}T12:00:00`);
  const net = pnls.reduce((a, b) => a + b, 0);
  const w = pnls.filter(v => v > 0).length, l = pnls.filter(v => v < 0).length;
  const c = net >= 0 ? "var(--i-up)" : "var(--i-down)";
  const rate = pnls.length ? Math.round((w / pnls.length) * 100) : 0;
  return (
    <div className="relative flex items-center gap-3 px-4 sm:px-6 py-3.5 border-b" style={{ borderColor: "var(--i-line)", background: `linear-gradient(to right, color-mix(in srgb, ${c} 11%, transparent), transparent 60%)` }}>
      {lead}
      <span className="w-11 h-11 rounded-[13px] border flex flex-col items-center justify-center shrink-0" style={{ borderColor: `color-mix(in srgb, ${c} 30%, transparent)`, background: `color-mix(in srgb, ${c} 10%, transparent)` }}>
        <span className="ink-label" style={{ fontSize: 8.5, color: c }}>{WD[d.getDay()]}</span>
        <span className="text-[15px] ink-tnum leading-none mt-0.5" style={{ fontWeight: 600, color: "var(--i-tx)" }}>{d.getDate()}</span>
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] truncate" style={{ fontWeight: 500 }}>{WDL[d.getDay()]}, {MO[d.getMonth()]} {d.getDate()}</div>
        <div className="text-[11px] ink-t3 ink-tnum mt-0.5">{pnls.length} trade{pnls.length === 1 ? "" : "s"} · {w} won · {l} lost</div>
      </div>
      <div className="hidden lg:block w-[92px] shrink-0" title={`${rate}% of trades won`}>
        <div className="flex justify-between text-[10.5px] ink-t3 ink-tnum"><span>Won</span><span style={{ color: "var(--i-tx-2)" }}>{rate}%</span></div>
        <div className="ink-track mt-1" style={{ height: 4 }}><span className="block h-full rounded-full" style={{ width: `${rate}%`, background: grad("var(--i-up)", "right") }} /></div>
      </div>
      <div className="hidden sm:flex items-center gap-[3px] shrink-0" aria-hidden>
        {[...pnls].reverse().slice(0, 24).map((v, i) => <span key={i} className="w-[5px] rounded-full" style={{ height: 6 + (Math.abs(v) / (maxAbs || 1)) * 16, background: grad(v >= 0 ? "var(--i-up)" : "var(--i-down)", "top") }} />)}
      </div>
      {action}
      <span className="text-[15px] ink-num shrink-0 px-3 py-1.5 rounded-full border text-right" style={{ color: c, borderColor: `color-mix(in srgb, ${c} 26%, transparent)`, background: `color-mix(in srgb, ${c} 10%, transparent)` }}>{money(net)}</span>
    </div>
  );
}

/** Two letters of the market in a tile tinted by the trade's result */
export function SymbolBadge({ symbol, color }: { symbol: string; color: string }) {
  return <span className="w-7 h-7 rounded-[9px] border flex items-center justify-center shrink-0 text-[10px]" aria-hidden style={{ fontWeight: 600, letterSpacing: "-0.02em", color, borderColor: `color-mix(in srgb, ${color} 24%, transparent)`, background: `color-mix(in srgb, ${color} 10%, transparent)` }}>{(symbol || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase()}</span>;
}
