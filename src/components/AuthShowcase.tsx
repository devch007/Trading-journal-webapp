import React, { useId } from "react";
import { motion } from "motion/react";
import { EASE } from "./futures/ui";
import { Orb } from "./coach/CoachChat";

// An example curve, not anyone's real account
const PTS = [0, 6, 3, 11, 9, 18, 15, 14, 24, 21, 30, 28, 39, 36, 47, 52, 49, 61, 58, 70];
const W = 440, H = 150;
const x = (i: number) => (i / (PTS.length - 1)) * W;
const y = (v: number) => H - 10 - (v / 70) * (H - 26);
const LINE = PTS.map((v, i) => {
  if (!i) return `M${x(0)},${y(v)}`;
  const mid = (x(i - 1) + x(i)) / 2;
  return `C${mid},${y(PTS[i - 1])} ${mid},${y(v)} ${x(i)},${y(v)}`;
}).join(" ");

const POINTS: [string, string][] = [
  ["Log or import", "CFD and futures trades in one journal"],
  ["See the pattern", "Best days, hours, sessions and setups"],
  ["Ask the coach", "Answers built from your own trades"],
];

/** The left side of the sign-in screen: what the journal looks like, with an example curve and the coach */
export function AuthShowcase() {
  const id = useId();
  return (
    <div className="relative w-full max-w-[520px]">
      <motion.h2 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }} className="text-[40px] xl:text-[46px] ink-grad" style={{ fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1.12, paddingBottom: 4 }}>
        Know why you win.<br />Fix why you lose.
      </motion.h2>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.15 }} className="text-[15px] ink-t2 mt-4 max-w-[420px]">
        A trading journal that reads your trades back to you: what works, what costs money, and what to do next session.
      </motion.p>

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.2, ease: EASE }} className="ink-card ink-hero mt-8 overflow-hidden">
        <div className="px-5 pt-5 flex items-start justify-between gap-3">
          <div>
            <span className="ink-label">Net P&L</span>
            <div className="text-[30px] ink-num ink-up mt-1">+$15,486</div>
          </div>
          <span className="ink-chip">Example</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full block mt-1" preserveAspectRatio="none" style={{ height: 150 }} aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--i-up)" stopOpacity=".3" /><stop offset="1" stopColor="var(--i-up)" stopOpacity="0" /></linearGradient>
          </defs>
          {[0.3, 0.6].map(f => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--i-line)" strokeDasharray="2 6" />)}
          <motion.path d={`${LINE} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 1.1 }} />
          <motion.path d={LINE} fill="none" stroke="var(--i-up)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.4, ease: "easeInOut" }} />
          <motion.circle cx={x(PTS.length - 1) - 3} cy={y(70)} r="4" fill="var(--i-up)" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.55, 1] }} transition={{ duration: 2.4, delay: 2.1, repeat: Infinity, repeatType: "mirror" }} style={{ filter: "drop-shadow(0 0 6px var(--i-up))" }} />
        </svg>
        <div className="grid grid-cols-3 border-t" style={{ borderColor: "var(--i-line)" }}>
          {[["Win rate", "64%"], ["Profit factor", "2.70"], ["Best day", "Thursday"]].map(([k, v], i) => (
            <div key={k} className={`px-5 py-3 ${i ? "border-l" : ""}`} style={{ borderColor: "var(--i-line)" }}>
              <div className="text-[11px] ink-t3">{k}</div>
              <div className="text-[14px] ink-tnum mt-0.5" style={{ fontWeight: 500, color: "var(--i-tx)" }}>{v}</div>
            </div>
          ))}
        </div>
      </motion.div>

      {/* the coach, speaking */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.9, ease: EASE }} className="flex items-end gap-3 mt-4">
        <Orb size={38} live />
        <div className="ink-well px-4 py-3 text-[13px] ink-t2" style={{ borderRadius: "16px 16px 16px 5px" }}>
          <span style={{ color: "var(--i-tx)", fontWeight: 500 }}>Thursdays pay best.</span> Trades taken right after a loss cost you the most.
        </div>
      </motion.div>

      <div className="grid grid-cols-3 gap-4 mt-8">
        {POINTS.map(([t, d], i) => (
          <motion.div key={t} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 1.1 + i * 0.08, ease: EASE }}>
            <span className="ink-label" style={{ color: "var(--i-violet)" }}>0{i + 1}</span>
            <div className="text-[13px] mt-1.5" style={{ fontWeight: 500, color: "var(--i-tx)" }}>{t}</div>
            <div className="text-[12px] ink-t3 mt-0.5">{d}</div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
