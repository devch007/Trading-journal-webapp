import React, { useState, useMemo, useEffect, useCallback } from "react";
import { TopBar } from "../lib/TopBar";
import { cn } from "../lib/utils";
import { motion, AnimatePresence } from "motion/react";
import {
  Plus, ChevronDown, Calendar, Trash2, X, CheckSquare, Square, Sparkles, Zap, LayoutGrid, List, BookOpen, BrainCircuit,
  TrendingUp, TrendingDown, Target, Activity, Flame, ChevronLeft, ChevronRight, Shield, Clock, Award, AlertTriangle,
  Gauge, Save, Loader2, CheckCircle2, Sun, Moon, Crosshair, BarChart3, Lightbulb, Layers, Hash, Percent, Timer, Database, UploadCloud,
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
} from "recharts";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addDays, subDays, addMonths, subMonths, getDay, startOfWeek, endOfWeek } from "date-fns";
import { useFuturesTrades } from "../hooks/useFuturesTrades";
import { useAccountContext } from "../contexts/AccountContext";
import { FuturesTradeModal, fmtDuration } from "../components/FuturesTradeModal";
import { FuturesTradeDrawer } from "../components/FuturesTradeDrawer";
import { FuturesImportModal } from "../components/FuturesImportModal";
import { calculateFuturesIntelligence, groupIntelligence, gradeTradingDay } from "../lib/futuresMath";
import { getContractSpec, FUTURES_SESSIONS, EMOTION_OPTIONS } from "../constants/futuresContracts";
import type { FuturesTrade, FuturesDailyJournal } from "../types/database";

type View = "overview" | "log" | "daily" | "intelligence";

const money = (v: number, digits = 2) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const moneyPlain = (v: number) => `$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const dayKey = (d: Date | string) => format(typeof d === 'string' ? new Date(d) : d, 'yyyy-MM-dd');
const CARD = "bg-white dark:bg-[#16181f] rounded-3xl border border-gray-200/80 dark:border-neutral-800/80 shadow-2xs";
const TOOLTIP_STYLE = { backgroundColor: '#1f222e', borderRadius: '12px', border: 'none', color: '#fff', fontSize: 12 };

export function Futures() {
  const { trades: allTrades, dailyJournals, loading, error, addTrade, addTrades, updateTrades, deleteTrades, fetchTradeProof, saveDailyJournal } = useFuturesTrades();
  const { selectedAccountId } = useAccountContext();

  const [view, setView] = useState<View>("overview");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<FuturesTrade | null>(null);
  const [drawerTrade, setDrawerTrade] = useState<FuturesTrade | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filterSymbol, setFilterSymbol] = useState("ALL");
  const [filterDirection, setFilterDirection] = useState("ALL");
  const [filterSession, setFilterSession] = useState("ALL");
  const [filterSetup, setFilterSetup] = useState("ALL");
  const [filterRange, setFilterRange] = useState("ALL");
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());

  // N key opens new trade when on this page
  useEffect(() => {
    const open = () => { setEditingTrade(null); setIsModalOpen(true); };
    window.addEventListener('openNewTradeModal', open);
    return () => window.removeEventListener('openNewTradeModal', open);
  }, []);

  // Keep drawer trade fresh after updates
  useEffect(() => {
    if (drawerTrade) {
      const fresh = allTrades.find(t => t.id === drawerTrade.id);
      if (fresh && fresh !== drawerTrade) setDrawerTrade({ ...fresh, proof: drawerTrade.proof ?? fresh.proof });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allTrades]);

  const accountTrades = useMemo(() => {
    // Futures trades may or may not be tied to an account; show account-less trades for every account
    const list = selectedAccountId ? allTrades.filter(t => !t.accountId || t.accountId === selectedAccountId) : allTrades;
    return [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [allTrades, selectedAccountId]);

  const uniq = (fn: (t: FuturesTrade) => string | null | undefined) => Array.from(new Set(accountTrades.map(fn).filter(Boolean) as string[])).sort();
  const symbols = useMemo(() => uniq(t => t.symbol), [accountTrades]);
  const setups = useMemo(() => uniq(t => t.setup), [accountTrades]);

  const filtered = useMemo(() => {
    let list = accountTrades;
    if (filterSymbol !== "ALL") list = list.filter(t => t.symbol === filterSymbol);
    if (filterDirection !== "ALL") list = list.filter(t => t.direction === filterDirection);
    if (filterSession !== "ALL") list = list.filter(t => t.session === filterSession);
    if (filterSetup !== "ALL") list = list.filter(t => t.setup === filterSetup);
    if (filterRange !== "ALL") {
      const days = filterRange === "7D" ? 7 : filterRange === "30D" ? 30 : 90;
      const cutoff = Date.now() - days * 86400000;
      list = list.filter(t => new Date(t.date).getTime() >= cutoff);
    }
    return list;
  }, [accountTrades, filterSymbol, filterDirection, filterSession, filterSetup, filterRange]);

  const intel = useMemo(() => calculateFuturesIntelligence(filtered), [filtered]);

  const handleSubmit = async (data: any) => {
    if (data.id) {
      const { id, ...rest } = data;
      await updateTrades([id], rest);
    } else {
      await addTrade(data);
    }
    setEditingTrade(null);
  };

  const openEdit = (t: FuturesTrade) => { setEditingTrade(t); setIsModalOpen(true); setDrawerTrade(null); };
  const toggleSelect = (id: string, e?: React.MouseEvent) => { e?.stopPropagation(); setSelectedIds(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]); };

  const views: { id: View; label: string; icon: any }[] = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "log", label: "Trades Log", icon: List },
    { id: "daily", label: "Daily Journal", icon: BookOpen },
    { id: "intelligence", label: "Intelligence", icon: BrainCircuit },
  ];

  return (
    <div className="flex flex-col min-h-full pb-10">
      <TopBar
        title="Futures"
        subtitle="Futures Trading Journal"
        actionButton={
          <div className="flex items-center gap-2">
            <button onClick={() => setIsImportOpen(true)} className="btn-secondary text-xs" title="Import CSV or screenshot">
              <UploadCloud className="w-4 h-4" />
              <span className="hidden sm:inline">Import</span>
            </button>
            <button onClick={() => { setEditingTrade(null); setIsModalOpen(true); }} className="flex items-center gap-1.5 sm:gap-2 bg-[#111827] dark:bg-white text-white dark:text-gray-900 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-2xl font-semibold text-xs transition-all shadow-xs hover:bg-black dark:hover:bg-gray-100 group">
              <Plus className="w-4 h-4 group-hover:scale-110 transition-transform" />
              <span className="hidden sm:inline">Log Futures Trade</span>
            </button>
          </div>
        }
      />

      <FuturesImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} existing={allTrades} onImport={addTrades} />
      <FuturesTradeModal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setEditingTrade(null); }} onSubmit={handleSubmit} trade={editingTrade} />
      {drawerTrade && (
        <FuturesTradeDrawer
          trade={drawerTrade}
          onClose={() => setDrawerTrade(null)}
          onEdit={openEdit}
          onDelete={async id => { await deleteTrades([id]); }}
          onSave={async (id, data) => { await updateTrades([id], data); }}
          fetchProof={fetchTradeProof}
        />
      )}

      {/* Bulk bar */}
      <AnimatePresence>
        {selectedIds.length > 0 && (
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 100, opacity: 0 }}
            className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-4 bg-white/95 dark:bg-[#16181f]/95 border border-gray-200/90 dark:border-neutral-700 px-6 py-3.5 rounded-2xl shadow-xl backdrop-blur-xl">
            <div className="flex items-center gap-3 pr-4 border-r border-gray-200 dark:border-neutral-700">
              <span className="text-amber-600 font-bold text-sm tabular-nums">{selectedIds.length}</span>
              <span className="text-gray-500 text-xs font-semibold uppercase tracking-wider">Selected</span>
            </div>
            <button onClick={async () => { await deleteTrades(selectedIds); setSelectedIds([]); }} className="flex items-center gap-2 px-3.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-rose-600 dark:text-rose-400 transition-colors text-xs font-semibold cursor-pointer">
              <Trash2 className="w-4 h-4" /> Delete
            </button>
            <button onClick={() => setSelectedIds([])} className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl text-gray-400 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="p-3.5 sm:p-6 md:p-8 space-y-5 sm:space-y-6 max-w-[1600px] w-full mx-auto">
        {/* View switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/70 dark:bg-[#13141b]/70 backdrop-blur-xl border border-gray-200/80 dark:border-neutral-800/80 p-2.5 sm:p-3 rounded-3xl shadow-xs">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {views.map(v => {
              const Icon = v.icon; const active = view === v.id;
              return (
                <button key={v.id} onClick={() => setView(v.id)} className={cn("relative flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer", active ? "text-gray-900 dark:text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white")}>
                  {active && <motion.span layoutId="futuresViewPill" className="absolute inset-0 rounded-2xl bg-amber-500/10 border border-amber-500/20" transition={{ type: 'spring', stiffness: 350, damping: 30 }} />}
                  <Icon className={cn("w-4 h-4 relative z-10", active ? "text-amber-500" : "text-gray-400")} />
                  <span className="relative z-10">{v.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 px-2 overflow-x-auto no-scrollbar">
            <FilterSelect value={filterSymbol} onChange={setFilterSymbol} options={[["ALL", "All Contracts"], ...symbols.map(s => [s, s] as [string, string])]} />
            <FilterSelect value={filterDirection} onChange={setFilterDirection} options={[["ALL", "Long & Short"], ["LONG", "Long"], ["SHORT", "Short"]]} />
            <FilterSelect value={filterSession} onChange={setFilterSession} options={[["ALL", "All Sessions"], ...FUTURES_SESSIONS.map(s => [s, s] as [string, string])]} />
            {setups.length > 0 && <FilterSelect value={filterSetup} onChange={setFilterSetup} options={[["ALL", "All Setups"], ...setups.map(s => [s, s] as [string, string])]} />}
            <FilterSelect value={filterRange} onChange={setFilterRange} options={[["7D", "Last 7 Days"], ["30D", "Last 30 Days"], ["90D", "Last 90 Days"], ["ALL", "All Time"]]} icon={<Calendar className="w-3.5 h-3.5" />} />
          </div>
        </div>

        {error && error.toLowerCase().includes('futures_trades') && (
          <div className="flex items-start gap-3 p-4 rounded-3xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/40 text-xs text-amber-800 dark:text-amber-300">
            <Database className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Futures tables not found in Supabase</p>
              <p className="mt-0.5 font-medium">Run <code className="font-mono">supabase/migrations/20261205_futures_journal.sql</code> in the Supabase SQL editor once, then reload.</p>
            </div>
          </div>
        )}

        {view === "overview" && <OverviewView trades={filtered} intel={intel} loading={loading} onOpen={setDrawerTrade} onNew={() => { setEditingTrade(null); setIsModalOpen(true); }} onImport={() => setIsImportOpen(true)} />}
        {view === "log" && <LogView trades={filtered} loading={loading} selectedIds={selectedIds} setSelectedIds={setSelectedIds} toggleSelect={toggleSelect} onOpen={setDrawerTrade} onNew={() => { setEditingTrade(null); setIsModalOpen(true); }} />}
        {view === "daily" && <DailyView trades={accountTrades} journals={dailyJournals} selectedDay={selectedDay} setSelectedDay={setSelectedDay} onOpen={setDrawerTrade} onSave={saveDailyJournal} onNew={() => { setEditingTrade(null); setIsModalOpen(true); }} />}
        {view === "intelligence" && <IntelligenceView trades={filtered} intel={intel} />}
      </div>
    </div>
  );
}

/* ─────────────────────────── Shared bits ─────────────────────────── */

function FilterSelect({ value, onChange, options, icon }: { value: string; onChange: (v: string) => void; options: [string, string][]; icon?: React.ReactNode }) {
  return (
    <div className="relative shrink-0">
      <select value={value} onChange={e => onChange(e.target.value)} className="appearance-none btn-secondary pl-3 pr-8 py-2 text-xs cursor-pointer focus:outline-none">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">{icon || <ChevronDown className="w-3.5 h-3.5" />}</span>
    </div>
  );
}

function KpiCard({ label, value, sub, icon: Icon, tone = 'default', accent = 'amber' }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: any; tone?: 'pos' | 'neg' | 'default'; accent?: string }) {
  const accentMap: Record<string, string> = {
    amber: 'bg-amber-500/10 text-amber-500', emerald: 'bg-emerald-500/10 text-emerald-500', rose: 'bg-rose-500/10 text-rose-500',
    blue: 'bg-blue-500/10 text-blue-500', violet: 'bg-violet-500/10 text-violet-500', cyan: 'bg-cyan-500/10 text-cyan-500', gray: 'bg-gray-500/10 text-gray-500',
  };
  return (
    <div className={cn(CARD, "p-5 flex flex-col gap-3 hover-lift")}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">{label}</span>
        <span className={cn("w-8 h-8 rounded-xl flex items-center justify-center", accentMap[accent])}><Icon className="w-4 h-4" /></span>
      </div>
      <h3 className={cn("text-2xl font-black tabular-nums tracking-tight font-headline leading-none", tone === 'pos' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'neg' ? 'text-rose-500' : 'text-gray-900 dark:text-white')}>{value}</h3>
      {sub && <p className="text-[10px] text-gray-400 font-medium">{sub}</p>}
    </div>
  );
}

function EmptyState({ onNew, onImport, title = "No futures trades yet", desc = "Log your first ES, NQ, CL or GC execution, or import a Tradovate CSV, to unlock daily and technical intelligence." }: { onNew: () => void; onImport?: () => void; title?: string; desc?: string }) {
  return (
    <div className="py-14 text-center flex flex-col items-center justify-center p-6 bg-gray-50/50 dark:bg-neutral-900/30 rounded-3xl border border-dashed border-gray-200 dark:border-neutral-800">
      <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-3"><Zap className="w-6 h-6" /></div>
      <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-1">{title}</h4>
      <p className="text-xs text-gray-400 mb-4 max-w-sm">{desc}</p>
      <div className="flex items-center gap-2">
        <button onClick={onNew} className="btn-primary px-4 py-2 text-xs font-semibold rounded-2xl shadow-xs"><Plus className="w-3.5 h-3.5" /> Log Futures Trade (N)</button>
        {onImport && <button onClick={onImport} className="btn-secondary px-4 py-2 text-xs font-semibold rounded-2xl shadow-xs"><UploadCloud className="w-3.5 h-3.5" /> Import CSV</button>}
      </div>
    </div>
  );
}

function TradeRowCard({ t, onOpen, compact = false }: { t: FuturesTrade; onOpen: (t: FuturesTrade) => void; compact?: boolean }) {
  const isLong = t.direction === 'LONG'; const isPos = t.pnl >= 0; const d = new Date(t.date);
  return (
    <div onClick={() => onOpen(t)} className="p-4 rounded-3xl border transition-all duration-200 flex flex-col gap-3 cursor-pointer shadow-2xs hover:shadow-xs bg-white dark:bg-[#16181f] border-gray-200/70 dark:border-neutral-800 hover:border-gray-300 dark:hover:border-neutral-700 group">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={cn("w-8 h-8 rounded-xl flex items-center justify-center text-[10px] font-black border", isLong ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' : 'bg-rose-500/10 text-rose-500 border-rose-500/20')}>{isLong ? 'L' : 'S'}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-gray-900 dark:text-white group-hover:text-amber-500 transition-colors">{t.symbol}</span>
              <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-gray-100 dark:bg-neutral-800 text-gray-500">×{t.contracts}</span>
              {t.setup && !compact && <span className="hidden sm:inline px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 truncate max-w-[140px]">{t.setup}</span>}
            </div>
            <span className="text-[10px] text-gray-400 font-medium tabular-nums">{format(d, 'MMM d')} · {format(d, 'HH:mm')} · {t.session || '—'}{t.durationMinutes ? ` · ${fmtDuration(t.durationMinutes)}` : ''}</span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className={cn("text-sm font-black tabular-nums tracking-tight", isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{money(t.pnl)}</div>
          <div className="text-[10px] text-gray-400 font-semibold tabular-nums">{t.ticks > 0 ? '+' : ''}{t.ticks}t{t.rMultiple != null ? ` · ${t.rMultiple > 0 ? '+' : ''}${t.rMultiple}R` : ''}</div>
        </div>
      </div>
      {!compact && (
        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800/50">
          <Mini label="Entry → Exit" value={`${t.entry} → ${t.exit}`} />
          <Mini label="Stop / Target" value={`${t.stopLoss ?? '—'} / ${t.takeProfit ?? '—'}`} />
          <Mini label="Rating" value={t.rating ? `${t.rating}/10` : '—'} />
        </div>
      )}
    </div>
  );
}
function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <span className="text-[10px] text-gray-400 font-medium block uppercase tracking-wider">{label}</span>
      <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 tabular-nums truncate block mt-0.5">{value}</span>
    </div>
  );
}

/* ─────────────────────────── Overview ─────────────────────────── */

function OverviewView({ trades, intel, loading, onOpen, onNew, onImport }: { trades: FuturesTrade[]; intel: ReturnType<typeof calculateFuturesIntelligence>; loading: boolean; onOpen: (t: FuturesTrade) => void; onNew: () => void; onImport: () => void }) {
  const chrono = useMemo(() => [...trades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [trades]);

  const equity = useMemo(() => {
    let eq = 0;
    return chrono.map((t, i) => { eq += t.pnl; return { i: i + 1, equity: Number(eq.toFixed(2)), date: format(new Date(t.date), 'MMM d'), symbol: t.symbol }; });
  }, [chrono]);

  const daily = useMemo(() => {
    const map = new Map<string, { pnl: number; trades: number }>();
    chrono.forEach(t => { const k = dayKey(t.date); const cur = map.get(k) || { pnl: 0, trades: 0 }; map.set(k, { pnl: cur.pnl + t.pnl, trades: cur.trades + 1 }); });
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-30).map(([k, v]) => ({ day: format(new Date(k + 'T12:00:00'), 'MMM d'), pnl: Number(v.pnl.toFixed(2)), trades: v.trades }));
  }, [chrono]);

  const bySymbol = useMemo(() => groupIntelligence(trades, t => t.symbol).slice(0, 6), [trades]);
  const today = useMemo(() => trades.filter(t => isSameDay(new Date(t.date), new Date())), [trades]);
  const todayIntel = useMemo(() => calculateFuturesIntelligence(today), [today]);

  if (!loading && trades.length === 0) return <EmptyState onNew={onNew} onImport={onImport} />;

  const s = intel.streaks;
  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Today strip */}
      <div className={cn(CARD, "p-5 sm:p-6 relative overflow-hidden")}>
        <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 flex items-center justify-center text-white shadow-lg shadow-amber-500/20"><Zap className="w-5 h-5" /></div>
            <div>
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Today · {format(new Date(), 'EEEE, MMM d')}</p>
              <h2 className={cn("text-2xl sm:text-3xl font-black tabular-nums tracking-tight font-headline", todayIntel.netPnl > 0 ? 'text-emerald-600 dark:text-emerald-400' : todayIntel.netPnl < 0 ? 'text-rose-500' : 'text-gray-900 dark:text-white')}>{today.length ? money(todayIntel.netPnl) : 'No trades yet'}</h2>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Pill icon={Hash} label={`${today.length} trades`} />
            <Pill icon={Percent} label={`${todayIntel.winRate}% win`} />
            <Pill icon={Activity} label={`${todayIntel.totalTicks > 0 ? '+' : ''}${todayIntel.totalTicks} ticks`} />
            <Pill icon={Flame} label={s.currentStreak > 0 ? `${s.currentStreak} win streak` : s.currentStreak < 0 ? `${Math.abs(s.currentStreak)} loss streak` : 'No streak'} tone={s.currentStreak > 0 ? 'pos' : s.currentStreak < 0 ? 'neg' : 'default'} />
          </div>
        </div>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Net P&L" value={money(intel.netPnl)} sub={`Gross +${moneyPlain(intel.grossProfit)} / -${moneyPlain(intel.grossLoss)}`} icon={TrendingUp} tone={intel.netPnl >= 0 ? 'pos' : 'neg'} accent={intel.netPnl >= 0 ? 'emerald' : 'rose'} />
        <KpiCard label="Win Rate" value={`${intel.winRate}%`} sub={`${intel.wins}W · ${intel.losses}L · ${intel.breakEven}BE`} icon={Target} accent="blue" />
        <KpiCard label="Profit Factor" value={intel.profitFactorFormatted} sub={`Expectancy ${money(intel.expectancy)} / trade`} icon={Gauge} accent="violet" />
        <KpiCard label="Avg R-Multiple" value={`${intel.avgR > 0 ? '+' : ''}${intel.avgR}R`} sub={`Avg win ${moneyPlain(intel.avgWin)} · Avg loss ${moneyPlain(intel.avgLoss)}`} icon={Crosshair} tone={intel.avgR > 0 ? 'pos' : intel.avgR < 0 ? 'neg' : 'default'} accent="amber" />
        <KpiCard label="Total Ticks" value={`${intel.totalTicks > 0 ? '+' : ''}${intel.totalTicks}`} sub={`Avg ${intel.avgTicks} ticks / trade · ${intel.totalContracts} contracts`} icon={Activity} accent="cyan" />
        <KpiCard label="Max Drawdown" value={`-${moneyPlain(intel.maxDrawdown)}`} sub={`Largest loss -${moneyPlain(intel.largestLoss)}`} icon={Shield} tone="neg" accent="rose" />
        <KpiCard label="Avg Hold Time" value={fmtDuration(intel.avgDurationMinutes)} sub={`Across ${intel.totalTrades} executions`} icon={Clock} accent="gray" />
        <KpiCard label="Green Days" value={`${intel.consistency}%`} sub={`Best streak ${s.longestWinStreak}W · worst ${s.longestLossStreak}L`} icon={Award} accent="emerald" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 sm:gap-5">
        <div className={cn(CARD, "p-5 sm:p-6 xl:col-span-3 space-y-4")}>
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Equity Curve</h3>
            <p className="text-xs text-gray-400">Cumulative net P&L per execution</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equity} margin={{ left: -10, right: 10 }}>
                <defs>
                  <linearGradient id="futEq" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={intel.netPnl >= 0 ? '#f59e0b' : '#f43f5e'} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={intel.netPnl >= 0 ? '#f59e0b' : '#f43f5e'} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />
                <XAxis dataKey="i" stroke="#888" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#888" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => `$${v}`} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`$${Number(v).toFixed(2)}`, 'Equity']} labelFormatter={(_, p: any) => p?.[0]?.payload ? `#${p[0].payload.i} · ${p[0].payload.symbol} · ${p[0].payload.date}` : ''} />
                <ReferenceLine y={0} stroke="#888" strokeDasharray="4 4" opacity={0.4} />
                <Area type="monotone" dataKey="equity" stroke={intel.netPnl >= 0 ? '#f59e0b' : '#f43f5e'} strokeWidth={2.5} fill="url(#futEq)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={cn(CARD, "p-5 sm:p-6 xl:col-span-2 space-y-4")}>
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Daily P&L</h3>
            <p className="text-xs text-gray-400">Last {daily.length} trading days</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ left: -10, right: 4 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />
                <XAxis dataKey="day" stroke="#888" fontSize={10} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis stroke="#888" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => `$${v}`} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any, _n: any, p: any) => [`$${Number(v).toFixed(2)} · ${p?.payload?.trades} trades`, 'Net P&L']} />
                <ReferenceLine y={0} stroke="#888" opacity={0.4} />
                <Bar dataKey="pnl" radius={[6, 6, 6, 6]}>{daily.map((d, i) => <Cell key={i} fill={d.pnl >= 0 ? '#10b981' : '#f43f5e'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent + symbols */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 sm:gap-5">
        <div className={cn(CARD, "p-5 sm:p-6 xl:col-span-3 space-y-4")}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Recent Executions</h3>
              <p className="text-xs text-gray-400">Tap a trade to journal it</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {trades.slice(0, 6).map(t => <TradeRowCard key={t.id} t={t} onOpen={onOpen} compact />)}
          </div>
        </div>
        <div className={cn(CARD, "p-5 sm:p-6 xl:col-span-2 space-y-4")}>
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Contract Performance</h3>
            <p className="text-xs text-gray-400">Net P&L and win rate by instrument</p>
          </div>
          <div className="space-y-2.5">
            {bySymbol.map(row => {
              const spec = getContractSpec(row.key);
              const maxAbs = Math.max(...bySymbol.map(r => Math.abs(r.netPnl)), 1);
              return (
                <div key={row.key} className="p-3 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-gray-900 dark:text-white">{row.key}</span>
                      <span className="text-[10px] text-gray-400 truncate">{spec?.name || 'Custom'}</span>
                    </div>
                    <span className={cn("text-sm font-black tabular-nums", row.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500')}>{money(row.netPnl)}</span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-gray-200/70 dark:bg-neutral-800 overflow-hidden">
                    <div className={cn("h-full rounded-full", row.netPnl >= 0 ? 'bg-emerald-500' : 'bg-rose-500')} style={{ width: `${Math.max(4, (Math.abs(row.netPnl) / maxAbs) * 100)}%` }} />
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[10px] text-gray-400 font-semibold tabular-nums">
                    <span>{row.totalTrades} trades</span><span>{row.winRate}% win</span><span>PF {row.profitFactorFormatted}</span><span>{row.totalTicks > 0 ? '+' : ''}{row.totalTicks} ticks</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function Pill({ icon: Icon, label, tone = 'default' }: { icon: any; label: string; tone?: 'pos' | 'neg' | 'default' }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border", tone === 'pos' ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200/50 dark:border-emerald-800/40' : tone === 'neg' ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200/50 dark:border-rose-800/40' : 'bg-gray-50 dark:bg-neutral-800/60 text-gray-600 dark:text-gray-300 border-gray-200/60 dark:border-neutral-700/60')}>
      <Icon className="w-3.5 h-3.5" /> {label}
    </span>
  );
}

/* ─────────────────────────── Trades Log ─────────────────────────── */

function LogView({ trades, loading, selectedIds, setSelectedIds, toggleSelect, onOpen, onNew }: { trades: FuturesTrade[]; loading: boolean; selectedIds: string[]; setSelectedIds: (v: string[]) => void; toggleSelect: (id: string, e?: React.MouseEvent) => void; onOpen: (t: FuturesTrade) => void; onNew: () => void }) {
  const allSelected = selectedIds.length === trades.length && trades.length > 0;
  return (
    <div className={cn(CARD, "p-4 sm:p-6 md:p-7 flex flex-col gap-5")}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Futures Executions</h2>
          <p className="text-xs font-normal text-gray-400 mt-0.5">{trades.length} trades · click any row to open its journal</p>
        </div>
        <button onClick={onNew} className="btn-primary shrink-0"><Plus className="w-4 h-4" /><span className="hidden sm:inline">Log Trade</span></button>
      </div>

      {/* Mobile */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 rounded-3xl bg-gray-100 dark:bg-neutral-800/60 animate-pulse" />)
          : trades.length === 0 ? <EmptyState onNew={onNew} title="No trades match" desc="Reset the filters above or log a new futures trade." />
          : trades.map(t => <TradeRowCard key={t.id} t={t} onOpen={onOpen} />)}
      </div>

      {/* Desktop */}
      <div className="hidden md:block overflow-x-auto -mx-2 px-2">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider border-b border-gray-100 dark:border-neutral-800">
              <th className="py-3 pl-3 w-10">
                <button onClick={() => setSelectedIds(allSelected ? [] : trades.map(t => t.id))} className="p-1 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer">
                  {allSelected ? <CheckSquare className="w-4 h-4 text-amber-500" /> : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}
                </button>
              </th>
              <th className="py-3 px-2 font-semibold">#</th>
              <th className="py-3 px-3 font-semibold">Date</th>
              <th className="py-3 px-3 font-semibold">Contract</th>
              <th className="py-3 px-2 font-semibold">Side</th>
              <th className="py-3 px-3 font-semibold text-right">Qty</th>
              <th className="py-3 px-3 font-semibold text-right">Entry</th>
              <th className="py-3 px-3 font-semibold text-right">Exit</th>
              <th className="py-3 px-3 font-semibold text-right">Ticks</th>
              <th className="py-3 px-3 font-semibold text-right">R</th>
              <th className="py-3 px-3 font-semibold">Session</th>
              <th className="py-3 px-3 font-semibold">Setup</th>
              <th className="py-3 px-3 font-semibold">Hold</th>
              <th className="py-3 pr-4 font-semibold text-right">Net P&L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100/80 dark:divide-neutral-800/50 text-xs">
            {loading ? Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="animate-pulse">{Array.from({ length: 14 }).map((_, j) => <td key={j} className="py-4 px-3"><div className="h-4 rounded bg-gray-200 dark:bg-neutral-800" /></td>)}</tr>
            )) : trades.length === 0 ? (
              <tr><td colSpan={14}><EmptyState onNew={onNew} title="No trades match this filter" desc="Reset the filters above or log a new futures trade." /></td></tr>
            ) : trades.map((t, i) => {
              const sel = selectedIds.includes(t.id); const isLong = t.direction === 'LONG'; const isPos = t.pnl >= 0; const d = new Date(t.date);
              return (
                <tr key={t.id} onClick={() => onOpen(t)} className={cn("transition-colors duration-150 group cursor-pointer", sel ? 'bg-amber-50/70 dark:bg-amber-950/20' : 'hover:bg-gray-50/80 dark:hover:bg-neutral-800/40')}>
                  <td className="py-3.5 pl-3" onClick={e => toggleSelect(t.id, e)}>
                    <button className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer">{sel ? <CheckSquare className="w-4 h-4 text-amber-500" /> : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}</button>
                  </td>
                  <td className="py-3.5 px-2 text-gray-400 font-semibold tabular-nums text-[11px]">{trades.length - i}</td>
                  <td className="py-3.5 px-3 text-gray-500 dark:text-gray-400 font-medium tabular-nums whitespace-nowrap">{format(d, 'MMM d, yyyy')} <span className="text-gray-400/70">{format(d, 'HH:mm')}</span></td>
                  <td className="py-3.5 px-3"><span className="font-bold text-gray-900 dark:text-white group-hover:text-amber-500 transition-colors">{t.symbol}</span>{t.contractMonth && <span className="text-gray-400 ml-1 text-[10px]">{t.contractMonth}</span>}</td>
                  <td className="py-3.5 px-2"><span className={cn("inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border", isLong ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20')}>{t.direction}</span></td>
                  <td className="py-3.5 px-3 text-right text-gray-600 dark:text-gray-300 font-mono text-[11px] tabular-nums">{t.contracts}</td>
                  <td className="py-3.5 px-3 text-right text-gray-600 dark:text-gray-300 tabular-nums font-medium">{t.entry}</td>
                  <td className="py-3.5 px-3 text-right text-gray-600 dark:text-gray-300 tabular-nums font-medium">{t.exit}</td>
                  <td className={cn("py-3.5 px-3 text-right tabular-nums font-bold", t.ticks >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500')}>{t.ticks > 0 ? '+' : ''}{t.ticks}</td>
                  <td className={cn("py-3.5 px-3 text-right tabular-nums font-bold", t.rMultiple == null ? 'text-gray-400' : t.rMultiple >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500')}>{t.rMultiple == null ? '—' : `${t.rMultiple > 0 ? '+' : ''}${t.rMultiple}R`}</td>
                  <td className="py-3.5 px-3 whitespace-nowrap"><span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-neutral-800 text-gray-500 dark:text-gray-400 font-medium text-[10px]">{t.session || '—'}</span></td>
                  <td className="py-3.5 px-3 max-w-[160px]"><span className="block truncate text-[11px] font-semibold text-gray-600 dark:text-gray-300">{t.setup || t.strategy || '—'}</span></td>
                  <td className="py-3.5 px-3 text-gray-500 tabular-nums text-[11px] whitespace-nowrap">{t.durationMinutes != null ? fmtDuration(t.durationMinutes) : '—'}</td>
                  <td className="py-3.5 pr-4 text-right"><span className={cn("text-xs sm:text-sm font-extrabold tabular-nums tracking-tight font-headline", isPos ? 'text-emerald-500' : 'text-rose-500')}>{money(t.pnl)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─────────────────────────── Daily Journal ─────────────────────────── */

function DailyView({ trades, journals, selectedDay, setSelectedDay, onOpen, onSave, onNew }: { trades: FuturesTrade[]; journals: FuturesDailyJournal[]; selectedDay: Date; setSelectedDay: (d: Date) => void; onOpen: (t: FuturesTrade) => void; onSave: (date: string, data: Partial<FuturesDailyJournal>) => Promise<void>; onNew: () => void }) {
  const key = dayKey(selectedDay);
  const dayTrades = useMemo(() => trades.filter(t => dayKey(t.date) === key).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [trades, key]);
  const dayIntel = useMemo(() => calculateFuturesIntelligence(dayTrades), [dayTrades]);
  const journal = useMemo(() => journals.find(j => j.date === key), [journals, key]);

  const [form, setForm] = useState<Partial<FuturesDailyJournal>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setForm({
      premarketBias: journal?.premarketBias || 'Neutral', keyLevels: journal?.keyLevels || '', plan: journal?.plan || '', newsEvents: journal?.newsEvents || '',
      review: journal?.review || '', lessons: journal?.lessons || '', mood: journal?.mood || '', energy: journal?.energy ?? 3, focus: journal?.focus ?? 3, planFollowed: journal?.planFollowed ?? null,
    });
    setSaved(false);
  }, [journal, key]);

  const mistakesCount = dayTrades.reduce((n, t) => n + (t.mistakes?.length || 0), 0);
  const grade = gradeTradingDay({ pnl: dayIntel.netPnl, trades: dayTrades.length, mistakes: mistakesCount, planFollowed: form.planFollowed ?? null });

  const handleSave = async () => {
    setSaving(true);
    try { await onSave(key, { ...form, grade }); setSaved(true); setTimeout(() => setSaved(false), 2000); }
    catch (e: any) { alert(`Could not save daily journal: ${e?.message || 'unknown error'}`); }
    finally { setSaving(false); }
  };

  // Month calendar data
  const monthStart = startOfMonth(selectedDay); const monthEnd = endOfMonth(selectedDay);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 }); const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const gridDays = eachDayOfInterval({ start: gridStart, end: gridEnd });
  const pnlByDay = useMemo(() => {
    const m = new Map<string, { pnl: number; n: number }>();
    trades.forEach(t => { const k = dayKey(t.date); const c = m.get(k) || { pnl: 0, n: 0 }; m.set(k, { pnl: c.pnl + t.pnl, n: c.n + 1 }); });
    return m;
  }, [trades]);
  const monthTrades = trades.filter(t => { const d = new Date(t.date); return d >= monthStart && d <= monthEnd; });
  const monthIntel = calculateFuturesIntelligence(monthTrades);
  const maxAbsDay = Math.max(1, ...Array.from(pnlByDay.values()).map(v => Math.abs(v.pnl)));

  // Hourly timeline for the day
  const timeline = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, h) => ({ h, label: `${String(h).padStart(2, '0')}:00`, pnl: 0, n: 0 }));
    dayTrades.forEach(t => { const h = new Date(t.date).getHours(); hours[h].pnl += t.pnl; hours[h].n++; });
    const active = hours.filter(x => x.n > 0);
    if (active.length === 0) return [];
    const min = Math.max(0, active[0].h - 1); const max = Math.min(23, active[active.length - 1].h + 1);
    return hours.slice(min, max + 1).map(x => ({ ...x, pnl: Number(x.pnl.toFixed(2)) }));
  }, [dayTrades]);

  const gradeTone = grade === 'A' ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20' : grade === 'B' ? 'text-blue-500 bg-blue-500/10 border-blue-500/20' : grade === 'C' ? 'text-amber-500 bg-amber-500/10 border-amber-500/20' : 'text-rose-500 bg-rose-500/10 border-rose-500/20';
  const inputClass = "w-full bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-2xl px-3.5 py-2.5 text-xs text-gray-900 dark:text-white placeholder:text-gray-400 font-medium focus:outline-none focus:ring-1 focus:ring-black/10 dark:focus:ring-white/20 transition-all resize-none";
  const labelClass = "text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5";

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-4 sm:gap-5">
      {/* Left: calendar */}
      <div className="space-y-4">
        <div className={cn(CARD, "p-5 space-y-4")}>
          <div className="flex items-center justify-between">
            <button onClick={() => setSelectedDay(subMonths(selectedDay, 1))} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-500 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
            <div className="text-center">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">{format(selectedDay, 'MMMM yyyy')}</h3>
              <p className={cn("text-[11px] font-bold tabular-nums", monthIntel.netPnl >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{monthTrades.length ? `${money(monthIntel.netPnl)} · ${monthTrades.length} trades` : 'No trades this month'}</p>
            </div>
            <button onClick={() => setSelectedDay(addMonths(selectedDay, 1))} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-500 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="text-[10px] font-bold text-gray-400 py-1">{d}</span>)}
            {gridDays.map(d => {
              const k = dayKey(d); const v = pnlByDay.get(k); const inMonth = d.getMonth() === selectedDay.getMonth(); const sel = isSameDay(d, selectedDay); const isToday = isSameDay(d, new Date());
              const intensity = v ? Math.min(1, 0.25 + (Math.abs(v.pnl) / maxAbsDay) * 0.75) : 0;
              const hasJournal = journals.some(j => j.date === k);
              return (
                <button key={k} onClick={() => setSelectedDay(d)} title={v ? `${money(v.pnl)} · ${v.n} trades` : undefined}
                  className={cn("relative aspect-square rounded-xl text-[11px] font-semibold tabular-nums transition-all cursor-pointer flex items-center justify-center border", sel ? "border-amber-500 ring-2 ring-amber-500/20" : "border-transparent", !inMonth && "opacity-30", !v && "bg-gray-50 dark:bg-neutral-800/50 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800")}
                  style={v ? { backgroundColor: v.pnl >= 0 ? `rgba(16,185,129,${intensity})` : `rgba(244,63,94,${intensity})`, color: intensity > 0.55 ? '#fff' : undefined } : undefined}>
                  {format(d, 'd')}
                  {isToday && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-500" />}
                  {hasJournal && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-current opacity-70" />}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <MiniStat label="Green days" value={`${monthIntel.consistency}%`} />
            <MiniStat label="Win rate" value={`${monthIntel.winRate}%`} />
            <MiniStat label="PF" value={monthIntel.profitFactorFormatted} />
          </div>
        </div>

        {/* Recent journaled days */}
        <div className={cn(CARD, "p-5 space-y-3")}>
          <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5 text-amber-500" /> Recent Journal Days</h4>
          {journals.length === 0 ? <p className="text-[11px] text-gray-400">No daily entries yet. Write today's plan and review on the right.</p> : journals.slice(0, 6).map(j => {
            const v = pnlByDay.get(j.date);
            return (
              <button key={j.id} onClick={() => setSelectedDay(new Date(j.date + 'T12:00:00'))} className="w-full flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800/60 hover:border-amber-400/50 transition-colors text-left cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 dark:text-white">{format(new Date(j.date + 'T12:00:00'), 'EEE, MMM d')}</p>
                  <p className="text-[10px] text-gray-400 truncate">{j.review || j.plan || 'No notes'}</p>
                </div>
                <div className="text-right shrink-0">
                  {j.grade && <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-300">{j.grade}</span>}
                  {v && <p className={cn("text-[11px] font-bold tabular-nums", v.pnl >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{money(v.pnl)}</p>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: day detail */}
      <div className="space-y-4 sm:space-y-5">
        {/* Day header */}
        <div className={cn(CARD, "p-5 sm:p-6")}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button onClick={() => setSelectedDay(subDays(selectedDay, 1))} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-500 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-white font-headline">{format(selectedDay, 'EEEE, MMMM d')}</h2>
                <p className="text-xs text-gray-400">{isSameDay(selectedDay, new Date()) ? 'Today' : format(selectedDay, 'yyyy')} · {dayTrades.length} trades · {dayIntel.totalContracts} contracts</p>
              </div>
              <button onClick={() => setSelectedDay(addDays(selectedDay, 1))} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-500 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Day Net P&L</p>
                <p className={cn("text-2xl font-black tabular-nums font-headline", dayIntel.netPnl > 0 ? 'text-emerald-500' : dayIntel.netPnl < 0 ? 'text-rose-500' : 'text-gray-900 dark:text-white')}>{dayTrades.length ? money(dayIntel.netPnl) : '—'}</p>
              </div>
              <div className={cn("w-14 h-14 rounded-2xl border flex flex-col items-center justify-center", gradeTone)} title="Day grade (P&L, plan adherence, mistakes, overtrading)">
                <span className="text-xl font-black font-headline leading-none">{dayTrades.length || form.planFollowed != null ? grade : '—'}</span>
                <span className="text-[8px] font-bold uppercase tracking-wider opacity-70">grade</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-5">
            <MiniStat label="Win rate" value={`${dayIntel.winRate}%`} />
            <MiniStat label="Ticks" value={`${dayIntel.totalTicks > 0 ? '+' : ''}${dayIntel.totalTicks}`} tone={dayIntel.totalTicks >= 0 ? 'pos' : 'neg'} />
            <MiniStat label="Avg R" value={`${dayIntel.avgR > 0 ? '+' : ''}${dayIntel.avgR}R`} tone={dayIntel.avgR >= 0 ? 'pos' : 'neg'} />
            <MiniStat label="Best" value={dayTrades.length ? money(dayIntel.largestWin) : '—'} tone="pos" />
            <MiniStat label="Worst" value={dayTrades.length ? `-${moneyPlain(dayIntel.largestLoss)}` : '—'} tone="neg" />
            <MiniStat label="Mistakes" value={String(mistakesCount)} tone={mistakesCount > 0 ? 'neg' : 'default'} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* Pre-market */}
          <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
            <div className="flex items-center gap-2"><Sun className="w-4 h-4 text-amber-500" /><h3 className="text-sm font-bold text-gray-900 dark:text-white">Pre-Market Plan</h3></div>
            <div>
              <label className={labelClass}>HTF Bias</label>
              <div className="flex bg-gray-100 dark:bg-neutral-800 p-1 rounded-2xl gap-1">
                {['Bullish', 'Neutral', 'Bearish'].map(b => (
                  <button key={b} onClick={() => setForm(f => ({ ...f, premarketBias: b }))} className={cn("flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer", form.premarketBias === b ? (b === 'Bullish' ? 'bg-emerald-600 text-white' : b === 'Bearish' ? 'bg-rose-600 text-white' : 'bg-gray-700 dark:bg-white text-white dark:text-gray-900') : 'text-gray-500 hover:text-gray-900 dark:hover:text-white')}>{b}</button>
                ))}
              </div>
            </div>
            <div><label className={labelClass}>Key Levels</label><textarea rows={2} value={form.keyLevels || ''} onChange={e => setForm(f => ({ ...f, keyLevels: e.target.value }))} className={inputClass} placeholder="ONH/ONL, PDH/PDL, VWAP, VAH/VAL, gap levels…" /></div>
            <div><label className={labelClass}>Game Plan</label><textarea rows={3} value={form.plan || ''} onChange={e => setForm(f => ({ ...f, plan: e.target.value }))} className={inputClass} placeholder="If price does X at level Y, I will… Max 3 trades, stop at -$300." /></div>
            <div><label className={labelClass}>News / Events</label><input value={form.newsEvents || ''} onChange={e => setForm(f => ({ ...f, newsEvents: e.target.value }))} className={inputClass} placeholder="CPI 08:30, FOMC 14:00, NVDA earnings…" /></div>
          </div>

          {/* Post-market */}
          <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
            <div className="flex items-center gap-2"><Moon className="w-4 h-4 text-violet-500" /><h3 className="text-sm font-bold text-gray-900 dark:text-white">Post-Market Review</h3></div>
            <div>
              <label className={labelClass}>Did you follow the plan?</label>
              <div className="flex bg-gray-100 dark:bg-neutral-800 p-1 rounded-2xl gap-1">
                <button onClick={() => setForm(f => ({ ...f, planFollowed: true }))} className={cn("flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer", form.planFollowed === true ? 'bg-emerald-600 text-white' : 'text-gray-500')}>Yes</button>
                <button onClick={() => setForm(f => ({ ...f, planFollowed: false }))} className={cn("flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer", form.planFollowed === false ? 'bg-rose-600 text-white' : 'text-gray-500')}>No</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Scale label="Energy" value={form.energy ?? 3} onChange={v => setForm(f => ({ ...f, energy: v }))} />
              <Scale label="Focus" value={form.focus ?? 3} onChange={v => setForm(f => ({ ...f, focus: v }))} />
            </div>
            <div>
              <label className={labelClass}>Mood</label>
              <div className="flex flex-wrap gap-1.5">
                {EMOTION_OPTIONS.map(e => <button key={e} onClick={() => setForm(f => ({ ...f, mood: f.mood === e ? '' : e }))} className={cn("w-9 h-9 rounded-xl text-lg border transition-all cursor-pointer", form.mood === e ? 'bg-violet-50 dark:bg-violet-950/40 border-violet-300 dark:border-violet-700 scale-105' : 'bg-gray-50 dark:bg-neutral-800 border-transparent hover:border-gray-300 dark:hover:border-neutral-600')}>{e}</button>)}
              </div>
            </div>
            <div><label className={labelClass}>Review</label><textarea rows={3} value={form.review || ''} onChange={e => setForm(f => ({ ...f, review: e.target.value }))} className={inputClass} placeholder="What happened? What worked, what didn't?" /></div>
            <div><label className={labelClass}>Lessons</label><textarea rows={2} value={form.lessons || ''} onChange={e => setForm(f => ({ ...f, lessons: e.target.value }))} className={cn(inputClass, "bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/60 dark:border-amber-900/40")} placeholder="One thing to carry into tomorrow." /></div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-gray-400 font-medium">{saved ? <span className="inline-flex items-center gap-1 text-emerald-500"><CheckCircle2 className="w-3.5 h-3.5" /> Saved</span> : journal ? `Last saved ${journal.updatedAt ? format(new Date(journal.updatedAt), 'MMM d, HH:mm') : ''}` : 'Not saved yet'}</span>
              <button onClick={handleSave} disabled={saving} className="btn-primary">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Day</button>
            </div>
          </div>
        </div>

        {/* Day trades + timeline */}
        <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Executions on this day</h3>
              <p className="text-xs text-gray-400">Chronological · tap a trade to add notes, mistakes and screenshots</p>
            </div>
            <button onClick={onNew} className="btn-secondary text-xs"><Plus className="w-3.5 h-3.5" /> Add</button>
          </div>
          {timeline.length > 0 && (
            <div className="h-28 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeline} margin={{ left: -20, right: 4, top: 4 }}>
                  <XAxis dataKey="label" stroke="#888" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis stroke="#888" fontSize={10} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any, _n: any, p: any) => [`$${Number(v).toFixed(2)} · ${p?.payload?.n} trades`, 'P&L']} />
                  <ReferenceLine y={0} stroke="#888" opacity={0.4} />
                  <Bar dataKey="pnl" radius={[5, 5, 5, 5]}>{timeline.map((d, i) => <Cell key={i} fill={d.n === 0 ? 'transparent' : d.pnl >= 0 ? '#10b981' : '#f43f5e'} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {dayTrades.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-400 border border-dashed border-gray-200 dark:border-neutral-800 rounded-2xl">No executions on {format(selectedDay, 'MMM d')}. {isSameDay(selectedDay, new Date()) ? 'A no-trade day is still a journal day — fill in your plan and review.' : ''}</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{dayTrades.map(t => <TradeRowCard key={t.id} t={t} onOpen={onOpen} />)}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'pos' | 'neg' | 'default' }) {
  return (
    <div className="p-2.5 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800/60">
      <p className="text-[9px] font-bold uppercase tracking-wider text-gray-400">{label}</p>
      <p className={cn("text-sm font-bold tabular-nums mt-0.5", tone === 'pos' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'neg' ? 'text-rose-500' : 'text-gray-900 dark:text-white')}>{value}</p>
    </div>
  );
}
function Scale({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">{label} <span className="text-gray-900 dark:text-white tabular-nums">{value}/5</span></label>
      <div className="flex gap-1">{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => onChange(n)} className={cn("flex-1 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer", n <= value ? 'bg-amber-500 text-white' : 'bg-gray-100 dark:bg-neutral-800 text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700')}>{n}</button>)}</div>
    </div>
  );
}

/* ─────────────────────────── Intelligence ─────────────────────────── */

function IntelligenceView({ trades, intel }: { trades: FuturesTrade[]; intel: ReturnType<typeof calculateFuturesIntelligence> }) {
  const bySession = useMemo(() => groupIntelligence(trades, t => t.session), [trades]);
  const bySetup = useMemo(() => groupIntelligence(trades, t => t.setup), [trades]);
  const byTimeframe = useMemo(() => groupIntelligence(trades, t => t.timeframe), [trades]);
  const byDirection = useMemo(() => groupIntelligence(trades, t => t.direction), [trades]);
  const byCondition = useMemo(() => groupIntelligence(trades, t => t.marketCondition), [trades]);
  const bySymbol = useMemo(() => groupIntelligence(trades, t => t.symbol), [trades]);
  const byConfidence = useMemo(() => groupIntelligence(trades, t => t.confidence), [trades]);
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byDow = useMemo(() => {
    const rows = groupIntelligence(trades, t => DOW[getDay(new Date(t.date))]);
    return DOW.slice(1, 6).map(d => rows.find(r => r.key === d) || { key: d, netPnl: 0, totalTrades: 0, winRate: 0 });
  }, [trades]);
  const byHour = useMemo(() => {
    const h = Array.from({ length: 24 }, (_, i) => ({ hour: `${String(i).padStart(2, '0')}`, pnl: 0, n: 0, wins: 0 }));
    trades.forEach(t => { const i = new Date(t.date).getHours(); h[i].pnl += t.pnl; h[i].n++; if (t.pnl > 0) h[i].wins++; });
    return h.filter(x => x.n > 0).map(x => ({ ...x, pnl: Number(x.pnl.toFixed(2)) }));
  }, [trades]);
  const rDist = useMemo(() => {
    const buckets = [['≤ -2R', -Infinity, -2], ['-2 to -1R', -2, -1], ['-1 to 0R', -1, 0], ['0 to 1R', 0, 1], ['1 to 2R', 1, 2], ['2 to 3R', 2, 3], ['> 3R', 3, Infinity]] as [string, number, number][];
    const withR = trades.filter(t => t.rMultiple != null);
    return buckets.map(([label, lo, hi]) => ({ label, n: withR.filter(t => (t.rMultiple as number) > lo && (t.rMultiple as number) <= hi).length, mid: (lo + hi) / 2 }));
  }, [trades]);
  const mistakes = useMemo(() => {
    const m = new Map<string, { n: number; pnl: number }>();
    trades.forEach(t => (t.mistakes || []).forEach(x => { const c = m.get(x) || { n: 0, pnl: 0 }; m.set(x, { n: c.n + 1, pnl: c.pnl + t.pnl }); }));
    return Array.from(m.entries()).map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.n - a.n);
  }, [trades]);
  const durationBuckets = useMemo(() => {
    const b = [['< 5m', 0, 5], ['5–15m', 5, 15], ['15–30m', 15, 30], ['30–60m', 30, 60], ['1–3h', 60, 180], ['> 3h', 180, Infinity]] as [string, number, number][];
    return b.map(([label, lo, hi]) => { const list = trades.filter(t => t.durationMinutes != null && t.durationMinutes >= lo && t.durationMinutes < hi); return { key: label, ...calculateFuturesIntelligence(list) }; }).filter(x => x.totalTrades > 0);
  }, [trades]);
  const efficiency = useMemo(() => {
    const withMfe = trades.filter(t => t.mfe != null && t.mfe > 0);
    if (!withMfe.length) return null;
    const captured = withMfe.reduce((s, t) => s + Math.min(1, Math.max(0, t.ticks / (t.mfe as number))), 0) / withMfe.length;
    const withMae = trades.filter(t => t.mae != null && t.riskDollars);
    return { capture: Math.round(captured * 100), n: withMfe.length, maeN: withMae.length };
  }, [trades]);
  const mistakesTotal = mistakes.reduce((s, m) => s + m.n, 0);
  const mistakesPnl = mistakes.reduce((s, m) => s + m.pnl, 0);

  // Auto insights
  const insights = useMemo(() => {
    const out: { tone: 'pos' | 'neg' | 'info'; text: string }[] = [];
    if (trades.length < 3) { out.push({ tone: 'info', text: 'Log at least a handful of trades to unlock pattern insights. Every trade with a stop, session and setup adds intelligence.' }); return out; }
    const best = bySession.filter(s => s.totalTrades >= 2)[0]; const worst = [...bySession].filter(s => s.totalTrades >= 2).sort((a, b) => a.netPnl - b.netPnl)[0];
    if (best && best.netPnl > 0) out.push({ tone: 'pos', text: `Your edge is strongest in ${best.key}: ${money(best.netPnl)} across ${best.totalTrades} trades at ${best.winRate}% win rate.` });
    if (worst && worst.netPnl < 0 && worst.key !== best?.key) out.push({ tone: 'neg', text: `${worst.key} is draining ${money(worst.netPnl)}. Consider sitting out or cutting size there.` });
    const bestSetup = bySetup.filter(s => s.key !== 'Unspecified' && s.totalTrades >= 2)[0];
    if (bestSetup && bestSetup.netPnl > 0) out.push({ tone: 'pos', text: `"${bestSetup.key}" is your best setup (PF ${bestSetup.profitFactorFormatted}, avg ${bestSetup.avgR > 0 ? '+' : ''}${bestSetup.avgR}R). Trade it more, trade the rest less.` });
    const longs = byDirection.find(d => d.key === 'LONG'); const shorts = byDirection.find(d => d.key === 'SHORT');
    if (longs && shorts && longs.totalTrades >= 2 && shorts.totalTrades >= 2) {
      const better = longs.netPnl >= shorts.netPnl ? longs : shorts; const other = better === longs ? shorts : longs;
      if (other.netPnl < 0 && better.netPnl > 0) out.push({ tone: 'info', text: `${better.key === 'LONG' ? 'Longs' : 'Shorts'} make money (${money(better.netPnl)}) while ${other.key === 'LONG' ? 'longs' : 'shorts'} lose (${money(other.netPnl)}). Your read is directional.` });
    }
    if (intel.avgLoss > 0 && intel.avgWin > 0 && intel.avgWin / intel.avgLoss < 1 && intel.winRate < 60) out.push({ tone: 'neg', text: `Average loss (${moneyPlain(intel.avgLoss)}) is larger than average win (${moneyPlain(intel.avgWin)}) with a ${intel.winRate}% win rate. Tighten stops or let winners run further.` });
    if (mistakesTotal > 0) out.push({ tone: 'neg', text: `${mistakesTotal} tagged mistakes cost a combined ${money(mistakesPnl)}. Top offender: ${mistakes[0].key} (${mistakes[0].n}×).` });
    if (intel.streaks.longestLossStreak >= 4) out.push({ tone: 'neg', text: `Longest losing streak is ${intel.streaks.longestLossStreak}. Add a daily stop rule: after 2 consecutive losses, pause for 30 minutes.` });
    const hi = byConfidence.find(c => c.key === 'High'); const lo = byConfidence.find(c => c.key === 'Low');
    if (hi && lo && hi.totalTrades >= 2 && lo.totalTrades >= 2 && hi.winRate > lo.winRate + 10) out.push({ tone: 'pos', text: `High-confidence trades win ${hi.winRate}% vs ${lo.winRate}% for low-confidence. Your gut is calibrated: skip the B- and C-grade setups.` });
    if (efficiency && efficiency.capture < 50) out.push({ tone: 'info', text: `You capture only ${efficiency.capture}% of max favourable excursion on average. Consider scaling out or trailing stops to hold more of the move.` });
    if (intel.consistency >= 60 && intel.netPnl > 0) out.push({ tone: 'pos', text: `${intel.consistency}% of your trading days are green with a ${intel.profitFactorFormatted} profit factor. Consistency is your edge — protect it with size discipline.` });
    return out;
  }, [trades, bySession, bySetup, byDirection, byConfidence, intel, mistakes, efficiency, mistakesTotal, mistakesPnl]);

  if (trades.length === 0) {
    return <div className={cn(CARD, "p-10 text-center")}><BrainCircuit className="w-10 h-10 text-amber-500 mx-auto mb-3" /><h3 className="text-sm font-bold text-gray-900 dark:text-white">No data to analyse</h3><p className="text-xs text-gray-400 mt-1">Log futures trades with session, setup and stop loss to generate technical intelligence.</p></div>;
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Insights */}
      <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
        <div className="flex items-center gap-2"><Lightbulb className="w-4 h-4 text-amber-500" /><h3 className="text-base font-bold text-gray-900 dark:text-white">Edge Insights</h3><span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider ml-1">auto-generated from {trades.length} trades</span></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {insights.map((ins, i) => (
            <div key={i} className={cn("flex items-start gap-3 p-4 rounded-2xl border", ins.tone === 'pos' ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-800/40' : ins.tone === 'neg' ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200/60 dark:border-rose-800/40' : 'bg-blue-50/70 dark:bg-blue-950/20 border-blue-200/60 dark:border-blue-800/40')}>
              <span className={cn("w-7 h-7 rounded-xl flex items-center justify-center shrink-0", ins.tone === 'pos' ? 'bg-emerald-500/15 text-emerald-600' : ins.tone === 'neg' ? 'bg-rose-500/15 text-rose-600' : 'bg-blue-500/15 text-blue-600')}>
                {ins.tone === 'pos' ? <TrendingUp className="w-3.5 h-3.5" /> : ins.tone === 'neg' ? <AlertTriangle className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
              </span>
              <p className="text-xs font-medium text-gray-700 dark:text-gray-200 leading-relaxed">{ins.text}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Core stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Expectancy / Trade" value={money(intel.expectancy)} sub={`${intel.expectancyR > 0 ? '+' : ''}${intel.expectancyR}R expectancy`} icon={Target} tone={intel.expectancy >= 0 ? 'pos' : 'neg'} accent="amber" />
        <KpiCard label="Win / Loss Ratio" value={intel.avgLoss > 0 ? (intel.avgWin / intel.avgLoss).toFixed(2) : '∞'} sub={`Avg win ${moneyPlain(intel.avgWin)} · avg loss ${moneyPlain(intel.avgLoss)}`} icon={Layers} accent="blue" />
        <KpiCard label="Sharpe-like" value={intel.sharpeLike.toFixed(2)} sub="Mean ÷ std-dev of trade P&L" icon={Gauge} accent="violet" />
        <KpiCard label="MFE Capture" value={efficiency ? `${efficiency.capture}%` : '—'} sub={efficiency ? `From ${efficiency.n} trades with MFE` : 'Log MFE in Advanced to unlock'} icon={Timer} accent="cyan" />
      </div>

      {/* Session + Setup */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
        <BreakdownCard title="Session Intelligence" subtitle="When do you make and lose money?" rows={bySession} icon={Clock} />
        <BreakdownCard title="Setup Intelligence" subtitle="Which playbook entries pay?" rows={bySetup} icon={Crosshair} />
      </div>

      {/* Hour + DOW */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
        <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
          <div><h3 className="text-base font-bold text-gray-900 dark:text-white">Hour of Day</h3><p className="text-xs text-gray-400">Net P&L by entry hour (local time)</p></div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byHour} margin={{ left: -10, right: 4 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />
                <XAxis dataKey="hour" stroke="#888" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#888" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => `$${v}`} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any, _n: any, p: any) => [`$${Number(v).toFixed(2)} · ${p?.payload?.n} trades · ${Math.round((p?.payload?.wins / p?.payload?.n) * 100)}% win`, 'P&L']} labelFormatter={l => `${l}:00`} />
                <ReferenceLine y={0} stroke="#888" opacity={0.4} />
                <Bar dataKey="pnl" radius={[6, 6, 6, 6]}>{byHour.map((d, i) => <Cell key={i} fill={d.pnl >= 0 ? '#f59e0b' : '#f43f5e'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
          <div><h3 className="text-base font-bold text-gray-900 dark:text-white">Day of Week</h3><p className="text-xs text-gray-400">Monday to Friday performance</p></div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byDow} margin={{ left: -10, right: 4 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />
                <XAxis dataKey="key" stroke="#888" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#888" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => `$${v}`} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any, _n: any, p: any) => [`$${Number(v).toFixed(2)} · ${p?.payload?.totalTrades} trades · ${p?.payload?.winRate}% win`, 'P&L']} />
                <ReferenceLine y={0} stroke="#888" opacity={0.4} />
                <Bar dataKey="netPnl" radius={[6, 6, 6, 6]}>{byDow.map((d, i) => <Cell key={i} fill={d.netPnl >= 0 ? '#10b981' : '#f43f5e'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* R distribution + mistakes */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
        <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
          <div><h3 className="text-base font-bold text-gray-900 dark:text-white">R-Multiple Distribution</h3><p className="text-xs text-gray-400">Are you cutting losers at -1R and letting winners run?</p></div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rDist} margin={{ left: -20, right: 4 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} vertical={false} />
                <XAxis dataKey="label" stroke="#888" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="#888" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} trades`, 'Count']} />
                <Bar dataKey="n" radius={[6, 6, 6, 6]}>{rDist.map((d, i) => <Cell key={i} fill={d.mid >= 0 ? '#10b981' : '#f43f5e'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
          <div className="flex items-center justify-between">
            <div><h3 className="text-base font-bold text-gray-900 dark:text-white">Mistake Tax</h3><p className="text-xs text-gray-400">What your errors cost</p></div>
            {mistakesTotal > 0 && <span className="text-sm font-black tabular-nums text-rose-500">{money(mistakesPnl)}</span>}
          </div>
          {mistakes.length === 0 ? <p className="text-xs text-gray-400 py-8 text-center border border-dashed border-gray-200 dark:border-neutral-800 rounded-2xl">No mistakes tagged yet. Open a trade and tag what went wrong to see the cost here.</p> : (
            <div className="space-y-2">
              {mistakes.slice(0, 8).map(m => (
                <div key={m.key} className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-gray-700 dark:text-gray-200 w-32 truncate">{m.key}</span>
                  <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-neutral-800 overflow-hidden"><div className="h-full rounded-full bg-rose-500" style={{ width: `${(m.n / mistakes[0].n) * 100}%` }} /></div>
                  <span className="text-[11px] font-bold tabular-nums text-gray-500 w-8 text-right">{m.n}×</span>
                  <span className={cn("text-[11px] font-bold tabular-nums w-20 text-right", m.pnl >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{money(m.pnl)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* More breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
        <BreakdownCard title="By Contract" subtitle="Instrument edge" rows={bySymbol} icon={BarChart3} compact />
        <BreakdownCard title="By Timeframe" subtitle="Chart resolution" rows={byTimeframe} icon={Activity} compact />
        <BreakdownCard title="By Market Condition" subtitle="Regime awareness" rows={byCondition} icon={TrendingDown} compact />
        <BreakdownCard title="By Direction" subtitle="Long vs short" rows={byDirection} icon={Layers} compact />
        <BreakdownCard title="By Confidence" subtitle="Is your conviction calibrated?" rows={byConfidence} icon={Gauge} compact />
        <BreakdownCard title="By Hold Time" subtitle="Scalp vs swing" rows={durationBuckets} icon={Timer} compact keepOrder />
      </div>
    </div>
  );
}

function BreakdownCard({ title, subtitle, rows, icon: Icon, compact = false, keepOrder = false }: { title: string; subtitle: string; rows: (ReturnType<typeof calculateFuturesIntelligence> & { key: string })[]; icon: any; compact?: boolean; keepOrder?: boolean }) {
  const list = keepOrder ? rows : rows;
  const maxAbs = Math.max(1, ...list.map(r => Math.abs(r.netPnl)));
  return (
    <div className={cn(CARD, "p-5 sm:p-6 space-y-4")}>
      <div className="flex items-center gap-2.5">
        <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center"><Icon className="w-4 h-4" /></span>
        <div><h3 className="text-sm font-bold text-gray-900 dark:text-white">{title}</h3><p className="text-[11px] text-gray-400">{subtitle}</p></div>
      </div>
      {list.length === 0 ? <p className="text-xs text-gray-400 py-4 text-center">No data</p> : (
        <div className="space-y-1.5">
          {!compact && (
            <div className="grid grid-cols-[1fr_60px_50px_50px_60px_80px] gap-2 px-2 text-[9px] font-bold uppercase tracking-wider text-gray-400">
              <span>Bucket</span><span className="text-right">Trades</span><span className="text-right">Win</span><span className="text-right">PF</span><span className="text-right">Avg R</span><span className="text-right">Net</span>
            </div>
          )}
          {list.map(r => (
            <div key={r.key} className="px-2.5 py-2 rounded-2xl hover:bg-gray-50 dark:hover:bg-neutral-800/40 transition-colors">
              <div className={cn("grid items-center gap-2", compact ? "grid-cols-[1fr_auto_auto]" : "grid-cols-[1fr_60px_50px_50px_60px_80px]")}>
                <span className="text-xs font-semibold text-gray-800 dark:text-gray-100 truncate">{r.key}</span>
                {compact ? (
                  <>
                    <span className="text-[10px] text-gray-400 font-semibold tabular-nums">{r.totalTrades}t · {r.winRate}%</span>
                    <span className={cn("text-xs font-black tabular-nums text-right w-20", r.netPnl >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{money(r.netPnl)}</span>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-gray-500 tabular-nums text-right">{r.totalTrades}</span>
                    <span className="text-[11px] text-gray-500 tabular-nums text-right">{r.winRate}%</span>
                    <span className="text-[11px] text-gray-500 tabular-nums text-right">{r.profitFactorFormatted}</span>
                    <span className={cn("text-[11px] font-bold tabular-nums text-right", r.avgR >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{r.avgR > 0 ? '+' : ''}{r.avgR}R</span>
                    <span className={cn("text-xs font-black tabular-nums text-right", r.netPnl >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{money(r.netPnl)}</span>
                  </>
                )}
              </div>
              <div className="mt-1.5 h-1 rounded-full bg-gray-100 dark:bg-neutral-800 overflow-hidden"><div className={cn("h-full rounded-full", r.netPnl >= 0 ? 'bg-emerald-500' : 'bg-rose-500')} style={{ width: `${Math.max(3, (Math.abs(r.netPnl) / maxAbs) * 100)}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
