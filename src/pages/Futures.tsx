import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { Plus, ChevronLeft, ChevronRight, Menu, UploadCloud, Check, Database, Sparkles, Trash2 } from "lucide-react";
import { format, eachDayOfInterval, isSameDay, addDays, subDays, startOfWeek, endOfWeek } from "date-fns";
import "../styles/ink.css";
import { ThemeToggle } from "../components/ThemeToggle";
import { useFuturesTrades } from "../hooks/useFuturesTrades";
import { useFuturesAccounts } from "../hooks/useFuturesAccounts";
import { hasLimits, type FuturesAccount } from "../lib/futuresAccounts";
import { AccountSwitcher, AccountRiskCard, AccountModal } from "../components/futures/AccountUI";
import { FuturesTradeModal } from "../components/FuturesTradeModal";
import { FuturesTradeDrawer } from "../components/FuturesTradeDrawer";
import { FuturesImportModal } from "../components/FuturesImportModal";
import { calculateFuturesIntelligence, gradeTradingDay } from "../lib/futuresMath";
import { coachDay } from "../lib/futuresInsights";
import { findFeeFixes, hasLegacyFees, FEE_PLANS, type FeePlan } from "../lib/futuresImport";
import { getContractSpec } from "../constants/futuresContracts";
import type { FuturesTrade, FuturesDailyJournal } from "../types/database";
import { EquityChart } from "../components/futures/EquityChart";
import { InsightsView } from "../components/futures/InsightsView";
import { BehaviourView } from "../components/futures/BehaviourView";
import { TagsView } from "../components/futures/TagsView";
import { EASE, money, tone, signed, fmtDuration, Rise, CountUp, Seg, Field, SideChip } from "../components/futures/ui";

type View = "journal" | "trades" | "insights" | "behaviour" | "tags";
type Range = "7D" | "30D" | "90D" | "ALL";
type Intel = ReturnType<typeof calculateFuturesIntelligence>;

const dayKey = (d: Date | string) => format(typeof d === 'string' ? new Date(d) : d, 'yyyy-MM-dd');
const RANGES = [["7D", "7D"], ["30D", "30D"], ["90D", "90D"], ["ALL", "All"]] as const;
const VIEWS = [["journal", "Journal"], ["trades", "Trades"], ["insights", "Insights"], ["behaviour", "Behaviour"], ["tags", "Tags"]] as const;
const DAY_CHART_H = 190;
const MOODS = ['😎', '🧘', '🎯', '🤔', '😤', '😰'];

export function Futures() {
  const { trades: allTrades, dailyJournals, loading, error, addTrade, addTrades, updateTrades, deleteTrades, fetchTradeProof, saveDailyJournal } = useFuturesTrades();
  const { accounts, selected: account, select: selectAccount, addAccount, updateAccount, deleteAccount, synced: accountsSynced } = useFuturesAccounts();
  const [acctModal, setAcctModal] = useState<{ open: boolean; account: FuturesAccount | null }>({ open: false, account: null });
  /** Trades that aren't in any of the accounts */
  const unassigned = useMemo(() => allTrades.filter(t => !t.accountId || !accounts.some(a => a.id === t.accountId)), [allTrades, accounts]);
  /** Where new trades and imports go */
  const target = account || (accounts.length === 1 ? accounts[0] : null);
  const [claiming, setClaiming] = useState(false);
  const claim = async (id: string) => { setClaiming(true); try { await updateTrades(unassigned.map(t => t.id), { accountId: id }); } catch { /* banner stays */ } finally { setClaiming(false); } };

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
    const list = account ? allTrades.filter(t => t.accountId === account.id) : allTrades;
    return [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [allTrades, account]);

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

  // Imports made before fees became opt-in subtracted an assumed commission from the broker's profit
  // and the right fees depend on the trader's firm, so the choice is remembered and applied to imported trades.
  const [feePlan, setFeePlanState] = useState<FeePlan | null>(() => { try { const v = localStorage.getItem('tradex_futures_fee_plan'); return v && v in FEE_PLANS ? (v as FeePlan) : null; } catch { return null; } });
  const setFeePlan = useCallback((p: FeePlan) => { setFeePlanState(p); try { localStorage.setItem('tradex_futures_fee_plan', p); } catch { /* private mode */ } }, []);
  const feeFixes = useMemo(() => (feePlan ? findFeeFixes(allTrades, feePlan) : []), [allTrades, feePlan]);
  const askFeePlan = !feePlan && hasLegacyFees(allTrades);
  const feeFixDelta = feeFixes.reduce((s, f) => s + (f.from - f.to), 0);
  const [fixing, setFixing] = useState(false);
  const [fixFailed, setFixFailed] = useState(false);
  const applyFeeFixes = async (plan: FeePlan) => {
    if (plan !== feePlan) setFeePlan(plan);
    setFixing(true); setFixFailed(false);
    try { for (const f of findFeeFixes(allTrades, plan)) await updateTrades([f.id], f.patch); } catch { setFixFailed(true); } finally { setFixing(false); }
  };

  /** Add or remove one tag / mistake / feeling on a set of trades */
  const tagTrades = async (ids: string[], field: 'tags' | 'mistakes' | 'emotions', value: string, add: boolean) => {
    for (const t of allTrades.filter(x => ids.includes(x.id))) {
      const cur = ((t[field] as string[] | undefined) || []);
      if (add === cur.includes(value)) continue;
      await updateTrades([t.id], { [field]: add ? [...cur, value] : cur.filter(x => x !== value) });
    }
  };

  const goToDay = (d: Date) => { setSelectedDay(d); setView("journal"); };
  const tableMissing = error && error.toLowerCase().includes('futures_');

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        {/* Header */}
        <header className="sticky top-0 z-40 border-b" style={{ borderColor: 'var(--i-line)', background: 'color-mix(in srgb, var(--i-bg) 82%, transparent)', backdropFilter: 'blur(14px)' }}>
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <button className="ink-icon-btn md:hidden -ml-1.5" onClick={() => document.dispatchEvent(new CustomEvent('toggleMobileSidebar'))} aria-label="Menu"><Menu className="w-4 h-4" /></button>
              <h1 className="text-[19px] ink-grad hidden xl:block mr-1">Futures</h1>
              <AccountSwitcher accounts={accounts} selected={account} trades={allTrades} onSelect={selectAccount} onAdd={() => setAcctModal({ open: true, account: null })} onEdit={a => setAcctModal({ open: true, account: a })} />
            </div>
            <div className="min-w-0 overflow-x-auto no-scrollbar"><Seg value={view} onChange={v => setView(v)} options={VIEWS} /></div>
            <div className="flex items-center gap-2 shrink-0">
              <button className="ink-btn-ghost" onClick={() => setIsImportOpen(true)} aria-label="Import"><UploadCloud className="w-3.5 h-3.5" /><span className="hidden sm:inline">Import</span></button>
              <button className="ink-btn" onClick={openNew}><Plus className="w-3.5 h-3.5" /><span className="hidden sm:inline">Log trade</span></button>
              <div className="hidden md:block"><ThemeToggle /></div>
            </div>
          </div>
        </header>

        <FuturesImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} existing={allTrades} onImport={list => addTrades(target ? list.map(t => ({ ...t, accountId: target.id })) : list)} feePlan={feePlan} onFeePlanChange={setFeePlan} />
        <FuturesTradeModal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setEditingTrade(null); }} onSubmit={handleSubmit} trade={editingTrade} defaultDate={view === 'journal' ? selectedDay : undefined} accounts={accounts} defaultAccountId={target?.id} />
        <AccountModal isOpen={acctModal.open} account={acctModal.account} unassigned={unassigned.length} onClose={() => setAcctModal(m => ({ ...m, open: false }))}
          onSave={async (data, claimUnassigned) => {
            const editing = acctModal.account;
            const id = editing ? editing.id : (await addAccount(data)).id;
            if (editing) await updateAccount(id, data); else selectAccount(id);
            if (claimUnassigned && unassigned.length) await updateTrades(unassigned.map(t => t.id), { accountId: id });
          }}
          onDelete={async () => {
            const a = acctModal.account; if (!a) return;
            const ids = allTrades.filter(t => t.accountId === a.id).map(t => t.id);
            if (ids.length) await updateTrades(ids, { accountId: null });
            await deleteAccount(a.id);
          }} />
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
              <p className="ink-t2 min-w-0"><span style={{ color: 'var(--i-tx)' }}>One-time setup needed.</span> Run <span className="ink-mono text-[12px] break-all">supabase/migrations/20261205_futures_journal.sql</span> in the Supabase SQL editor, then reload. Until then trades can't be saved.</p>
            </div>
          )}
          {!accountsSynced && accounts.length > 0 && !tableMissing && (
            <div className="ink-card p-4 mb-5 flex items-start gap-3 text-[13px]">
              <Database className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--i-warn)' }} />
              <p className="ink-t2 min-w-0"><span style={{ color: 'var(--i-tx)' }}>Your accounts are saved on this device only.</span> Run <span className="ink-mono text-[12px] break-all">supabase/migrations/20261206_futures_accounts.sql</span> in the Supabase SQL editor to keep them on every device.</p>
            </div>
          )}
          {target && unassigned.length > 0 && (
            <div className="ink-card p-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-3 text-[13px]">
              <p className="ink-t2 flex-1"><span style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{unassigned.length} trade{unassigned.length === 1 ? " isn't" : "s aren't"} in an account.</span> They only show under All accounts and don't count toward any limits.</p>
              <button className="ink-btn shrink-0" onClick={() => claim(target.id)} disabled={claiming}>{claiming ? 'Moving…' : `Move to ${target.name}`}</button>
            </div>
          )}
          {askFeePlan && (
            <div className="ink-card p-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-3 text-[13px]">
              <p className="ink-t2 flex-1"><span style={{ color: 'var(--i-tx)', fontWeight: 500 }}>Which fees should your imported trades use?</span> They currently carry a rough estimate. {fixFailed && <span className="ink-down">Couldn't update, try again.</span>}</p>
              <div className="flex gap-2 shrink-0">
                <button className="ink-btn" onClick={() => applyFeeFixes('tradeify')} disabled={fixing}>{fixing ? 'Updating…' : 'Tradeify fees'}</button>
                <button className="ink-btn-ghost" onClick={() => applyFeeFixes('none')} disabled={fixing}>No fees</button>
              </div>
            </div>
          )}
          {feePlan && feeFixes.length > 0 && (
            <div className="ink-card p-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-3 text-[13px]">
              <p className="ink-t2 flex-1"><span style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{feeFixes.length} imported trade{feeFixes.length === 1 ? " doesn't" : "s don't"} match {feePlan === 'none' ? 'your no-fee setting' : `${FEE_PLANS[feePlan].label} fees`}.</span> Updating changes net profit by {money(feeFixDelta)}. {fixFailed && <span className="ink-down">Couldn't update, try again.</span>}</p>
              <button className="ink-btn shrink-0" onClick={() => applyFeeFixes(feePlan)} disabled={fixing}>{fixing ? 'Updating…' : feePlan === 'none' ? 'Remove fees' : `Apply ${FEE_PLANS[feePlan].label} fees`}</button>
            </div>
          )}
          <AnimatePresence mode="wait">
            <motion.div key={view} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22, ease: EASE }}>
              {view === "journal" && <JournalView trades={trades} journals={dailyJournals} day={selectedDay} setDay={setSelectedDay} onOpen={setDrawerTrade} onNew={openNew} onImport={() => setIsImportOpen(true)} onSave={saveDailyJournal} riskAccounts={(account ? [account] : accounts).filter(hasLimits)} riskTrades={allTrades} onEditAccount={a => setAcctModal({ open: true, account: a })} />}
              {view === "trades" && <TradesView trades={ranged} loading={loading} range={range} setRange={setRange} onOpen={setDrawerTrade} onDelete={deleteTrades} accounts={accounts} onMove={async (ids, id) => { await updateTrades(ids, { accountId: id }); }} feePlan={feePlan} onFeePlan={setFeePlan} onNew={openNew} onImport={() => setIsImportOpen(true)} />}
              {view === "insights" && (trades.length === 0
                ? <div className="ink-card"><Empty title="Insights start with your first trades" body="Log or import trades and this page fills in from them." onNew={openNew} onImport={() => setIsImportOpen(true)} /></div>
                : <InsightsView trades={ranged} allTrades={trades} journals={dailyJournals} range={range} setRange={setRange} onDay={goToDay} />)}
              {(view === "behaviour" || view === "tags") && (trades.length === 0
                ? <div className="ink-card"><Empty title={view === "tags" ? "Tags start with your first trades" : "Behaviour starts with your first trades"} body="Log or import trades and this page fills in from them." onNew={openNew} onImport={() => setIsImportOpen(true)} /></div>
                : view === "behaviour" ? <BehaviourView trades={ranged} right={<Seg value={range} onChange={v => setRange(v)} options={RANGES} />} /> : <TagsView trades={ranged} onOpen={setDrawerTrade} onTag={tagTrades} right={<Seg value={range} onChange={v => setRange(v)} options={RANGES} />} />)}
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

function JournalView({ trades, journals, day, setDay, onOpen, onNew, onImport, onSave, riskAccounts, riskTrades, onEditAccount }: {
  riskAccounts: FuturesAccount[]; riskTrades: FuturesTrade[]; onEditAccount: (a: FuturesAccount) => void;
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
  const [hoverEq, setHoverEq] = useState<number | null>(null);
  const shownNet = hoverEq ?? intel.netPnl;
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

      {riskAccounts.length > 0 && (
        <Rise i={1} className="space-y-3">
          {riskAccounts.map(a => <AccountRiskCard key={a.id} account={a} trades={riskTrades} day={day} isToday={isToday} onEdit={() => onEditAccount(a)} />)}
        </Rise>
      )}

      {/* Day result */}
      <Rise i={1} className={`ink-card ink-hero overflow-hidden ${hasTrades ? (intel.netPnl >= 0 ? 'ink-hero-up' : 'ink-hero-down') : ''}`}>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_minmax(0,420px)]">
          <div className="p-6 sm:p-7">
            <div className="flex items-center gap-2">
              <span className="ink-label">Day result</span>
              {form.planFollowed === true && <span className="ink-chip ink-chip-up">On plan</span>}
              {form.planFollowed === false && <span className="ink-chip ink-chip-down">Off plan</span>}
            </div>
            <div className={`text-[44px] sm:text-[56px] ink-num leading-none mt-3 transition-colors duration-300 ${hasTrades ? tone(shownNet) : 'ink-t4'}`}>
              {hasTrades ? <CountUp value={shownNet} format={v => money(v)} duration={hoverEq != null ? 0.35 : 0.6} /> : '$0.00'}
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
          <div className="relative" style={{ height: DAY_CHART_H }}>
            {spark.length > 1 && <div className="absolute inset-0"><EquityChart data={spark.map(p => ({ label: p.t, eq: p.eq }))} height={DAY_CHART_H} compact valueLabel="Running P&L" onHover={p => setHoverEq(p ? p.eq : null)} /></div>}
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

/* ───────────────────────── Trades ───────────────────────── */

function TradesView({ trades, loading, range, setRange, onOpen, onDelete, accounts, onMove, feePlan, onFeePlan, onNew, onImport }: { accounts: FuturesAccount[]; onMove: (ids: string[], accountId: string | null) => Promise<void>; feePlan: FeePlan | null; onFeePlan: (p: FeePlan) => void; trades: FuturesTrade[]; loading: boolean; range: Range; setRange: (r: Range) => void; onOpen: (t: FuturesTrade) => void; onDelete: (ids: string[]) => Promise<void>; onNew: () => void; onImport: () => void }) {
  const [symbol, setSymbol] = useState("ALL");
  const [side, setSide] = useState<"ALL" | "LONG" | "SHORT">("ALL");
  const [shownDays, setShownDays] = useState(10);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const pick = (ids: string[], on?: boolean) => { setConfirming(false); setDeleteError(false); setPicked(prev => { const n = new Set(prev); const add = on ?? !ids.every(i => n.has(i)); ids.forEach(i => (add ? n.add(i) : n.delete(i))); return n; }); };
  // Drop picks that are no longer in the list (deleted elsewhere or filtered out)
  useEffect(() => { setPicked(prev => { const ok = new Set(trades.map(t => t.id)); const n = new Set([...prev].filter(i => ok.has(i))); return n.size === prev.size ? prev : n; }); }, [trades]);
  const removePicked = async () => {
    setDeleting(true); setDeleteError(false);
    try { await onDelete([...picked]); setPicked(new Set()); setConfirming(false); } catch { setDeleteError(true); } finally { setDeleting(false); }
  };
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
          <span className="inline-flex items-center gap-2 text-[12px] ink-t3" title="Fees subtracted from imported trades">Fees <Seg value={feePlan || 'none'} onChange={v => onFeePlan(v)} options={(Object.keys(FEE_PLANS) as FeePlan[]).map(k => [k, k === 'none' ? 'None' : FEE_PLANS[k].label] as const)} /></span>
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
            <div className="hidden md:grid grid-cols-[18px_56px_1.3fr_80px_56px_1.5fr_72px_72px_1fr_110px] gap-3 px-6 py-3 ink-label border-b" style={{ borderColor: 'var(--i-line)' }}>
              <Tick on={list.length > 0 && list.every(t => picked.has(t.id))} onClick={() => pick(list.map(t => t.id))} label="Select all" /><span>Time</span><span>Contract</span><span>Side</span><span className="text-right">Qty</span><span>Entry → Exit</span><span className="text-right">Ticks</span><span className="text-right">R</span><span>Setup</span><span className="text-right">Net P&L</span>
            </div>
            {groups.slice(0, shownDays).map(([k, rows]) => {
              const dayNet = rows.reduce((s, t) => s + t.pnl, 0);
              return (
                <div key={k}>
                  <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-b" style={{ background: 'var(--i-raised)', borderColor: 'var(--i-line)' }}>
                    <span className="text-[12px] flex items-center gap-3" style={{ fontWeight: 500 }}><Tick on={rows.every(t => picked.has(t.id))} onClick={() => pick(rows.map(t => t.id))} label="Select day" /><span>{format(new Date(k + 'T12:00:00'), 'EEE, MMM d')} <span className="ink-t3" style={{ fontWeight: 400 }}>· {rows.length} trade{rows.length === 1 ? '' : 's'}</span></span></span>
                    <span className={`text-[12px] ink-num ${tone(dayNet)}`}>{money(dayNet)}</span>
                  </div>
                  {rows.map(t => (
                    <div key={t.id} onClick={() => onOpen(t)} className="ink-row border-b last:border-b-0" style={{ borderColor: 'var(--i-line)', background: picked.has(t.id) ? 'rgb(var(--i-hi) / .05)' : undefined }}>
                      {/* desktop */}
                      <div className="hidden md:grid grid-cols-[18px_56px_1.3fr_80px_56px_1.5fr_72px_72px_1fr_110px] gap-3 px-6 py-3 items-center text-[13px]">
                        <Tick on={picked.has(t.id)} onClick={() => pick([t.id])} label="Select trade" />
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
                        <Tick on={picked.has(t.id)} onClick={() => pick([t.id])} label="Select trade" />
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

      {/* Selection bar */}
      <AnimatePresence>
        {picked.size > 0 && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.28, ease: EASE }} className="fixed bottom-6 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none">
            <div className="ink-overlay pointer-events-auto flex items-center gap-3 pl-4 pr-2 py-2" style={{ borderRadius: 14 }}>
              <span className="text-[13px]">{deleteError ? <span className="ink-down">That didn't work. Try again.</span> : confirming ? <>Delete {picked.size} trade{picked.size === 1 ? '' : 's'} for good?</> : <><span className="ink-num">{picked.size}</span> selected</>}</span>
              {confirming ? (
                <>
                  <button className="ink-btn-ghost ink-btn-sm" onClick={() => setConfirming(false)} disabled={deleting}>Cancel</button>
                  <button className="ink-btn ink-btn-sm" style={{ background: 'var(--i-down)', color: '#fff' }} onClick={removePicked} disabled={deleting}>{deleting ? 'Deleting…' : 'Yes, delete'}</button>
                </>
              ) : (
                <>
                  <button className="ink-btn-ghost ink-btn-sm" onClick={() => setPicked(new Set())}>Clear</button>
                  {accounts.length > 0 && (
                    <select className="ink-input !w-auto !py-1.5 !text-[12px]" value="" aria-label="Move to account" onChange={async e => { const v = e.target.value; if (!v) return; try { await onMove([...picked], v === 'none' ? null : v); setPicked(new Set()); } catch { setDeleteError(true); } }}>
                      <option value="">Move to…</option>
                      {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                      <option value="none">No account</option>
                    </select>
                  )}
                  <button className="ink-btn-ghost ink-btn-sm" style={{ color: 'var(--i-down)', borderColor: 'color-mix(in srgb, var(--i-down) 45%, transparent)' }} onClick={() => setConfirming(true)}><Trash2 className="w-3 h-3" /> Delete</button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={e => { e.stopPropagation(); onClick(); }} className="w-[18px] h-[18px] shrink-0 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors"
      style={{ background: on ? 'var(--i-cta)' : 'transparent', border: `1px solid ${on ? 'transparent' : 'var(--i-line-2)'}`, color: 'var(--i-cta-tx)' }}>
      {on && <Check className="w-3 h-3" strokeWidth={3} />}
    </button>
  );
}
