import React, { useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Pencil, Shield } from 'lucide-react';
import { CountUp, EASE, Field, Modal, grad } from './futures/ui';

export interface GoalCardProps {
  label: string;
  current: number;
  target: number;
  unit?: string;
  prefix?: string;
  type?: 'pnl' | 'count' | 'percentage' | 'streak';
  onTargetChange: (newTarget: number) => void;
  reverse?: boolean;
  isHero?: boolean;
  sparklineData?: number[];
  bestStat?: string;
  /** Marks a card that tracks an account rule */
  isRule?: boolean;
  /** Position in the grid, used to stagger the entrance */
  index?: number;
}

const UP = 'var(--i-up)', DOWN = 'var(--i-down)', WARN = 'var(--i-warn)', IDLE = 'var(--i-tx-4)';

// ─── Derived helpers ────────────────────────────────────────────────────────

function calcPercentage(current: number, target: number, reverse: boolean): number {
  if (target === 0) return 0;
  if (reverse) {
    const used = (Math.abs(current) / Math.abs(target)) * 100;
    return Math.min(Math.max(100 - used, 0), 100);
  }
  return Math.min(Math.max((current / target) * 100, 0), 100);
}

function getColor(pct: number, reverse: boolean): string {
  if (reverse) return pct > 50 ? UP : pct > 20 ? WARN : DOWN;
  return pct === 0 ? IDLE : UP;
}

function getStatus(pct: number, reverse: boolean, current: number): { text: string; cls: string; color?: string } {
  if (reverse) {
    if (Math.abs(current) === 0 || pct > 80) return { text: 'Safe', cls: 'ink-chip-up' };
    if (pct > 50) return { text: 'Under limit', cls: '' };
    if (pct > 0) return { text: 'Near limit', cls: '', color: WARN };
    return { text: 'Limit hit', cls: 'ink-chip-down' };
  }
  if (pct === 0) return { text: 'Not started', cls: '' };
  if (pct < 50) return { text: 'In progress', cls: '' };
  if (pct < 80) return { text: 'On track', cls: '' };
  if (pct < 100) return { text: 'Nearly there', cls: 'ink-chip-up' };
  return { text: 'Reached', cls: 'ink-chip-up' };
}

function getNote(label: string, pct: number, reverse: boolean, current: number): string {
  const l = label.toLowerCase();
  const isPnl = l.includes('p&l') || l.includes('pnl');
  if (reverse) {
    if (Math.abs(current) === 0) return 'Nothing used yet.';
    if (pct <= 0) return 'You are at your limit. Stop here.';
    if (pct < 20) return 'Close to your limit. Slow down.';
    return 'Inside your limit.';
  }
  if (pct === 0) {
    if (isPnl) return 'No profit booked yet.';
    if (l.includes('win rate')) return 'Waiting for your first win.';
    if (l.includes('journal')) return 'Add notes to a trade to count it.';
    if (l.includes('trade')) return 'No trades yet.';
    return 'Not started.';
  }
  if (pct >= 100) return isPnl ? 'Target reached. Consider stopping here.' : 'Target reached.';
  if (pct >= 80) return 'Nearly there.';
  if (pct >= 50) return 'Past halfway.';
  return 'Under way.';
}

function formatValue(val: number, type: string, prefix: string, unit: string): string {
  if (type === 'percentage') return `${Math.abs(val).toFixed(1)}%`;
  if (type === 'pnl') {
    const absStr = Math.abs(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${val >= 0 ? '+' : '-'}$${absStr}`;
  }
  if (type === 'streak') return `${Math.floor(Math.abs(val))} days`;
  if (prefix === 'x') return `${Math.abs(val).toFixed(2)}×`;
  return `${prefix}${Math.floor(Math.abs(val))}${unit}`;
}

function formatTarget(val: number, type: string, prefix: string, unit: string): string {
  if (type === 'pnl') return `$${Math.abs(val).toLocaleString()}`;
  if (type === 'percentage') return `${Math.abs(val)}%`;
  if (prefix === 'x') return `${Math.abs(val)}×`;
  return `${Math.abs(val)}${unit}`;
}

// ─── Sparkline ───────────────────────────────────────────────────────────────

function Sparkline({ data }: { data: number[] }) {
  const gid = `gs${useId().replace(/:/g, '')}`;
  if (data.length < 2) return null;
  const W = 120, H = 44;
  const min = Math.min(...data), max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * W},${H - ((v - min) / range) * (H - 6) - 3}`).join(' ');
  const color = data.reduce((s, v) => s + v, 0) >= 0 ? UP : DOWN;
  return (
    <div className="hidden sm:block shrink-0 text-right">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: color, stopOpacity: 0.28 }} />
            <stop offset="1" style={{ stopColor: color, stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        <polygon points={`0,${H} ${pts} ${W},${H}`} fill={`url(#${gid})`} />
        <polyline points={pts} fill="none" style={{ stroke: color }} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="ink-label block mt-1">Last 7 days</span>
    </div>
  );
}

// ─── Progress ring ───────────────────────────────────────────────────────────

function Ring({ pct, color, size }: { pct: number; color: string; size: number }) {
  const gid = `gr${useId().replace(/:/g, '')}`;
  const r = 42, c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: color, stopOpacity: 1 }} />
            <stop offset="1" style={{ stopColor: color, stopOpacity: 0.35 }} />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--i-chip)" strokeWidth="8" />
        {pct > 0 && (
          <motion.circle
            cx="50" cy="50" r={r} fill="none" stroke={`url(#${gid})`} strokeWidth="8" strokeLinecap="round"
            initial={{ strokeDasharray: `0 ${c}` }}
            animate={{ strokeDasharray: `${(pct / 100) * c} ${c}` }}
            transition={{ duration: 0.8, delay: 0.1, ease: EASE }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="ink-num leading-none" style={{ fontSize: size >= 88 ? 20 : 15 }}>
          <CountUp value={pct} format={v => `${Math.round(v)}%`} />
        </span>
      </div>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export const GoalCard: React.FC<GoalCardProps> = ({
  label, current, target, unit = '', prefix = '', type = 'count',
  onTargetChange, reverse = false, isHero = false, sparklineData, bestStat, isRule = false, index = 0,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState('');
  const [flash, setFlash] = useState(false);
  const celebrated = useRef(false);

  const pct = calcPercentage(current, target, reverse);
  const color = getColor(pct, reverse);
  const status = getStatus(pct, reverse, current);
  const isAchieved = !reverse && pct >= 100;
  const parsed = parseFloat(editValue);
  const valid = !isNaN(parsed);

  // A brief highlight the first time the target is reached
  useEffect(() => {
    if (isAchieved && !celebrated.current) {
      celebrated.current = true;
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 1200);
      return () => clearTimeout(t);
    }
    if (!isAchieved) celebrated.current = false;
  }, [isAchieved]);

  const openEdit = () => { setEditValue(String(Math.abs(target))); setIsEditing(true); };
  const handleSave = () => {
    if (!valid) return;
    onTargetChange(reverse && parsed > 0 ? -parsed : parsed);
    setIsEditing(false);
  };

  const symbol = type === 'pnl' ? '$' : type === 'percentage' ? '%' : prefix === 'x' ? '×' : unit.trim();

  // The dialog sits beside the card, not inside it, so the card's hover transform cannot trap it
  return (
    <>
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.05, ease: EASE }}
      className={`ink-card ink-lift relative overflow-hidden p-5 sm:p-6 flex flex-col gap-5 ${isHero ? 'md:col-span-2' : ''}`}
    >
      <AnimatePresence>
        {flash && (
          <motion.span
            initial={{ opacity: 0.16 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: EASE }}
            className="absolute inset-0 pointer-events-none" style={{ background: UP }}
          />
        )}
      </AnimatePresence>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[14px] min-w-0 truncate inline-flex items-center gap-2">
          {isRule && <Shield className="w-3.5 h-3.5 shrink-0 ink-t3" />}
          <span className="truncate">{label}</span>
        </h3>
        <span className={`ink-chip shrink-0 ${status.cls}`} style={status.color ? { color: status.color, background: `color-mix(in srgb, ${status.color} 10%, transparent)`, borderColor: `color-mix(in srgb, ${status.color} 22%, transparent)` } : undefined}>
          {status.text}
        </span>
      </div>

      <div className="flex items-center gap-4 sm:gap-5">
        <Ring pct={pct} color={color} size={isHero ? 96 : 72} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className={`ink-num leading-none ${isHero ? 'text-[32px] sm:text-[38px]' : 'text-[26px]'}`}>
              <CountUp value={current} format={v => formatValue(v, type, prefix, unit)} />
            </span>
            <span className="text-[12.5px] ink-t3 ink-tnum">{reverse ? 'limit' : 'of'} {formatTarget(target, type, prefix, unit)}</span>
          </div>
          <p className="text-[12.5px] ink-t3 mt-2 leading-snug">{getNote(label, pct, reverse, current)}</p>
          {isHero && bestStat && <p className="text-[12px] ink-t2 ink-tnum mt-1">{bestStat}</p>}
        </div>
        {isHero && sparklineData && sparklineData.length > 1 && <Sparkline data={sparklineData} />}
      </div>

      <div className="mt-auto">
        <div className="ink-track">
          <motion.div
            className="h-full rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.8, ease: EASE }}
            style={{ background: grad(color, 'right') }}
          />
        </div>
        <div className="flex items-center justify-between gap-3 mt-3">
          <span className="text-[11.5px] ink-t3">{reverse ? `${Math.round(pct)}% of your room left` : `${Math.round(pct)}% of target`}</span>
          <button type="button" className="ink-btn-ghost ink-btn-sm" onClick={openEdit}>
            <Pencil className="w-3 h-3" /> Edit target
          </button>
        </div>
      </div>
    </motion.div>

      <Modal
        open={isEditing}
        onClose={() => setIsEditing(false)}
        title={`Edit ${reverse ? 'limit' : 'target'}`}
        sub={label}
        width={400}
        footer={<>
          <button type="button" className="ink-btn-ghost" onClick={() => setIsEditing(false)}>Cancel</button>
          <button type="button" className="ink-btn" onClick={handleSave} disabled={!valid}>Save</button>
        </>}
      >
        <Field label={reverse ? 'New limit' : 'New target'} hint={symbol || undefined}>
          <input
            autoFocus
            type="text"
            inputMode="decimal"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
            className="ink-input ink-tnum"
            placeholder="Enter a number"
          />
        </Field>
        <p className="text-[12px] ink-t3 mt-2.5">
          {reverse ? 'Enter the most you are willing to lose or use. Progress shows how much room is left.' : `Now at ${formatValue(current, type, prefix, unit)}.`}
        </p>
      </Modal>
    </>
  );
};
