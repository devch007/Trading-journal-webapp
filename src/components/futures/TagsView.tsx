import React, { useId, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Search, ArrowUpRight, ArrowDownLeft, Plus } from "lucide-react";
import { TagDetail, TagTradesModal, type TagRef, type OnTag } from "./TagPanels";
import type { FuturesTrade } from "../../types/database";
import { tagReport, type TagKind, type TagStat } from "../../lib/futuresInsights";
import { EASE, money, tone, Rise, Seg } from "./ui";
import { Panel, fmtAvg } from "./BehaviourView";

type Filter = 'All' | TagKind;
type Sort = 'net' | 'avg' | 'win' | 'n' | 'name';

function Spark({ data }: { data: number[] }) {
  const w = 120, h = 40;
  const min = Math.min(...data), max = Math.max(...data); const span = max - min || 1;
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * w, h - 3 - ((v - min) / span) * (h - 6)] as const);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const up = data[data.length - 1] >= 0;
  const gid = `sp${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-[96px] sm:w-[120px] h-10" preserveAspectRatio="none">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={up ? 'var(--i-up)' : 'var(--i-down)'} stopOpacity={0.42} /><stop offset="1" stopColor={up ? 'var(--i-up)' : 'var(--i-down)'} stopOpacity={0} /></linearGradient></defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${gid})`} />
      <motion.path d={line} fill="none" stroke={up ? 'var(--i-up)' : 'var(--i-down)'} strokeWidth={1.4} vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease: EASE }} />
    </svg>
  );
}

export function TagsView({ trades, right, onOpen, onTag }: { trades: FuturesTrade[]; right?: React.ReactNode; onOpen: (t: FuturesTrade) => void; onTag: OnTag }) {
  const { useR, tags } = useMemo(() => tagReport(trades), [trades]);
  const [side, setSide] = useState<Filter>('All');
  const [filter, setFilter] = useState<Filter>('All');
  const [sort, setSort] = useState<Sort>('net');
  const [q, setQ] = useState('');
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<TagRef | null>(null);
  const [adding, setAdding] = useState<{ preset: TagRef | null } | null>(null);
  const show = (t: TagStat) => setOpen({ kind: t.kind, name: t.name });
  const addBtn = <button className="ink-btn" onClick={() => setAdding({ preset: null })}><Plus className="w-3.5 h-3.5" /> Add tags</button>;
  const panels = (
    <AnimatePresence>
      {open && !adding && <TagDetail key="detail" tag={open} trades={trades} onClose={() => setOpen(null)} onOpen={onOpen} onTag={onTag} onAddTrades={() => setAdding({ preset: open })} />}
      {adding && <TagTradesModal key="add" trades={trades} preset={adding.preset} onClose={() => setAdding(null)} onTag={onTag} />}
    </AnimatePresence>
  );

  const best = tags.filter(t => t.n >= 2 && t.avg > 0).sort((a, b) => b.avg - a.avg)[0];
  const worst = tags.filter(t => t.n >= 2 && t.avg < 0).sort((a, b) => a.avg - b.avg)[0];
  const yMax = Math.max(useR ? 1 : 50, ...tags.map(t => Math.abs(t.avg))) * 1.25;
  const nMax = Math.max(1, ...tags.map(t => t.n));
  const count = (k: Filter) => (k === 'All' ? tags.length : tags.filter(t => t.kind === k).length);
  const sideList = tags.filter(t => side === 'All' || t.kind === side);

  const list = useMemo(() => {
    const f = tags.filter(t => (filter === 'All' || t.kind === filter) && t.name.toLowerCase().includes(q.trim().toLowerCase()));
    const by: Record<Sort, (a: TagStat, b: TagStat) => number> = { net: (a, b) => b.net - a.net, avg: (a, b) => b.avg - a.avg, win: (a, b) => b.winRate - a.winRate, n: (a, b) => b.n - a.n, name: (a, b) => a.name.localeCompare(b.name) };
    return [...f].sort(by[sort]);
  }, [tags, filter, q, sort]);

  // Position bubbles inside a padded plot; label the biggest first and hide labels that would collide (they show on hover)
  const placed = useMemo(() => {
    const out: { t: TagStat; x: number; y: number; d: number; showLabel: boolean }[] = [];
    [...tags].sort((a, b) => b.n - a.n).forEach(t => {
      const x = 5 + t.winRate * 0.9, y = 50 + (Math.max(-yMax, Math.min(yMax, t.avg)) / yMax) * 44;
      const clash = out.some(o => o.showLabel && Math.abs(o.y - y) < 11 && Math.abs(o.x - x) < 30 && (o.x > 60) === (x > 60));
      out.push({ t, x, y, d: 12 + Math.sqrt(t.n / nMax) * 44, showLabel: !clash });
    });
    return out;
  }, [tags, yMax, nMax]);
  const hiddenLabels = placed.filter(p => !p.showLabel).length;

  const yTicks = useR ? [1, 0, -1].filter(v => Math.abs(v) <= yMax) : [yMax / 1.25 / 1, 0, -yMax / 1.25].map(v => Math.round(v));
  const unit = useR ? 'R' : '$';

  if (tags.length === 0) {
    return (
      <div className="space-y-5">
        <Rise><h2 className="text-[30px] sm:text-[40px] leading-none"><span className="ink-grad">What your tags</span><br /><span className="ink-t3">are worth.</span></h2></Rise>
        <Rise i={1} className="ink-card py-14 px-6 text-center">
          <h3 className="text-[17px]">Nothing tagged yet</h3>
          <p className="text-[13px] ink-t3 mt-1.5 max-w-md mx-auto">Tag your trades with a setup, a mistake or how you felt. This page then shows which ones make you money and which ones cost you.</p>
          <div className="mt-5 inline-flex">{addBtn}</div>
        </Rise>
        {panels}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Rise className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <h2 className="text-[30px] sm:text-[40px] leading-none"><span className="ink-grad">What your tags</span><br /><span className="ink-t3">are worth.</span></h2>
        <div className="flex items-center gap-2 flex-wrap">{right}{addBtn}</div>
      </Rise>

      <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-5">
        <Panel i={1} title={`Tags · win rate × ${useR ? 'R' : 'avg per trade'}`} right={best ? `best ${best.name} · ${fmtAvg(best.avg, useR)}` : undefined}
          signal={best && worst ? `${best.name} pays ${fmtAvg(best.avg, useR)} a trade; ${worst.name} costs ${fmtAvg(worst.avg, useR)}.` : best ? `${best.name} pays ${fmtAvg(best.avg, useR)} a trade. Nothing tagged is costing you yet.` : worst ? `${worst.name} costs ${fmtAvg(worst.avg, useR)} a trade. Nothing tagged is paying yet.` : 'Tag a few more trades to see what pays.'}>
          <div className="relative h-[340px] sm:h-[400px] ml-9 mr-3 mt-5 mb-9">
            <span className="absolute inset-0 rounded-2xl pointer-events-none" style={{ background: 'radial-gradient(60% 70% at 88% 8%, color-mix(in srgb, var(--i-up) 20%, transparent), transparent 70%), radial-gradient(60% 70% at 12% 92%, color-mix(in srgb, var(--i-down) 20%, transparent), transparent 70%)' }} />
            <span className="absolute left-0 right-0 top-1/2 h-px" style={{ background: 'linear-gradient(to right, color-mix(in srgb, var(--i-down) 55%, transparent), var(--i-line-2) 50%, color-mix(in srgb, var(--i-up) 55%, transparent))' }} />
            <span className="absolute top-0 bottom-0 left-1/2 w-px" style={{ background: 'linear-gradient(to top, color-mix(in srgb, var(--i-down) 55%, transparent), var(--i-line-2) 50%, color-mix(in srgb, var(--i-up) 55%, transparent))' }} />
            <span className="absolute right-0 -top-4 text-[11px] ink-t3 inline-flex items-center gap-1">Keep doing <ArrowUpRight className="w-3 h-3" /></span>
            <span className="absolute left-0 -bottom-8 text-[11px] ink-t3 inline-flex items-center gap-1"><ArrowDownLeft className="w-3 h-3" /> Stop doing{hiddenLabels > 0 && <span className="ink-t4 ml-2">· hover for a name, click for its trades</span>}</span>
            {yTicks.map(v => <span key={v} className="absolute -left-9 w-8 text-right ink-label -translate-y-1/2" style={{ top: `${50 - (v / yMax) * 44}%`, fontSize: 9 }}>{useR ? `${v > 0 ? '+' : ''}${v.toFixed(1)}R` : `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v)}`}</span>)}
            {[0, 25, 50, 75, 100].map(v => <span key={v} className="absolute -bottom-5 ink-label -translate-x-1/2" style={{ left: `${5 + v * 0.9}%`, fontSize: 9 }}>{v}%{v === 50 ? ' win' : ''}</span>)}
            {placed.map(({ t, x, y, d, showLabel }, i) => {
              const c = t.avg >= 0 ? 'var(--i-up)' : 'var(--i-down)';
              const leftLabel = x > 60; const dim = hover && hover !== t.id;
              return (
                <motion.div key={t.id} className="absolute" style={{ left: `${x}%`, bottom: `${y}%`, zIndex: hover === t.id ? 5 : 1 }} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: dim ? 0.25 : 1, scale: 1 }} transition={{ duration: 0.45, delay: hover ? 0 : 0.15 + i * 0.04, ease: EASE }}
                  onMouseEnter={() => setHover(t.id)} onMouseLeave={() => setHover(null)} onClick={() => show(t)}>
                  <span className="absolute rounded-full cursor-pointer" style={{ width: d, height: d, left: -d / 2, top: -d / 2, background: `radial-gradient(circle at 32% 26%, color-mix(in srgb, ${c} 55%, #fff) 0%, ${c} 38%, color-mix(in srgb, ${c} 30%, transparent) 100%)`, boxShadow: `0 0 ${Math.round(d * 0.7)}px color-mix(in srgb, ${c} ${hover === t.id ? 55 : 30}%, transparent), inset 0 0 0 1px color-mix(in srgb, ${c} 70%, transparent)`, transition: 'box-shadow .25s' }} />
                  {(showLabel || hover === t.id) && (
                    <span className="absolute whitespace-nowrap -translate-y-1/2 pointer-events-none rounded-md" style={{ ...(leftLabel ? { right: d / 2 + 8, textAlign: 'right' } : { left: d / 2 + 8 }), ...(hover === t.id && !showLabel ? { background: 'var(--i-overlay)', padding: '3px 7px', border: '1px solid var(--i-line-2)' } : {}) }}>
                      <span className="block text-[12px]" style={{ fontWeight: 600 }}>{t.name}</span>
                      <span className="block text-[10.5px] ink-t3 ink-tnum">{t.n} trade{t.n === 1 ? '' : 's'} · {money(t.net, 0)}</span>
                    </span>
                  )}
                </motion.div>
              );
            })}
          </div>
        </Panel>

        <Panel i={2} title="All tags" right={<Seg value={side} onChange={v => setSide(v)} options={[['All', 'All'], ['Feeling', 'Feelings'], ['Mistake', 'Mistakes']] as const} />}>
          <div className="grid grid-cols-[1fr_32px_44px_58px_72px] gap-2 py-2 ink-label"><span>Tag</span><span className="text-right">n</span><span className="text-right">Win</span><span className="text-right">{unit}</span><span className="text-right">Net</span></div>
          <div className="max-h-[400px] overflow-y-auto ink-scroll -mr-2 pr-2">
            {sideList.length === 0 && <p className="text-[13px] ink-t3 py-6 text-center">None yet.</p>}
            {sideList.map(t => (
              <div key={t.id} role="button" tabIndex={0} onClick={() => show(t)} onKeyDown={e => { if (e.key === 'Enter') show(t); }} onMouseEnter={() => setHover(t.id)} onMouseLeave={() => setHover(null)} className="grid grid-cols-[1fr_32px_44px_58px_72px] gap-2 py-3 border-t items-center text-[12.5px] ink-tnum transition-opacity cursor-pointer ink-row" style={{ borderColor: 'var(--i-line)', opacity: hover && hover !== t.id ? 0.45 : 1 }}>
                <span className="truncate" style={{ fontWeight: 600 }}>{t.name}</span>
                <span className="text-right ink-t2">{t.n}</span><span className="text-right ink-t2">{t.winRate}%</span>
                <span className={`text-right ${tone(t.avg)}`}>{fmtAvg(t.avg, useR)}</span><span className={`text-right ink-num ${tone(t.net)}`}>{money(t.net, 0)}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Rise i={3} className="flex items-baseline gap-2 pt-2"><h3 className="text-[14px]">More</h3><span className="text-[12px] ink-t3">every tag, in full</span></Rise>
      <Rise i={4} className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <label className="relative"><Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ink-t3" /><input className="ink-input" style={{ paddingLeft: 32, width: 200, borderRadius: 99 }} placeholder="Search tags" value={q} onChange={e => setQ(e.target.value)} /></label>
          {(['All', 'Tag', 'Feeling', 'Mistake'] as Filter[]).map(k => (
            <button key={k} className={`ink-chip ${filter === k ? 'ink-chip-on' : ''}`} style={{ padding: '6px 12px', fontSize: 12, borderRadius: 99 }} onClick={() => setFilter(k)}>{k === 'All' ? 'All' : `${k}s`} <span style={{ opacity: 0.6 }}>{count(k)}</span></button>
          ))}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar"><span className="text-[12px] ink-t3">Sort</span><Seg value={sort} onChange={v => setSort(v)} options={[['net', 'Net'], ['avg', useR ? 'R / trade' : '$ / trade'], ['win', 'Win %'], ['n', 'Trades'], ['name', 'Name']] as const} /></div>
      </Rise>
      <Rise i={5} className="ink-card overflow-hidden">
        <div className="hidden md:grid grid-cols-[1fr_70px_90px_80px_120px_120px] gap-4 px-6 py-3 ink-label border-b" style={{ borderColor: 'var(--i-line)' }}><span /><span className="text-right">Win</span><span className="text-right">{useR ? 'R / trade' : '$ / trade'}</span><span className="text-right">Avg RR</span><span className="text-right">Net</span><span className="text-right">Trend</span></div>
        {list.length === 0 && <p className="text-[13px] ink-t3 py-10 text-center">No tags match.</p>}
        {list.map(t => (
          <motion.div layout="position" key={t.id} role="button" tabIndex={0} onClick={() => show(t)} onKeyDown={e => { if (e.key === 'Enter') show(t); }} transition={{ duration: 0.35, ease: EASE }} className="ink-row cursor-pointer grid grid-cols-[1fr_auto] md:grid-cols-[1fr_70px_90px_80px_120px_120px] gap-x-4 gap-y-1 px-4 sm:px-6 py-4 border-b last:border-b-0 items-center" style={{ borderColor: 'var(--i-line)' }}>
            <div className="flex items-center gap-2.5 min-w-0"><span className="text-[14px] truncate" style={{ fontWeight: 600 }}>{t.name}</span><span className="ink-chip" style={{ borderRadius: 99 }}>{t.kind}</span><span className="text-[11px] ink-t3 ink-mono">n={t.n}</span></div>
            <span className="hidden md:block text-right text-[13px] ink-tnum">{t.winRate}%</span>
            <span className={`hidden md:block text-right text-[13px] ink-tnum ${tone(t.avg)}`}>{fmtAvg(t.avg, useR)}</span>
            <span className="hidden md:block text-right text-[13px] ink-tnum ink-t2">{t.avgRR != null ? `1:${t.avgRR.toFixed(1)}` : '—'}</span>
            <span className={`text-right text-[14px] ink-num ${tone(t.net)}`}>{money(t.net)}</span>
            <span className="hidden md:flex justify-end"><Spark data={t.trend} /></span>
            <span className="md:hidden col-span-2 text-[11px] ink-t3 ink-tnum">{t.winRate}% win · {fmtAvg(t.avg, useR)} a trade</span>
          </motion.div>
        ))}
      </Rise>
      {panels}
    </div>
  );
}
