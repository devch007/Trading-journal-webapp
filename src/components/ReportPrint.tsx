import React from 'react';
import { format, isSameDay } from 'date-fns';
import { Logo } from './Logo';
import type { CoachTrade } from '../lib/coachContext';
import type { Takeaway } from '../lib/weeklyReport';

/** Extra pieces of the weekly report. They use the report's own card look, on screen and on paper. */

const usd = (v: number, digits = 2) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

/** Masthead that only shows on paper */
export function PrintHeader({ name, sub, title = 'Weekly report' }: { name: string; label: string; sub: string; title?: string }) {
  return (
    <div className="rp-printonly rp-mast">
      <div className="flex items-center gap-2.5">
        <Logo size={34} />
        <div><div className="text-[17px]" style={{ fontWeight: 650, letterSpacing: '-.01em' }}>TradeX</div><div className="ink-label">{title}</div></div>
      </div>
      <div className="text-right">
        <div className="text-[12.5px]" style={{ fontWeight: 550 }}>{name}</div>
        <div className="text-[11px] ink-t3">{sub} · printed {format(new Date(), 'MMM d, yyyy')}</div>
      </div>
    </div>
  );
}

/** Running total through the week, one step per trade */
export function WeekCurve({ rows, dense }: { rows: CoachTrade[]; dense?: boolean }) {
  const W = 700, H = 170, L = 52, R = 10, T = 12, B = 22;
  let eq = 0;
  const pts = [0, ...rows.map(t => (eq += t.pnl))];
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const x = (i: number) => L + (i / Math.max(1, pts.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / span) * (H - T - B);
  const marks: { i: number; label: string }[] = [];
  // A month has too many days to name each one: the day number is shown, and only where there is room
  rows.forEach((t, i) => {
    if (i !== 0 && isSameDay(t.at, rows[i - 1].at)) return;
    if (dense && marks.length && x(i) - x(marks[marks.length - 1].i) < 26) return;
    marks.push({ i, label: format(t.at, dense ? 'd' : 'EEE') });
  });
  const line = pts.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const end = pts[pts.length - 1];
  const col = end >= 0 ? 'var(--i-up)' : 'var(--i-down)';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" role="img" aria-label="Running total, trade by trade">
      {[hi, lo].filter((v, i, a) => a.indexOf(v) === i && v !== 0 && Math.abs(y(v) - y(0)) >= 13).map(v => (
        <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--i-line)" strokeWidth="1" strokeDasharray="2 4" /><text x={L - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--i-tx-3)">{usd(v, 0)}</text></g>
      ))}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--i-line-2)" strokeWidth="1" />
      <text x={L - 8} y={y(0) + 3.5} textAnchor="end" fontSize="10" fill="var(--i-tx-3)">$0</text>
      {marks.map(m => <text key={m.i} x={x(m.i) + 2} y={H - 6} fontSize="10" fill="var(--i-tx-3)">{m.label}</text>)}
      <polygon points={`${x(0)},${y(0)} ${line} ${x(pts.length - 1)},${y(0)}`} fill={col} opacity=".1" />
      <polyline points={line} fill="none" stroke={col} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.length <= 60 && pts.slice(1).map((v, i) => <circle key={i} cx={x(i + 1)} cy={y(v)} r="2.6" fill={rows[i].pnl >= 0 ? 'var(--i-up)' : 'var(--i-panel)'} stroke={rows[i].pnl >= 0 ? 'var(--i-up)' : 'var(--i-down)'} strokeWidth="1.4" />)}
    </svg>
  );
}

function Column({ title, tone, items }: { title: string; tone: Takeaway['tone']; items: Takeaway[] }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      <div className="ink-label mb-2.5">{title}</div>
      <div className="space-y-2.5">
        {items.map(t => <div key={t.id} className="ink-note" data-tone={tone}><i /><div className="min-w-0 flex-1 text-[13px]" style={{ color: 'var(--i-tx)' }}>{t.text}</div></div>)}
      </div>
    </div>
  );
}

/** What worked, what cost money, and what is worth knowing */
export function Takeaways({ items }: { items: Takeaway[] }) {
  const good = items.filter(t => t.tone === 'good'), bad = items.filter(t => t.tone === 'warn'), info = items.filter(t => t.tone === 'info');
  return (
    <div className="space-y-5">
      <div className={`grid gap-x-8 gap-y-5 ${good.length && bad.length ? 'sm:grid-cols-2 rp-cols2' : ''}`}>
        <Column title="What worked" tone="good" items={good} />
        <Column title="What cost you" tone="warn" items={bad} />
      </div>
      <Column title="Worth knowing" tone="info" items={info} />
    </div>
  );
}

/** Every trade of the week with a running total. Shown on paper. */
export function TradeLog({ rows }: { rows: CoachTrade[] }) {
  let running = 0;
  return (
    <table className="rp-log w-full">
      <thead><tr><th>#</th><th>When</th><th>Market</th><th>Side</th><th>Size</th><th>Setup and tags</th><th className="r">P&L</th><th className="r">Total</th></tr></thead>
      <tbody>
        {rows.map((t, i) => {
          running += t.pnl;
          const what = [t.setup, ...t.tags, ...t.mistakes].filter(Boolean).join(', ');
          return (
            <tr key={t.id}>
              <td className="ink-t3">{i + 1}</td><td>{format(t.at, 'EEE d, HH:mm')}</td><td style={{ fontWeight: 550 }}>{t.symbol}</td><td>{t.long ? 'Long' : 'Short'}</td>
              <td>{t.size || '–'}</td><td className="what ink-t2">{what || '–'}</td>
              <td className="r" style={{ fontWeight: 550, color: t.pnl > 0 ? 'var(--i-up)' : t.pnl < 0 ? 'var(--i-down)' : undefined }}>{usd(t.pnl)}</td><td className="r ink-t2">{usd(running)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
