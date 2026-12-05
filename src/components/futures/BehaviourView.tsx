import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { format } from "date-fns";
import type { FuturesTrade } from "../../types/database";
import { behaviourReport, type DotRow, type DayOutcome } from "../../lib/futuresInsights";
import { EASE, money, tone, signed, Rise, Seg, grad, glow } from "./ui";

export const fmtAvg = (v: number, useR: boolean) => (useR ? signed(v, 'R') : money(v, 0));

/** Card with a question as its title, the headline answer on the right and a one-line signal at the bottom. */
export function Panel({ i, title, right, signal, children, className }: { i?: number; title: string; right?: React.ReactNode; signal?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Rise i={i} className={`ink-card flex flex-col overflow-hidden ${className || ''}`}>
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b" style={{ borderColor: 'var(--i-line)' }}>
        <h3 className="text-[14px]">{title}</h3>
        {right && <span className="text-[12px] ink-tnum text-right" style={{ fontWeight: 500 }}>{right}</span>}
      </div>
      <div className="flex-1 px-5 sm:px-6 py-2">{children}</div>
      {signal && (
        <div className="flex items-start gap-2.5 px-5 sm:px-6 py-3.5 border-t text-[12.5px] ink-t2" style={{ borderColor: 'var(--i-line)', background: 'color-mix(in srgb, var(--i-raised) 70%, transparent)' }}>
          <span className="ink-chip ink-mono shrink-0" style={{ fontSize: 10, padding: '2px 6px' }}>Signal</span><span className="pt-px">{signal}</span>
        </div>
      )}
    </Rise>
  );
}

const MAX_DOTS = 48;
export function Dots({ dots, square = false }: { dots: boolean[]; square?: boolean }) {
  const shown = dots.slice(0, MAX_DOTS);
  return (
    <div className="flex flex-wrap items-center gap-[3px] min-w-0">
      {shown.map((on, i) => (
        <motion.span key={i} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, delay: 0.15 + Math.min(i, 40) * 0.012, ease: EASE }}
          className={square ? 'w-[13px] h-[13px] rounded-[3px]' : 'w-[9px] h-[9px] rounded-full'}
          style={{ background: on ? 'var(--i-tx)' : 'transparent', border: `1.5px solid ${on ? 'var(--i-tx)' : 'var(--i-tx-4)'}` }} />
      ))}
      {dots.length > MAX_DOTS && <span className="text-[10px] ink-t4 ml-1">+{dots.length - MAX_DOTS}</span>}
    </div>
  );
}

function DotRows({ rows, useR, legend = true }: { rows: DotRow[]; useR: boolean; legend?: boolean }) {
  const mx = Math.max(0.0001, ...rows.map(r => Math.abs(r.avg)));
  return (
    <div>
      {legend && (
        <div className="hidden sm:grid grid-cols-[130px_1fr_44px_70px_74px] gap-3 items-center py-2 text-[11px] ink-t3">
          <span className="flex items-center gap-3"><span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ background: 'var(--i-tx)' }} />won</span><span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ border: '1.5px solid var(--i-tx-4)' }} />lost</span></span>
          <span>One dot per trade</span><span className="text-right">Won</span><span /><span className="text-right">Avg per trade</span>
        </div>
      )}
      {rows.map(r => {
        const empty = r.dots.length === 0;
        return (
          <div key={r.label} className="grid grid-cols-[1fr_44px_74px] sm:grid-cols-[130px_1fr_44px_70px_74px] gap-x-3 gap-y-2 items-center py-3.5 border-t first:border-t-0 sm:first:border-t" style={{ borderColor: 'var(--i-line)', opacity: empty ? 0.4 : r.few ? 0.6 : 1 }}>
            <div className="min-w-0">
              <div className="text-[13px] truncate" style={{ fontWeight: 500 }}>{r.label}</div>
              <div className="text-[11px] ink-t3">{empty ? 'no trades' : `${r.won} won · ${r.lost} lost${r.few ? ' · few' : ''}`}</div>
            </div>
            <div className="col-span-3 sm:col-span-1 order-last sm:order-none"><Dots dots={r.dots} /></div>
            <span className="text-right text-[13px] ink-tnum ink-t2">{empty ? '—' : `${r.winRate}%`}</span>
            <div className="hidden sm:block relative h-3">
              <span className="absolute left-1/2 top-0 bottom-0 w-px" style={{ background: 'var(--i-line-2)' }} />
              <span className="absolute left-0 right-0 top-1/2 h-px" style={{ background: 'var(--i-line)' }} />
              {!empty && <motion.span className="absolute top-[2px] bottom-[2px] rounded-[2px]" style={{ background: grad(r.avg >= 0 ? 'var(--i-up)' : 'var(--i-down)', r.avg >= 0 ? 'right' : 'left'), boxShadow: glow(r.avg >= 0 ? 'var(--i-up)' : 'var(--i-down)', 10), [r.avg >= 0 ? 'left' : 'right']: '50%' } as any} initial={{ width: 0 }} animate={{ width: `${(Math.abs(r.avg) / mx) * 50}%` }} transition={{ duration: 0.55, delay: 0.2, ease: EASE }} />}
            </div>
            <div className="text-right">
              <div className={`text-[13px] ink-num ${empty ? 'ink-t4' : tone(r.avg)}`}>{empty ? '—' : fmtAvg(r.avg, useR)}</div>
              {r.best && <div className="text-[10px] ink-t3">best</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DdTip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  return <div className="ink-overlay px-3 py-2" style={{ borderRadius: 10 }}><div className="text-[10px] ink-t3 ink-mono uppercase tracking-wider">{payload[0].payload.label}</div><div className="text-[13px] ink-num">{Number(payload[0].value) === 0 ? 'At the high' : money(Number(payload[0].value), 0)}</div></div>;
}

export function BehaviourView({ trades, right }: { trades: FuturesTrade[]; right?: React.ReactNode }) {
  const r = useMemo(() => behaviourReport(trades), [trades]);
  const [nth, setNth] = useState<'1' | '2' | '3' | '4'>('1');
  const ord = ['1st', '2nd', '3rd', '4th'];
  const u = r.useR;

  const bestOf = (rows: DotRow[]) => rows.find(x => x.best);
  const wBest = bestOf(r.wait), wFast = r.wait[0];
  const waitSignal = r.wait.every(x => !x.dots.length) ? 'No trades taken after a loss yet.'
    : wFast.dots.length && wBest && wBest !== wFast ? `Back in under 5 minutes: ${fmtAvg(wFast.avg, u)} a trade. After ${wBest.label.toLowerCase()}: ${fmtAvg(wBest.avg, u)}.`
    : wBest ? `Your best re-entry after a loss is ${wBest.label.toLowerCase()} (${fmtAvg(wBest.avg, u)} a trade).` : 'Every wait time is losing after a loss. Consider stopping for the day instead.';

  const tBest = bestOf(r.tradeOfDay);
  const limit = [3, 2, 4, 1].map(n => ({ n, v: r.limitCost[n] })).find(x => Math.abs(x.v) > 0.5);
  const todSignal = <>{tBest ? `Your ${tBest.label.toLowerCase()} pays most (${fmtAvg(tBest.avg, u)} a trade). ` : ''}{limit ? (limit.v > 0 ? `A ${limit.n}-trade daily limit would have cost you ${money(limit.v, 0).replace('+', '')}.` : `A ${limit.n}-trade daily limit would have saved you ${money(-limit.v, 0).replace('+', '')}.`) : ''}</>;

  const da = r.dayAfter[Number(nth)];
  const o = ord[Number(nth) - 1];
  const daSignal = da.total === 0 ? `No days with a ${o} trade yet.`
    : da.lost.keptGoing ? (da.lost.restNet > 0 ? `After a losing ${o} trade the rest of the day still made ${money(da.lost.restNet, 0)}. Don't stop there.` : `After a losing ${o} trade the rest of the day lost another ${money(da.lost.restNet, 0).replace('-', '')}. Consider stopping.`)
    : da.won.keptGoing ? (da.won.restNet >= 0 ? `After a winning ${o} trade you added ${money(da.won.restNet, 0)} by continuing.` : `After a winning ${o} trade you gave back ${money(da.won.restNet, 0).replace('-', '')} by continuing.`) : `You stopped after the ${o} trade every time.`;

  const dd = r.drawdown;
  const sBest = bestOf(r.streak);

  return (
    <div className="space-y-5">
      <Rise className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <h2 className="text-[30px] sm:text-[40px] leading-none"><span className="ink-grad">How you trade,</span><br /><span className="ink-t3">not what you trade.</span></h2>
        {right}
      </Rise>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Panel i={1} title="After a loss, does waiting help?" right={wBest ? `best ${wBest.label.toLowerCase()} · ${fmtAvg(wBest.avg, u)}` : undefined} signal={waitSignal}><DotRows rows={r.wait} useR={u} /></Panel>
        <Panel i={2} title="Which trade of the day pays?" right={tBest ? `best ${tBest.label.toLowerCase()} · ${fmtAvg(tBest.avg, u)}` : undefined} signal={todSignal}><DotRows rows={r.tradeOfDay} useR={u} /></Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-5">
        <Panel i={3} title="How did the day end after trade #" right={<Seg value={nth} onChange={v => setNth(v)} options={[['1', '1st'], ['2', '2nd'], ['3', '3rd'], ['4', '4th']] as const} />} signal={daSignal}>
          <AnimatePresence mode="wait">
            <motion.div key={nth} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
              <div className="hidden sm:grid grid-cols-[110px_1fr_150px] gap-4 py-2 ink-label"><span>{o} trade</span><span>How the day ended · one square per day</span><span className="text-right">The rest of the day</span></div>
              {([['Won it', da.won], ['Lost it', da.lost]] as [string, DayOutcome][]).map(([label, x]) => (
                <div key={label} className="grid grid-cols-1 sm:grid-cols-[110px_1fr_150px] gap-x-4 gap-y-2 py-5 border-t items-start" style={{ borderColor: 'var(--i-line)', opacity: x.days.length ? 1 : 0.4 }}>
                  <div><div className="text-[14px]" style={{ fontWeight: 500 }}>{label}</div><div className="text-[12px] ink-t3 mt-0.5">{x.days.length} day{x.days.length === 1 ? '' : 's'}</div></div>
                  <div>
                    <Dots square dots={[...x.days].sort((a, b) => a.date.localeCompare(b.date)).map(d => d.green)} />
                    <div className="text-[12px] ink-t2 mt-2">{x.days.length ? <><span style={{ fontWeight: 600, color: 'var(--i-tx)' }}>{x.green} of {x.days.length}</span> ended green</> : 'No days yet'}</div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-[11px] ink-t3">Trades after it</div>
                    <div className={`text-[18px] ink-num ${x.keptGoing ? tone(x.restNet) : 'ink-t4'}`}>{x.keptGoing ? money(x.restNet, 0) : '—'}</div>
                    <div className="text-[11px] ink-t3">{x.keptGoing ? `on ${x.keptGoing} day${x.keptGoing === 1 ? '' : 's'} you kept going` : 'you never kept going'}</div>
                  </div>
                </div>
              ))}
              <p className="text-[12px] ink-t3 py-3 border-t" style={{ borderColor: 'var(--i-line)' }}>{da.total} of your {r.days} trading day{r.days === 1 ? '' : 's'} had a {o} trade that won or lost. A filled square is a day that ended green.</p>
            </motion.div>
          </AnimatePresence>
        </Panel>

        <Panel i={4} title="Drawdown from high" right={dd.current < 0 ? <span className="ink-down">{money(dd.current, 0)} from the high</span> : 'at the high'}
          signal={dd.deepest < 0 ? `Deepest dip ${money(dd.deepest, 0)}${dd.deepestLabel ? ` on ${dd.deepestLabel}` : ''}. ${dd.current === 0 ? "You're back at your high." : `You're ${money(dd.current, 0).replace('-', '$').replace('$$', '$')} below it now.`}` : 'No drawdown yet. Every trade has made a new high.'}>
          <div className="relative h-[250px] -mx-1 mt-2">
            <span className="absolute left-1 top-0 ink-label z-10">Your high</span>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dd.series} margin={{ top: 18, right: 4, bottom: 0, left: 4 }}>
                <defs><linearGradient id="ddFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: 'var(--i-down)', stopOpacity: 0.03 }} /><stop offset="100%" style={{ stopColor: 'var(--i-down)', stopOpacity: 0.5 }} /></linearGradient></defs>
                <XAxis dataKey="label" hide /><YAxis hide domain={[(min: number) => Math.min(min * 1.6, -1), 0]} />
                <Tooltip cursor={{ stroke: 'var(--i-line-2)' }} content={<DdTip />} />
                <Area type="monotone" dataKey="dd" baseValue={0} stroke="var(--i-down)" strokeWidth={1.5} fill="url(#ddFill)" animationDuration={900} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-between ink-label pb-2"><span>{dd.start || ''}</span><span>{dd.end || ''}</span></div>
        </Panel>
      </div>

      <Rise i={5} className="flex items-baseline gap-2 pt-2"><h3 className="text-[14px]">More</h3><span className="text-[12px] ink-t3">about how you trade</span></Rise>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Panel i={6} title="After a win or a loss" right={sBest ? `best ${sBest.label.toLowerCase()} · ${fmtAvg(sBest.avg, u)}` : undefined}
          signal={r.streak[1].dots.length >= 4 ? (r.streak[1].avg < 0 ? `After two losses in a row your next trade averages ${fmtAvg(r.streak[1].avg, u)}. Make two losses your stop for the day.` : `Two losses in a row don't knock you off: the next trade averages ${fmtAvg(r.streak[1].avg, u)}.`) : r.streak[3].dots.length >= 4 && r.streak[3].avg < 0 ? `After two wins in a row your next trade averages ${fmtAvg(r.streak[3].avg, u)}. Watch for overconfidence.` : 'Based on the trades just before, within the same day.'}>
          <DotRows rows={r.streak} useR={u} />
        </Panel>
        <Panel i={7} title="Do you trade worse when you size up?" right={r.size.length ? (r.size[1].avg < r.size[0].avg ? 'yes' : 'no') : undefined}
          signal={r.size.length ? (r.size[1].avg < r.size[0].avg ? `Bigger size averages ${fmtAvg(r.size[1].avg, u)} a trade against ${fmtAvg(r.size[0].avg, u)} at normal size.` : `Bigger size holds up: ${fmtAvg(r.size[1].avg, u)} a trade against ${fmtAvg(r.size[0].avg, u)}.`) : 'Needs trades at more than one size.'}>
          {r.size.length ? <DotRows rows={r.size} useR={u} /> : <p className="text-[13px] ink-t3 py-8 text-center">All your trades are the same size so far.</p>}
        </Panel>
      </div>
    </div>
  );
}
