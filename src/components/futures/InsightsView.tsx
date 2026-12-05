import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis } from "recharts";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addMonths, subMonths, getDay, startOfWeek, endOfWeek } from "date-fns";
import type { FuturesTrade, FuturesDailyJournal } from "../../types/database";
import { calculateFuturesIntelligence, groupIntelligence } from "../../lib/futuresMath";
import { analyzeBehavior, tradesByDay, type Bucket } from "../../lib/futuresInsights";
import { EASE, money, tone, signed, fmtDuration, Rise, CountUp, Seg } from "./ui";

type Range = "7D" | "30D" | "90D" | "ALL";
const RANGES = [["7D", "7D"], ["30D", "30D"], ["90D", "90D"], ["ALL", "All"]] as const;
type Dim = "session" | "setup" | "symbol" | "side" | "hold";
const DIMS = [["session", "Session"], ["setup", "Setup"], ["symbol", "Contract"], ["side", "Side"], ["hold", "Hold time"]] as const;
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const holdBucket = (m?: number | null) => m == null ? undefined : m < 5 ? 'Under 5m' : m < 15 ? '5–15m' : m < 30 ? '15–30m' : m < 60 ? '30–60m' : 'Over 1h';
const dayKey = (d: Date | string) => format(typeof d === 'string' ? new Date(d) : d, 'yyyy-MM-dd');
const short = (v: number) => { const a = Math.abs(v); return `${v < 0 ? '-' : ''}$${a >= 10000 ? `${(a / 1000).toFixed(0)}k` : a >= 1000 ? `${(a / 1000).toFixed(1)}k` : Math.round(a)}`; };
const UP = 'var(--i-up)', DOWN = 'var(--i-down)';

/* ───────── chart primitives ───────── */

function Card({ i, title, right, children, className }: { i?: number; title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Rise i={i} className={`ink-card p-5 sm:p-6 flex flex-col ${className || ''}`}>
      <div className="flex items-center justify-between gap-3 mb-4 min-h-[26px]"><h3 className="text-[14px]">{title}</h3>{right && <div className="text-[12px] ink-t3 ink-tnum shrink-0">{right}</div>}</div>
      <div className="flex-1 min-h-0">{children}</div>
    </Rise>
  );
}
const Nothing = ({ children = 'Not enough data yet' }: { children?: React.ReactNode }) => <div className="h-full min-h-[120px] flex items-center justify-center text-[12px] ink-t4 text-center">{children}</div>;

interface Col { label: string; value: number; tip?: string; color?: string }
/** Column chart around a zero line. Hover a column for its value. */
function Cols({ data, height = 170, labels = true, values = false, fmt = short }: { data: Col[]; height?: number; labels?: boolean; values?: boolean; fmt?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const pos = Math.max(0, ...data.map(d => d.value)), neg = Math.max(0, ...data.map(d => -d.value));
  const span = pos + neg || 1; const pad = values ? 16 : 4;
  const plot = height - pad * 2; const zero = pad + (pos / span) * plot;
  return (
    <div>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        <span className="absolute left-0 right-0 h-px" style={{ top: zero, background: 'var(--i-line-2)' }} />
        <div className="absolute inset-0 flex" style={{ gap: data.length > 24 ? 2 : data.length > 12 ? 4 : 8 }}>
          {data.map((d, i) => {
            const h = Math.max(d.value === 0 ? 1 : 3, (Math.abs(d.value) / span) * plot); const up = d.value >= 0;
            return (
              <div key={i} className="relative flex-1 min-w-0 h-full" onMouseEnter={() => setHover(i)}>
                <motion.span className="absolute left-0 right-0 mx-auto" style={{ maxWidth: 46, background: d.color || (up ? UP : DOWN), borderRadius: 4, opacity: hover == null || hover === i ? 0.9 : 0.35, ...(up ? { bottom: height - zero } : { top: zero }), transition: 'opacity .15s' }}
                  initial={{ height: 0 }} animate={{ height: h }} transition={{ duration: 0.55, delay: Math.min(i, 30) * 0.015, ease: EASE }} />
                {values && <span className={`absolute left-0 right-0 text-center text-[10px] ink-tnum ${tone(d.value)}`} style={up ? { bottom: height - zero + h + 2 } : { top: zero + h + 2 }}>{fmt(d.value)}</span>}
                {hover === i && !values && (
                  <span className="absolute z-10 left-1/2 -translate-x-1/2 ink-overlay px-2 py-1 whitespace-nowrap pointer-events-none" style={{ borderRadius: 8, ...(up ? { bottom: height - zero + h + 4 } : { top: zero + h + 4 }) }}>
                    <span className="block ink-label" style={{ fontSize: 9 }}>{d.tip || d.label}</span><span className={`block text-[12px] ink-num ${tone(d.value)}`}>{fmt(d.value)}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {labels && <div className="flex mt-2" style={{ gap: data.length > 24 ? 2 : data.length > 12 ? 4 : 8 }}>{data.map((d, i) => <span key={i} className="flex-1 min-w-0 text-center ink-label truncate" style={{ fontSize: 9 }}>{d.label}</span>)}</div>}
    </div>
  );
}

interface Bar { label: string; value: number; tag?: string; sub?: string; color?: string }
function HBars({ data, fmt = (v: number) => money(v, 0), labelW = 120 }: { data: Bar[]; fmt?: (v: number) => string; labelW?: number }) {
  const mx = Math.max(1, ...data.map(d => Math.abs(d.value)));
  return (
    <div className="space-y-3">
      {data.map((d, i) => (
        <div key={d.label + i} className="grid items-center gap-3" style={{ gridTemplateColumns: `${labelW}px 1fr 70px` }} title={d.sub}>
          <span className="text-[12.5px] truncate" style={{ fontWeight: 500 }}>{d.label}{d.tag && <span className="ink-t4 ml-1.5" style={{ fontWeight: 400, fontSize: 10.5 }}>{d.tag}</span>}</span>
          <span className="ink-track" style={{ height: 8 }}><motion.span className="block h-full rounded-full" style={{ background: d.color || (d.value >= 0 ? UP : DOWN) }} initial={{ width: 0 }} animate={{ width: `${Math.max(2, (Math.abs(d.value) / mx) * 100)}%` }} transition={{ duration: 0.6, delay: i * 0.04, ease: EASE }} /></span>
          <span className={`text-right text-[12.5px] ink-num ${d.color ? '' : tone(d.value)}`}>{fmt(d.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Donut({ parts, center, sub, size = 132 }: { parts: { value: number; color: string }[]; center: React.ReactNode; sub: string; size?: number }) {
  const r = 40, c = 2 * Math.PI * r; const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let acc = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--i-chip)" strokeWidth="9" />
        {parts.map((p, i) => { const len = (p.value / total) * c; const off = acc; acc += len; const gap = parts.filter(x => x.value > 0).length > 1 ? 2 : 0;
          return p.value > 0 && <motion.circle key={i} cx="50" cy="50" r={r} fill="none" stroke={p.color} strokeWidth="9" strokeDashoffset={-off} initial={{ strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${Math.max(0, len - gap)} ${c}` }} transition={{ duration: 0.8, delay: 0.15 + i * 0.1, ease: EASE }} />; })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-[24px] ink-num leading-none">{center}</span><span className="ink-label mt-1" style={{ fontSize: 8.5 }}>{sub}</span></div>
    </div>
  );
}

const Key = ({ color, label, value }: { color: string; label: string; value: string }) => (
  <div className="flex items-center justify-between gap-3 text-[12.5px]"><span className="inline-flex items-center gap-2 ink-t2"><i className="w-2 h-2 rounded-full" style={{ background: color }} />{label}</span><span className="ink-num">{value}</span></div>
);

function Tip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return <div className="ink-overlay px-3 py-2" style={{ borderRadius: 10 }}><div className="ink-label" style={{ fontSize: 9 }}>{p.payload.label}</div><div className={`text-[13px] ink-num ${tone(Number(p.value))}`}>{money(Number(p.value))}</div></div>;
}

function Kpi({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return <div className="ink-well px-3 py-2.5 min-w-[88px]"><div className="text-[11px] ink-t3">{label}</div><div className={`text-[15px] ink-num mt-0.5 ${cls || ''}`}>{value}</div></div>;
}

/* ───────── page ───────── */

export function InsightsView({ trades, allTrades, journals, range, setRange, onDay }: { trades: FuturesTrade[]; allTrades: FuturesTrade[]; journals: FuturesDailyJournal[]; range: Range; setRange: (r: Range) => void; onDay: (d: Date) => void }) {
  const intel = useMemo(() => calculateFuturesIntelligence(trades), [trades]);
  const beh = useMemo(() => analyzeBehavior(trades, journals), [trades, journals]);
  const [dim, setDim] = useState<Dim>("session");
  const [month, setMonth] = useState(new Date());

  const equity = useMemo(() => {
    let eq = 0;
    const chrono = [...trades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return [{ label: 'Start', eq: 0 }, ...chrono.map(t => { eq += t.pnl; return { label: `${format(new Date(t.date), 'MMM d')} · ${t.symbol}`, eq: Number(eq.toFixed(2)) }; })];
  }, [trades]);

  const calDays = useMemo(() => { const m = new Map<string, { pnl: number; n: number }>(); allTrades.forEach(t => { const k = dayKey(t.date); const c = m.get(k) || { pnl: 0, n: 0 }; m.set(k, { pnl: c.pnl + t.pnl, n: c.n + 1 }); }); return m; }, [allTrades]);
  const daily = useMemo(() => Array.from(tradesByDay(trades).entries()).map(([k, l]) => ({ label: format(new Date(k + 'T12:00:00'), 'd'), tip: `${format(new Date(k + 'T12:00:00'), 'EEE, MMM d')} · ${l.length} trade${l.length === 1 ? '' : 's'}`, value: l.reduce((s, t) => s + t.pnl, 0) })).slice(-45), [trades]);
  const greenDays = daily.filter(d => d.value > 0).length;

  const groups = useMemo(() => ({
    session: groupIntelligence(trades, t => t.session), setup: groupIntelligence(trades, t => t.setup), symbol: groupIntelligence(trades, t => t.symbol),
    weekday: groupIntelligence(trades, t => DOW[getDay(new Date(t.date))]), hour: groupIntelligence(trades, t => format(new Date(t.date), 'HH')),
    side: groupIntelligence(trades, t => (t.direction === 'LONG' ? 'Long' : 'Short')), hold: groupIntelligence(trades, t => holdBucket(t.durationMinutes)),
  }), [trades]);

  const byHour = useMemo(() => { const hs = groups.hour.map(g => Number(g.key)).filter(n => !isNaN(n)); if (!hs.length) return []; const out: Col[] = []; for (let h = Math.min(...hs); h <= Math.max(...hs); h++) { const g = groups.hour.find(x => Number(x.key) === h); out.push({ label: String(h).padStart(2, '0'), tip: `${String(h).padStart(2, '0')}:00 · ${g?.totalTrades || 0} trades${g ? ` · ${g.winRate}% win` : ''}`, value: g?.netPnl || 0 }); } return out; }, [groups]);
  const byDow = useMemo(() => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => { const g = groups.weekday.find(x => x.key === d); return { label: d, tip: `${d} · ${g?.totalTrades || 0} trades${g ? ` · ${g.winRate}% win` : ''}`, value: g?.netPnl || 0, n: g?.totalTrades || 0 }; }).filter(d => d.n > 0 || !['Sat', 'Sun'].includes(d.label)), [groups]);

  // Strongest and weakest slices across every dimension
  const { edges, leaks } = useMemo(() => {
    const all: Bar[] = [];
    ([['session', 'session'], ['setup', 'setup'], ['symbol', 'contract'], ['weekday', 'day'], ['hour', 'hour']] as const).forEach(([k, tag]) => groups[k].filter(g => g.key !== 'Unspecified' && g.totalTrades >= 2).forEach(g => all.push({ label: k === 'hour' ? `${g.key}:00` : g.key, tag, value: g.netPnl, sub: `${g.totalTrades} trades · ${g.winRate}% win` })));
    beh.mistakes.forEach(m => all.push({ label: m.key, tag: 'mistake', value: m.net, sub: `tagged ${m.count}×` }));
    const s = [...all].sort((a, b) => b.value - a.value);
    return { edges: s.filter(x => x.value > 0).slice(0, 5), leaks: s.filter(x => x.value < 0).reverse().slice(0, 5) };
  }, [groups, beh]);

  const pairs: { title: string; a: Bucket | null; b: Bucket | null }[] = [
    { title: 'After loss / win', a: beh.afterLoss.trades ? beh.afterLoss : null, b: beh.afterWin.trades ? beh.afterWin : null },
    { title: 'On plan / off', a: beh.onPlan, b: beh.offPlan },
    { title: 'Big / small size', a: beh.bigSize, b: beh.smallSize },
    { title: 'With / against bias', a: beh.withBias, b: beh.againstBias },
  ];
  const pairLabels = [['Loss', 'Win'], ['On', 'Off'], ['Big', 'Small'], ['With', 'Against']];

  const monthDays = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const maxAbs = Math.max(1, ...Array.from(calDays.values()).map(v => Math.abs(v.pnl)));
  const monthNet = monthDays.filter(d => d.getMonth() === month.getMonth()).reduce((s, d) => s + (calDays.get(dayKey(d))?.pnl || 0), 0);
  const rows = groups[dim].filter(r => r.key !== 'Unspecified');
  const streak = intel.streaks.currentStreak;
  const radar = beh.scoreParts.map(p => ({ k: p.label.replace(' control', ''), v: p.score }));
  const scoreColor = beh.score >= 65 ? UP : beh.score >= 45 ? 'var(--i-warn)' : DOWN;
  const longS = groups.side.find(g => g.key === 'Long'), shortS = groups.side.find(g => g.key === 'Short');

  return (
    <div className="space-y-5">
      <Rise className="flex items-end justify-between gap-4">
        <h2 className="text-[30px] sm:text-[40px] ink-grad leading-none">Insights</h2>
        <Seg value={range} onChange={v => setRange(v)} options={RANGES} />
      </Rise>

      {/* Equity + calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Rise i={1} className="ink-card ink-hero lg:col-span-2 overflow-hidden">
          <div className="p-5 sm:p-6 pb-0">
            <div className="flex items-baseline justify-between"><h3 className="text-[14px]">Equity</h3><span className="text-[12px] ink-t3 ink-tnum">{intel.totalTrades} trades</span></div>
            <div className={`text-[38px] ink-num leading-none mt-3 ${tone(intel.netPnl)}`}><CountUp value={intel.netPnl} format={v => money(v)} /></div>
            <div className="flex flex-wrap gap-2 mt-4">
              <Kpi label="Win rate" value={`${intel.winRate}%`} />
              <Kpi label="Profit factor" value={intel.profitFactorFormatted} />
              <Kpi label="Per trade" value={money(intel.expectancy, 0)} cls={tone(intel.expectancy)} />
              <Kpi label="Avg R" value={signed(intel.avgR, 'R')} cls={tone(intel.avgR)} />
              <Kpi label="Max drawdown" value={`-$${intel.maxDrawdown.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
              <Kpi label="Streak" value={streak === 0 ? '—' : `${Math.abs(streak)} ${streak > 0 ? 'W' : 'L'}`} cls={tone(streak)} />
            </div>
          </div>
          <div className="h-[230px] mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equity} margin={{ top: 16, right: 0, bottom: 0, left: 0 }}>
                <defs><linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: 'var(--i-tx)', stopOpacity: 0.16 }} /><stop offset="100%" style={{ stopColor: 'var(--i-tx)', stopOpacity: 0 }} /></linearGradient></defs>
                <XAxis dataKey="label" hide />
                <YAxis orientation="right" mirror axisLine={false} tickLine={false} tickCount={4} width={48} tick={{ fill: 'var(--i-tx-4)', fontSize: 10 }} tickFormatter={short} domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
                <ReferenceLine y={0} stroke="var(--i-line-2)" strokeDasharray="3 4" />
                <Tooltip cursor={{ stroke: 'var(--i-line-2)' }} content={<Tip />} />
                <Area type={equity.length > 12 ? 'monotone' : 'linear'} dataKey="eq" stroke="var(--i-tx)" strokeWidth={1.75} fill="url(#eqFill)" animationDuration={900} dot={equity.length <= 12 ? { r: 2.5, fill: 'var(--i-tx)', strokeWidth: 0 } : false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Rise>

        <Card i={2} title={format(month, 'MMMM yyyy')} right={<div className="flex items-center gap-1"><span className={`ink-num mr-1 ${tone(monthNet)}`}>{monthNet ? money(monthNet, 0) : ''}</span><button className="ink-icon-btn" onClick={() => setMonth(subMonths(month, 1))} aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button><button className="ink-icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><ChevronRight className="w-4 h-4" /></button></div>}>
          <div className="grid grid-cols-7 gap-1">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="ink-label text-center pb-1">{d}</span>)}
            {monthDays.map(d => {
              const v = calDays.get(dayKey(d)); const inMonth = d.getMonth() === month.getMonth();
              const pct = v ? Math.round(16 + (Math.abs(v.pnl) / maxAbs) * 50) : 0;
              return (
                <button key={dayKey(d)} onClick={() => onDay(d)} title={v ? `${money(v.pnl)} · ${v.n} trades` : format(d, 'MMM d')} className="aspect-square rounded-lg cursor-pointer transition-transform hover:scale-[1.06] flex flex-col items-center justify-center leading-none"
                  style={{ opacity: inMonth ? 1 : 0.25, color: v ? 'var(--i-tx)' : 'var(--i-tx-3)', background: v ? `color-mix(in srgb, var(${v.pnl >= 0 ? '--i-up' : '--i-down'}) ${pct}%, transparent)` : 'var(--i-raised)', border: `1px solid ${isSameDay(d, new Date()) ? 'var(--i-line-2)' : 'transparent'}` }}>
                  <span className="text-[11px] ink-tnum">{format(d, 'd')}</span>
                  {v && <span className="text-[8.5px] ink-tnum mt-0.5 hidden sm:block" style={{ opacity: 0.8 }}>{short(v.pnl)}</span>}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Daily P&L + score */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card i={3} title="Daily P&L" className="lg:col-span-2" right={daily.length ? `${greenDays} green · ${daily.length - greenDays} red` : undefined}>
          {daily.length ? <Cols data={daily} height={200} labels={daily.length <= 31} /> : <Nothing />}
        </Card>
        <Card i={4} title="Trader score" right={<span className="ink-chip">{beh.scoreLabel}</span>}>
          <div className="relative h-[224px] -mx-2">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radar} outerRadius="72%">
                <PolarGrid stroke="var(--i-line-2)" />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <PolarAngleAxis dataKey="k" tick={{ fill: 'var(--i-tx-3)', fontSize: 11 }} />
                <Radar dataKey="v" stroke={scoreColor} strokeWidth={1.75} fill={scoreColor} fillOpacity={0.18} animationDuration={800} />
              </RadarChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><span className="text-[30px] ink-num"><CountUp value={beh.score} format={v => String(Math.round(v))} /></span></div>
          </div>
        </Card>
      </div>

      {/* Wins/losses · long/short · R spread */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card i={5} title="Wins and losses">
          <div className="flex items-center gap-5">
            <Donut parts={[{ value: intel.wins, color: UP }, { value: intel.losses, color: DOWN }, { value: intel.breakEven, color: 'var(--i-tx-4)' }]} center={`${Math.round(intel.winRate)}%`} sub="win rate" />
            <div className="flex-1 space-y-2.5 min-w-0">
              <Key color={UP} label={`${intel.wins} wins`} value={`+$${Math.round(intel.avgWin).toLocaleString()}`} />
              <Key color={DOWN} label={`${intel.losses} losses`} value={`-$${Math.round(intel.avgLoss).toLocaleString()}`} />
              <div className="pt-2.5 border-t" style={{ borderColor: 'var(--i-line)' }}><Key color="var(--i-tx-4)" label="Avg win ÷ loss" value={intel.avgLoss > 0 ? `${(intel.avgWin / intel.avgLoss).toFixed(2)}×` : '—'} /></div>
            </div>
          </div>
        </Card>
        <Card i={6} title="Long vs short">
          <div className="flex items-center gap-5">
            <Donut parts={[{ value: longS?.totalTrades || 0, color: 'var(--i-tx)' }, { value: shortS?.totalTrades || 0, color: 'var(--i-tx-4)' }]} center={`${trades.length ? Math.round(((longS?.totalTrades || 0) / trades.length) * 100) : 0}%`} sub="long" />
            <div className="flex-1 space-y-2.5 min-w-0">
              {([['Long', longS, 'var(--i-tx)'], ['Short', shortS, 'var(--i-tx-4)']] as const).map(([l, g, c]) => (
                <div key={l}><Key color={c} label={`${l} · ${g?.winRate ?? 0}%`} value={money(g?.netPnl || 0, 0)} /></div>
              ))}
            </div>
          </div>
        </Card>
        <Card i={7} title="Results in R">
          {beh.rDist.every(x => x.count === 0) ? <Nothing>Add stops to see R</Nothing> : <Cols data={beh.rDist.map(x => ({ label: x.label.replace(' to ', '…').replace(/R/g, ''), tip: x.label, value: x.count, color: x.positive ? UP : DOWN }))} height={104} values fmt={v => (v ? String(v) : '')} />}
        </Card>
      </div>

      {/* Time */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card i={8} title="By hour">{byHour.length ? <Cols data={byHour} height={170} /> : <Nothing />}</Card>
        <Card i={9} title="By weekday">{byDow.some(d => d.n) ? <Cols data={byDow} height={150} values /> : <Nothing />}</Card>
      </div>

      {/* Habits */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card i={10} title="Habits" className="lg:col-span-2" right="avg per trade">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-6">
            {pairs.map((p, i) => (
              <div key={p.title} className="min-w-0">
                {p.a && p.b ? <Cols height={186} values data={[{ label: pairLabels[i][0], value: p.a.avg, tip: `${p.a.trades}` }, { label: pairLabels[i][1], value: p.b.avg, tip: `${p.b.trades}` }]} /> : <div className="h-[208px] flex items-center justify-center"><span className="w-10 h-10 rounded-full" style={{ border: '1px dashed var(--i-line-2)' }} /></div>}
                <div className="text-[12px] ink-t2 text-center mt-2.5" style={{ fontWeight: 500 }}>{p.title}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card i={11} title="Trade of the day" right={beh.bestStopAfter ? `best stop: after ${beh.bestStopAfter}` : undefined}>
          {beh.byTradeNumber.length ? <Cols height={130} values data={beh.byTradeNumber.map(x => ({ label: x.label, value: x.avg, tip: `${x.trades} trades` }))} /> : <Nothing />}
          {beh.holdWinMin != null && beh.holdLossMin != null && (
            <div className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--i-line)' }}>
              <HBars labelW={84} fmt={v => fmtDuration(v)} data={[{ label: 'Hold wins', value: beh.holdWinMin, color: UP }, { label: 'Hold losses', value: beh.holdLossMin, color: DOWN }]} />
            </div>
          )}
        </Card>
      </div>

      {/* Edges and leaks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card i={12} title="What's working">{edges.length ? <HBars data={edges} /> : <Nothing />}</Card>
        <Card i={13} title="What's costing you">{leaks.length ? <HBars data={leaks} /> : <Nothing>No leaks found</Nothing>}</Card>
        <Card i={14} title="What if" right={`now ${money(intel.netPnl, 0)}`}>
          {beh.whatIfs.length ? <HBars labelW={132} fmt={v => `+$${Math.round(v).toLocaleString()}`} data={beh.whatIfs.map(w => ({ label: w.label.replace('No trades with a tagged mistake', 'No mistakes').replace('No trade right after a loss', 'No trade after a loss').replace('Every loss kept to the planned stop', 'Losses kept to stop').replace(/Stopping after (\d) trades? a day/, 'Stop after $1 a day'), value: w.delta, sub: `${w.detail} · would be ${money(w.result, 0)}` }))} /> : <Nothing>Nothing would change much</Nothing>}
        </Card>
      </div>

      {/* Breakdown */}
      <Card i={15} title="Breakdown" right={<div className="overflow-x-auto no-scrollbar"><Seg value={dim} onChange={v => setDim(v)} options={DIMS} /></div>}>
        <AnimatePresence mode="wait">
          <motion.div key={dim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            {rows.length ? <HBars labelW={150} data={rows.map(r => ({ label: r.key, value: r.netPnl, tag: `${r.totalTrades} · ${r.winRate}%` }))} /> : <Nothing />}
          </motion.div>
        </AnimatePresence>
      </Card>
    </div>
  );
}
