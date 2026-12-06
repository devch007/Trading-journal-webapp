import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform, animate } from "motion/react";
import { EASE, money, tone, CountUp } from "./ui";

export interface EquityPoint { label: string; eq: number }

/** Deterministic grain so the stipple looks the same on every render */
function grain(count: number, size: number, seed: number) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return Array.from({ length: count }, () => ({ x: rnd() * size, y: rnd() * size, r: 0.45 + rnd() * 0.6, o: 0.45 + rnd() * 0.55 }));
}
const TILE = 96;
const DOTS = grain(1150, TILE, 11);

/**
 * Stippled equity curve: green above the zero line, red below it.
 * The crosshair glides along the line with a spring instead of snapping between points.
 */
export function EquityChart({ data, height = 240, compact = false, valueLabel = "Equity", onHover }: { data: EquityPoint[]; height?: number; compact?: boolean; valueLabel?: string; onHover?: (p: EquityPoint | null) => void }) {
  const id = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The full chart keeps a gutter on the right for the price scale
  const padT = compact ? 14 : 22, padB = compact ? 8 : 28, padR = compact ? 0 : 60;
  const geo = useMemo(() => {
    const n = data.length;
    const vals = data.map(d => d.eq);
    const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
    // Round the scale to tidy steps (1, 2, 2.5 or 5 times a power of ten) so the side numbers read cleanly
    const rough = (hi - lo || 1) / 4;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(v => v >= rough) || rough;
    const max = hi, min = lo;
    const span = max - min || 1;
    const ticks: number[] = [];
    if (!compact) for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
    const plotH = height - padT - padB, plotW = Math.max(1, w - padR);
    const X = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * plotW);
    const Y = (v: number) => padT + ((max - v) / span) * plotH;
    const pts = data.map((d, i) => [X(i), Y(d.eq)] as const);
    // Monotone cubic: rounds the corners without ever overshooting a real value
    const dx = n > 1 ? pts[1][0] - pts[0][0] : 1;
    const slope = pts.map((_, i) => (i < n - 1 ? (pts[i + 1][1] - pts[i][1]) / dx : 0));
    const tan = pts.map((_, i) => {
      if (i === 0) return slope[0] || 0;
      if (i === n - 1) return slope[n - 2] || 0;
      const a = slope[i - 1], b = slope[i];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    let line = n ? `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}` : "";
    for (let i = 0; i < n - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      line += ` C${(x0 + dx / 3).toFixed(2)},${(y0 + (tan[i] * dx) / 3).toFixed(2)} ${(x1 - dx / 3).toFixed(2)},${(y1 - (tan[i + 1] * dx) / 3).toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`;
    }
    /** Height of the curve at any x, so the marker rides the line exactly */
    const yAt = (x: number) => {
      if (n < 2) return pts[0]?.[1] ?? 0;
      const i = Math.min(n - 2, Math.max(0, Math.floor(x / dx))); const t = Math.min(1, Math.max(0, (x - pts[i][0]) / dx));
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * dx * tan[i] + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * dx * tan[i + 1];
    };
    const zero = Y(0);
    const area = n ? `${line} L${pts[n - 1][0].toFixed(2)},${zero.toFixed(2)} L${pts[0][0].toFixed(2)},${zero.toFixed(2)} Z` : "";
    return { pts, line, area, zero, max, min, plotW, yAt, ticks, Y, X, step };
  }, [data, w, height, padT, padB, padR]);

  // Hover: springs make the marker travel smoothly
  const [active, setActive] = useState(false);
  const [idx, setIdx] = useState(data.length - 1);
  const mx = useMotionValue(0), my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 520, damping: 42, mass: 0.6 });
  const sy = useSpring(my, { stiffness: 520, damping: 42, mass: 0.6 });
  const dimX = useTransform(sx, v => v);
  const dimW = useTransform(sx, v => Math.max(0, geo.plotW - v));
  const tipX = useTransform(sx, v => Math.min(Math.max(v, 74), Math.max(74, geo.plotW - 74)));
  const tipY = useTransform(sy, v => Math.max(2, v - 96));
  const show = useMotionValue(0);
  const dimO = useTransform(show, v => v * 0.62);
  const reveal = useMotionValue(0);
  const revealW = useTransform(reveal, v => v * (geo.plotW + 4));

  useEffect(() => { const c = animate(reveal, 1, { duration: 1.1, ease: EASE }); return () => c.stop(); }, [reveal, data.length]);
  useEffect(() => { const c = animate(show, active ? 1 : 0, { duration: active ? 0.16 : 0.28 }); return () => c.stop(); }, [active, show]);

  const move = (clientX: number) => {
    const el = wrap.current; if (!el || geo.pts.length < 2) return;
    const x = Math.min(Math.max(clientX - el.getBoundingClientRect().left, 0), geo.plotW);
    const f = (x / geo.plotW) * (geo.pts.length - 1);
    const y = geo.yAt(x);
    if (!active) { mx.jump(x); my.jump(y); }
    mx.set(x); my.set(y);
    const i = Math.round(f);
    if (i !== idx || !active) onHover?.(data[i] ?? null);
    setIdx(i); setActive(true);
  };
  const leave = () => { setActive(false); onHover?.(null); };

  const cur = data[Math.min(idx, data.length - 1)];
  const prev = idx > 0 ? data[idx - 1] : null;
  const last = data[data.length - 1];
  const fmtAxis = (v: number) => {
    const a = Math.abs(v), sign = v < 0 ? "-" : v > 0 ? "+" : "";
    if (a >= 1000) return `${sign}$${(a / 1000).toFixed(geo.step < 1000 ? 1 : 0)}k`;
    return `${sign}$${geo.step < 1 ? a.toFixed(2) : geo.step % 1 ? a.toFixed(1) : Math.round(a)}`;
  };
  const lastY = geo.pts.length ? geo.pts[geo.pts.length - 1][1] : 0;
  // A few dates along the bottom, skipping repeats
  const dates = useMemo(() => {
    const n = data.length;
    if (n < 2) return [] as { x: number; text: string; align: "start" | "middle" | "end" }[];
    const want = Math.min(5, Math.max(2, Math.floor(geo.plotW / 150)));
    const out: { x: number; text: string; align: "start" | "middle" | "end" }[] = [];
    for (let k = 0; k < want; k++) {
      const i = k === 0 ? 1 : Math.round(1 + (k / (want - 1)) * (n - 2));
      const text = data[Math.min(i, n - 1)]?.label.split(" · ")[0] || "";
      if (!text || out.some(o => o.text === text)) continue;
      out.push({ x: k === 0 ? 0 : geo.X(i), text, align: k === 0 ? "start" : k === want - 1 ? "end" : "middle" });
    }
    return out;
  }, [data, geo]);

  return (
    <div ref={wrap} className="relative select-none touch-pan-y" style={{ height, cursor: data.length > 1 ? "crosshair" : "default" }}
      onPointerMove={e => move(e.clientX)} onPointerDown={e => move(e.clientX)} onPointerLeave={leave} onPointerCancel={leave}>
      {w > 0 && data.length > 1 && (
        <svg width={w} height={height} className="block overflow-visible">
          <defs>
            {(["u", "d"] as const).map(k => (
              <pattern key={k} id={`g${k}${id}`} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                {DOTS.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={k === "u" ? "var(--i-up)" : "var(--i-down)"} opacity={d.o} />)}
              </pattern>
            ))}
            <clipPath id={`up${id}`}><rect x={0} y={0} width={geo.plotW + 1} height={geo.zero} /></clipPath>
            <clipPath id={`dn${id}`}><rect x={0} y={geo.zero} width={geo.plotW + 1} height={Math.max(0, height - geo.zero)} /></clipPath>
            <clipPath id={`rv${id}`}><motion.rect x={-2} y={0} height={height} style={{ width: revealW }} /></clipPath>
            <linearGradient id={`fu${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset="1" stopColor="#fff" stopOpacity="0.55" /></linearGradient>
            <mask id={`mu${id}`}><rect x={0} y={0} width={w} height={geo.zero} fill={`url(#fu${id})`} /></mask>
            <linearGradient id={`fd${id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="1" /><stop offset="1" stopColor="#fff" stopOpacity="0.55" /></linearGradient>
            <mask id={`md${id}`}><rect x={0} y={geo.zero} width={w} height={Math.max(0, height - geo.zero)} fill={`url(#fd${id})`} /></mask>
          </defs>

          {/* scale lines */}
          {geo.ticks.map(v => v !== 0 && <line key={v} x1={0} x2={geo.plotW} y1={geo.Y(v)} y2={geo.Y(v)} stroke="var(--i-line)" strokeDasharray="2 5" />)}

          <g clipPath={`url(#rv${id})`}>
            {/* soft tint under the grain */}
            <g clipPath={`url(#up${id})`}><path d={geo.area} fill="var(--i-up)" opacity={0.14} /></g>
            <g clipPath={`url(#dn${id})`}><path d={geo.area} fill="var(--i-down)" opacity={0.16} /></g>
            {/* stipple */}
            <g clipPath={`url(#up${id})`} mask={`url(#mu${id})`}><path d={geo.area} fill={`url(#gu${id})`} /></g>
            <g clipPath={`url(#dn${id})`} mask={`url(#md${id})`}><path d={geo.area} fill={`url(#gd${id})`} /></g>
            {/* line */}
            <g clipPath={`url(#up${id})`}><path d={geo.line} fill="none" stroke="var(--i-up)" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" /></g>
            <g clipPath={`url(#dn${id})`}><path d={geo.line} fill="none" stroke="var(--i-down)" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" /></g>
          </g>

          {/* zero line */}
          <line x1={0} x2={geo.plotW} y1={geo.zero} y2={geo.zero} stroke="var(--i-line-2)" />
          {!compact && <line x1={geo.plotW} x2={geo.plotW} y1={padT - 8} y2={height - padB + 6} stroke="var(--i-line)" />}

          {/* everything right of the cursor falls back */}
          <motion.rect y={0} height={height} fill="var(--i-panel)" style={{ x: dimX, width: dimW, opacity: dimO }} pointerEvents="none" />
          <motion.g style={{ opacity: show }} pointerEvents="none">
            <motion.line y1={0} y2={height} stroke="var(--i-line-2)" strokeDasharray="2 4" style={{ x: sx }} />
            <motion.circle r={9} fill={cur && cur.eq >= 0 ? "var(--i-up)" : "var(--i-down)"} opacity={0.18} style={{ x: sx, y: sy }} />
            <motion.circle r={3.5} fill="var(--i-panel)" stroke={cur && cur.eq >= 0 ? "var(--i-up)" : "var(--i-down)"} strokeWidth={1.75} style={{ x: sx, y: sy }} />
          </motion.g>
        </svg>
      )}

      {!compact && w > 0 && data.length > 1 && (
        <>
          {/* price scale on the right */}
          {geo.ticks.map(v => Math.abs(geo.Y(v) - lastY) > 13 && (
            <span key={v} className="absolute ink-tnum pointer-events-none -translate-y-1/2" style={{ left: geo.plotW + 8, top: geo.Y(v), fontSize: 10.5, color: v === 0 ? "var(--i-tx-2)" : "var(--i-tx-3)" }}>{v === 0 ? "$0" : fmtAxis(v)}</span>
          ))}
          {/* where the curve stands now */}
          <span className="absolute ink-tnum pointer-events-none -translate-y-1/2 px-1.5 py-0.5 rounded-md" style={{ left: geo.plotW + 4, top: lastY, fontSize: 10.5, fontWeight: 600, color: "var(--i-cta-tx)", background: last.eq >= 0 ? "var(--i-up)" : "var(--i-down)" }}>{money(last.eq, Math.abs(last.eq) < 1000 ? 0 : 0)}</span>
          {dates.map(d => (
            <span key={d.text} className="absolute bottom-1.5 ink-label pointer-events-none whitespace-nowrap" style={{ fontSize: 9, ...(d.align === "start" ? { left: 20 } : d.align === "end" ? { right: w - geo.plotW + 6 } : { left: d.x, transform: "translateX(-50%)" }) }}>{d.text}</span>
          ))}
        </>
      )}

      {/* tooltip */}
      {cur && (
        <motion.div className="absolute top-0 left-0 pointer-events-none z-10" style={{ x: tipX, y: tipY, opacity: show }}>
          <div className="ink-overlay px-3 py-2 -translate-x-1/2 whitespace-nowrap" style={{ borderRadius: 11, boxShadow: "0 10px 30px rgb(0 0 0 / .35)" }}>
            <div className="ink-label" style={{ fontSize: 9 }}>{cur.label}</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className={`text-[14px] ink-num ${tone(cur.eq)}`}><CountUp value={cur.eq} format={v => money(v)} duration={0.3} /></span>
              {prev && <span className={`text-[11px] ink-tnum ${tone(cur.eq - prev.eq)}`}>{money(cur.eq - prev.eq, 0)}</span>}
            </div>
            <div className="text-[10px] ink-t4">{valueLabel}</div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
