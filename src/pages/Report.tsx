import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { ChevronLeft, ChevronRight, Printer, Share2, Sparkles } from 'lucide-react';
import { ShareTradeModal } from '../components/ShareTradeModal';
import { recapOf, type ShareTrade } from '../lib/shareCard';
import { format } from 'date-fns';
import '../styles/ink.css';
import '../styles/report-print.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { useFuturesAccounts } from '../hooks/useFuturesAccounts';
import { useAccountContext } from '../contexts/AccountContext';
import { useAuth } from '../contexts/AuthContext';
import { pushDoc, syncDoc } from '../lib/cloudDocs';
import { PageHeader, Rise, Seg, Empty, money, tone } from '../components/futures/ui';
import { Card, Nothing, Cols, HBars } from '../components/futures/InsightsView';
import { normalize, overall, groupBy, byHour, bySession, findInsights, type CoachTrade, type Group } from '../lib/coachContext';
import { compareWeeks, notesKey, topTrades, weekHeadline, weekTakeaways, type Change } from '../lib/weeklyReport';
import { buckets, dailyNets, lastTradedBefore, periodOf, samePeriod, shiftPeriod, tradesIn, type PeriodKind } from '../lib/period';
import { useRules } from '../hooks/useRules';
import { evaluate, ruleTitle } from '../lib/rules';
import { PrintHeader, Takeaways, TradeLog, WeekCurve } from '../components/ReportPrint';
import { WeekCompare } from '../components/WeekCompare';

type Source = 'all' | 'cfd' | 'futures';
const SOURCES = [['all', 'Everything'], ['cfd', 'CFD'], ['futures', 'Futures']] as const;
const SOURCE_NAME: Record<Source, string> = { all: 'CFD and futures', cfd: 'CFD only', futures: 'Futures only' };
const VERDICT = { better: 'ink-up', worse: 'ink-down', same: 'ink-t3', neutral: 'ink-t3' } as const;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const num = (v: number, digits: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(digits)}`;

/** "+$120 vs last week", coloured by whether the move helps */
function Delta({ c, fmt, w = 'week' }: { c: Change | null | undefined; fmt: (diff: number) => string; w?: string }) {
  if (!c) return null;
  return <div className={`text-[11px] ink-tnum mt-1 ${VERDICT[c.verdict]}`}>{c.verdict === 'same' ? `Same as last ${w}` : `${fmt(c.diff)} vs last ${w}`}</div>;
}

function Tile({ label, value, cls, children }: { label: string; value: string; cls?: string; children?: React.ReactNode }) {
  return (
    <div className="ink-card rp-card p-4 sm:p-5 min-w-0">
      <div className="ink-label">{label}</div>
      <div className={`text-[22px] sm:text-[26px] ink-num mt-2 truncate ${cls || ''}`}>{value}</div>
      {children}
    </div>
  );
}

function TradeRow({ t }: { t: CoachTrade; key?: React.Key }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-t first:border-t-0" style={{ borderColor: 'var(--i-line)' }}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] truncate" style={{ fontWeight: 500 }}>{t.symbol}</span>
          <span className={`ink-chip ${t.long ? 'ink-chip-up' : 'ink-chip-down'}`}>{t.long ? 'Long' : 'Short'}</span>
        </div>
        <div className="text-[11.5px] ink-t3 mt-0.5 truncate">{format(t.at, 'EEE MMM d, HH:mm')}{t.setup ? ` · ${t.setup}` : ''}{t.mistakes.length ? ` · ${t.mistakes.join(', ')}` : ''}</div>
      </div>
      <span className={`text-[13.5px] ink-num shrink-0 ${tone(t.pnl)}`}>{money(t.pnl)}</span>
    </div>
  );
}

function GroupRows({ rows }: { rows: Group[] }) {
  return (
    <div>
      {rows.map(g => (
        <div key={g.label} className="flex items-center gap-3 py-2 border-t first:border-t-0" style={{ borderColor: 'var(--i-line)' }}>
          <span className="text-[13px] min-w-0 flex-1 truncate">{g.label}</span>
          <span className="text-[11.5px] ink-t3 ink-tnum shrink-0">{plural(g.n, 'trade')} · {g.wr}% won</span>
          <span className={`text-[13px] ink-num shrink-0 w-[76px] text-right ${tone(g.net)}`}>{money(g.net, 0)}</span>
        </div>
      ))}
    </div>
  );
}

/** One week of trading on a page that reads well on screen and on paper */
export function Report() {
  const navigate = useNavigate();
  const { user, userProfile } = useAuth() as any;
  const { trades: cfd } = useTrades();
  const { trades: fut } = useFuturesTrades();
  const { accounts: cfdAccounts } = useAccountContext();
  const { accounts: futAccounts } = useFuturesAccounts();
  const name = (userProfile?.displayName || userProfile?.fullName || user?.email?.split('@')[0] || 'trader').split(' ')[0];

  const [start, setStart] = useState(() => new Date());
  const [kind, setKind] = useState<PeriodKind>('week');
  const p = useMemo(() => periodOf(kind, start), [kind, start]);
  const [source, setSource] = useState<Source>('all');
  const [view, setView] = useState<'report' | 'compare'>('report');

  const all = useMemo(() => normalize({ cfd, fut, cfdAccounts, futAccounts }), [cfd, fut, cfdAccounts, futAccounts]);
  const scoped = useMemo(() => (source === 'all' ? all : all.filter(t => t.src === source)), [all, source]);
  const rows = useMemo(() => tradesIn(scoped, p), [scoped, p]);
  const before = useMemo(() => tradesIn(scoped, shiftPeriod(p, -1)), [scoped, p]);

  const o = useMemo(() => overall(rows), [rows]);
  const changes = useMemo(() => compareWeeks(o, overall(before)), [o, before]);
  const days = useMemo(() => buckets(rows, p), [rows, p]);
  const daily = useMemo(() => (kind === 'month' ? dailyNets(rows, p) : []), [rows, p, kind]);
  const tradedDayCount = useMemo(() => new Set(rows.map(t => format(t.at, 'yyyy-MM-dd'))).size, [rows]);
  const dayMax = Math.max(1, ...days.map(d => Math.abs(d.net)));
  const markets = useMemo(() => groupBy(rows, t => t.symbol).slice(0, 8), [rows]);
  const sessions = useMemo(() => bySession(rows), [rows]);
  const hours = useMemo(() => byHour(rows).sort((a, b) => a.label.localeCompare(b.label)), [rows]);
  const top = useMemo(() => topTrades(rows, 3), [rows]);
  const setups = useMemo(() => groupBy(rows, t => t.setup), [rows]);
  const tags = useMemo(() => groupBy(rows, t => t.tags), [rows]);
  const mistakes = useMemo(() => groupBy(rows, t => t.mistakes).sort((a, b) => a.net - b.net), [rows]);
  // "What the week says" already covers the edge, the best and worst day and market, and the biggest loss
  const insights = useMemo(() => findInsights(rows).filter(n => !['edge', 'best-day', 'worst-day', 'best-sym', 'worst-sym', 'worst'].includes(n.id)), [rows]);
  const earlier = useMemo(() => lastTradedBefore(scoped, p), [scoped, p]);
  const takeaways = useMemo(() => weekTakeaways(rows, p.start, before, kind), [rows, p, before, kind]);
  // Rules are checked on the whole history (a cool-off can reach back) and reported for this period only
  const { rules } = useRules();
  const ruleCheck = useMemo(() => evaluate(rules, scoped, { from: p.start, to: p.end }), [rules, scoped, p]);
  const activeRules = rules.filter(r => r.enabled).length;
  const brokenRules = ruleCheck.results.filter(r => r.rule.enabled && r.trades > 0).sort((a, b) => a.cost - b.cost);

  const label = p.label;
  const [sharing, setSharing] = useState<ShareTrade | null>(null);
  const shareWeek = () => setSharing(recapOf({ id: `week-${p.key}`, what: 'week', title: label, date: p.start, rows: rows.map(t => ({ symbol: t.symbol, pnl: t.pnl, r: t.r })) }));
  const current = samePeriod(p, periodOf(kind, new Date()));

  // One note per week, saved to the account (the browser copy shows it at once and covers being offline)
  const key = kind === 'week' ? notesKey(user?.id, p.start) : `tradex_report_notes_${user?.id || 'anon'}_m${p.key}`;
  const docKey = kind === 'week' ? `report_note:${p.key}` : `report_note:m-${p.key}`;
  const [notes, setNotes] = useState('');
  const notesTouched = useRef(false);
  useEffect(() => {
    let mine = '';
    try { mine = localStorage.getItem(key) || ''; } catch { /* nothing saved here */ }
    setNotes(mine);
    notesTouched.current = false;
    if (!user?.id) return;
    return syncDoc(user.id, docKey, {
      local: () => (mine.trim() ? { text: mine } : null),
      touched: () => notesTouched.current,
      onAccount: data => {
        const text = typeof (data as any)?.text === 'string' ? (data as any).text : '';
        setNotes(text);
        try { if (text.trim()) localStorage.setItem(key, text); else localStorage.removeItem(key); } catch { /* shown from the account */ }
      },
    });
  }, [key, docKey, user?.id]);
  const saveNotes = (v: string) => {
    setNotes(v);
    notesTouched.current = true;
    if (user?.id) pushDoc(user.id, docKey, { text: v });
    try { if (v.trim()) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch { /* storage full or blocked: the note stays on screen only */ }
  };

  const askCoach = () => navigate('/ai-engine?ask=' + encodeURIComponent(`Review my trading ${kind} of ${label}${source === 'all' ? '' : ` (${SOURCE_NAME[source].toLowerCase()})`}. What worked, what cost me money, and what should I change next ${kind}?`));
  const bar = (g: Group) => ({ label: g.label, value: g.net, sub: `${plural(g.n, 'trade')} · ${g.wr}% won` });

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink rp-root flex flex-col min-h-full -mb-16 pb-16">
        <div className="rp-noprint contents">
          <ShareTradeModal trade={sharing} onClose={() => setSharing(null)} />
          <PageHeader title={kind === 'week' ? 'Weekly report' : 'Monthly report'}>
            {rows.length > 0 && kind === 'week' && <button className="ink-share" onClick={shareWeek} aria-label="Make a picture of this week to share"><Share2 className="w-3.5 h-3.5" /><span className="hidden sm:inline">Share week</span></button>}
            <button className="ink-btn" onClick={() => window.print()} aria-label="Print or save PDF"><Printer className="w-3.5 h-3.5" /><span className="sm:hidden">Print</span><span className="hidden sm:inline">Print or save PDF</span></button>
            <div className="hidden md:block"><ThemeToggle /></div>
          </PageHeader>
        </div>

        {/* On paper this table repeats an empty strip at the top and bottom of every page: the page itself has no
            margin, which is what keeps the browser from printing its own date, title and address lines */}
        <table className="rp-sheet"><thead><tr><td><div className="rp-gap" /></td></tr></thead><tfoot><tr><td><div className="rp-gap" /></td></tr></tfoot><tbody><tr><td>
        <main className="ink-page rp-page space-y-5">
          <div className="rp-noprint flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <button className="ink-btn-ghost !px-0 w-9" onClick={() => setStart(shiftPeriod(p, -1).start)} aria-label={`Previous ${kind}`}><ChevronLeft className="w-4 h-4" /></button>
              <button className="ink-btn-ghost !px-0 w-9" onClick={() => setStart(shiftPeriod(p, 1).start)} disabled={current} aria-label={`Next ${kind}`}><ChevronRight className="w-4 h-4" /></button>
              <button className="ink-btn-ghost" onClick={() => setStart(new Date())} disabled={current}>This {kind}</button>
            </div>
            <Seg value={kind} onChange={v => setKind(v)} options={[['week', 'Week'], ['month', 'Month']] as const} />
            <Seg value={source} onChange={v => setSource(v)} options={SOURCES} />
            <Seg value={view} onChange={v => setView(v)} options={[['report', 'Report'], ['compare', 'Compare']] as const} />
            <button className="ink-btn-ghost sm:ml-auto" onClick={askCoach}><Sparkles className="w-3.5 h-3.5" />Ask coach to review this {kind}</button>
          </div>

          <PrintHeader name={name} label={label} sub={SOURCE_NAME[source]} title={kind === 'week' ? 'Weekly report' : 'Monthly report'} />

          {view === 'compare' ? <WeekCompare rows={scoped} start={start} kind={kind} sourceName={SOURCE_NAME[source]} /> : (<>
          <Rise className="rp-rise">
            <div className="ink-label rp-noprint">{kind === 'week' ? 'Weekly' : 'Monthly'} report · {name}</div>
            <h2 className="text-[28px] sm:text-[38px] ink-num mt-2">{label}</h2>
            <p className="text-[13px] ink-t3 mt-2">{rows.length ? `${plural(o.n, 'trade')} over ${plural(tradedDayCount, 'day')} · ${SOURCE_NAME[source]}` : SOURCE_NAME[source]}{current ? ` · ${kind} in progress` : ''}</p>
          </Rise>

          {rows.length === 0 ? (
            <Rise i={1} className="ink-card rp-card rp-rise">
              <Empty title={`No trades this ${kind}`}
                action={earlier ? <button className="ink-btn-ghost rp-noprint" onClick={() => setStart(earlier.start)}>Go to {earlier.label}</button> : undefined}>
                {source === 'all' ? `Nothing was logged in ${kind === 'week' ? 'the week of ' : ''}${label}.` : `No ${source === 'cfd' ? 'CFD' : 'futures'} trades were logged in ${kind === 'week' ? 'the week of ' : ''}${label}.`} {earlier ? `Your last traded ${kind} is one tap away.` : all.length ? 'There are no earlier trades for this view either.' : 'Log or import trades and the report fills in.'}
              </Empty>
            </Rise>
          ) : (<>
            <Rise className="rp-rise rp-lead ink-card px-5 py-4 text-[15px]" ><span style={{ fontWeight: 500 }}>{weekHeadline(rows, p.start, kind)}</span></Rise>

            <Rise i={1} className="rp-rise grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 rp-tiles">
              <Tile label="Net P&L" value={money(o.net)} cls={tone(o.net)}><Delta w={kind} c={changes.net} fmt={d => money(d, 0)} /></Tile>
              <Tile label="Trades" value={String(o.n)}><Delta w={kind} c={changes.n} fmt={d => num(d, 0)} /></Tile>
              <Tile label="Win rate" value={`${Math.round(o.wr)}%`}><Delta w={kind} c={changes.wr} fmt={d => `${num(d, 0)} pts`} /><div className="text-[11px] ink-t3 mt-0.5">{o.wins} won, {o.losses} lost</div></Tile>
              <Tile label="Profit factor" value={o.pf != null ? o.pf.toFixed(2) : '–'}>{o.pf == null ? <div className="text-[11px] ink-t3 mt-1">{o.wins ? 'No losing trades' : 'No winning trades'}</div> : <Delta w={kind} c={changes.pf} fmt={d => num(d, 2)} />}</Tile>
              <Tile label="Average win" value={o.wins ? money(o.avgWin) : '–'} cls={o.wins ? 'ink-up' : ''}><Delta w={kind} c={changes.avgWin} fmt={d => money(d, 0)} /></Tile>
              <Tile label="Average loss" value={o.losses ? money(-o.avgLoss) : '–'} cls={o.losses ? 'ink-down' : ''}><Delta w={kind} c={changes.avgLoss} fmt={d => (d > 0 ? `$${Math.round(d)} bigger` : `$${Math.round(-d)} smaller`)} /></Tile>
              <Tile label="Best trade" value={o.best && o.best.pnl > 0 ? money(o.best.pnl) : '–'} cls={o.best && o.best.pnl > 0 ? 'ink-up' : ''}>{o.best && o.best.pnl > 0 && <div className="text-[11px] ink-t3 mt-1 truncate">{o.best.symbol} · {format(o.best.at, 'EEE')}</div>}</Tile>
              <Tile label="Worst trade" value={o.worst && o.worst.pnl < 0 ? money(o.worst.pnl) : '–'} cls={o.worst && o.worst.pnl < 0 ? 'ink-down' : ''}>{o.worst && o.worst.pnl < 0 && <div className="text-[11px] ink-t3 mt-1 truncate">{o.worst.symbol} · {format(o.worst.at, 'EEE')}</div>}</Tile>
            </Rise>

            {takeaways.length > 0 && (
              <Card i={2} title={`What the ${kind} says`} className="rp-card rp-rise">
                <Takeaways items={takeaways} />
              </Card>
            )}

            <Card i={2} title={kind === 'week' ? 'Day by day' : 'Week by week'} right={<span className={tone(o.net)}>{money(o.net)}</span>} className="rp-card rp-rise">
              <div className="rp-days grid gap-x-2 sm:gap-x-3 items-center ink-label pb-2">
                <span>{kind === 'week' ? 'Day' : 'Week'}</span><span className="text-right">Trades</span><span className="text-right">Wins</span><span className="hidden sm:block" /><span className="text-right">Net</span><span className="text-right">Total</span>
              </div>
              {days.map(d => (
                <div key={d.key} className="rp-days grid gap-x-2 sm:gap-x-3 items-center py-2.5 border-t text-[13px]" style={{ borderColor: 'var(--i-line)' }}>
                  <span className={d.n ? '' : 'ink-t4'}><span style={{ fontWeight: 500 }} className="whitespace-nowrap">{d.label}</span> <span className="ink-t3 ink-tnum">{d.sub}</span></span>
                  <span className={`text-right ink-tnum ${d.n ? '' : 'ink-t4'}`}>{d.n || '–'}</span>
                  <span className={`text-right ink-tnum ${d.n ? '' : 'ink-t4'}`}>{d.n ? d.wins : '–'}</span>
                  {/* Bar grows right from the middle for a green day, left for a red one */}
                  <span className="rp-daybar relative h-2 rounded-full order-last col-span-5 mt-2 sm:order-none sm:col-span-1 sm:mt-0" style={{ background: 'var(--i-chip)' }} aria-hidden>
                    <i className="absolute top-0 bottom-0 w-px left-1/2" style={{ background: 'var(--i-line-2)' }} />
                    {d.net !== 0 && <i className={`absolute top-0 bottom-0 rounded-full ${d.net < 0 ? 'rp-neg' : ''}`} style={{ background: d.net > 0 ? 'var(--i-up)' : 'var(--i-down)', width: `${Math.max(1.5, (Math.abs(d.net) / dayMax) * 50)}%`, ...(d.net > 0 ? { left: '50%' } : { right: '50%' }) }} />}
                  </span>
                  <span className={`text-right ink-num ${d.n ? tone(d.net) : 'ink-t4'}`}>{d.n ? money(d.net, 0) : '–'}</span>
                  <span className={`text-right ink-num ${tone(d.running)}`}>{money(d.running, 0)}</span>
                </div>
              ))}
            </Card>

            {kind === 'month' && (
              <Card i={3} title="Each day" right="Net P&L by day of the month" className="rp-card rp-rise">
                <Cols data={daily.map(d => ({ label: format(d.date, 'd'), value: d.net, tip: `${format(d.date, 'EEE MMM d')} · ${plural(d.n, 'trade')}` }))} height={150} />
              </Card>
            )}

            {rows.length >= 2 && (
              <Card i={3} title="Running total" right="Trade by trade" className="rp-card rp-rise">
                <WeekCurve rows={rows} dense={kind === 'month'} />
              </Card>
            )}

            {activeRules > 0 && (
              <Card i={3} title="Rules" right={`${ruleCheck.cleanDays} of ${plural(ruleCheck.tradedDays, 'traded day')} clean`} className="rp-card rp-rise">
                {brokenRules.length === 0 ? (
                  <div className="ink-note" data-tone="good"><i /><div className="min-w-0 flex-1 text-[13px]" style={{ color: 'var(--i-tx)' }}>Every rule was kept this {kind}. {plural(activeRules, 'rule')} on, none broken.</div></div>
                ) : (<>
                  <p className="text-[13.5px]" style={{ fontWeight: 500 }}>
                    {plural(ruleCheck.brokenTrades, 'trade')} broke a rule this {kind}. Together they {ruleCheck.cost < 0 ? <>lost <span className="ink-down ink-num">{money(Math.abs(ruleCheck.cost)).replace('+', '')}</span></> : <>made <span className="ink-up ink-num">{money(ruleCheck.cost).replace('+', '')}</span></>}.
                  </p>
                  <div className="mt-3">
                    {brokenRules.map(r => (
                      <div key={r.rule.id} className="flex items-center gap-3 py-2.5 border-t" style={{ borderColor: 'var(--i-line)' }}>
                        <span className="text-[13px] min-w-0 flex-1 truncate">{ruleTitle(r.rule)}</span>
                        <span className="text-[11.5px] ink-t3 ink-tnum shrink-0">{plural(r.trades, 'trade')} · {plural(r.daysBroken, 'day')}</span>
                        <span className={`text-[13px] ink-num shrink-0 w-[84px] text-right ${tone(r.cost)}`}>{money(r.cost, 0)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11.5px] ink-t4 mt-2">The amount beside each rule is the result of the trades that broke it. A trade that broke two rules is counted once in the total above.</p>
                </>)}
              </Card>
            )}

            <div className="grid sm:grid-cols-2 gap-5 rp-2col">
              <Card i={3} title="P&L by market" className="rp-card rp-rise">
                <HBars data={markets.map(bar)} labelW={84} />
              </Card>
              <Card i={3} title="P&L by session" className="rp-card rp-rise">
                {sessions.length ? <HBars data={sessions.map(bar)} labelW={84} /> : <Nothing>No sessions were tagged this {kind}</Nothing>}
              </Card>
              <Card i={4} title="P&L by hour" right="Hour of entry" className="rp-card rp-rise rp-wide sm:col-span-2">
                <Cols data={hours.map(g => ({ label: g.label, value: g.net, tip: `${g.label} · ${plural(g.n, 'trade')}` }))} height={150} values />
              </Card>
            </div>

            <div className="grid sm:grid-cols-2 gap-5 rp-2col">
              <Card i={5} title="Best trades" className="rp-card rp-rise">
                {top.best.length ? top.best.map(t => <TradeRow key={t.id} t={t} />) : <Nothing>No winning trades this {kind}</Nothing>}
              </Card>
              <Card i={5} title="Worst trades" className="rp-card rp-rise">
                {top.worst.length ? top.worst.map(t => <TradeRow key={t.id} t={t} />) : <Nothing>No losing trades this {kind}</Nothing>}
              </Card>
            </div>

            {(setups.length > 0 || tags.length > 0 || mistakes.length > 0) && (
              <div className={`grid gap-5 ${(setups.length > 0 || tags.length > 0) && mistakes.length > 0 ? 'sm:grid-cols-2 rp-2col' : ''}`}>
                {(setups.length > 0 || tags.length > 0) && (
                  <Card i={6} title="Setups and tags" className="rp-card rp-rise">
                    {setups.length > 0 && <><div className="ink-label mb-1">Setups</div><GroupRows rows={setups.slice(0, 6)} /></>}
                    {tags.length > 0 && <><div className={`ink-label mb-1 ${setups.length ? 'mt-4' : ''}`}>Tags</div><GroupRows rows={tags.slice(0, 6)} /></>}
                  </Card>
                )}
                {mistakes.length > 0 && (
                  <Card i={6} title="Mistakes" right={<span className={tone(mistakes.reduce((a, g) => a + Math.min(0, g.net), 0))}>{plural(mistakes.reduce((a, g) => a + g.n, 0), 'tag')}</span>} className="rp-card rp-rise">
                    <GroupRows rows={mistakes.slice(0, 8)} />
                  </Card>
                )}
              </div>
            )}

            <Card i={7} title="Patterns" className="rp-card rp-rise">
              {insights.length ? (
                <div className="grid sm:grid-cols-2 rp-cols2 gap-x-8 gap-y-3.5">
                  {insights.slice(0, 8).map(n => (
                    <div key={n.id} className="ink-note" data-tone={n.tone}>
                      <i />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3"><span style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{n.label}</span><span className="text-[12.5px] ink-num shrink-0">{n.value}</span></div>
                        <div className="text-[12px] ink-t3 mt-0.5">{n.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-[13px] ink-t3">Too few trades this {kind} to call anything a pattern.</p>}
            </Card>
            <div className="rp-printonly">
              <Card i={8} title={`Every trade this ${kind}`} right={plural(rows.length, 'trade')} className="rp-card rp-rise rp-logcard">
                <TradeLog rows={rows} />
              </Card>
            </div>
          </>)}

          </>)}

          <Card i={8} title="Notes" right={<span className="rp-noprint">Saved to your account</span>} className={`rp-card rp-rise ${notes.trim() ? '' : 'rp-noprint'}`}>
            <textarea className="ink-input rp-noprint" rows={5} value={notes} onChange={e => saveNotes(e.target.value)} placeholder="What will you keep doing, and what will you change next time?" aria-label="Notes for this report" />
            {/* A textarea cuts long text off on paper, so the printed copy uses plain text */}
            <p className="rp-printonly text-[13px] ink-t2 whitespace-pre-wrap break-words">{notes}</p>
          </Card>

          <p className="rp-printonly rp-foot text-[10.5px] ink-t3 text-center">TradeX {kind === 'week' ? 'weekly' : 'monthly'} report · {name} · {label} · {SOURCE_NAME[source]}</p>
        </main>
        </td></tr></tbody></table>
      </div>
    </MotionConfig>
  );
}
