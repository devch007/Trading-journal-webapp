import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { addDays, format, parseISO, startOfWeek, subWeeks } from 'date-fns';
import { ArrowDownRight, ArrowUpRight, CalendarDays, Link2, Share2, Check } from 'lucide-react';
import { EASE, Rise, CountUp, money, tone } from './futures/ui';
import { Cols, Donut } from './futures/InsightsView';
import type { Deal, Row, Snapshot } from '../lib/publicProfile';

const UP = 'var(--i-up)', DOWN = 'var(--i-down)', VIOLET = 'var(--i-violet)';
const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
const day = (d: string, f = 'MMM d, yyyy') => { try { return format(parseISO(d), f); } catch { return d; } };
const PERIOD = { all: 'All time', year: 'Last 12 months', '90': 'Last 90 days' } as const;

/* ───────── small pieces ───────── */

function Panel({ i, title, right, children, className }: { i?: number; title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Rise i={i} className={`ink-card p-5 @2xl:p-6 min-w-0 ${className || ''}`}>
      <div className="flex items-center justify-between gap-3 mb-4 min-h-[22px]">
        <h3 className="text-[14px]">{title}</h3>
        {right && <div className="text-[12px] ink-t3 ink-tnum text-right">{right}</div>}
      </div>
      {children}
    </Rise>
  );
}

/** A ring that fills to a percentage */
function Ring({ pct, size = 92, children }: { pct: number; size?: number; children: React.ReactNode }) {
  const id = useId().replace(/:/g, '');
  const r = 42, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: VIOLET }} /><stop offset="1" style={{ stopColor: UP }} /></linearGradient></defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--i-chip)" strokeWidth="7" />
        <motion.circle cx="50" cy="50" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="7" strokeLinecap="round"
          initial={{ strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${(p / 100) * c} ${c}` }} transition={{ duration: 1, delay: 0.2, ease: EASE }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

function Tile({ label, value, cls, note }: { label: string; value: React.ReactNode; cls?: string; note?: string }) {
  return (
    <div className="ink-card px-4 py-4 min-w-0">
      <div className="ink-label">{label}</div>
      <div className={`text-[24px] ink-num mt-2 truncate ${cls || ''}`}>{value}</div>
      {note && <div className="text-[11.5px] ink-t3 mt-1 truncate">{note}</div>}
    </div>
  );
}

/* ───────── equity curve ───────── */

function Curve({ data, showMoney }: { data: { d: string; v: number }[]; showMoney: boolean }) {
  const id = useId().replace(/:/g, '');
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 250, padT = 16, padB = 26;
  // Starts from zero, so a single day still draws a line
  const pts = useMemo(() => [{ d: '', v: 0 }, ...data], [data]);
  const geo = useMemo(() => {
    const vals = pts.map(p => p.v), hi = Math.max(0, ...vals), lo = Math.min(0, ...vals), span = hi - lo || 1;
    const X = (i: number) => (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * w);
    const Y = (v: number) => padT + ((hi - v) / span) * (H - padT - padB);
    const xy = pts.map((p, i) => [X(i), Y(p.v)] as const);
    const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    return { xy, line, zero: Y(0), area: `${line}L${w},${Y(0)}L0,${Y(0)}Z` };
  }, [pts, w]);
  const last = pts[pts.length - 1].v, color = last >= 0 ? UP : DOWN;
  const cur = hover != null ? pts[hover] : null;
  const move = (e: React.PointerEvent) => {
    const box = wrap.current?.getBoundingClientRect(); if (!box || pts.length < 2) return;
    setHover(Math.max(1, Math.min(pts.length - 1, Math.round(((e.clientX - box.left) / box.width) * (pts.length - 1)))));
  };
  const ticks = data.length > 2 ? [data[0], data[Math.floor(data.length / 2)], data[data.length - 1]] : data.length ? [data[0], data[data.length - 1]] : [];
  return (
    <div ref={wrap} className="relative select-none touch-pan-y" style={{ height: H }} onPointerMove={move} onPointerLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={H} className="block overflow-visible">
          <defs>
            <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: color, stopOpacity: 0.3 }} /><stop offset="1" style={{ stopColor: color, stopOpacity: 0 }} /></linearGradient>
            <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" style={{ stopColor: VIOLET }} /><stop offset="1" style={{ stopColor: color }} /></linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map(f => <line key={f} x1="0" x2={w} y1={padT + f * (H - padT - padB)} y2={padT + f * (H - padT - padB)} stroke="var(--i-line)" />)}
          <line x1="0" x2={w} y1={geo.zero} y2={geo.zero} stroke="var(--i-line-2)" strokeDasharray="3 5" />
          <motion.path d={geo.area} fill={`url(#${id}f)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5 }} />
          <motion.path d={geo.line} fill="none" stroke={`url(#${id}s)`} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: EASE }} style={{ filter: `drop-shadow(0 4px 12px color-mix(in srgb, ${color} 45%, transparent))` }} />
          {hover != null && <line x1={geo.xy[hover][0]} x2={geo.xy[hover][0]} y1={padT} y2={H - padB} stroke="var(--i-line-2)" />}
          <circle cx={geo.xy[hover ?? pts.length - 1][0]} cy={geo.xy[hover ?? pts.length - 1][1]} r="4.5" fill="var(--i-panel)" stroke={color} strokeWidth="2.2" />
        </svg>
      )}
      <div className="absolute left-0 right-0 bottom-0 flex justify-between ink-label" style={{ fontSize: 9.5 }}>
        {ticks.map((t, i) => <span key={i}>{day(t.d, 'MMM d')}</span>)}
      </div>
      {cur && hover != null && (
        <div className="absolute ink-overlay px-2.5 py-1.5 pointer-events-none whitespace-nowrap" style={{ borderRadius: 10, top: 0, left: Math.max(0, Math.min(w - 120, geo.xy[hover][0] - 60)) }}>
          <div className="ink-label" style={{ fontSize: 9 }}>{day(cur.d)}</div>
          <div className={`text-[13px] ink-num ${tone(cur.v)}`}>{showMoney ? money(cur.v, 0) : cur.v >= 0 ? 'In profit' : 'In drawdown'}</div>
        </div>
      )}
    </div>
  );
}

/* ───────── year heatmap ───────── */

const CELL = 13, GAP = 3, STEP = CELL + GAP;

function Heatmap({ heat, asOf, showMoney }: { heat: { d: string; v: number; n: number }[]; asOf: string; showMoney: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; d: string } | null>(null);
  const grid = useMemo(() => {
    const end = parseISO(asOf), start = startOfWeek(subWeeks(end, 52), { weekStartsOn: 1 });
    const by = new Map(heat.map(h => [h.d, h]));
    // Shades by rank, so one huge day does not wash out the rest
    const mags = heat.map(h => Math.abs(h.v)).filter(v => v > 0).sort((a, b) => a - b);
    const cut = [0.25, 0.5, 0.75].map(q => mags[Math.min(mags.length - 1, Math.floor(q * mags.length))] ?? 0);
    const level = (v: number) => { const a = Math.abs(v); return a <= cut[0] ? 1 : a <= cut[1] ? 2 : a <= cut[2] ? 3 : 4; };
    const cells: { d: string; col: number; row: number; fill: string; hit: boolean }[] = [];
    const months: { col: number; label: string }[] = [];
    for (let col = 0; col < 53; col++) {
      for (let r = 0; r < 7; r++) {
        const date = addDays(start, col * 7 + r);
        if (date > end) continue;
        const key = format(date, 'yyyy-MM-dd'), h = by.get(key);
        if (date.getDate() === 1 || (col === 0 && r === 0)) { if (!months.length || col - months[months.length - 1].col >= 3) months.push({ col, label: format(date, 'MMM') }); }
        const fill = !h ? 'var(--i-chip)' : h.v === 0 ? 'var(--i-tx-4)' : `color-mix(in srgb, ${h.v > 0 ? UP : DOWN} ${[0, 28, 50, 74, 100][level(h.v)]}%, var(--i-chip))`;
        cells.push({ d: key, col, row: r, fill, hit: !!h });
      }
    }
    return { cells, months, by };
  }, [heat, asOf]);
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth; }, [grid]);
  const W = 53 * STEP - GAP + 26, H = 7 * STEP - GAP + 20;
  const tip = hover ? grid.by.get(hover.d) : null;
  return (
    <div className="relative">
      <div ref={scroller} className="overflow-x-auto no-scrollbar -mx-1 px-1" onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block" style={{ width: '100%', minWidth: 640 }}>
          {grid.months.map(m => <text key={m.col} x={26 + m.col * STEP} y="9" fontSize="9" fill="var(--i-tx-3)" style={{ fontFamily: 'var(--i-mono)', textTransform: 'uppercase', letterSpacing: '.06em' }}>{m.label}</text>)}
          {['Mon', 'Wed', 'Fri'].map((l, i) => <text key={l} x="0" y={20 + (i * 2) * STEP + 10} fontSize="9" fill="var(--i-tx-4)" style={{ fontFamily: 'var(--i-mono)' }}>{l}</text>)}
          {grid.cells.map((c, i) => (
            <motion.rect key={c.d} x={26 + c.col * STEP} y={20 + c.row * STEP} width={CELL} height={CELL} rx="3.5" style={{ fill: c.fill }}
              stroke={hover?.d === c.d ? 'var(--i-tx)' : 'transparent'} strokeWidth="1.2"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: Math.min(0.6, c.col * 0.012) }}
              onPointerEnter={() => setHover({ x: 26 + c.col * STEP + CELL / 2, y: 20 + c.row * STEP, d: c.d })} />
          ))}
        </svg>
      </div>
      {hover && (
        <div className="absolute z-10 ink-overlay px-2.5 py-1.5 pointer-events-none whitespace-nowrap -translate-x-1/2" style={{ borderRadius: 10, left: `clamp(70px, ${(hover.x / W) * 100}%, calc(100% - 70px))`, bottom: '100%' }}>
          <div className="ink-label" style={{ fontSize: 9 }}>{day(hover.d, 'EEE, MMM d')}</div>
          {tip
            ? <div className="text-[12px]"><span className={`ink-num ${tone(tip.v)}`}>{showMoney ? money(tip.v, 0) : tip.v > 0 ? 'Green day' : tip.v < 0 ? 'Red day' : 'Flat day'}</span><span className="ink-t3"> · {plural(tip.n, 'trade')}</span></div>
            : <div className="text-[12px] ink-t3">No trades</div>}
        </div>
      )}
      <div className="flex items-center justify-end gap-1.5 mt-3 text-[10.5px] ink-t3">
        <span>Loss</span>
        {[100, 50, 28].map(p => <i key={`d${p}`} className="w-[11px] h-[11px] rounded-[3px]" style={{ background: `color-mix(in srgb, ${DOWN} ${p}%, var(--i-chip))` }} />)}
        <i className="w-[11px] h-[11px] rounded-[3px]" style={{ background: 'var(--i-chip)' }} />
        {[28, 50, 100].map(p => <i key={`u${p}`} className="w-[11px] h-[11px] rounded-[3px]" style={{ background: `color-mix(in srgb, ${UP} ${p}%, var(--i-chip))` }} />)}
        <span>Profit</span>
      </div>
    </div>
  );
}

/* ───────── lists ───────── */

/** Sign of a result when the amount itself is hidden */
const Trend = ({ v }: { v: number }) => v > 0 ? <ArrowUpRight className="w-4 h-4 ink-up" aria-label="Profitable" /> : v < 0 ? <ArrowDownRight className="w-4 h-4 ink-down" aria-label="Losing" /> : <span className="ink-t4">–</span>;

function Table({ rows, showMoney }: { rows: Row[]; showMoney: boolean }) {
  return (
    <div className="space-y-3.5">
      {rows.map((r, i) => (
        <div key={r.label} className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] truncate" style={{ fontWeight: 500 }}>{r.label}</span>
            <span className="text-[11px] ink-t4 ink-tnum shrink-0">{plural(r.n, 'trade')}</span>
            <span className="flex-1" />
            <span className="text-[12px] ink-t2 ink-tnum shrink-0">{r.wr}% won</span>
            <span className={`text-[13px] ink-num shrink-0 text-right ${showMoney ? 'w-[72px]' : ''} ${tone(r.v)}`}>{showMoney ? money(r.v, 0) : <Trend v={r.v} />}</span>
          </div>
          <div className="ink-track mt-1.5" style={{ height: 5 }}>
            <motion.span className="block h-full rounded-full" style={{ background: `linear-gradient(90deg, ${VIOLET}, ${r.wr >= 50 ? UP : DOWN})` }}
              initial={{ width: 0 }} animate={{ width: `${Math.max(2, r.wr)}%` }} transition={{ duration: 0.7, delay: 0.1 + i * 0.05, ease: EASE }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Deals({ list }: { list: Deal[] }) {
  if (!list.length) return <p className="text-[12.5px] ink-t4 py-3">Nothing here yet</p>;
  return (
    <div>
      {list.map((t, i) => (
        <div key={i} className="flex items-center gap-2.5 py-2.5 border-t first:border-t-0" style={{ borderColor: 'var(--i-line)' }}>
          <i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: t.o > 0 ? UP : t.o < 0 ? DOWN : 'var(--i-tx-4)' }} />
          <span className="text-[13px] truncate" style={{ fontWeight: 500 }}>{t.s}</span>
          <span className={`ink-chip ${t.long ? 'ink-chip-up' : 'ink-chip-down'}`}>{t.long ? 'Long' : 'Short'}</span>
          <span className="flex-1" />
          <span className="text-[11.5px] ink-t3 ink-tnum shrink-0">{day(t.d, 'MMM d')}</span>
          <span className={`text-[13px] ink-num shrink-0 w-[74px] text-right ${t.o > 0 ? 'ink-up' : t.o < 0 ? 'ink-down' : 'ink-t3'}`}>
            {t.v != null ? money(t.v, 0) : t.r != null ? `${t.r > 0 ? '+' : ''}${t.r.toFixed(2)}R` : t.o > 0 ? 'Win' : t.o < 0 ? 'Loss' : 'Flat'}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ───────── the page ───────── */

/** Everything a visitor sees. Also drawn live in the editor, so it sizes itself to its container, not the window. */
export function PublicProfileView({ snap, handle, updatedAt, onShare, shared }: { snap: Snapshot; handle: string; updatedAt?: string; onShare?: () => void; shared?: boolean }) {
  const s = snap.stats, m = snap.money;
  const bars = (rows: Row[]) => rows.map(r => ({ label: r.label.replace(':00', ''), value: r.v, tip: `${r.label} · ${plural(r.n, 'trade')} · ${r.wr}% won` }));
  const fmt = (v: number) => (m ? money(v, 0) : v > 0 ? 'Profitable' : v < 0 ? 'Losing' : 'Flat');
  const heatDays = snap.heat?.length || 0, heatGreen = snap.heat?.filter(h => h.v > 0).length || 0;
  const sides = snap.sides, sideTotal = sides ? sides.long.n + sides.short.n : 0;
  const empty = !s && !snap.equity && !snap.heat && !snap.months && !snap.symbols && !snap.recent && !snap.streaks && !snap.sides;
  let host = '';
  try { host = snap.link ? new URL(snap.link).hostname.replace(/^www\./, '') : ''; } catch { /* no link shown */ }

  return (
    <div className="@container w-full">
      <div className="space-y-4 @2xl:space-y-5">
        {/* Who this is */}
        <Rise>
          <section className="ink-card relative overflow-hidden p-6 @2xl:p-8">
            <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(520px 260px at 0% 0%, color-mix(in srgb, ${VIOLET} 26%, transparent), transparent 70%), radial-gradient(460px 240px at 100% 100%, color-mix(in srgb, ${UP} 16%, transparent), transparent 70%)` }} />
            <div aria-hidden className="absolute inset-0 pointer-events-none opacity-[.5]" style={{ backgroundImage: 'radial-gradient(var(--i-line) 1px, transparent 1px)', backgroundSize: '18px 18px', maskImage: 'linear-gradient(180deg, #000, transparent 85%)', WebkitMaskImage: 'linear-gradient(180deg, #000, transparent 85%)' }} />
            <div className="relative flex flex-col @3xl:flex-row @3xl:items-center gap-6 @3xl:gap-10">
              <div className="flex items-start gap-4 @2xl:gap-5 min-w-0 flex-1">
                <span className="relative shrink-0 rounded-[24px] p-[2px]" style={{ background: `conic-gradient(from 210deg, ${VIOLET}, ${UP}, #b06bff, ${VIOLET})`, boxShadow: `0 12px 36px color-mix(in srgb, ${VIOLET} 35%, transparent)` }}>
                  <span className="w-[68px] h-[68px] @2xl:w-[84px] @2xl:h-[84px] rounded-[22px] flex items-center justify-center text-[30px] @2xl:text-[38px]" style={{ background: 'var(--i-panel)', fontWeight: 600, letterSpacing: '-0.04em' }}>
                    <span className="ink-grad">{(snap.name.charAt(0) || 'T').toUpperCase()}</span>
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-3">
                    <h1 className="text-[28px] @2xl:text-[38px] ink-grad min-w-0 break-words" style={{ letterSpacing: '-0.04em', lineHeight: 1.05 }}>{snap.name}</h1>
                    {onShare && (
                      <button type="button" onClick={onShare} className="ink-btn-ghost ink-btn-sm ml-auto shrink-0" aria-label="Copy the link to this page">
                        {shared ? <Check className="w-3.5 h-3.5 ink-up" /> : <Share2 className="w-3.5 h-3.5" />}{shared ? 'Copied' : 'Share'}
                      </button>
                    )}
                  </div>
                  <p className="ink-mono text-[12.5px] ink-t3 mt-1.5">@{handle || 'yourname'}</p>
                  {snap.bio && <p className="text-[14px] ink-t2 mt-3 max-w-[52ch]" style={{ lineHeight: 1.55 }}>{snap.bio}</p>}
                  <div className="flex flex-wrap items-center gap-1.5 mt-3.5">
                    {snap.markets.map(k => <span key={k} className="ink-chip">{k}</span>)}
                    {snap.since && <span className="ink-chip"><CalendarDays className="w-3 h-3" />Journaling since {day(`${snap.since}-01`, 'MMM yyyy')}</span>}
                    <span className="ink-chip">{PERIOD[snap.period]}</span>
                    {host && <a href={snap.link} target="_blank" rel="noopener noreferrer nofollow ugc" className="ink-chip hover:underline" style={{ color: VIOLET }}><Link2 className="w-3 h-3" />{host}</a>}
                  </div>
                </div>
              </div>

              {s && (
                <div className="flex items-center gap-5 @2xl:gap-7 shrink-0 pt-5 @3xl:pt-0 border-t @3xl:border-t-0" style={{ borderColor: 'var(--i-line)' }}>
                  <Ring pct={s.wr}>
                    <span className="text-[22px] ink-num leading-none"><CountUp value={s.wr} format={v => `${Math.round(v)}%`} /></span>
                    <span className="ink-label mt-1" style={{ fontSize: 8 }}>Win rate</span>
                  </Ring>
                  <div><div className="ink-label">Trades</div><div className="text-[26px] ink-num mt-1"><CountUp value={s.trades} format={v => Math.round(v).toLocaleString()} /></div></div>
                  <div><div className="ink-label">Days traded</div><div className="text-[26px] ink-num mt-1"><CountUp value={s.days} format={v => Math.round(v).toLocaleString()} /></div></div>
                </div>
              )}
            </div>
          </section>
        </Rise>

        {empty && <Rise i={1} className="ink-card p-10 text-center"><p className="text-[14px]">Nothing to show yet</p><p className="text-[12.5px] ink-t3 mt-1.5">Stats appear here once trades are logged.</p></Rise>}

        {s && (
          <Rise i={1}>
            <div className="grid grid-cols-2 @2xl:grid-cols-4 gap-3 @2xl:gap-4">
              {m && s.net != null && <Tile label="Net result" value={<CountUp value={s.net} format={v => money(v, 0)} />} cls={tone(s.net)} note={PERIOD[snap.period]} />}
              <Tile label="Profit factor" value={s.pf == null ? '—' : s.pf.toFixed(2)} cls={s.pf != null && s.pf >= 1 ? 'ink-up' : ''} note="Won ÷ lost" />
              <Tile label="Win to loss size" value={s.payoff == null ? '—' : `${s.payoff.toFixed(2)}×`} note="Average win ÷ average loss" />
              <Tile label="Green days" value={`${s.green}%`} cls={s.green >= 50 ? 'ink-up' : ''} note={`Of ${plural(s.days, 'trading day')}`} />
              {s.avgR != null && <Tile label="Average R" value={`${s.avgR > 0 ? '+' : ''}${s.avgR.toFixed(2)}R`} cls={tone(s.avgR)} note="Per trade" />}
              {m && s.avgWin != null && <Tile label="Average win" value={money(s.avgWin, 0)} cls="ink-up" />}
              {m && s.avgLoss != null && <Tile label="Average loss" value={money(-s.avgLoss, 0)} cls="ink-down" />}
              {m && s.dd != null && <Tile label="Deepest drawdown" value={s.dd > 0 ? money(-s.dd, 0) : '$0'} cls={s.dd > 0 ? 'ink-down' : ''} note="From a peak" />}
            </div>
          </Rise>
        )}

        {snap.equity && (
          <Panel i={2} title="Equity curve" right={m ? <span className={tone(snap.equity[snap.equity.length - 1].v)}>{money(snap.equity[snap.equity.length - 1].v, 0)}</span> : 'Shape only, amounts hidden'}>
            <Curve data={snap.equity} showMoney={m} />
          </Panel>
        )}

        {snap.heat && (
          <Panel i={3} title="The last year, day by day" right={heatDays ? `${plural(heatDays, 'trading day')} · ${Math.round((heatGreen / heatDays) * 100)}% green` : undefined}>
            <Heatmap heat={snap.heat} asOf={snap.asOf} showMoney={m} />
          </Panel>
        )}

        {(snap.months || snap.streaks) && (
          <div className="grid grid-cols-1 @4xl:grid-cols-5 gap-4 @2xl:gap-5">
            {snap.months && (
              <Panel i={4} title="Month by month" className={snap.streaks ? '@4xl:col-span-3' : '@4xl:col-span-5'} right={`${snap.months.filter(x => x.v > 0).length} of ${snap.months.length} green`}>
                <Cols data={snap.months.map(x => ({ label: day(`${x.m}-01`, 'MMM'), value: x.v, tip: `${day(`${x.m}-01`, 'MMM yyyy')} · ${plural(x.n, 'trade')} · ${x.wr}% won` }))} height={170} fmt={fmt} />
              </Panel>
            )}
            {snap.streaks && (
              <Panel i={5} title="Streaks" className={snap.months ? '@4xl:col-span-2' : '@4xl:col-span-5'}>
                <div className="grid grid-cols-2 gap-3">
                  <div className="ink-well p-3.5"><div className="ink-label">Best winning run</div><div className="text-[24px] ink-num ink-up mt-1.5">{snap.streaks.win}</div><div className="text-[11px] ink-t3">trades in a row</div></div>
                  <div className="ink-well p-3.5"><div className="ink-label">Longest losing run</div><div className="text-[24px] ink-num ink-down mt-1.5">{snap.streaks.loss}</div><div className="text-[11px] ink-t3">trades in a row</div></div>
                  <div className="ink-well p-3.5"><div className="ink-label">Green days in a row</div><div className="text-[24px] ink-num mt-1.5">{snap.streaks.greenDays}</div><div className="text-[11px] ink-t3">best run</div></div>
                  <div className="ink-well p-3.5"><div className="ink-label">Right now</div><div className={`text-[24px] ink-num mt-1.5 ${tone(snap.streaks.now)}`}>{Math.abs(snap.streaks.now)}</div><div className="text-[11px] ink-t3">{snap.streaks.now > 0 ? 'wins in a row' : snap.streaks.now < 0 ? 'losses in a row' : 'no run'}</div></div>
                </div>
              </Panel>
            )}
          </div>
        )}

        {(snap.weekdays || snap.hours) && (
          <div className="grid grid-cols-1 @3xl:grid-cols-2 gap-4 @2xl:gap-5">
            {snap.weekdays && <Panel i={6} title="Days of the week" right={best(snap.weekdays)}><Cols data={bars(snap.weekdays)} height={160} fmt={fmt} /></Panel>}
            {snap.hours && <Panel i={7} title="Time of day" right={best(snap.hours)}><Cols data={bars(snap.hours)} height={160} fmt={fmt} /></Panel>}
          </div>
        )}

        {(snap.symbols || sides) && (
          <div className="grid grid-cols-1 @3xl:grid-cols-2 gap-4 @2xl:gap-5">
            {snap.symbols && <Panel i={8} title="Markets"><Table rows={snap.symbols} showMoney={m} /></Panel>}
            {sides && (
              <Panel i={9} title="Long and short">
                <div className="flex items-center gap-6">
                  <Donut parts={[{ value: sides.long.n, color: VIOLET }, { value: sides.short.n, color: 'var(--i-tx-4)' }]} center={`${sideTotal ? Math.round((sides.long.n / sideTotal) * 100) : 0}%`} sub="long" />
                  <div className="flex-1 min-w-0 space-y-4">
                    {[sides.long, sides.short].map((x, i) => (
                      <div key={x.label}>
                        <div className="flex items-center gap-2 text-[13px]"><i className="w-2 h-2 rounded-full" style={{ background: i ? 'var(--i-tx-4)' : VIOLET }} /><span style={{ fontWeight: 500 }}>{x.label}</span><span className="text-[11px] ink-t4 ink-tnum">{plural(x.n, 'trade')}</span><span className="flex-1" />
                          <span className={`ink-num ${tone(x.v)}`}>{m ? money(x.v, 0) : <Trend v={x.v} />}</span></div>
                        <div className="text-[11.5px] ink-t3 mt-1 ink-tnum">{x.n ? `${x.wr}% won` : 'No trades'}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </Panel>
            )}
          </div>
        )}

        {snap.setups && <Panel i={10} title="Setups"><Table rows={snap.setups} showMoney={m} /></Panel>}

        {snap.top && (snap.top.best.length > 0 || snap.top.worst.length > 0) && (
          <div className="grid grid-cols-1 @3xl:grid-cols-2 gap-4 @2xl:gap-5">
            <Panel i={11} title="Best trades"><Deals list={snap.top.best} /></Panel>
            <Panel i={12} title="Worst trades"><Deals list={snap.top.worst} /></Panel>
          </div>
        )}

        {snap.recent && <Panel i={13} title="Latest trades"><Deals list={snap.recent} /></Panel>}

        <p className="text-center text-[11.5px] ink-t4 pt-1">
          {updatedAt && !isNaN(new Date(updatedAt).getTime()) ? `Updated ${format(new Date(updatedAt), 'MMM d, yyyy')} · ` : ''}Self-reported from the trader's own journal. Not financial advice.
        </p>
      </div>
    </div>
  );
}

/** "Best: Tue" for a chart's corner */
function best(rows: Row[]): string | undefined {
  const top = rows.filter(r => r.n > 0 && r.v > 0).sort((a, b) => b.v - a.v)[0];
  return top ? `Best: ${top.label}` : undefined;
}
