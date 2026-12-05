import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { Plus, ChevronLeft, ChevronRight, Menu, UploadCloud, Check, ArrowUpRight, ArrowDownRight, Database, CalendarDays, Sparkles } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addDays, subDays, addMonths, subMonths, getDay, startOfWeek, endOfWeek } from "date-fns";
import "../styles/ink.css";
import { ThemeToggle } from "../components/ThemeToggle";
import { useFuturesTrades } from "../hooks/useFuturesTrades";
import { useAccountContext } from "../contexts/AccountContext";
import { FuturesTradeModal } from "../components/FuturesTradeModal";
import { FuturesTradeDrawer } from "../components/FuturesTradeDrawer";
import { FuturesImportModal } from "../components/FuturesImportModal";
import { calculateFuturesIntelligence, groupIntelligence, gradeTradingDay } from "../lib/futuresMath";
import { analyzeBehavior, coachDay, type Bucket } from "../lib/futuresInsights";
import { getContractSpec } from "../constants/futuresContracts";
import type { FuturesTrade, FuturesDailyJournal } from "../types/database";
import { BehaviourView } from "../components/futures/BehaviourView";
import { TagsView } from "../components/futures/TagsView";
import { EASE, money, tone, signed, fmtDuration, Rise, CountUp, Seg, Field, SideChip } from "../components/futures/ui";

type View = "journal" | "trades" | "insights" | "behaviour" | "tags";
type Range = "7D" | "30D" | "90D" | "ALL";
type Intel = ReturnType<typeof calculateFuturesIntelligence>;

const dayKey = (d: Date | string) => format(typeof d === 'string' ? new Date(d) : d, 'yyyy-MM-dd');
const RANGES = [["7D", "7D"], ["30D", "30D"], ["90D", "90D"], ["ALL", "All"]] as const;
const VIEWS = [["journal", "Journal"], ["trades", "Trades"], ["insights", "Insights"], ["behaviour", "Behaviour"], ["tags", "Tags"]] as const;
const MOODS = ['😎', '🧘', '🎯', '🤔', '😤', '😰'];

export function Futures() {
  const { trades: allTrades, dailyJournals, loading, error, addTrade, addTrades, updateTrades, deleteTrades, fetchTradeProof, saveDailyJournal } = useFuturesTrades();
  const { selectedAccountId } = useAccountContext();

  const [view, setView] = useState<View>("journal");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<FuturesTrade | null>(null);
  const [drawerTrade, setDrawerTrade] = useState<FuturesTrade | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [range, setRange] = useState<Range>("ALL");

  const openNew = useCallback(() => { setEditingTrade(null); setIsModalOpen(true); }, []);

  useEffect(() => {
    window.addEventListener('openNewTradeModal', openNew);
    return () => window.removeEventListener('openNewTradeModal', openNew);
  }, [openNew]);

  // Keep the open drawer in sync with fresh data
  useEffect(() => {
    if (!drawerTrade) return;
    const fresh = allTrades.find(t => t.id === drawerTrade.id);
    if (!fresh) setDrawerTrade(null);
    else if (fresh !== drawerTrade) setDrawerTrade({ ...fresh, proof: drawerTrade.proof ?? fresh.proof });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allTrades]);

  const trades = useMemo(() => {
    const list = selectedAccountId ? allTrades.filter(t => !t.accountId || t.accountId === selectedAccountId) : allTrades;
    return [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [allTrades, selectedAccountId]);

  const ranged = useMemo(() => {
    if (range === "ALL") return trades;
    const cutoff = Date.now() - (range === "7D" ? 7 : range === "30D" ? 30 : 90) * 86400000;
    return trades.filter(t => new Date(t.date).getTime() >= cutoff);
  }, [trades, range]);

  const handleSubmit = async (data: any) => {
    if (data.id) { const { id, ...rest } = data; await updateTrades([id], rest); }
    else await addTrade(data);
    setEditingTrade(null);
  };

  const goToDay = (d: Date) => { setSelectedDay(d); setView("journal"); };
  const tableMissing = error && error.toLowerCase().includes('futures_');

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full">
        {/* Header */}
        <header className="sticky top-0 z-40 border-b" style={{ borderColor: 'var(--i-line)', background: 'color-mix(in srgb, var(--i-bg) 82%, transparent)', backdropFilter: 'blur(14px)' }}>
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button className="ink-icon-btn md:hidden -ml-1.5" onClick={() => document.dispatchEvent(new CustomEvent('toggleMobileSidebar'))} aria-label="Menu"><Menu className="w-4 h-4" /></button>
              <h1 className="text-[19px] ink-grad hidden lg:block">Futures</h1>
            </div>
            <div className="min-w-0 overflow-x-auto no-scrollbar"><Seg value={view} onChange={v => setView(v)} options={VIEWS} /></div>
            <div className="flex items-center gap-2 shrink-0">
              <button className="ink-btn-ghost" onClick={() => setIsImportOpen(true)} aria-label="Import"><UploadCloud className="w-3.5 h-3.5" /><span className="hidden sm:inline">Import</span></button>
              <button className="ink-btn" onClick={openNew}><Plus className="w-3.5 h-3.5" /><span className="hidden sm:inline">Log trade</span></button>
              <div className="hidden md:block"><ThemeToggle /></div>
            </div>
          </div>
        </header>

        <FuturesImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} existing={allTrades} onImport={addTrades} />
        <FuturesTradeModal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setEditingTrade(null); }} onSubmit={handleSubmit} trade={editingTrade} defaultDate={view === 'journal' ? selectedDay : undefined} />
        <AnimatePresence>
          {drawerTrade && (
            <FuturesTradeDrawer
              key="drawer"
              trade={drawerTrade}
              onClose={() => setDrawerTrade(null)}
              onEdit={t => { setDrawerTrade(null); setEditingTrade(t); setIsModalOpen(true); }}
              onDelete={async id => { await deleteTrades([id]); }}
              onSave={async (id, data) => { await updateTrades([id], data); }}
              fetchProof={fetchTradeProof}
            />
          )}
        </AnimatePresence>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {tableMissing && (
            <div className="ink-card p-4 mb-5 flex items-start gap-3 text-[13px]">
              <Database className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--i-warn)' }} />
              <p className="ink-t2"><span style={{ color: 'var(--i-tx)' }}>One-time setup needed.</span> Run <span className="ink-mono text-[12px]">supabase/migrations/20261205_futures_journal.sql</span> in the Supabase SQL editor, then reload. Until then trades can't be saved.</p>
            </div>
          )}
          <AnimatePresence mode="wait">
            <motion.div key={view} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22, ease: EASE }}>
              {view === "journal" && <JournalView trades={trades} journals={dailyJournals} day={selectedDay} setDay={setSelectedDay} onOpen={setDrawerTrade} onNew={openNew} onImport={() => setIsImportOpen(true)} onSave={saveDailyJournal} />}
              {view === "trades" && <TradesView trades={ranged} loading={loading} range={range} setRange={setRange} onOpen={setDrawerTrade} onNew={openNew} onImport={() => setIsImportOpen(true)} />}
              {view === "insights" && <InsightsView trades={ranged} allTrades={trades} journals={dailyJournals} range={range} setRange={setRange} onDay={goToDay} onNew={openNew} onImport={() => setIsImportOpen(true)} />}
              {(view === "behaviour" || view === "tags") && (trades.length === 0
                ? <div className="ink-card"><Empty title={view === "tags" ? "Tags start with your first trades" : "Behaviour starts with your first trades"} body="Log or import trades and this page fills in from them." onNew={openNew} onImport={() => setIsImportOpen(true)} /></div>
                : view === "behaviour" ? <BehaviourView trades={ranged} right={<Seg value={range} onChange={v => setRange(v)} options={RANGES} />} /> : <TagsView trades={ranged} right={<Seg value={range} onChange={v => setRange(v)} options={RANGES} />} />)}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}

/* ───────────────────────── shared ───────────────────────── */

function Empty({ title, body, onNew, onImport }: { title: string; body: string; onNew: () => void; onImport: () => void }) {
  return (
    <div className="py-12 px-6 text-center">
      <h3 className="text-[17px]">{title}</h3>
      <p className="text-[13px] ink-t3 mt-1.5 max-w-sm mx-auto">{body}</p>
      <div className="flex items-center justify-center gap-2 mt-5">
        <button className="ink-btn" onClick={onNew}><Plus className="w-3.5 h-3.5" /> Log trade</button>
        <button className="ink-btn-ghost" onClick={onImport}><UploadCloud className="w-3.5 h-3.5" /> Import CSV</button>
      </div>
    </div>
  );
}

function StepTitle({ n, title, right }: { n: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-baseline gap-2.5"><span className="ink-label">{n}</span><h3 className="text-[15px]">{title}</h3></div>
      {right}
    </div>
  );
}

function Stat({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="ink-well px-3 py-2.5 min-w-[92px]">
      <div className="text-[11px] ink-t3">{label}</div>
      <div className={`text-[15px] ink-num mt-0.5 ${cls || ''}`}>{value}</div>
    </div>
  );
}

/* ───────────────────────── Journal (one day, one page) ───────────────────────── */

function JournalView({ trades, journals, day, setDay, onOpen, onNew, onImport, onSave }: {
  trades: FuturesTrade[]; journals: FuturesDailyJournal[]; day: Date; setDay: (d: Date) => void;
  onOpen: (t: FuturesTrade) => void; onNew: () => void; onImport: () => void;
  onSave: (date: string, data: Partial<FuturesDailyJournal>) => Promise<void>;
}) {
  const key = dayKey(day);
  const isToday = isSameDay(day, new Date());
  const dayTrades = useMemo(() => trades.filter(t => dayKey(t.date) === key).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [trades, key]);
  const intel = useMemo(() => calculateFuturesIntelligence(dayTrades), [dayTrades]);
  const journal = useMemo(() => journals.find(j => j.date === key), [journals, key]);

  const pnlByDay = useMemo(() => {
    const m = new Map<string, number>();
    trades.forEach(t => { const k = dayKey(t.date); m.set(k, (m.get(k) || 0) + t.pnl); });
    return m;
  }, [trades]);

  const week = useMemo(() => eachDayOfInterval({ start: startOfWeek(day, { weekStartsOn: 1 }), end: endOfWeek(day, { weekStartsOn: 1 }) }), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Daily form with quiet auto-save ──
  const blank = (j?: FuturesDailyJournal): Partial<FuturesDailyJournal> => ({
    premarketBias: j?.premarketBias || '', plan: j?.plan || '', keyLevels: j?.keyLevels || '', newsEvents: j?.newsEvents || '',
    planFollowed: j?.planFollowed ?? null, mood: j?.mood || '', review: j?.review || '', lessons: j?.lessons || '',
  });
  const [form, setForm] = useState<Partial<FuturesDailyJournal>>(blank(journal));
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ key, form });
  latest.current = { key, form };

  const flush = useCallback(async () => {
    if (!dirty.current) return;
    dirty.current = false;
    const { key: k, form: f } = latest.current;
    setSaveState('saving');
    try {
      const mistakes = trades.filter(t => dayKey(t.date) === k).reduce((n, t) => n + (t.mistakes?.length || 0), 0);
      const dayList = trades.filter(t => dayKey(t.date) === k);
      const grade = gradeTradingDay({ pnl: dayList.reduce((s, t) => s + t.pnl, 0), trades: dayList.length, mistakes, planFollowed: f.planFollowed ?? null });
      await onSave(k, { ...f, premarketBias: f.premarketBias || null, mood: f.mood || null, grade });
      setSaveState('saved');
    } catch { setSaveState('error'); }
  }, [onSave, trades]);

  // Hydrate when the day changes, or when the saved entry first arrives (never over unsaved typing)
  useEffect(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    dirty.current = false; setSaveState('idle'); setForm(blank(journal));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!dirty.current && saveState !== 'saving') setForm(blank(journal));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journal?.id, journal?.updatedAt]);

  const patch = (p: Partial<FuturesDailyJournal>, immediate = false) => {
    setForm(f => { const next = { ...f, ...p }; latest.current = { key, form: next }; return next; });
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, immediate ? 150 : 900);
  };
  // Save pending edits before leaving the day / view
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); flush(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const spark = useMemo(() => {
    let eq = 0;
    return [{ t: 'Open', eq: 0 }, ...dayTrades.map(t => { eq += t.pnl; return { t: format(new Date(t.exitDate || t.date), 'HH:mm'), eq: Number(eq.toFixed(2)) }; })];
  }, [dayTrades]);

  const hasTrades = dayTrades.length > 0;
  const coach = useMemo(() => coachDay(dayTrades, trades, isToday), [dayTrades, trades, isToday]);
  const dayMistakes = dayTrades.reduce((n, t) => n + (t.mistakes?.length || 0), 0);
  const grade = hasTrades ? gradeTradingDay({ pnl: intel.netPnl, trades: dayTrades.length, mistakes: dayMistakes, planFollowed: form.planFollowed ?? null }) : null;
  const dayFees = dayTrades.reduce((s, t) => s + (Number(t.fees) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Day navigation */}
      <Rise className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="ink-chip">{isToday ? 'Today' : format(day, 'yyyy')}</span>
            {!isToday && <button className="ink-chip" onClick={() => setDay(new Date())}>Jump to today</button>}
          </div>
          <div className="flex items-center gap-1.5">
            <button className="ink-icon-btn -ml-2" onClick={() => setDay(subDays(day, 1))} aria-label="Previous day"><ChevronLeft className="w-4 h-4" /></button>
            <h2 className="text-[30px] sm:text-[40px] ink-grad leading-none">{format(day, 'EEEE, MMM d')}</h2>
            <button className="ink-icon-btn" onClick={() => setDay(addDays(day, 1))} aria-label="Next day"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
        {/* Week strip */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">
          {week.map(d => {
            const k = dayKey(d); const v = pnlByDay.get(k); const sel = k === key;
            return (
              <button key={k} onClick={() => setDay(d)} className="relative flex-1 min-w-0 lg:flex-none lg:w-[58px] rounded-xl py-2 text-center cursor-pointer">
                {sel && <motion.span layoutId="weekSel" className="absolute inset-0 rounded-xl" style={{ background: 'var(--i-chip)', border: '1px solid var(--i-line-2)' }} transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <span className="relative block ink-label">{format(d, 'EEE')}</span>
                <span className={`relative block text-[15px] ink-num mt-0.5 ${sel ? '' : 'ink-t2'}`}>{format(d, 'd')}</span>
                <span className={`relative block text-[10px] ink-tnum mt-0.5 ${v == null ? 'ink-t4' : tone(v)}`}>{v == null ? '·' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v))}`}</span>
              </button>
            );
          })}
        </div>
      </Rise>

      {/* Day result */}
      <Rise i={1} className={`ink-card ink-hero overflow-hidden ${hasTrades ? (intel.netPnl >= 0 ? 'ink-hero-up' : 'ink-hero-down') : ''}`}>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_minmax(0,420px)]">
          <div className="p-6 sm:p-7">
            <div className="flex items-center gap-2">
              <span className="ink-label">Day result</span>
              {form.planFollowed === true && <span className="ink-chip ink-chip-up">On plan</span>}
              {form.planFollowed === false && <span className="ink-chip ink-chip-down">Off plan</span>}
            </div>
            <div className={`text-[44px] sm:text-[56px] ink-num leading-none mt-3 ${hasTrades ? tone(intel.netPnl) : 'ink-t4'}`}>
              {hasTrades ? <CountUp value={intel.netPnl} format={v => money(v)} /> : '$0.00'}
            </div>
            <p className="text-[13px] ink-t3 mt-3">
              {hasTrades
                ? <>{dayTrades.length} trade{dayTrades.length === 1 ? '' : 's'} · {intel.wins} won, {intel.losses} lost · {signed(intel.totalTicks)} ticks{intel.avgR ? ` · ${signed(intel.avgR, 'R')} avg` : ''}</>
                : isToday ? 'No trades yet today. Write your plan, then log trades as you take them.' : 'No trades on this day.'}
            </p>
            {hasTrades && (
              <div className="flex flex-wrap gap-2 mt-5">
                <Stat label="Day grade" value={grade || '—'} />
                <Stat label="Win rate" value={`${Math.round(intel.winRate)}%`} />
                <Stat label="Best trade" value={money(intel.largestWin, 0)} cls={intel.largestWin > 0 ? 'ink-up' : ''} />
                <Stat label="Worst trade" value={intel.largestLoss ? money(-Math.abs(intel.largestLoss), 0) : '$0'} cls={intel.largestLoss ? 'ink-down' : ''} />
                <Stat label="Fees" value={`$${dayFees.toFixed(2)}`} />
              </div>
            )}
          </div>
          <div className="h-[130px] md:h-auto md:min-h-[150px] relative">
            {spark.length > 1 && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={spark} margin={{ top: 16, right: 0, bottom: 0, left: 0 }}>
                  <defs><linearGradient id="daySpark" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: 'var(--i-tx)', stopOpacity: 0.16 }} /><stop offset="100%" style={{ stopColor: 'var(--i-tx)', stopOpacity: 0 }} /></linearGradient></defs>
                  <ReferenceLine y={0} stroke="var(--i-line-2)" strokeDasharray="3 4" />
                  <Tooltip cursor={{ stroke: 'var(--i-line-2)' }} content={<ChartTip label="Running P&L" />} />
                  <Area type="monotone" dataKey="eq" stroke="var(--i-tx)" strokeWidth={1.75} fill="url(#daySpark)" animationDuration={700} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        {coach.length > 0 && (
          <div className="px-6 sm:px-7 py-4 border-t grid gap-x-8 gap-y-2 md:grid-cols-[auto_1fr] items-start" style={{ borderColor: 'var(--i-line)', background: 'color-mix(in srgb, var(--i-raised) 70%, transparent)' }}>
            <span className="ink-label inline-flex items-center gap-1.5 pt-1"><Sparkles className="w-3 h-3" /> Coach</span>
            <div className="space-y-1.5">
              {coach.map((n, i) => (
                <motion.p key={n.text} className="ink-note" data-tone={n.tone} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: 0.25 + i * 0.07, ease: EASE }}><i />{n.text}</motion.p>
              ))}
            </div>
          </div>
        )}
      </Rise>

      {/* Plan → Trades → Review */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Rise i={2} className="ink-card p-5 sm:p-6">
          <StepTitle n="01" title="Plan" right={<span className="text-[11px] ink-t4">Before the open</span>} />
          <div className="space-y-4">
            <Field label="Bias">
              <Seg className="w-full [&>button]:flex-1" value={(form.premarketBias || '') as string} onChange={v => patch({ premarketBias: form.premarketBias === v ? '' : v }, true)} options={[["Bullish", "Bullish"], ["Neutral", "Neutral"], ["Bearish", "Bearish"]] as const} />
            </Field>
            <Field label="Game plan"><textarea className="ink-input" rows={4} value={form.plan || ''} onChange={e => patch({ plan: e.target.value })} placeholder="Short NQ below the NWOG. Max 3 trades, stop at -$300." /></Field>
            <Field label="Key levels"><input className="ink-input" value={form.keyLevels || ''} onChange={e => patch({ keyLevels: e.target.value })} placeholder="PDH 21,575 · ONL 21,498 · VWAP" /></Field>
            <Field label="News"><input className="ink-input" value={form.newsEvents || ''} onChange={e => patch({ newsEvents: e.target.value })} placeholder="CPI 8:30 · FOMC 14:00" /></Field>
          </div>
        </Rise>

        <Rise i={3} className="ink-card p-5 sm:p-6">
          <StepTitle n="02" title="Trades" right={<button className="ink-btn-ghost ink-btn-sm" onClick={onNew}><Plus className="w-3 h-3" /> Add</button>} />
          {hasTrades ? (
            <div className="relative">
              <span className="absolute left-[4px] top-3 bottom-3 w-px" style={{ background: 'var(--i-line-2)' }} />
              <div className="space-y-1">
                {dayTrades.map((t, i) => (
                  <motion.button key={t.id} onClick={() => onOpen(t)} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: 0.12 + i * 0.04, ease: EASE }}
                    className="ink-row w-full flex items-center gap-3 text-left rounded-xl py-2.5 pr-2.5 -mr-2.5">
                    <span className="ink-dot" style={{ background: t.pnl >= 0 ? 'var(--i-up)' : 'var(--i-down)' }} />
                    <span className="text-[12px] ink-tnum ink-t3 w-10 shrink-0">{format(new Date(t.date), 'HH:mm')}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] truncate" style={{ fontWeight: 500 }}>{t.direction === 'LONG' ? 'Long' : 'Short'} {t.symbol} <span className="ink-t3">×{t.contracts}</span></span>
                      <span className="block text-[11px] ink-t3 truncate">{t.setup || `${t.entry} → ${t.exit}`}{t.durationMinutes ? ` · ${fmtDuration(t.durationMinutes)}` : ''}</span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className={`block text-[13px] ink-num ${tone(t.pnl)}`}>{money(t.pnl)}</span>
                      <span className="block text-[11px] ink-t3 ink-tnum">{t.rMultiple != null ? signed(t.rMultiple, 'R') : `${signed(t.ticks)}t`}</span>
                    </span>
                  </motion.button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ink-well px-4 py-8 text-center">
              <p className="text-[13px] ink-t2">Nothing logged for this day.</p>
              <div className="flex items-center justify-center gap-2 mt-3">
                <button className="ink-btn ink-btn-sm" onClick={onNew}><Plus className="w-3 h-3" /> Log trade</button>
                <button className="ink-btn-ghost ink-btn-sm" onClick={onImport}><UploadCloud className="w-3 h-3" /> Import</button>
              </div>
            </div>
          )}
        </Rise>

        <Rise i={4} className="ink-card p-5 sm:p-6">
          <StepTitle n="03" title="Review" right={<SaveHint state={saveState} />} />
          <div className="space-y-4">
            <Field label="Followed the plan?">
              <Seg className="w-full [&>button]:flex-1" value={form.planFollowed == null ? '' : form.planFollowed ? 'yes' : 'no'} onChange={v => patch({ planFollowed: v === 'yes' ? (form.planFollowed === true ? null : true) : (form.planFollowed === false ? null : false) }, true)} options={[["yes", "Yes"], ["no", "No"]] as const} />
            </Field>
            <Field label="Mood">
              <div className="flex gap-1.5">
                {MOODS.map(m => (
                  <motion.button key={m} type="button" whileTap={{ scale: 0.9 }} onClick={() => patch({ mood: form.mood === m ? '' : m }, true)}
                    className="flex-1 h-9 rounded-[10px] text-[16px] cursor-pointer transition-colors" style={{ background: form.mood === m ? 'var(--i-chip)' : 'var(--i-raised)', border: `1px solid ${form.mood === m ? 'var(--i-line-2)' : 'var(--i-line)'}`, filter: form.mood && form.mood !== m ? 'grayscale(1) opacity(.5)' : undefined }}>{m}</motion.button>
                ))}
              </div>
            </Field>
            <Field label="What happened"><textarea className="ink-input" rows={4} value={form.review || ''} onChange={e => patch({ review: e.target.value })} placeholder="What worked, what didn't, what you saw." /></Field>
            <Field label="Lesson for tomorrow"><textarea className="ink-input" rows={2} value={form.lessons || ''} onChange={e => patch({ lessons: e.target.value })} placeholder="One thing to carry forward." /></Field>
          </div>
        </Rise>
      </div>
    </div>
  );
}

function SaveHint({ state }: { state: 'idle' | 'saving' | 'saved' | 'error' }) {
  return (
    <AnimatePresence mode="wait">
      {state !== 'idle' && (
        <motion.span key={state} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="text-[11px] ink-t3 inline-flex items-center gap-1">
          {state === 'saving' && 'Saving…'}
          {state === 'saved' && <><Check className="w-3 h-3" /> Saved</>}
          {state === 'error' && <span className="ink-down">Couldn't save</span>}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function ChartTip({ active, payload, label: _l, ...rest }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  const title = (rest as any).label ?? '';
  return (
    <div className="ink-overlay px-3 py-2" style={{ borderRadius: 10 }}>
      <div className="text-[10px] ink-t3 ink-mono uppercase tracking-wider">{p.payload.t || p.payload.label || title}</div>
      <div className={`text-[13px] ink-num ${tone(Number(p.value))}`}>{money(Number(p.value))}</div>
    </div>
  );
}

/* ───────────────────────── Trades ───────────────────────── */

function TradesView({ trades, loading, range, setRange, onOpen, onNew, onImport }: { trades: FuturesTrade[]; loading: boolean; range: Range; setRange: (r: Range) => void; onOpen: (t: FuturesTrade) => void; onNew: () => void; onImport: () => void }) {
  const [symbol, setSymbol] = useState("ALL");
  const [side, setSide] = useState<"ALL" | "LONG" | "SHORT">("ALL");
  const [shownDays, setShownDays] = useState(10);
  const symbols = useMemo(() => Array.from(new Set(trades.map(t => t.symbol))).sort(), [trades]);
  useEffect(() => { if (symbol !== "ALL" && !symbols.includes(symbol)) setSymbol("ALL"); }, [symbols, symbol]);

  const list = useMemo(() => trades.filter(t => (symbol === "ALL" || t.symbol === symbol) && (side === "ALL" || t.direction === side)), [trades, symbol, side]);
  const net = list.reduce((s, t) => s + t.pnl, 0);
  const groups = useMemo(() => {
    const m = new Map<string, FuturesTrade[]>();
    list.forEach(t => { const k = dayKey(t.date); if (!m.has(k)) m.set(k, []); m.get(k)!.push(t); });
    return Array.from(m.entries());
  }, [list]);

  return (
    <div className="space-y-5">
      <Rise className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-[30px] sm:text-[40px] ink-grad leading-none">Trades</h2>
          <p className="text-[13px] ink-t3 mt-2.5">{list.length} trade{list.length === 1 ? '' : 's'} · net <span className={`ink-num ${tone(net)}`}>{money(net)}</span> after fees</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Seg value={side} onChange={v => setSide(v)} options={[["ALL", "All"], ["LONG", "Long"], ["SHORT", "Short"]] as const} />
          <Seg value={range} onChange={setRange} options={RANGES} />
        </div>
      </Rise>

      {symbols.length > 1 && (
        <Rise i={1} className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {["ALL", ...symbols].map(s => <button key={s} className={`ink-chip ${symbol === s ? 'ink-chip-on' : ''}`} style={{ padding: '5px 11px', fontSize: 12 }} onClick={() => setSymbol(s)}>{s === "ALL" ? "All contracts" : s}</button>)}
        </Rise>
      )}

      <Rise i={2} className="ink-card overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-2.5">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="ink-skel h-11" />)}</div>
        ) : list.length === 0 ? (
          <Empty title="No trades here yet" body="Log a trade by hand or import your broker's CSV. Everything else on this tab builds from it." onNew={onNew} onImport={onImport} />
        ) : (
          <div>
            <div className="hidden md:grid grid-cols-[64px_1.3fr_80px_56px_1.5fr_72px_72px_1fr_110px] gap-3 px-6 py-3 ink-label border-b" style={{ borderColor: 'var(--i-line)' }}>
              <span>Time</span><span>Contract</span><span>Side</span><span className="text-right">Qty</span><span>Entry → Exit</span><span className="text-right">Ticks</span><span className="text-right">R</span><span>Setup</span><span className="text-right">Net P&L</span>
            </div>
            {groups.slice(0, shownDays).map(([k, rows]) => {
              const dayNet = rows.reduce((s, t) => s + t.pnl, 0);
              return (
                <div key={k}>
                  <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-b" style={{ background: 'var(--i-raised)', borderColor: 'var(--i-line)' }}>
                    <span className="text-[12px]" style={{ fontWeight: 500 }}>{format(new Date(k + 'T12:00:00'), 'EEE, MMM d')} <span className="ink-t3" style={{ fontWeight: 400 }}>· {rows.length} trade{rows.length === 1 ? '' : 's'}</span></span>
                    <span className={`text-[12px] ink-num ${tone(dayNet)}`}>{money(dayNet)}</span>
                  </div>
                  {rows.map(t => (
                    <div key={t.id} onClick={() => onOpen(t)} className="ink-row border-b last:border-b-0" style={{ borderColor: 'var(--i-line)' }}>
                      {/* desktop */}
                      <div className="hidden md:grid grid-cols-[64px_1.3fr_80px_56px_1.5fr_72px_72px_1fr_110px] gap-3 px-6 py-3 items-center text-[13px]">
                        <span className="ink-tnum ink-t3">{format(new Date(t.date), 'HH:mm')}</span>
                        <span style={{ fontWeight: 500 }}>{t.symbol}{t.contractMonth && <span className="ink-t4 text-[11px] ml-1.5" style={{ fontWeight: 400 }}>{t.contractMonth}</span>}</span>
                        <span><SideChip direction={t.direction} /></span>
                        <span className="text-right ink-tnum ink-t2">{t.contracts}</span>
                        <span className="ink-tnum ink-t2 truncate">{t.entry} <span className="ink-t4">→</span> {t.exit}</span>
                        <span className={`text-right ink-tnum ${tone(t.ticks)}`}>{signed(t.ticks)}</span>
                        <span className={`text-right ink-tnum ${t.rMultiple == null ? 'ink-t4' : tone(t.rMultiple)}`}>{t.rMultiple == null ? '—' : signed(t.rMultiple, 'R')}</span>
                        <span className="ink-t3 truncate text-[12px]">{t.setup || '—'}</span>
                        <span className={`text-right ink-num text-[14px] ${tone(t.pnl)}`}>{money(t.pnl)}</span>
                      </div>
                      {/* mobile */}
                      <div className="md:hidden flex items-center gap-3 px-4 py-3">
                        <span className="text-[12px] ink-tnum ink-t3 w-10 shrink-0">{format(new Date(t.date), 'HH:mm')}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px]" style={{ fontWeight: 500 }}>{t.direction === 'LONG' ? 'Long' : 'Short'} {t.symbol} <span className="ink-t3">×{t.contracts}</span></span>
                          <span className="block text-[11px] ink-t3 ink-tnum truncate">{t.entry} → {t.exit}</span>
                        </span>
                        <span className="text-right shrink-0">
                          <span className={`block text-[13px] ink-num ${tone(t.pnl)}`}>{money(t.pnl)}</span>
                          <span className="block text-[11px] ink-t3 ink-tnum">{signed(t.ticks)}t</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
            {groups.length > shownDays && (
              <button className="w-full py-3.5 text-[13px] ink-t2 ink-row border-t" style={{ borderColor: 'var(--i-line)' }} onClick={() => setShownDays(n => n + 10)}>
                Show earlier days <span className="ink-t4">· {groups.length - shownDays} more</span>
              </button>
            )}
          </div>
        )}
      </Rise>
    </div>
  );
}

/* ───────────────────────── Insights ───────────────────────── */

type Dim = "session" | "setup" | "symbol" | "weekday" | "hour" | "side" | "hold";
const DIMS = [["session", "Session"], ["setup", "Setup"], ["symbol", "Contract"], ["weekday", "Weekday"], ["hour", "Hour"], ["side", "Side"], ["hold", "Hold time"]] as const;
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const holdBucket = (m?: number | null) => m == null ? undefined : m < 5 ? 'Under 5m' : m < 15 ? '5–15m' : m < 30 ? '15–30m' : m < 60 ? '30–60m' : 'Over 1h';

interface Finding { title: React.ReactNode; value: string; detail: string; cls: string }

function InsightsView({ trades, allTrades, journals, range, setRange, onDay, onNew, onImport }: { trades: FuturesTrade[]; allTrades: FuturesTrade[]; journals: FuturesDailyJournal[]; range: Range; setRange: (r: Range) => void; onDay: (d: Date) => void; onNew: () => void; onImport: () => void }) {
  const intel = useMemo(() => calculateFuturesIntelligence(trades), [trades]);
  const beh = useMemo(() => analyzeBehavior(trades, journals), [trades, journals]);
  const [dim, setDim] = useState<Dim>("session");
  const [month, setMonth] = useState(new Date());

  const equity = useMemo(() => {
    let eq = 0;
    const chrono = [...trades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return [{ label: 'Start', eq: 0 }, ...chrono.map(t => { eq += t.pnl; return { label: `${format(new Date(t.date), 'MMM d')} · ${t.symbol}`, eq: Number(eq.toFixed(2)) }; })];
  }, [trades]);

  const days = useMemo(() => {
    const m = new Map<string, { pnl: number; n: number }>();
    allTrades.forEach(t => { const k = dayKey(t.date); const c = m.get(k) || { pnl: 0, n: 0 }; m.set(k, { pnl: c.pnl + t.pnl, n: c.n + 1 }); });
    return m;
  }, [allTrades]);
  const bestDay = useMemo(() => { let b = 0; const m = new Map<string, number>(); trades.forEach(t => { const k = dayKey(t.date); m.set(k, (m.get(k) || 0) + t.pnl); }); m.forEach(v => { if (v > b) b = v; }); return b; }, [trades]);

  const groups = useMemo(() => ({
    session: groupIntelligence(trades, t => t.session),
    setup: groupIntelligence(trades, t => t.setup),
    symbol: groupIntelligence(trades, t => t.symbol),
    weekday: groupIntelligence(trades, t => DOW[getDay(new Date(t.date))]),
    hour: groupIntelligence(trades, t => `${format(new Date(t.date), 'HH')}:00`),
    side: groupIntelligence(trades, t => t.direction === 'LONG' ? 'Long' : 'Short'),
    hold: groupIntelligence(trades, t => holdBucket(t.durationMinutes)),
  }), [trades]);

  const mistakes = useMemo(() => {
    const m = new Map<string, { n: number; pnl: number }>();
    trades.forEach(t => (t.mistakes || []).forEach(x => { const c = m.get(x) || { n: 0, pnl: 0 }; m.set(x, { n: c.n + 1, pnl: c.pnl + t.pnl }); }));
    return Array.from(m.entries()).map(([key, v]) => ({ key, ...v })).sort((a, b) => a.pnl - b.pnl);
  }, [trades]);

  // Plain-language findings
  const { working, costing } = useMemo(() => {
    const working: Finding[] = []; const costing: Finding[] = [];
    const named = (rows: typeof groups.session) => rows.filter(r => r.key !== 'Unspecified' && r.totalTrades >= 2);
    const add = (rows: typeof groups.session, best: (k: string) => React.ReactNode, worst: (k: string) => React.ReactNode) => {
      const list = named(rows); if (!list.length) return;
      const top = list[0]; const bottom = list[list.length - 1];
      if (top.netPnl > 0) working.push({ title: best(top.key), value: money(top.netPnl), detail: `${top.totalTrades} trades · ${top.winRate}% win${top.avgR ? ` · ${signed(top.avgR, 'R')} avg` : ''}`, cls: 'ink-up' });
      if (bottom.netPnl < 0 && bottom.key !== top.key) costing.push({ title: worst(bottom.key), value: money(bottom.netPnl), detail: `${bottom.totalTrades} trades · ${bottom.winRate}% win`, cls: 'ink-down' });
    };
    const B = ({ children }: { children: React.ReactNode }) => <span style={{ fontWeight: 600, color: 'var(--i-tx)' }}>{children}</span>;
    add(groups.session, k => <>Your best session is <B>{k}</B>.</>, k => <><B>{k}</B> is losing you money.</>);
    add(groups.setup, k => <><B>{k}</B> is your best setup.</>, k => <><B>{k}</B> isn't paying.</>);
    add(groups.hour, k => <>You trade best around <B>{k}</B>.</>, k => <>Trades around <B>{k}</B> lose.</>);
    add(groups.weekday, k => <><B>{k}</B> is your strongest day.</>, k => <><B>{k}</B> is your weakest day.</>);
    if (mistakes.length && mistakes[0].pnl < 0) costing.unshift({ title: <><B>{mistakes[0].key}</B> is your most expensive mistake.</>, value: money(mistakes[0].pnl), detail: `Tagged ${mistakes[0].n} time${mistakes[0].n === 1 ? '' : 's'}`, cls: 'ink-down' });
    if (intel.avgLoss > intel.avgWin && intel.avgWin > 0) costing.push({ title: <>Your average loss is <B>bigger</B> than your average win.</>, value: `-$${intel.avgLoss.toFixed(0)}`, detail: `vs +$${intel.avgWin.toFixed(0)} average win`, cls: 'ink-down' });
    return { working: working.slice(0, 3), costing: costing.slice(0, 3) };
  }, [groups, mistakes, intel]);

  const monthDays = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const maxAbs = Math.max(1, ...Array.from(days.values()).map(v => Math.abs(v.pnl)));
  const rows = groups[dim].filter(r => r.key !== 'Unspecified');
  const rowsSorted = dim === 'hour' ? [...rows].sort((a, b) => a.key.localeCompare(b.key)) : dim === 'weekday' ? [...rows].sort((a, b) => DOW.indexOf(a.key) - DOW.indexOf(b.key)) : rows;
  const rowMax = Math.max(1, ...rowsSorted.map(r => Math.abs(r.netPnl)));

  if (allTrades.length === 0) {
    return <div className="ink-card"><Empty title="Insights start with your first trades" body="Once trades are in, this page tells you in plain words what's working and what's costing you." onNew={onNew} onImport={onImport} /></div>;
  }

  return (
    <div className="space-y-5">
      <Rise className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[30px] sm:text-[40px] leading-none"><span className="ink-grad">See what your trades</span><br /><span className="ink-t3">are telling you.</span></h2>
        </div>
        <Seg value={range} onChange={setRange} options={RANGES} />
      </Rise>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Equity */}
        <Rise i={1} className="ink-card lg:col-span-2 overflow-hidden">
          <div className="p-6 pb-2">
            <div className="flex items-baseline gap-2"><h3 className="text-[15px]">Equity</h3><span className="text-[12px] ink-t3">after fees · {intel.totalTrades} trades</span></div>
            <div className={`text-[36px] ink-num leading-none mt-3 ${tone(intel.netPnl)}`}><CountUp value={intel.netPnl} format={v => money(v)} /></div>
            <div className="flex flex-wrap gap-2 mt-4">
              <Stat label="Win rate" value={`${intel.winRate}%`} />
              <Stat label="Profit factor" value={intel.profitFactorFormatted} />
              <Stat label="Avg R" value={signed(intel.avgR, 'R')} cls={tone(intel.avgR)} />
              <Stat label="Max drawdown" value={`-$${intel.maxDrawdown.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
              <Stat label="Best day" value={money(bestDay, 0)} />
              <Stat label="Per trade" value={money(intel.expectancy, 0)} cls={tone(intel.expectancy)} />
              <Stat label="Streak" value={intel.streaks.currentStreak === 0 ? '—' : `${Math.abs(intel.streaks.currentStreak)} ${intel.streaks.currentStreak > 0 ? 'win' : 'loss'}${Math.abs(intel.streaks.currentStreak) === 1 ? '' : (intel.streaks.currentStreak > 0 ? 's' : 'es')}`} cls={tone(intel.streaks.currentStreak)} />
            </div>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equity} margin={{ top: 18, right: 0, bottom: 0, left: 0 }}>
                <defs><linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: 'var(--i-tx)', stopOpacity: 0.14 }} /><stop offset="100%" style={{ stopColor: 'var(--i-tx)', stopOpacity: 0 }} /></linearGradient></defs>
                <XAxis dataKey="label" hide /><YAxis hide domain={['dataMin', 'dataMax']} />
                <ReferenceLine y={0} stroke="var(--i-line-2)" strokeDasharray="3 4" />
                <Tooltip cursor={{ stroke: 'var(--i-line-2)' }} content={<ChartTip />} />
                <Area type="monotone" dataKey="eq" stroke="var(--i-tx)" strokeWidth={1.75} fill="url(#eqFill)" animationDuration={900} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Rise>

        {/* Calendar */}
        <Rise i={2} className="ink-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-[15px] flex items-center gap-2"><CalendarDays className="w-3.5 h-3.5 ink-t3" /> {format(month, 'MMMM yyyy')}</h3>
            <div className="flex">
              <button className="ink-icon-btn" onClick={() => setMonth(subMonths(month, 1))} aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
              <button className="ink-icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="ink-label text-center pb-1">{d}</span>)}
            {monthDays.map(d => {
              const v = days.get(dayKey(d)); const inMonth = d.getMonth() === month.getMonth();
              const pct = v ? Math.round(14 + (Math.abs(v.pnl) / maxAbs) * 46) : 0;
              return (
                <button key={dayKey(d)} onClick={() => onDay(d)} title={v ? `${money(v.pnl)} · ${v.n} trades` : format(d, 'MMM d')}
                  className="aspect-square rounded-lg text-[11px] ink-tnum cursor-pointer transition-transform hover:scale-[1.06]"
                  style={{ opacity: inMonth ? 1 : 0.25, color: v ? 'var(--i-tx)' : 'var(--i-tx-3)', background: v ? `color-mix(in srgb, var(${v.pnl >= 0 ? '--i-up' : '--i-down'}) ${pct}%, transparent)` : 'var(--i-raised)', border: `1px solid ${isSameDay(d, new Date()) ? 'var(--i-line-2)' : 'transparent'}` }}>
                  {format(d, 'd')}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] ink-t4 mt-4">Tap a day to open its journal.</p>
        </Rise>
      </div>

      {/* Score + habits */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Rise i={3} className="ink-card ink-hero p-6">
          <div className="flex items-center justify-between"><h3 className="text-[15px]">Trader score</h3><span className="ink-chip">{beh.scoreLabel}</span></div>
          <div className="flex items-center gap-5 mt-5">
            <ScoreRing value={beh.score} />
            <p className="text-[13px] ink-t3 leading-snug">One number for how you're trading, built from four things you control.</p>
          </div>
          <div className="space-y-3.5 mt-6">
            {beh.scoreParts.map((p, i) => (
              <div key={p.label}>
                <div className="flex items-baseline justify-between text-[12px]"><span style={{ fontWeight: 500 }}>{p.label}</span><span className="ink-t3 ink-tnum">{p.note}</span></div>
                <div className="ink-track mt-1.5"><motion.div className="h-full rounded-full" style={{ background: p.score >= 60 ? 'var(--i-up)' : p.score >= 40 ? 'var(--i-warn)' : 'var(--i-down)' }} initial={{ width: 0 }} animate={{ width: `${Math.max(3, p.score)}%` }} transition={{ duration: 0.7, delay: 0.2 + i * 0.06, ease: EASE }} /></div>
              </div>
            ))}
          </div>
        </Rise>

        <Rise i={4} className="ink-card p-6 lg:col-span-2">
          <div className="flex items-baseline gap-2 mb-1"><h3 className="text-[15px]">Your habits</h3><span className="text-[12px] ink-t3">how you behave, not what you trade</span></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
            <Versus title="After a loss, do you trade worse?" a={beh.afterLoss} b={beh.afterWin} verdict={beh.afterLoss.trades && beh.afterWin.trades ? (beh.afterLoss.avg < beh.afterWin.avg ? 'Yes. Slow down after a losing trade.' : 'No. You stay level after losses.') : null} />
            <Versus title="Does following your plan pay?" a={beh.onPlan} b={beh.offPlan} unit="day" verdict={beh.onPlan && beh.offPlan ? (beh.onPlan.avg > beh.offPlan.avg ? 'Yes. Planned days earn more.' : 'Not yet. Off-plan days are doing better, so check the plan.') : null} empty="Mark days as on or off plan in the Journal to see this." />
            <Versus title="Do you trade better with size on?" a={beh.bigSize} b={beh.smallSize} verdict={beh.bigSize && beh.smallSize ? (beh.bigSize.avg < beh.smallSize.avg ? 'No. Bigger size is losing more per trade.' : 'Yes. Bigger size is paying.') : null} empty="Needs trades at different sizes." />
            <Versus title="Do you trade with your morning bias?" a={beh.withBias} b={beh.againstBias} verdict={beh.withBias && beh.againstBias ? (beh.withBias.avg >= beh.againstBias.avg ? 'Trades with your bias do better.' : 'Trades against your bias do better. Your read may be off.') : null} empty="Set a bias in the Journal plan to see this." />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-5 mt-1 border-t" style={{ borderColor: 'var(--i-line)' }}>
            <div>
              <div className="text-[13px]" style={{ fontWeight: 500 }}>Which trade of the day makes money?</div>
              <div className="flex items-end gap-2 h-[74px] mt-3">
                {(() => { const mx = Math.max(1, ...beh.byTradeNumber.map(x => Math.abs(x.avg))); return beh.byTradeNumber.map((x, i) => (
                  <div key={x.label} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${x.trades} trades · ${x.winRate}% win`}>
                    <span className={`text-[10px] ink-tnum ${tone(x.avg)}`}>{money(x.avg, 0)}</span>
                    <motion.span className="w-full rounded-[5px]" style={{ background: x.avg >= 0 ? 'var(--i-up)' : 'var(--i-down)', opacity: 0.85 }} initial={{ height: 0 }} animate={{ height: Math.max(3, (Math.abs(x.avg) / mx) * 40) }} transition={{ duration: 0.6, delay: 0.25 + i * 0.05, ease: EASE }} />
                    <span className="ink-label">{x.label}</span>
                  </div>
                )); })()}
              </div>
              <p className="text-[12px] ink-t3 mt-2.5">{beh.bestStopAfter ? `Average per trade. You'd keep more by stopping after ${beh.bestStopAfter}.` : 'Average per trade, by order in the day.'}</p>
            </div>
            <div>
              <div className="text-[13px]" style={{ fontWeight: 500 }}>How long do you hold?</div>
              {beh.holdWinMin != null && beh.holdLossMin != null ? (() => { const mx = Math.max(beh.holdWinMin!, beh.holdLossMin!, 1); return (
                <>
                  <div className="space-y-2.5 mt-4">
                    {([['Winners', beh.holdWinMin!, 'var(--i-up)'], ['Losers', beh.holdLossMin!, 'var(--i-down)']] as const).map(([l, v, c]) => (
                      <div key={l} className="grid grid-cols-[58px_1fr_52px] items-center gap-2.5 text-[12px]">
                        <span className="ink-t2">{l}</span>
                        <div className="ink-track"><motion.div className="h-full rounded-full" style={{ background: c }} initial={{ width: 0 }} animate={{ width: `${(v / mx) * 100}%` }} transition={{ duration: 0.6, delay: 0.3, ease: EASE }} /></div>
                        <span className="text-right ink-tnum">{fmtDuration(v)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[12px] ink-t3 mt-3">{beh.holdLossMin! > beh.holdWinMin! * 1.2 ? 'You sit in losers longer than winners. Cut sooner.' : beh.holdWinMin! > beh.holdLossMin! * 1.2 ? 'You cut losers fast and let winners run. Keep it.' : 'Winners and losers are held about the same.'}</p>
                </>
              ); })() : <p className="text-[12px] ink-t3 mt-3">Add exit times to see this.</p>}
            </div>
          </div>
        </Rise>
      </div>

      {/* Findings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <FindingCard i={5} label="What's working" icon={<ArrowUpRight className="w-3.5 h-3.5 ink-up" />} items={working} empty="Log a few more trades with a session and setup, and your strengths will show up here." />
        <FindingCard i={6} label="What's costing you" icon={<ArrowDownRight className="w-3.5 h-3.5 ink-down" />} items={costing} empty="Nothing is standing out as a leak yet. Tag mistakes on losing trades to see what they cost." />
      </div>

      {/* What-if · R spread · Mistakes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Rise i={7} className="ink-card p-6">
          <h3 className="text-[15px]">What if</h3>
          <p className="text-[12px] ink-t3 mt-1">Your result of {money(intel.netPnl, 0)} with one habit removed.</p>
          {beh.whatIfs.length === 0 ? <p className="text-[13px] ink-t3 mt-5">No single habit would have changed your result much. Tag mistakes and stops to sharpen this.</p> : (
            <div className="mt-2">
              {beh.whatIfs.map((w, i) => (
                <div key={w.label} className="py-3.5 border-b last:border-b-0" style={{ borderColor: 'var(--i-line)' }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[13px]" style={{ fontWeight: 500 }}>{w.label}</span>
                    <span className="text-[15px] ink-num ink-up shrink-0"><CountUp value={w.delta} format={v => `+$${Math.round(v).toLocaleString()}`} /></span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 mt-0.5 text-[12px] ink-t3"><span>{w.detail}</span><span className="ink-tnum">would be {money(w.result, 0)}</span></div>
                </div>
              ))}
            </div>
          )}
        </Rise>

        <Rise i={8} className="ink-card p-6">
          <h3 className="text-[15px]">Spread of results</h3>
          <p className="text-[12px] ink-t3 mt-1">How many trades ended at each multiple of risk.</p>
          {beh.rDist.every(x => x.count === 0) ? <p className="text-[13px] ink-t3 mt-5">Add a stop to your trades to see results in R.</p> : (() => { const mx = Math.max(1, ...beh.rDist.map(x => x.count)); return (
            <div className="flex items-end gap-1.5 h-[150px] mt-5">
              {beh.rDist.map((x, i) => (
                <div key={x.label} className="flex-1 h-full flex flex-col items-center justify-end gap-1.5">
                  <span className="text-[10px] ink-tnum ink-t3">{x.count || ''}</span>
                  <motion.span className="w-full rounded-[5px]" style={{ background: x.positive ? 'var(--i-up)' : 'var(--i-down)', opacity: x.count ? 0.85 : 0.2 }} initial={{ height: 0 }} animate={{ height: Math.max(3, (x.count / mx) * 100) }} transition={{ duration: 0.6, delay: 0.2 + i * 0.04, ease: EASE }} />
                  <span className="ink-label text-center leading-tight" style={{ fontSize: 8.5, letterSpacing: '.02em' }}>{x.label.replace(' to ', '…')}</span>
                </div>
              ))}
            </div>
          ); })()}
        </Rise>

        <Rise i={9} className="ink-card p-6">
          <div className="flex items-center justify-between"><h3 className="text-[15px]">Mistakes</h3>{trades.length > 0 && <span className="ink-chip">{beh.mistakeRate}% of trades</span>}</div>
          <p className="text-[12px] ink-t3 mt-1">What each one has cost you.</p>
          {beh.mistakes.length === 0 ? <p className="text-[13px] ink-t3 mt-5">None tagged. Open a losing trade and tag what went wrong to price your mistakes.</p> : (() => { const mx = Math.max(1, ...beh.mistakes.map(m => Math.abs(m.net))); return (
            <div className="space-y-3.5 mt-5">
              {beh.mistakes.slice(0, 5).map((m, i) => (
                <div key={m.key}>
                  <div className="flex items-baseline justify-between text-[13px]"><span className="truncate" style={{ fontWeight: 500 }}>{m.key} <span className="ink-t3" style={{ fontWeight: 400 }}>×{m.count}</span></span><span className={`ink-num ${tone(m.net)}`}>{money(m.net, 0)}</span></div>
                  <div className="ink-track mt-1.5"><motion.div className="h-full rounded-full" style={{ background: m.net < 0 ? 'var(--i-down)' : 'var(--i-up)' }} initial={{ width: 0 }} animate={{ width: `${Math.max(3, (Math.abs(m.net) / mx) * 100)}%` }} transition={{ duration: 0.6, delay: 0.2 + i * 0.05, ease: EASE }} /></div>
                </div>
              ))}
            </div>
          ); })()}
        </Rise>
      </div>

      {/* Breakdown */}
      <Rise i={10} className="ink-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div><h3 className="text-[15px]">Break it down</h3><p className="text-[12px] ink-t3 mt-1">Net P&L by one thing at a time.</p></div>
          <div className="overflow-x-auto no-scrollbar -mx-1 px-1"><Seg value={dim} onChange={v => setDim(v)} options={DIMS} /></div>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={dim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            {rowsSorted.length === 0 ? (
              <p className="text-[13px] ink-t3 py-6 text-center">No trades have a {DIMS.find(d => d[0] === dim)![1].toLowerCase()} yet. Add it when you log or open a trade.</p>
            ) : (
              <div className="space-y-3.5">
                {rowsSorted.map((r, i) => (
                  <div key={r.key} className="grid grid-cols-[110px_1fr_96px] sm:grid-cols-[170px_1fr_170px_110px] items-center gap-3">
                    <span className="text-[13px] truncate" style={{ fontWeight: 500 }}>{r.key}</span>
                    <span className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--i-raised)' }}>
                      <motion.span className="block h-full rounded-full" style={{ background: r.netPnl >= 0 ? 'var(--i-up)' : 'var(--i-down)' }} initial={{ width: 0 }} animate={{ width: `${Math.max(2, (Math.abs(r.netPnl) / rowMax) * 100)}%` }} transition={{ duration: 0.6, delay: i * 0.04, ease: EASE }} />
                    </span>
                    <span className="hidden sm:block text-[12px] ink-t3 ink-tnum">{r.totalTrades} trades · {r.winRate}% win</span>
                    <span className={`text-right text-[13px] ink-num ${tone(r.netPnl)}`}>{money(r.netPnl)}</span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </Rise>
    </div>
  );
}

function ScoreRing({ value }: { value: number }) {
  const r = 34; const c = 2 * Math.PI * r;
  const color = value >= 65 ? 'var(--i-up)' : value >= 45 ? 'var(--i-warn)' : 'var(--i-down)';
  return (
    <div className="relative w-[92px] h-[92px] shrink-0">
      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--i-chip)" strokeWidth="6" />
        <motion.circle cx="40" cy="40" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value / 100) }} transition={{ duration: 1, delay: 0.2, ease: EASE }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-[26px] ink-num leading-none"><CountUp value={value} format={v => String(Math.round(v))} /></span><span className="ink-label mt-0.5" style={{ fontSize: 8 }}>of 100</span></div>
    </div>
  );
}

/** A yes/no habit question answered by comparing two groups of trades (or days). */
function Versus({ title, a, b, verdict, unit = 'trade', empty }: { title: string; a: Bucket | null; b: Bucket | null; verdict: string | null; unit?: string; empty?: string }) {
  const ok = a && b && a.trades > 0 && b.trades > 0;
  const mx = ok ? Math.max(1, Math.abs(a!.avg), Math.abs(b!.avg)) : 1;
  return (
    <div className="py-4">
      <div className="text-[13px]" style={{ fontWeight: 500 }}>{title}</div>
      {!ok ? <p className="text-[12px] ink-t3 mt-2">{empty || 'Not enough trades yet.'}</p> : (
        <>
          <div className="space-y-2 mt-3">
            {[a!, b!].map(x => (
              <div key={x.label} className="grid grid-cols-[104px_1fr_64px] items-center gap-2.5 text-[12px]" title={`${x.trades} ${unit}s · ${x.winRate}% positive`}>
                <span className="ink-t2 truncate">{x.label}</span>
                <div className="ink-track"><motion.div className="h-full rounded-full" style={{ background: x.avg >= 0 ? 'var(--i-up)' : 'var(--i-down)' }} initial={{ width: 0 }} animate={{ width: `${Math.max(3, (Math.abs(x.avg) / mx) * 100)}%` }} transition={{ duration: 0.6, delay: 0.25, ease: EASE }} /></div>
                <span className={`text-right ink-num ${tone(x.avg)}`}>{money(x.avg, 0)}</span>
              </div>
            ))}
          </div>
          <p className="text-[12px] ink-t3 mt-2.5">{verdict} <span className="ink-t4">Avg per {unit}.</span></p>
        </>
      )}
    </div>
  );
}

function FindingCard({ i, label, icon, items, empty }: { i: number; label: string; icon: React.ReactNode; items: Finding[]; empty: string }) {
  return (
    <Rise i={i} className="ink-card p-6">
      <div className="flex items-center gap-2 mb-1">{icon}<span className="ink-label">{label}</span></div>
      {items.length === 0 ? <p className="text-[13px] ink-t3 mt-4">{empty}</p> : items.map((f, idx) => (
        <div key={idx} className={idx > 0 ? 'pt-4 mt-4 border-t' : 'mt-4'} style={{ borderColor: 'var(--i-line)' }}>
          <p className={`${idx === 0 ? 'text-[17px]' : 'text-[14px]'} ink-t2`} style={{ letterSpacing: '-0.02em' }}>{f.title}</p>
          <div className="flex items-baseline justify-between gap-3 mt-1.5">
            <span className={`${idx === 0 ? 'text-[26px]' : 'text-[17px]'} ink-num ${f.cls}`}>{f.value}</span>
            <span className="text-[12px] ink-t3 ink-tnum text-right">{f.detail}</span>
          </div>
        </div>
      ))}
    </Rise>
  );
}
