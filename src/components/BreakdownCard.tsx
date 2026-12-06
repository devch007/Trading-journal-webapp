import React, { useState } from "react";
import { motion } from "motion/react";
import { EASE, Rise, money, tone, grad, glow } from "./futures/ui";

const UP = "var(--i-up)", DOWN = "var(--i-down)";

export interface Slice { label: string; long?: string; value: number; n: number; wins: number }
const wr = (d: Slice) => (d.n ? Math.round((d.wins / d.n) * 100) : 0);
const trades = (n: number) => `${n} trade${n === 1 ? "" : "s"}`;

/** Best, worst and busiest slice as three small tiles under a chart */
function Foot({ data, onPick }: { data: Slice[]; onPick?: (d: Slice) => void }) {
  const live = data.filter(d => d.n > 0);
  if (!live.length) return null;
  const best = live.reduce((a, b) => (b.value > a.value ? b : a));
  const worst = live.reduce((a, b) => (b.value < a.value ? b : a));
  const busy = live.reduce((a, b) => (b.n > a.n ? b : a));
  const tiles: [string, Slice, string, string][] = [
    ["Best", best, money(best.value, 0), tone(best.value)],
    ["Worst", worst, money(worst.value, 0), tone(worst.value)],
    ["Busiest", busy, trades(busy.n), ""],
  ];
  return (
    <div className="grid grid-cols-3 gap-2 mt-4">
      {tiles.map(([k, d, v, cls]) => (
        <button key={k} type="button" disabled={!onPick} onClick={() => onPick?.(d)} className={`ink-well px-2.5 py-2 text-left min-w-0 ${onPick ? "cursor-pointer hover:border-[var(--i-line-2)] transition-colors" : ""}`}>
          <span className="block ink-label" style={{ fontSize: 9 }}>{k}</span>
          <span className="block text-[12.5px] truncate mt-0.5" style={{ fontWeight: 500, color: "var(--i-tx)" }}>{d.long || d.label}</span>
          <span className={`block text-[11.5px] ink-tnum truncate ${cls || "ink-t3"}`}>{v}</span>
        </button>
      ))}
    </div>
  );
}

/** Columns around a zero line with guide lines, values, trade counts and a glow on the best one */
function Columns({ data, height = 228, onPick }: { data: Slice[]; height?: number; onPick?: (d: Slice) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const pos = Math.max(0, ...data.map(d => d.value)), neg = Math.max(0, ...data.map(d => -d.value));
  const span = pos + neg || 1;
  const dense = data.length > 9;
  // Narrow columns get short labels ($4.8k) so neighbours never touch
  const short = (v: number) => (data.length > 7 && Math.abs(v) >= 1000 ? `${v < 0 ? "-" : "+"}$${(Math.abs(v) / 1000).toFixed(1)}k` : money(v, 0));
  const pad = dense ? 8 : 18;
  const plot = height - pad * 2, zero = pad + (pos / span) * plot;
  const bestI = data.reduce((bi, d, i) => (d.n && d.value > 0 && (bi < 0 || d.value > data[bi].value) ? i : bi), -1);
  const gap = data.length > 16 ? 3 : data.length > 9 ? 5 : 9;
  return (
    <div>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        {/* guide lines */}
        {[0.25, 0.5, 0.75].map(f => <span key={f} className="absolute left-0 right-0 border-t border-dashed" style={{ top: pad + plot * f, borderColor: "var(--i-line)" }} />)}
        <span className="absolute left-0 right-0 h-px" style={{ top: zero, background: "var(--i-line-2)" }} />
        <div className="absolute inset-0 flex" style={{ gap }}>
          {data.map((d, i) => {
            const up = d.value >= 0, color = up ? UP : DOWN;
            const h = d.n ? Math.max(4, (Math.abs(d.value) / span) * plot) : 0;
            const on = hover === i;
            return (
              <div key={d.label} className={`relative flex-1 min-w-0 h-full ${d.n && onPick ? "cursor-pointer" : ""}`} onMouseEnter={() => setHover(i)} onClick={d.n && onPick ? () => onPick(d) : undefined}>
                {/* a faint lane for every slot, so empty days still read as days */}
                <span className="absolute left-0 right-0 mx-auto rounded-lg transition-colors" style={{ maxWidth: 48, top: pad - 6, bottom: pad - 6, background: on ? "rgb(var(--i-hi) / .05)" : "rgb(var(--i-hi) / .022)" }} />
                {d.n > 0 && (
                  <motion.span className="absolute left-0 right-0 mx-auto" style={{ maxWidth: 48, background: grad(color, up ? "top" : "bottom"), borderRadius: up ? "8px 8px 3px 3px" : "3px 3px 8px 8px", boxShadow: on || i === bestI ? glow(color, on ? 22 : 14) : "none", opacity: hover == null || on ? 1 : 0.4, ...(up ? { bottom: height - zero } : { top: zero }), transition: "opacity .15s, box-shadow .2s" }}
                    initial={{ height: 0 }} animate={{ height: h }} transition={{ duration: 0.6, delay: Math.min(i, 24) * 0.025, ease: EASE }} />
                )}
                {d.n > 0 && !dense && <span className={`absolute left-0 right-0 text-center text-[10px] ink-tnum ${tone(d.value)}`} style={{ fontWeight: 500, ...(up ? { bottom: height - zero + h + 3 } : { top: zero + h + 3 }) }}>{short(d.value)}</span>}
                {on && d.n > 0 && (
                  <span className="absolute z-10 left-1/2 -translate-x-1/2 ink-overlay px-2.5 py-1.5 whitespace-nowrap pointer-events-none" style={{ borderRadius: 9, ...(up ? { top: Math.max(0, zero - h - 62) } : { top: Math.max(0, zero - 58) }) }}>
                    <span className="block ink-label" style={{ fontSize: 9 }}>{d.long || d.label}</span>
                    <span className={`block text-[12.5px] ink-num ${tone(d.value)}`}>{money(d.value, 0)}</span>
                    <span className="block text-[10.5px] ink-t3 ink-tnum">{trades(d.n)} · {wr(d)}% won</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex mt-2" style={{ gap }}>
        {data.map((d, i) => (
          <span key={d.label} className="flex-1 min-w-0 text-center">
            <span className="block ink-label truncate" style={{ fontSize: 9, color: i === bestI ? "var(--i-tx)" : undefined }}>{d.label}</span>
            {!dense && <span className="block text-[9.5px] ink-tnum ink-t4 mt-0.5">{d.n || "·"}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Ranked rows: name, trades and win rate, a bar and the result, with the share of trades on top */
function Rows({ data, onPick }: { data: Slice[]; onPick?: (d: Slice) => void }) {
  const mx = Math.max(1, ...data.map(d => Math.abs(d.value)));
  const total = data.reduce((a, d) => a + d.n, 0) || 1;
  return (
    <div>
      <div className="flex h-1.5 rounded-full overflow-hidden gap-0.5" title="Share of trades">
        {data.map((d, i) => <motion.span key={d.label} className="h-full rounded-full" style={{ background: d.value >= 0 ? UP : DOWN, opacity: 0.85 - i * 0.12 }} initial={{ width: 0 }} animate={{ width: `${(d.n / total) * 100}%` }} transition={{ duration: 0.6, ease: EASE }} />)}
      </div>
      <div className="mt-3 space-y-2">
        {data.slice(0, 5).map((d, i) => (
          <button key={d.label} type="button" disabled={!onPick} onClick={() => onPick?.(d)} className={`ink-well w-full text-left px-3 py-2.5 block ${onPick ? "cursor-pointer hover:border-[var(--i-line-2)] transition-colors" : ""}`}>
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[13px] truncate" style={{ fontWeight: 500, color: "var(--i-tx)" }}>{d.label}</span>
              <span className={`text-[13.5px] ink-num shrink-0 ${tone(d.value)}`}>{money(d.value, 0)}</span>
            </span>
            <span className="ink-track block mt-2" style={{ height: 6 }}>
              <motion.span className="block h-full rounded-full" style={{ background: grad(d.value >= 0 ? UP : DOWN, "right"), boxShadow: glow(d.value >= 0 ? UP : DOWN, 10) }} initial={{ width: 0 }} animate={{ width: `${Math.max(3, (Math.abs(d.value) / mx) * 100)}%` }} transition={{ duration: 0.6, delay: i * 0.05, ease: EASE }} />
            </span>
            <span className="flex items-center justify-between gap-3 mt-1.5 text-[11px] ink-t3 ink-tnum">
              <span>{trades(d.n)} · {Math.round((d.n / total) * 100)}% of all</span>
              <span>{wr(d)}% won</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** One "where the money comes from" card: a headline, the chart, and best / worst / busiest underneath */
export function BreakdownCard({ i, title, hint, data, kind = "cols", empty = "Not enough data yet", onPick, className }: { i?: number; title: string; hint?: string; data: Slice[]; kind?: "cols" | "rows"; empty?: string; onPick?: (d: Slice) => void; className?: string }) {
  const live = data.filter(d => d.n > 0);
  const best = live.length ? live.reduce((a, b) => (b.value > a.value ? b : a)) : null;
  return (
    <Rise i={i} className={`ink-card p-5 sm:p-6 flex flex-col ${className || ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[14px]">{title}</h3>
          <p className="text-[11.5px] ink-t3 mt-0.5 truncate">{best ? <>{best.value > 0 ? "Strongest" : "Least bad"}: <span style={{ color: "var(--i-tx)" }}>{best.long || best.label}</span> <span className={tone(best.value)}>{money(best.value, 0)}</span></> : hint || " "}</p>
        </div>
        {hint && best && <span className="ink-chip shrink-0">{hint}</span>}
      </div>
      {live.length === 0 ? <div className="flex-1 min-h-[150px] flex items-center justify-center text-[12px] ink-t4 text-center">{empty}</div> : (
        <div className="mt-5 flex-1 flex flex-col justify-between">
          {kind === "cols" ? <Columns data={data} onPick={onPick} /> : <Rows data={data} onPick={onPick} />}
          {kind === "cols" ? <Foot data={data} onPick={onPick} /> : onPick ? <p className="text-[11px] ink-t4 mt-3">Tap one to ask the coach about it.</p> : null}
        </div>
      )}
    </Rise>
  );
}
