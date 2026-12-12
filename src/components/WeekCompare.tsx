import React, { useEffect, useId, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CountUp, EASE, Empty, Rise, money, tone } from './futures/ui';
import { overall, type CoachTrade } from '../lib/coachContext';
import { compareHeadline, compareWeeks, dayRows, isSameWeek, shiftWeek, tradedWeeks, tradesInWeek, weekCurve, weekKey, weekLabel, weekStart, type Change, type CurvePoint } from '../lib/weeklyReport';

/**
 * Two weeks side by side: the running totals drawn over each other, the days
 * paired up, and six numbers. Week A is the one the report is on; week B is
 * picked here.
 */

const A = 'var(--i-violet)';
const B = 'var(--i-tx-3)';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const short = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v) >= 10000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : Math.round(Math.abs(v)).toLocaleString('en-US')}`;

/** Short enough for a phone column: +$3.3k */
const tiny = (v: number) => (Math.abs(v) >= 1000 ? `${v < 0 ? '-' : '+'}$${(Math.abs(v) / 1000).toFixed(1)}k` : short(v));

function Swatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return <i className="inline-block w-5 shrink-0" style={{ borderTop: `2.5px ${dashed ? 'dashed' : 'solid'} ${color}`, borderRadius: 2 }} aria-hidden />;
}

/* ------------------------------------------------------------- the chart */

function Overlay({ a, b, replay, compact }: { a: CurvePoint[]; b: CurvePoint[]; replay: string; compact?: boolean }) {
  const id = useId().replace(/:/g, '');
  // A phone gets its own, squarer drawing so the lines and labels stay readable
  const W = compact ? 440 : 1000, H = compact ? 280 : 300, L = compact ? 6 : 12, R = compact ? 58 : 70, T = 18, Bm = 30;
  const ys = [...a, ...b].map(p => p.y);
  let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  const pad = (hi - lo || 1) * 0.1; lo -= lo < 0 ? pad : 0; hi += pad;
  const x = (d: number) => L + (d / 7) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - Bm);
  const line = (pts: CurvePoint[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const area = (pts: CurvePoint[]) => `${line(pts)} L${x(pts[pts.length - 1].x).toFixed(1)},${y(0).toFixed(1)} L${x(0)},${y(0).toFixed(1)} Z`;
  const ea = a[a.length - 1], eb = b[b.length - 1];
  // End labels sit beside their dots; when the two lines finish close together they are pushed apart
  let la = y(ea.y), lb = y(eb.y);
  if (Math.abs(la - lb) < 15) { const mid = (la + lb) / 2, up = la <= lb; la = mid + (up ? -8 : 8); lb = mid + (up ? 8 : -8); }
  const draw = { duration: 1.25, ease: EASE };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`w-full h-auto ${compact ? 'block sm:hidden rp-noprint' : 'hidden sm:block rp-wide-chart'}`} role="img" aria-label="Running total of both weeks, Monday to Sunday">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={A} stopOpacity=".26" /><stop offset="1" stopColor={A} stopOpacity="0" /></linearGradient>
        <clipPath id={`c${id}`}><motion.rect key={replay} x="0" y="0" height={H} initial={{ width: 0 }} animate={{ width: W }} transition={draw} /></clipPath>
      </defs>

      {DAYS.map((d, i) => (
        <g key={d}>
          {i > 0 && <line x1={x(i)} x2={x(i)} y1={T} y2={H - Bm} stroke="var(--i-line)" strokeWidth="1" />}
          <text x={x(i + 0.5)} y={H - 9} textAnchor="middle" fontSize="11" fill="var(--i-tx-3)">{d}</text>
        </g>
      ))}
      <line x1={x(0)} x2={x(7)} y1={y(0)} y2={y(0)} stroke="var(--i-line-2)" strokeWidth="1" />

      <g clipPath={`url(#c${id})`}>
        <path d={area(a)} fill={`url(#g${id})`} />
        <path d={line(b)} fill="none" stroke={B} strokeWidth="2" strokeDasharray="5 5" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line(a)} fill="none" stroke={A} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
      </g>

      <motion.g key={replay} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.05, duration: 0.4, ease: EASE }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
        <circle cx={x(eb.x)} cy={y(eb.y)} r="4" fill="var(--i-panel)" stroke={B} strokeWidth="2" />
        <circle cx={x(ea.x)} cy={y(ea.y)} r="9" fill={A} opacity=".18" />
        <circle cx={x(ea.x)} cy={y(ea.y)} r="4.5" fill={A} />
      </motion.g>
      <motion.g key={`t${replay}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.2, duration: 0.4, ease: EASE }}>
        <text x={Math.min(x(ea.x) + 12, W - 56)} y={la + 4} fontSize="12" fontWeight="600" fill={A} style={{ fontVariantNumeric: 'tabular-nums' }}>{short(ea.y)}</text>
        <text x={Math.min(x(eb.x) + 12, W - 56)} y={lb + 4} fontSize="12" fill={B} style={{ fontVariantNumeric: 'tabular-nums' }}>{short(eb.y)}</text>
      </motion.g>
    </svg>
  );
}

/* --------------------------------------------------------------- the days */

function DayPairs({ a, b, replay }: { a: { n: number; net: number }[]; b: { n: number; net: number }[]; replay: string }) {
  const up = Math.max(0, ...a.map(d => d.net), ...b.map(d => d.net));
  const down = Math.max(0, ...a.map(d => -d.net), ...b.map(d => -d.net));
  const total = up + down || 1;
  const zero = (up / total) * 100;
  const Bar = ({ v, color, soft, i, side }: { v: number; color: string; soft?: boolean; i: number; side: 0 | 1 }) => {
    if (!v) return <span className="flex-1" />;
    const h = Math.max(2, (Math.abs(v) / total) * 100);
    return (
      <span className="relative flex-1 h-full">
        <motion.i key={replay} className="absolute inset-x-0 block" title={money(v)}
          style={{ ...(v > 0 ? { bottom: `${100 - zero}%`, borderRadius: '5px 5px 2px 2px' } : { top: `${zero}%`, borderRadius: '2px 2px 5px 5px' }), background: color, opacity: soft ? 0.38 : 1 }}
          initial={{ height: 0 }} animate={{ height: `${h}%` }} transition={{ delay: 0.15 + i * 0.05 + side * 0.06, duration: 0.6, ease: EASE }} />
      </span>
    );
  };
  return (
    <div className="grid grid-cols-7 gap-1.5 sm:gap-3">
      {DAYS.map((d, i) => {
        const diff = a[i].net - b[i].net, any = a[i].n > 0 || b[i].n > 0;
        return (
          <div key={d} className="min-w-0 text-center">
            <div className="relative h-[150px] flex gap-[3px] sm:gap-1.5 justify-center px-[8%] sm:px-[18%]">
              <i className="absolute inset-x-0 h-px" style={{ top: `${zero}%`, background: 'var(--i-line-2)' }} />
              <Bar v={a[i].net} color={A} i={i} side={0} />
              <Bar v={b[i].net} color={B} soft i={i} side={1} />
            </div>
            <div className="text-[11.5px] ink-t3 mt-2">{d}</div>
            <motion.div key={replay} className={`text-[11px] ink-tnum mt-0.5 truncate ${any ? tone(diff) : 'ink-t4'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 + i * 0.05, duration: 0.4 }}>{any ? tiny(diff) : '–'}</motion.div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------ the numbers */

interface Metric { label: string; a: number | null; b: number | null; fmt: (v: number) => string; change: Change | null; delta: (d: number) => string }

function MetricTile({ m, i, replay }: { m: Metric; i: number; replay: string; key?: React.Key }) {
  const max = Math.max(Math.abs(m.a ?? 0), Math.abs(m.b ?? 0)) || 1;
  const chip = !m.change || m.change.verdict === 'same' ? null : m.change.verdict === 'better' ? 'ink-chip-up' : m.change.verdict === 'worse' ? 'ink-chip-down' : '';
  const Row = ({ v, color, soft, side }: { v: number | null; color: string; soft?: boolean; side: 0 | 1 }) => (
    <div className="flex items-center gap-2.5">
      <span className="relative flex-1 h-[7px] rounded-full overflow-hidden" style={{ background: 'var(--i-chip)' }}>
        {v != null && <motion.i key={replay} className="absolute inset-y-0 left-0 block rounded-full" style={{ background: color, opacity: soft ? 0.45 : 1 }}
          initial={{ width: 0 }} animate={{ width: `${Math.max(v ? 3 : 0, (Math.abs(v) / max) * 100)}%` }} transition={{ delay: 0.2 + i * 0.05 + side * 0.08, duration: 0.7, ease: EASE }} />}
      </span>
      <span className={`text-[12.5px] ink-tnum w-[74px] text-right shrink-0 ${soft ? 'ink-t3' : ''}`} style={soft ? undefined : { fontWeight: 550 }}>{v != null ? m.fmt(v) : '–'}</span>
    </div>
  );
  return (
    <motion.div className="ink-well p-4" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + i * 0.05, duration: 0.45, ease: EASE }}>
      <div className="flex items-center justify-between gap-2 mb-3 min-h-[22px]">
        <span className="text-[12.5px] ink-t2">{m.label}</span>
        {m.change && chip != null && /[1-9]/.test(m.delta(m.change.diff)) && <span className={`ink-chip ink-tnum ${chip}`}>{m.delta(m.change.diff)}</span>}
      </div>
      <div className="space-y-2"><Row v={m.a} color={A} side={0} /><Row v={m.b} color={B} soft side={1} /></div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ whole */

export function WeekCompare({ rows, start, sourceName }: { rows: CoachTrade[]; start: Date; sourceName: string }) {
  const weeks = useMemo(() => tradedWeeks(rows), [rows]);
  const pickFor = (s: Date) => weeks.find(w => w.getTime() < weekStart(s).getTime()) || shiftWeek(s, -1);
  const [other, setOther] = useState(() => pickFor(start));
  // Week B never equals week A: when A moves on to it, B steps back to the traded week before
  useEffect(() => { if (isSameWeek(other, start)) setOther(pickFor(start)); }, [start, other, weeks]);

  const now = new Date();
  const aRows = useMemo(() => tradesInWeek(rows, start), [rows, start]);
  const bRows = useMemo(() => tradesInWeek(rows, other), [rows, other]);
  const oa = useMemo(() => overall(aRows), [aRows]);
  const ob = useMemo(() => overall(bRows), [bRows]);
  const ch = useMemo(() => compareWeeks(oa, ob), [oa, ob]);
  const curveA = useMemo(() => weekCurve(rows, start, isSameWeek(start, now) ? now : undefined), [rows, start]);
  const curveB = useMemo(() => weekCurve(rows, other, isSameWeek(other, now) ? now : undefined), [rows, other]);
  const daysA = useMemo(() => dayRows(aRows, start), [aRows, start]);
  const daysB = useMemo(() => dayRows(bRows, other), [bRows, other]);

  const labelA = weekLabel(start), labelB = weekLabel(other);
  const replay = `${weekKey(start)}_${weekKey(other)}_${sourceName}`;
  const move = (n: number) => setOther(o => { let w = shiftWeek(o, n); if (isSameWeek(w, start)) w = shiftWeek(w, n); return w.getTime() > weekStart(now).getTime() ? o : w; });
  const atEnd = isSameWeek(other, now) || (isSameWeek(shiftWeek(other, 1), start) && isSameWeek(start, now));

  const usd0 = (v: number) => money(v, 0);
  const metrics: Metric[] = [
    { label: 'Net P&L', a: aRows.length ? oa.net : null, b: bRows.length ? ob.net : null, fmt: usd0, change: ch.net, delta: usd0 },
    { label: 'Win rate', a: aRows.length ? oa.wr : null, b: bRows.length ? ob.wr : null, fmt: v => `${Math.round(v)}%`, change: ch.wr, delta: d => `${d > 0 ? '+' : ''}${Math.round(d)} pts` },
    { label: 'Profit factor', a: oa.pf, b: ob.pf, fmt: v => v.toFixed(2), change: ch.pf, delta: d => `${d > 0 ? '+' : ''}${d.toFixed(2)}` },
    { label: 'Average win', a: oa.wins ? oa.avgWin : null, b: ob.wins ? ob.avgWin : null, fmt: usd0, change: ch.avgWin, delta: usd0 },
    { label: 'Average loss', a: oa.losses ? -oa.avgLoss : null, b: ob.losses ? -ob.avgLoss : null, fmt: usd0, change: ch.avgLoss, delta: d => `$${Math.round(Math.abs(d))} ${d > 0 ? 'bigger' : 'smaller'}` },
    { label: 'Trades', a: aRows.length ? oa.n : null, b: bRows.length ? ob.n : null, fmt: v => String(v), change: ch.n, delta: d => `${d > 0 ? '+' : ''}${Math.round(d)}` },
  ];

  const Side = ({ color, dashed, label, sub, net, n, right }: { color: string; dashed?: boolean; label: string; sub: React.ReactNode; net: number; n: number; right?: boolean }) => (
    <div className={`min-w-0 ${right ? 'sm:text-right' : ''}`}>
      <div className={`flex items-center gap-2 ink-label ${right ? 'sm:justify-end' : ''}`}><Swatch color={color} dashed={dashed} />{sub}</div>
      <div className="text-[15px] mt-2 truncate" style={{ fontWeight: 500 }}>{label}</div>
      <div className={`text-[30px] sm:text-[40px] ink-num mt-1 leading-none ${n ? tone(net) : 'ink-t4'}`}>{n ? <CountUp value={net} format={v => money(v)} duration={0.9} /> : '–'}</div>
      <div className="text-[12px] ink-t3 mt-2 ink-tnum">{n ? `${n} trade${n === 1 ? '' : 's'}` : 'No trades'}</div>
    </div>
  );

  if (!rows.length) return <Rise className="ink-card rp-card rp-rise"><Empty title="Nothing to compare yet">Log or import trades in two different weeks and they can be set side by side here.</Empty></Rise>;

  return (
    <>
      <Rise className="ink-card ink-hero rp-card rp-rise p-5 sm:p-7 overflow-hidden">
        <div className="grid sm:grid-cols-[1fr_auto_1fr] gap-5 sm:gap-8 items-start">
          <Side color={A} label={labelA} sub="This report" net={oa.net} n={aRows.length} />
          <div className="hidden sm:flex h-full items-center"><span className="ink-chip">vs</span></div>
          <Side color={B} dashed label={labelB} sub="Compared with" net={ob.net} n={bRows.length} right />
        </div>

        <div className="rp-noprint flex flex-wrap items-center gap-2 mt-5 sm:justify-end">
          <span className="text-[12px] ink-t3 mr-1 w-full sm:w-auto">Compare with</span>
          <button className="ink-btn-ghost !px-0 w-9" onClick={() => move(-1)} aria-label="Compare with an earlier week"><ChevronLeft className="w-4 h-4" /></button>
          <select className="ink-input !w-auto min-w-0 flex-1 sm:flex-none !py-2 text-[13px]" aria-label="Week to compare with" value={weekKey(other)}
            onChange={e => { const w = [...weeks, other].find(x => weekKey(x) === e.target.value); if (w) setOther(w); }}>
            {!weeks.some(w => isSameWeek(w, other)) && <option value={weekKey(other)}>{labelB} · no trades</option>}
            {weeks.filter(w => !isSameWeek(w, start)).map(w => <option key={weekKey(w)} value={weekKey(w)}>{weekLabel(w)}</option>)}
          </select>
          <button className="ink-btn-ghost !px-0 w-9" onClick={() => move(1)} disabled={atEnd} aria-label="Compare with a later week"><ChevronRight className="w-4 h-4" /></button>
        </div>

        <motion.p key={replay} className="text-[14px] ink-t2 mt-5" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.45, ease: EASE }}>
          {compareHeadline(aRows, bRows, labelB)}
        </motion.p>

        <div className="mt-3 -mx-1"><Overlay a={curveA} b={curveB} replay={replay} /><Overlay a={curveA} b={curveB} replay={replay} compact /></div>
      </Rise>

      <Rise i={1} className="ink-card rp-card rp-rise p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-5">
          <h3 className="text-[14px]">Day against day</h3>
          <div className="flex items-center gap-4 text-[12px] ink-t3">
            <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: A }} />{labelA}</span>
            <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: B, opacity: 0.45 }} />{labelB}</span>
          </div>
        </div>
        <DayPairs a={daysA} b={daysB} replay={replay} />
        <p className="text-[11.5px] ink-t4 mt-3">The figure under each day is this report's day minus the other week's.</p>
      </Rise>

      <Rise i={2} className="rp-rise">
        <div key={replay} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 rp-cols3">
          {metrics.map((m, i) => <MetricTile key={m.label} m={m} i={i} replay={replay} />)}
        </div>
      </Rise>
    </>
  );
}
