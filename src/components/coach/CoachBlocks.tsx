import React, { useId, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { Cols, HBars } from '../futures/InsightsView';
import { EASE, money } from '../futures/ui';

/** The visual pieces the coach can put inside an answer: charts, stat tiles and follow-up choices */

export interface ChartSpec { type: 'bars' | 'line' | 'rows'; title?: string; unit?: string; data: { label: string; value: number }[] }
export interface StatSpec { label: string; value: string; tone?: 'good' | 'bad' | 'warn' }
export type Segment =
  | { t: 'md'; text: string }
  | { t: 'chart'; spec: ChartSpec }
  | { t: 'stats'; items: StatSpec[] }
  | { t: 'options'; items: string[] };

const BLOCK = /```(chart|stats|options)[ \t]*\n?([\s\S]*?)```/g;

/** Split an answer into prose and the blocks the coach wrote. Anything malformed is dropped, never shown raw. */
export function parseAnswer(text: string): Segment[] {
  const out: Segment[] = [];
  const md = (s: string) => { const t = s.replace(/```(chart|stats|options)[\s\S]*$/, '').trim(); if (t) out.push({ t: 'md', text: t }); };
  let last = 0;
  for (const m of text.matchAll(BLOCK)) {
    md(text.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    try {
      const j = JSON.parse(m[2]);
      if (m[1] === 'chart') {
        const data = (Array.isArray(j?.data) ? j.data : []).map((d: any) => ({ label: String(d?.label ?? ''), value: Number(d?.value) })).filter((d: any) => d.label && Number.isFinite(d.value)).slice(0, 40);
        if (data.length >= 2) out.push({ t: 'chart', spec: { type: j.type === 'line' || j.type === 'rows' ? j.type : 'bars', title: j.title ? String(j.title) : undefined, unit: typeof j.unit === 'string' ? j.unit : '', data } });
      } else if (m[1] === 'stats') {
        const items = (Array.isArray(j) ? j : []).map((s: any) => ({ label: String(s?.label ?? ''), value: String(s?.value ?? ''), tone: s?.tone })).filter((s: StatSpec) => s.label && s.value).slice(0, 4);
        if (items.length) out.push({ t: 'stats', items });
      } else {
        const items = (Array.isArray(j) ? j : []).map((s: any) => String(s).trim()).filter(Boolean).slice(0, 4);
        if (items.length) out.push({ t: 'options', items });
      }
    } catch { /* a block that is not valid JSON is skipped */ }
  }
  md(text.slice(last));
  return out;
}

const fmtFor = (unit?: string) => (v: number) => unit === '$' ? money(v, Math.abs(v) < 100 && v % 1 ? 2 : 0) : unit === '%' ? `${Math.round(v * 10) / 10}%` : `${Math.round(v * 100) / 100}${unit ? ` ${unit}` : ''}`;

/** A line with a soft fill, for curves such as cumulative P&L. Move across it to read any point. */
export function Line({ data, height = 150, fmt }: { data: { label: string; value: number }[]; height?: number; fmt: (v: number) => string }) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const W = 600, H = height, P = 6;
  const vals = data.map(d => d.value);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
  const x = (i: number) => P + (i / (data.length - 1)) * (W - P * 2);
  const y = (v: number) => P + (1 - (v - lo) / span) * (H - P * 2);
  // Smooth curve: each segment eases out of one point and into the next, so it never overshoots a value
  const path = data.map((d, i) => {
    const px = x(i).toFixed(1), py = y(d.value).toFixed(1);
    if (!i) return `M${px},${py}`;
    const mid = ((x(i - 1) + x(i)) / 2).toFixed(1);
    return `C${mid},${y(data[i - 1].value).toFixed(1)} ${mid},${py} ${px},${py}`;
  }).join(' ');
  const endV = vals[vals.length - 1];
  const color = endV >= 0 ? 'var(--i-up)' : 'var(--i-down)';
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left) / r.width) * (data.length - 1)))));
  };
  const cur = at == null ? null : data[at];
  return (
    <div>
      <div className="relative touch-none" style={{ height }} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full block" preserveAspectRatio="none" role="img" aria-label={`Line chart ending at ${fmt(endV)}`}>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="var(--i-line-2)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <motion.path d={`${path} L${x(data.length - 1)},${y(lo)} L${x(0)},${y(lo)} Z`} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.25 }} />
          <motion.path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease: EASE }} />
        </svg>
        {cur && at != null && (<>
          <span className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: `${(x(at) / W) * 100}%`, background: 'var(--i-line-2)' }} />
          <span className="absolute w-2.5 h-2.5 rounded-full -translate-x-1/2 -translate-y-1/2 pointer-events-none" style={{ left: `${(x(at) / W) * 100}%`, top: `${(y(cur.value) / H) * 100}%`, background: color, boxShadow: '0 0 0 3px var(--i-panel)' }} />
          <span className="absolute z-10 ink-overlay px-2 py-1 whitespace-nowrap pointer-events-none" style={{ borderRadius: 8, top: 0, ...(at > data.length / 2 ? { right: `${100 - (x(at) / W) * 100 + 2}%` } : { left: `${(x(at) / W) * 100 + 2}%` }) }}>
            <span className="block ink-label" style={{ fontSize: 9 }}>{cur.label}</span><span className={`block text-[12px] ink-num ${cur.value >= 0 ? 'ink-up' : 'ink-down'}`}>{fmt(cur.value)}</span>
          </span>
        </>)}
      </div>
      <div className="flex justify-between text-[11px] ink-t4 ink-tnum mt-1.5"><span>{data[0].label}</span><span style={{ color }}>{fmt(endV)}</span><span>{data[data.length - 1].label}</span></div>
    </div>
  );
}

export function ChartBlock({ spec, onPick }: { spec: ChartSpec; onPick?: (q: string) => void }) {
  const fmt = fmtFor(spec.unit);
  const pick = onPick ? (label: string) => onPick(`Tell me more about ${label}${spec.title ? ` (${spec.title})` : ''}.`) : undefined;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.35 }} className="ink-well p-4 my-2">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <span className="ink-label">{spec.title || 'Chart'}</span>
        <span className="text-[10.5px] ink-t4">{spec.type === 'line' ? 'Move across to read it' : pick ? 'Tap one to dig in' : ''}</span>
      </div>
      {spec.type === 'line' ? <Line data={spec.data} fmt={fmt} />
        : spec.type === 'rows' ? <HBars data={spec.data} fmt={fmt} labelW={110} onPick={pick} />
        : <Cols data={spec.data.map(d => ({ ...d, tip: fmt(d.value) }))} height={150} values={spec.data.length <= 8} fmt={fmt} onPick={pick} />}
    </motion.div>
  );
}

const TONES = { good: 'ink-up', bad: 'ink-down', warn: '' } as const;
export function StatsBlock({ items, onPick }: { items: StatSpec[]; onPick?: (q: string) => void }) {
  return (
    <div className="grid gap-2 my-2" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 4)}, minmax(0, 1fr))` }}>
      {items.map((s, i) => (
        <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.3, delay: 0.05 * i }} onClick={onPick ? () => onPick(`Explain my ${s.label.toLowerCase()} of ${s.value}.`) : undefined} role={onPick ? 'button' : undefined} className={`ink-well px-3 py-2.5 min-w-0 ${onPick ? 'ink-lift cursor-pointer' : ''}`}>
          <div className={`text-[17px] ink-num truncate ${s.tone && s.tone !== 'warn' ? TONES[s.tone] : ''}`} style={s.tone === 'warn' ? { color: 'var(--i-warn)' } : undefined}>{s.value}</div>
          <div className="text-[11px] ink-t3 mt-0.5 truncate">{s.label}</div>
        </motion.div>
      ))}
    </div>
  );
}

export function OptionsBlock({ items, onPick, disabled }: { items: string[]; onPick: (q: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2 pt-2">
      {items.map((o, i) => (
        <motion.button key={o} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.3, delay: 0.15 + 0.06 * i }} disabled={disabled} onClick={() => onPick(o)}
          className="ink-lift inline-flex items-center gap-1.5 text-left text-[12.5px] pl-3 pr-2.5 py-1.5 rounded-full border cursor-pointer disabled:opacity-50 disabled:cursor-default" style={{ borderColor: 'var(--i-line-2)', background: 'var(--i-raised)', color: 'var(--i-tx)' }}>
          {o}<ArrowUpRight className="w-3 h-3 ink-t3 shrink-0" />
        </motion.button>
      ))}
    </div>
  );
}
