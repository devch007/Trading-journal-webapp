import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { Plus, Menu, ChevronLeft, ChevronRight, ArrowUpRight, ArrowUp, Shield, X } from "lucide-react";
import { format, isSameDay, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, addMonths, subMonths, subDays } from "date-fns";
import "../styles/ink.css";
import { ThemeToggle } from "../components/ThemeToggle";
import { TradeModal } from "../components/TradeModal";
import { useTrades } from "../hooks/useTrades";
import { useFuturesTrades } from "../hooks/useFuturesTrades";
import { useFuturesAccounts } from "../hooks/useFuturesAccounts";
import { useAuth } from "../contexts/AuthContext";
import { useFuturesAccountStatus } from "../hooks/useFuturesAccountStatus";
import { useAccountContext } from "../contexts/AccountContext";
import { useRuleViolations } from "../hooks/useRuleViolations";
import { getTradeDate } from "../lib/timeUtils";
import { accountRisk, hasLimits } from "../lib/futuresAccounts";
import { EquityChart } from "../components/futures/EquityChart";
import { Card, Nothing, Cols, HBars, Donut, Key, Kpi } from "../components/futures/InsightsView";
import { EASE, money, tone, Rise, CountUp, Seg, grad, EmptyArt } from "../components/futures/ui";
import { useCoach } from "../hooks/useCoach";
import { CoachPanel } from "../components/coach/CoachPanel";
import { Orb, DEFAULT_ASKS, Answer } from "../components/coach/CoachChat";
import { parseAnswer } from "../components/coach/CoachBlocks";
import { useDailyReview } from "../hooks/useDailyReview";
import { BreakdownCard } from "../components/BreakdownCard";
import { findInsights } from "../lib/coachContext";

type Source = "all" | "cfd" | "futures";
type Range = "7D" | "30D" | "90D" | "ALL";
const RANGES = [["7D", "7D"], ["30D", "30D"], ["90D", "90D"], ["ALL", "All"]] as const;
const UP = "var(--i-up)", DOWN = "var(--i-down)";
const TONE = { good: "var(--i-up)", warn: "var(--i-warn)", info: "var(--i-tx-3)" } as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dk = (d: Date) => format(d, "yyyy-MM-dd");
const short = (v: number) => { const a = Math.abs(v); return `${v < 0 ? "-" : ""}$${a >= 10000 ? `${(a / 1000).toFixed(0)}k` : a >= 1000 ? `${(a / 1000).toFixed(1)}k` : Math.round(a)}`; };

/** One trade from either journal, reduced to what the overview needs */
interface Row { id: string; at: Date; pnl: number; symbol: string; long: boolean; src: "cfd" | "futures"; session?: string | null }

export function Overview() {
  const navigate = useNavigate();
  const { user, userProfile } = useAuth() as any;
  const { trades: cfdEvery, addTrade, loading: cfdLoading } = useTrades();
  const { trades: futEvery, dailyJournals, loading: futLoading } = useFuturesTrades();
  const { accounts: cfdAccountsEvery, selectedAccount } = useAccountContext();
  const { accounts: futAccountsEvery } = useFuturesAccounts();
  const { closed: futClosed } = useFuturesAccountStatus();
  // Only accounts still in play count here: passed, failed and deleted accounts are left out, with their trades
  const cfdAccounts = useMemo(() => cfdAccountsEvery.filter(a => a.status === 'ACTIVE'), [cfdAccountsEvery]);
  const futAccounts = useMemo(() => futAccountsEvery.filter(a => !futClosed[a.id]), [futAccountsEvery, futClosed]);
  const cfd = useMemo(() => { const ok = new Set(cfdAccounts.map(a => a.id)); return cfdAccountsEvery.length ? cfdEvery.filter(t => ok.has(t.accountId)) : cfdEvery; }, [cfdEvery, cfdAccounts, cfdAccountsEvery]);
  const fut = useMemo(() => { const ok = new Set(futAccounts.map(a => a.id)); return futAccountsEvery.length ? futEvery.filter(t => !t.accountId || ok.has(t.accountId)) : futEvery; }, [futEvery, futAccounts, futAccountsEvery]);
  const violations = useRuleViolations(selectedAccount, cfd);

  const [source, setSourceState] = useState<Source>(() => { const v = localStorage.getItem("tradex_overview_mode"); return v === "cfd" || v === "futures" ? v : "all"; });
  const setSource = (v: Source) => { setSourceState(v); localStorage.setItem("tradex_overview_mode", v); };
  const [range, setRange] = useState<Range>("ALL");
  const [month, setMonth] = useState(new Date());
  const [logOpen, setLogOpen] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [hoverEq, setHoverEq] = useState<{ label: string; eq: number } | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [ask, setAsk] = useState("");

  useEffect(() => {
    const open = () => setLogOpen(true);
    window.addEventListener("openNewTradeModal", open);
    return () => window.removeEventListener("openNewTradeModal", open);
  }, []);

  const all = useMemo<Row[]>(() => {
    const a: Row[] = cfd.map(t => ({ id: `c-${t.id}`, at: getTradeDate(t.date), pnl: Number(t.pnl) || 0, symbol: t.symbol, long: String(t.action).toUpperCase() === "BUY", src: "cfd" as const, session: t.session }));
    const b: Row[] = fut.map(t => ({ id: `f-${t.id}`, at: new Date(t.date), pnl: Number(t.pnl) || 0, symbol: t.symbol, long: t.direction === "LONG", src: "futures" as const, session: t.session }));
    return [...a, ...b].filter(t => !isNaN(t.at.getTime())).sort((x, y) => x.at.getTime() - y.at.getTime());
  }, [cfd, fut]);
  const both = cfd.length > 0 && fut.length > 0;
  const src: Source = source;
  const modeName = src === "cfd" ? "CFD" : src === "futures" ? "Futures" : "";
  const scoped = useMemo(() => (src === "all" ? all : all.filter(t => t.src === src)), [all, src]);
  const rows = useMemo(() => {
    if (range === "ALL") return scoped;
    const cut = Date.now() - (range === "7D" ? 7 : range === "30D" ? 30 : 90) * 86400000;
    return scoped.filter(t => t.at.getTime() >= cut);
  }, [scoped, range]);

  const s = useMemo(() => {
    const wins = rows.filter(t => t.pnl > 0), losses = rows.filter(t => t.pnl < 0);
    const gw = wins.reduce((a, t) => a + t.pnl, 0), gl = Math.abs(losses.reduce((a, t) => a + t.pnl, 0));
    let eq = 0, peak = 0, dd = 0, streak = 0;
    const equity = [{ label: "Start", eq: 0 }];
    rows.forEach(t => {
      eq += t.pnl; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq);
      equity.push({ label: `${format(t.at, "MMM d")} · ${t.symbol}`, eq: Number(eq.toFixed(2)) });
      if (t.pnl > 0) streak = streak > 0 ? streak + 1 : 1; else if (t.pnl < 0) streak = streak < 0 ? streak - 1 : -1;
    });
    const days = new Map<string, { pnl: number; n: number }>();
    rows.forEach(t => { const k = dk(t.at); const d = days.get(k) || { pnl: 0, n: 0 }; d.pnl += t.pnl; d.n++; days.set(k, d); });
    const bySym = new Map<string, number>(); rows.forEach(t => bySym.set(t.symbol, (bySym.get(t.symbol) || 0) + t.pnl));
    const longs = rows.filter(t => t.long), shorts = rows.filter(t => !t.long);
    const net = (l: Row[]) => l.reduce((a, t) => a + t.pnl, 0);
    const wr = (l: Row[]) => (l.length ? Math.round((l.filter(t => t.pnl > 0).length / l.length) * 100) : 0);
    return {
      n: rows.length, net: net(rows), wins: wins.length, losses: losses.length, flat: rows.length - wins.length - losses.length,
      winRate: wr(rows), pf: gl > 0 ? (gw / gl).toFixed(2) : gw > 0 ? "∞" : "—",
      avgWin: wins.length ? gw / wins.length : 0, avgLoss: losses.length ? gl / losses.length : 0,
      perTrade: rows.length ? net(rows) / rows.length : 0, dd, streak, equity, days,
      symbols: [...bySym.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6),
      longs: { n: longs.length, net: net(longs), wr: wr(longs) }, shorts: { n: shorts.length, net: net(shorts), wr: wr(shorts) },
    };
  }, [rows]);

  const now = new Date();
  const todayRows = scoped.filter(t => isSameDay(t.at, now));
  const todayNet = todayRows.reduce((a, t) => a + t.pnl, 0);
  const allDays = useMemo(() => { const m = new Map<string, { pnl: number; n: number }>(); scoped.forEach(t => { const k = dk(t.at); const d = m.get(k) || { pnl: 0, n: 0 }; d.pnl += t.pnl; d.n++; m.set(k, d); }); return m; }, [scoped]);
  const week = eachDayOfInterval({ start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) });
  const weekNet = week.reduce((a, d) => a + (allDays.get(dk(d))?.pnl || 0), 0);
  const daily = useMemo(() => [...s.days.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-30).map(([k, v]) => ({ label: format(new Date(k + "T12:00:00"), "d"), tip: format(new Date(k + "T12:00:00"), "EEE, MMM d"), value: v.pnl })), [s.days]);
  const green = daily.filter(d => d.value > 0).length;
  const monthDays = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const monthNet = monthDays.filter(d => d.getMonth() === month.getMonth()).reduce((a, d) => a + (allDays.get(dk(d))?.pnl || 0), 0);
  const maxDay = Math.max(1, ...[...allDays.values()].map(v => Math.abs(v.pnl)));
  const recent = [...rows].reverse().slice(0, 8);
  const maxAbs = Math.max(1, ...recent.map(t => Math.abs(t.pnl)));
  const last7 = scoped.filter(t => t.at >= subDays(now, 7)).reduce((a, t) => a + t.pnl, 0);

  const hour = now.getHours();
  const name = (userProfile?.displayName || userProfile?.fullName || user?.email?.split("@")[0] || "trader").split(" ")[0];
  const shownEq = hoverEq ? hoverEq.eq : s.net;

  const coachData = useMemo(() => ({ cfd, fut, journals: dailyJournals, cfdAccounts, futAccounts, name }), [cfd, fut, dailyJournals, cfdAccounts, futAccounts, name]);
  const coach = useCoach(coachData, { ready: !cfdLoading && !futLoading });
  // Something the coach said on its own that the trader has not opened yet
  const lastSaid = coach.messages[coach.messages.length - 1];
  const [seenOpener, setSeenOpener] = useState(() => { try { return localStorage.getItem("tradex_coach_seen_opener") || ""; } catch { return ""; } });
  const unread = !!lastSaid?.opener && !lastSaid.streaming && lastSaid.id !== seenOpener ? lastSaid : null;
  const teaser = unread ? unread.content.replace(/```[\s\S]*?(```|$)/g, " ").replace(/[*_#>`]/g, "").replace(/\s+/g, " ").trim() : "";
  const shownCfdAccounts = src === "futures" ? [] : cfdAccounts;
  const shownFutAccounts = src === "cfd" ? [] : futAccounts;
  const reviewData = useMemo(() => (src === "all" ? coachData : { ...coachData, cfd: src === "cfd" ? cfd : [], fut: src === "futures" ? fut : [], journals: src === "futures" ? dailyJournals : [], cfdAccounts: shownCfdAccounts, futAccounts: shownFutAccounts }), [coachData, src]);
  const reviewRows = useMemo(() => (src === "all" ? coach.rows : coach.rows.filter(t => t.src === src)), [coach.rows, src]);
  const review = useDailyReview(reviewData, reviewRows, !cfdLoading && !futLoading, src);
  const insights = useMemo(() => { const ids = new Set(rows.map(t => t.id)); return findInsights(coach.rows.filter(t => ids.has(t.id))); }, [rows, coach.rows]);
  const asks = useMemo(() => [...insights.slice(0, 2).map(i => i.ask), ...DEFAULT_ASKS].slice(0, 4), [insights]);
  const askCoach = (q?: string) => { setCoachOpen(true); if (lastSaid?.opener) { setSeenOpener(lastSaid.id); try { localStorage.setItem("tradex_coach_seen_opener", lastSaid.id); } catch {} } if (q && q.trim()) { coach.send(q); setAsk(""); } };
  const lastAnswer = [...coach.messages].reverse().find(m => m.role === "ai" && !m.error && !m.streaming);
  const lastText = lastAnswer ? parseAnswer(lastAnswer.content).filter(p => p.t === "md").map(p => (p as { text: string }).text).join(" ").replace(/[*#`]/g, "") : "";
  const lead = insights.find(i => i.tone === "warn") || insights[0];

  const slice = (label: string, l: typeof rows, long?: string) => ({ label, long, value: l.reduce((a, t) => a + t.pnl, 0), n: l.length, wins: l.filter(t => t.pnl > 0).length });
  const LONG_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const weekdays = useMemo(() => WEEKDAYS.map((label, i) => slice(label, rows.filter(t => (t.at.getDay() + 6) % 7 === i), LONG_DAYS[i])), [rows]);
  const hours = useMemo(() => { const m = new Map<number, typeof rows>(); rows.forEach(t => { const h = t.at.getHours(); m.set(h, [...(m.get(h) || []), t]); }); return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([h, l]) => slice(String(h).padStart(2, "0"), l, `${String(h).padStart(2, "0")}:00`)); }, [rows]);
  const sessions = useMemo(() => { const m = new Map<string, typeof rows>(); rows.forEach(t => { if (t.session) m.set(t.session, [...(m.get(t.session) || []), t]); }); return [...m.entries()].map(([k, l]) => slice(k, l)).sort((a, b) => b.value - a.value); }, [rows]);
  const open = (t: Row) => navigate(t.src === "futures" ? "/futures" : "/trades");
  const logTrade = () => (src === "futures" || (src === "all" && cfd.length === 0 && fut.length > 0) ? navigate("/futures") : setLogOpen(true));
  const active = src === "futures" ? [] : violations.filter(v => !dismissed.has(v.ruleId));

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <header className="ink-header">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-[72px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <button className="ink-icon-btn md:hidden -ml-1.5" onClick={() => document.dispatchEvent(new CustomEvent("toggleMobileSidebar"))} aria-label="Menu"><Menu className="w-4 h-4" /></button>
              <h1 className="ink-title ink-grad">Overview</h1>
            </div>
            {<div className="min-w-0 overflow-x-auto no-scrollbar"><Seg value={source} onChange={v => setSource(v)} options={[["all", "All"], ["cfd", "CFD"], ["futures", "Futures"]] as const} /></div>}
            <div className="flex items-center gap-2 shrink-0">
              <button className="ink-btn" onClick={logTrade}><Plus className="w-3.5 h-3.5" /><span className="hidden sm:inline">Log trade</span></button>
              <div className="hidden md:block"><ThemeToggle /></div>
            </div>
          </div>
        </header>

        <CoachPanel open={coachOpen} onClose={() => setCoachOpen(false)} onExpand={() => navigate("/ai-engine")} coach={coach} asks={asks} />
        <AnimatePresence>
          {!coachOpen && unread && teaser && (
            <motion.button key="teaser" initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ ease: EASE, duration: 0.4 }} onClick={() => askCoach()}
              className="fixed z-50 bottom-[72px] right-5 sm:bottom-[84px] sm:right-7 max-w-[300px] text-left text-[12.5px] leading-relaxed px-3.5 py-3 rounded-2xl rounded-br-md cursor-pointer border ink-t2" style={{ background: "var(--i-overlay)", borderColor: "var(--i-line-2)", boxShadow: "0 12px 40px rgb(0 0 0 / .28)" }}>
              {teaser.length > 150 ? `${teaser.slice(0, 149).replace(/\s+\S*$/, "")}…` : teaser}
            </motion.button>
          )}
          {!coachOpen && all.length > 0 && (
            <motion.button key="ask" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ ease: EASE }} onClick={() => askCoach()}
              className="fixed z-50 bottom-5 right-5 sm:bottom-7 sm:right-7 h-11 pl-2.5 pr-4 rounded-full inline-flex items-center gap-2.5 text-[13px] cursor-pointer border" style={{ background: "var(--i-overlay)", borderColor: "var(--i-line-2)", boxShadow: "0 12px 40px rgb(0 0 0 / .28)", fontWeight: 500 }}>
              <Orb size={24} live={coach.busy || !!unread} /> {unread ? "Coach has a note" : "Ask coach"}
              {unread && <span aria-hidden className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full" style={{ background: "var(--i-violet)", boxShadow: "0 0 0 3px var(--i-overlay)" }} />}
            </motion.button>
          )}
        </AnimatePresence>

        <TradeModal isOpen={logOpen} onClose={() => setLogOpen(false)} onSubmit={async (t: any) => {
          // Everything the window collects is saved, the same as on the trades page
          await addTrade({
            accountId: t.accountId, date: t.date, symbol: t.symbol, action: t.action, size: t.size, result: t.result, isPositive: t.isPositive, pnl: t.pnl,
            entry: t.entry || "", exit: t.exit || "", duration: t.duration || "", tag: t.tag || "", tags: t.tags || [], session: t.session || "Else", confidence: t.confidence || "High", strategy: t.strategy || "",
            ...(t.commission != null ? { commission: t.commission } : {}), ...(t.proof ? { proof: t.proof } : {}),
          } as any);
        }} />

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-5">
          <AnimatePresence>
            {active.map(v => (
              <motion.div key={v.ruleId} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="ink-card px-4 py-3 flex items-center gap-3 text-[13px]">
                <Shield className="w-4 h-4 shrink-0" style={{ color: v.severity === "critical" ? DOWN : "var(--i-warn)" }} />
                <p className="ink-t2 flex-1 min-w-0"><span style={{ color: "var(--i-tx)", fontWeight: 500 }}>{v.ruleName}.</span> {v.detail}</p>
                <button className="ink-icon-btn" onClick={() => setDismissed(d => new Set(d).add(v.ruleId))} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
              </motion.div>
            ))}
          </AnimatePresence>

          <Rise className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="ink-chip">{format(now, "EEEE, MMM d")}</span>
              <h2 className="text-[30px] sm:text-[40px] leading-[1.22] mt-3"><span className="ink-grad">Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {name}.</span><br />
                <span className="ink-t3">{scoped.length === 0 ? (modeName ? `No ${modeName} trades yet.` : "Let's log your first trade.") : todayRows.length ? <>Today you're <span className={tone(todayNet)}>{todayNet >= 0 ? "up" : "down"} {money(Math.abs(todayNet), 0).replace("+", "")}</span>.</> : last7 ? <>Last 7 days: <span className={tone(last7)}>{money(last7, 0)}</span>.</> : "No trades this week yet."}</span></h2>
            </div>
            {scoped.length > 0 && <Seg value={range} onChange={v => setRange(v)} options={RANGES} />}
          </Rise>

          {scoped.length === 0 ? (
            <Rise i={1} key={src} className="ink-card py-14 px-6 text-center">
              <EmptyArt size={150} />
              <h3 className="text-[17px]">{modeName ? `No ${modeName} trades yet` : "Your overview fills in from your trades"}</h3>
              <p className="text-[13px] ink-t3 mt-1.5 max-w-md mx-auto">{modeName ? `Log or import a ${modeName} trade and this view shows its equity, best days and where the money comes from.${all.length ? " Your other trades are under All." : ""}` : "Log a trade or import your broker file and this page shows your equity, your best days and where your money comes from."}</p>
              <div className="flex items-center justify-center gap-2 mt-5 flex-wrap">
                {src !== "futures" && <button className="ink-btn" onClick={() => setLogOpen(true)}><Plus className="w-3.5 h-3.5" /> Log a CFD trade</button>}
                {src !== "cfd" && <button className={src === "futures" ? "ink-btn" : "ink-btn-ghost"} onClick={() => navigate("/futures")}>Open Futures journal</button>}
                {modeName && all.length > 0 && <button className="ink-btn-ghost" onClick={() => setSource("all")}>Show all trades</button>}
              </div>
            </Rise>
          ) : (
            <>
              {/* Equity + today */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Rise i={1} className={`ink-card ink-hero lg:col-span-2 overflow-hidden ${s.n ? (s.net >= 0 ? "ink-hero-up" : "ink-hero-down") : ""}`}>
                  <div className="p-5 sm:p-6 pb-0">
                    <div className="flex items-baseline justify-between"><span className="ink-label">Net P&L{modeName ? ` · ${modeName}` : ""}</span><span className="text-[12px] ink-t3 ink-tnum">{hoverEq ? hoverEq.label : `${s.n} trade${s.n === 1 ? "" : "s"}`}</span></div>
                    <div className={`text-[44px] sm:text-[52px] ink-num leading-none mt-3 transition-colors duration-300 ${tone(shownEq)}`}><CountUp value={shownEq} format={v => money(v)} duration={hoverEq ? 0.35 : 0.6} /></div>
                    <div className="flex flex-wrap gap-2 mt-5">
                      <Kpi label="Win rate" value={`${s.winRate}%`} />
                      <Kpi label="Profit factor" value={s.pf} />
                      <Kpi label="Per trade" value={money(s.perTrade, 0)} cls={tone(s.perTrade)} />
                      <Kpi label="Avg win" value={money(s.avgWin, 0)} cls={s.avgWin ? "ink-up" : ""} />
                      <Kpi label="Avg loss" value={s.avgLoss ? money(-s.avgLoss, 0) : "$0"} cls={s.avgLoss ? "ink-down" : ""} />
                      <Kpi label="Max drawdown" value={`-$${Math.round(s.dd).toLocaleString()}`} />
                      <Kpi label="Streak" value={s.streak === 0 ? "—" : `${Math.abs(s.streak)} ${s.streak > 0 ? "W" : "L"}`} cls={tone(s.streak)} />
                    </div>
                  </div>
                  <div className="mt-3">{s.equity.length > 1 ? <EquityChart data={s.equity} height={240} onHover={setHoverEq} /> : <div className="h-[240px]"><Nothing>No trades in this period</Nothing></div>}</div>
                </Rise>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-5">
                  <Rise i={2} className={`ink-card ink-hero p-5 sm:p-6 overflow-hidden ${todayRows.length ? (todayNet >= 0 ? "ink-hero-up" : "ink-hero-down") : ""}`}>
                    <span className="ink-label">Today</span>
                    <div className={`text-[32px] ink-num leading-none mt-3 ${todayRows.length ? tone(todayNet) : "ink-t4"}`}>{todayRows.length ? <CountUp value={todayNet} format={v => money(v)} /> : "$0.00"}</div>
                    <p className="text-[12px] ink-t3 mt-2.5">{todayRows.length ? `${todayRows.length} trade${todayRows.length === 1 ? "" : "s"} · ${todayRows.filter(t => t.pnl > 0).length} won` : "No trades yet today."}</p>
                    <button className="ink-btn-ghost ink-btn-sm mt-4" onClick={() => navigate(src === "futures" || (src === "all" && fut.length && !cfd.length) ? "/futures" : src === "cfd" || !fut.length ? "/trades" : "/calendar")}>Open journal <ArrowUpRight className="w-3 h-3" /></button>
                  </Rise>
                  <Card i={3} title="This week" right={<span className={`ink-num ${tone(weekNet)}`}>{weekNet ? money(weekNet, 0) : "—"}</span>}>
                    <Cols data={week.map(d => ({ label: format(d, "EEEEE"), tip: format(d, "EEE, MMM d"), value: allDays.get(dk(d))?.pnl || 0 }))} height={104} />
                  </Card>
                </div>
              </div>

              {/* The coach's review of the last trading day */}
              {(review.day || review.tradedToday) && (
                <Rise i={3} className="ink-card p-5 sm:p-6">
                  <div className="flex items-center gap-3 flex-wrap">
                    <Orb size={26} live={review.busy} />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] leading-tight">Daily review{modeName ? ` · ${modeName}` : ""}</h3>
                      <p className="text-[11.5px] ink-t3 mt-0.5">{review.busy ? "Writing it now" : review.label ? `${review.label}${review.isToday ? ", so far" : ""}` : "Written by your coach after each trading day"}</p>
                    </div>
                    {review.tradedToday && !review.isToday && <button className="ink-btn-ghost ink-btn-sm" disabled={review.busy} onClick={review.reviewToday}>Review today so far</button>}
                    {review.isToday && <button className="ink-btn-ghost ink-btn-sm" disabled={review.busy} onClick={review.showLast}>Last full day</button>}
                  </div>
                  <div className="mt-4 text-[13.5px] leading-relaxed ink-t2">
                    {review.busy ? <div className="space-y-2.5"><div className="ink-skel h-14" /><div className="ink-skel h-4 w-4/5" /><div className="ink-skel h-4 w-3/5" /></div>
                      : review.error ? <div className="flex items-center gap-3 flex-wrap"><span style={{ color: "var(--i-warn)" }}>{review.error}</span><button className="ink-btn-ghost ink-btn-sm" onClick={review.retry}>Try again</button></div>
                      : review.text ? <Answer text={review.text} onPick={q => askCoach(q)} live busy={coach.busy} />
                      : <span className="ink-t3">Your first review appears here the day after you trade.</span>}
                  </div>
                </Rise>
              )}

              {/* What stands out + coach */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Card i={3} className="lg:col-span-2" title="What stands out" right={insights.length ? "Tap one to ask the coach" : undefined}>
                  {insights.length === 0 ? <Nothing>Patterns show up here after a few more trades</Nothing> : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                      {insights.slice(0, 6).map(it => (
                        <button key={it.id} onClick={() => askCoach(it.ask)} className="ink-well group relative flex flex-col items-stretch justify-start text-left p-3.5 cursor-pointer overflow-hidden transition-colors hover:border-[var(--i-line-2)]">
                          <span className="absolute -top-8 -right-8 w-20 h-20 rounded-full pointer-events-none" style={{ background: TONE[it.tone], filter: "blur(26px)", opacity: 0.16 }} />
                          <span className="flex items-center gap-2 text-[12px] ink-t2"><i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: TONE[it.tone] }} /><span className="truncate">{it.label}</span></span>
                          <span className={`block text-[21px] ink-num leading-none mt-2.5 ${it.tone === "good" ? "ink-up" : ""}`} style={it.tone === "warn" ? { color: /^-/.test(it.value) ? "var(--i-down)" : "var(--i-warn)" } : undefined}>{it.value}</span>
                          <span className="block text-[11.5px] ink-t3 leading-snug mt-2">{it.detail}</span>
                          <ArrowUpRight className="absolute top-3 right-3 w-3.5 h-3.5 ink-t4 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </button>
                      ))}
                    </div>
                  )}
                </Card>

                <Rise i={4} className="ink-card ink-hero ink-hero-up overflow-hidden p-5 sm:p-6 flex flex-col">
                  <div className="flex items-center gap-3">
                    <Orb size={34} live />
                    <div className="min-w-0"><h3 className="text-[15px] leading-tight">Coach</h3><p className="text-[11.5px] ink-t3 mt-0.5">Knows all {coach.rows.length} of your trades</p></div>
                  </div>
                  <p className="text-[13.5px] ink-t2 leading-relaxed mt-4 flex-1">
                    {lastAnswer ? <><span className="ink-label block mb-1.5">Last answer</span>{lastText.slice(0, 190)}{lastText.length > 190 ? "…" : ""}</>
                      : lead ? <><span style={{ color: "var(--i-tx)", fontWeight: 500 }}>{lead.label}: {lead.value}.</span> {lead.detail} <span className="ink-t3 block mt-2">Ask me why, or anything else about your trading.</span></>
                      : "Ask me anything about your trades, your habits or your accounts."}
                  </p>
                  <form className="mt-4 flex items-center gap-2 rounded-full pl-4 pr-1.5 h-11 border" style={{ background: "var(--i-raised)", borderColor: "var(--i-line)" }} onSubmit={e => { e.preventDefault(); askCoach(ask); }}>
                    <input value={ask} onChange={e => setAsk(e.target.value)} placeholder="Ask your coach…" aria-label="Ask your coach" className="flex-1 min-w-0 bg-transparent outline-none text-[13.5px] placeholder:text-[var(--i-tx-4)]" style={{ color: "var(--i-tx)" }} />
                    <button type="submit" aria-label="Ask" className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style={{ background: "var(--i-cta)", color: "var(--i-cta-tx)" }}><ArrowUp className="w-4 h-4" /></button>
                  </form>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {(lastAnswer ? [["Continue the chat", ""]] : DEFAULT_ASKS.slice(0, 2).map(a => [a, a])).map(([label, q]) => <button key={label} onClick={() => askCoach(q)} className="ink-chip cursor-pointer hover:opacity-80">{label}</button>)}
                  </div>
                </Rise>
              </div>

              {/* When you trade */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <BreakdownCard i={5} title="By weekday" data={weekdays} onPick={d => askCoach(`How do I trade on ${d.long}s? Show the numbers.`)} />
                <BreakdownCard i={5} title="By hour" hint="entry time" data={hours} onPick={d => askCoach(`How do I trade around ${d.long}? Show the numbers.`)} />
                <BreakdownCard i={6} className="md:col-span-2 lg:col-span-1" title="By session" kind="rows" data={sessions} empty="Add a session to your trades to see this" onPick={d => askCoach(`How do I trade the ${d.label} session? Show the numbers.`)} />
              </div>

              {/* Split + calendar */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <Card i={4} title="Wins and losses">
                  <div className="flex items-center gap-5 h-full">
                    <Donut parts={[{ value: s.wins, color: UP }, { value: s.losses, color: DOWN }, { value: s.flat, color: "var(--i-tx-4)" }]} center={`${s.winRate}%`} sub="win rate" />
                    <div className="flex-1 space-y-2.5 min-w-0">
                      <Key color={UP} label={`${s.wins} wins`} value={money(s.avgWin, 0)} />
                      <Key color={DOWN} label={`${s.losses} losses`} value={s.avgLoss ? money(-s.avgLoss, 0) : "$0"} />
                      <div className="pt-2.5 border-t" style={{ borderColor: "var(--i-line)" }}><Key color="var(--i-tx-4)" label="Avg win ÷ loss" value={s.avgLoss > 0 ? `${(s.avgWin / s.avgLoss).toFixed(2)}×` : "—"} /></div>
                    </div>
                  </div>
                </Card>
                <Card i={5} title="Long vs short">
                  <div className="flex items-center gap-5 h-full">
                    <Donut parts={[{ value: s.longs.n, color: "var(--i-tx)" }, { value: s.shorts.n, color: "var(--i-tx-4)" }]} center={`${s.n ? Math.round((s.longs.n / s.n) * 100) : 0}%`} sub="long" />
                    <div className="flex-1 space-y-2.5 min-w-0">
                      <Key color="var(--i-tx)" label={`Long · ${s.longs.wr}%`} value={money(s.longs.net, 0)} />
                      <Key color="var(--i-tx-4)" label={`Short · ${s.shorts.wr}%`} value={money(s.shorts.net, 0)} />
                      <div className="pt-2.5 border-t text-[12px] ink-t3" style={{ borderColor: "var(--i-line)" }}>{s.longs.n && s.shorts.n ? `${s.longs.net >= s.shorts.net ? "Longs" : "Shorts"} are paying more.` : "One-sided so far."}</div>
                    </div>
                  </div>
                </Card>
                <Card i={6} className="md:col-span-2 lg:col-span-1" title={format(month, "MMMM yyyy")} right={<div className="flex items-center gap-1"><span className={`ink-num mr-1 ${tone(monthNet)}`}>{monthNet ? money(monthNet, 0) : ""}</span><button className="ink-icon-btn" onClick={() => setMonth(subMonths(month, 1))} aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button><button className="ink-icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><ChevronRight className="w-4 h-4" /></button></div>}>
                  <div className="grid grid-cols-7 gap-1">
                    {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="ink-label text-center pb-1">{d}</span>)}
                    {monthDays.map(d => {
                      const v = allDays.get(dk(d)); const inMonth = d.getMonth() === month.getMonth();
                      const pct = v ? Math.round(16 + (Math.abs(v.pnl) / maxDay) * 50) : 0; const c = v && v.pnl < 0 ? "--i-down" : "--i-up";
                      return (
                        <div key={dk(d)} title={v ? `${money(v.pnl)} · ${v.n} trade${v.n === 1 ? "" : "s"}` : format(d, "MMM d")} className="h-9 rounded-lg flex flex-col items-center justify-center leading-none"
                          style={{ opacity: inMonth ? 1 : 0.25, color: v ? "var(--i-tx)" : "var(--i-tx-3)", background: v ? `linear-gradient(155deg, color-mix(in srgb, var(${c}) ${Math.round(pct * 1.35)}%, transparent), color-mix(in srgb, var(${c}) ${Math.round(pct * 0.4)}%, transparent))` : "var(--i-raised)", border: `1px solid ${isSameDay(d, now) ? "var(--i-line-2)" : "transparent"}` }}>
                          <span className="text-[11px] ink-tnum">{format(d, "d")}</span>
                          {v && <span className="text-[8.5px] ink-tnum mt-0.5" style={{ opacity: 0.8 }}>{short(v.pnl)}</span>}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>

              {/* Daily + symbols */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Card i={7} className="lg:col-span-2" title="Daily P&L" right={daily.length ? `${green} green · ${daily.length - green} red` : undefined}>
                  {daily.length ? <Cols data={daily} height={190} labels={daily.length <= 31} /> : <Nothing />}
                </Card>
                <Card i={8} title="Where it comes from">
                  {s.symbols.length ? <HBars labelW={84} data={s.symbols.map(([k, v]) => ({ label: k, value: v }))} /> : <Nothing />}
                </Card>
              </div>

              {/* Recent + accounts */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Rise i={9} className="ink-card lg:col-span-2 overflow-hidden">
                  <div className="flex items-center justify-between px-5 sm:px-6 pt-5 pb-3"><h3 className="text-[14px]">Latest trades</h3><button className="text-[12px] ink-t3 inline-flex items-center gap-1 cursor-pointer hover:opacity-80" onClick={() => navigate(src === "futures" || !cfd.length ? "/futures" : "/trades")}>See all <ArrowUpRight className="w-3 h-3" /></button></div>
                  {recent.length === 0 && <div className="pb-6"><Nothing>No trades in this period</Nothing></div>}
                  {recent.map(t => {
                    const c = t.pnl > 0 ? UP : t.pnl < 0 ? DOWN : "var(--i-tx-4)";
                    return (
                      <div key={t.id} onClick={() => open(t)} className="ink-row relative flex items-center gap-3 px-5 sm:px-6 py-3 border-t cursor-pointer" style={{ borderColor: "var(--i-line)" }}>
                        <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full" style={{ background: grad(c, "bottom") }} />
                        <span className="text-[12px] ink-t3 ink-tnum w-[44px] sm:w-[88px] shrink-0"><span className="hidden sm:inline">{format(t.at, "MMM d · ")}</span>{format(t.at, "HH:mm")}</span>
                        <span className="text-[13px] min-w-0 truncate" style={{ fontWeight: 600 }}>{t.symbol}</span>
                        <span className={`ink-chip ${t.long ? "ink-chip-up" : "ink-chip-down"}`}>{t.long ? "Long" : "Short"}</span>
                        {both && src === "all" && <span className="ink-chip hidden sm:inline-flex">{t.src === "cfd" ? "CFD" : "Futures"}</span>}
                        <span className="flex-1" />
                        <span className="text-right w-[92px] sm:w-[120px] shrink-0">
                          <span className={`block text-[14px] ink-num ${tone(t.pnl)}`}>{money(t.pnl)}</span>
                          <span className="block h-[3px] rounded-full mt-1.5 ml-auto" style={{ width: `${Math.max(4, (Math.abs(t.pnl) / maxAbs) * 100)}%`, background: grad(c, "left") }} />
                        </span>
                      </div>
                    );
                  })}
                </Rise>

                <Card i={10} title="Accounts" right={<button className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80" onClick={() => navigate("/accounts")}>Manage <ArrowUpRight className="w-3 h-3" /></button>}>
                  {shownCfdAccounts.length + shownFutAccounts.length === 0 ? <Nothing>Add an account to track its balance and limits</Nothing> : (
                    <div className="space-y-2.5">
                      {shownFutAccounts.map(a => {
                        const r = accountRisk(a, fut); const lim = hasLimits(a);
                        const col = r.status === "ok" ? UP : r.status === "warn" ? "var(--i-warn)" : DOWN;
                        return (
                          <button key={a.id} onClick={() => navigate("/futures")} className="ink-well w-full text-left px-3.5 py-3 cursor-pointer">
                            <span className="flex items-center justify-between gap-2"><span className="text-[13px] truncate inline-flex items-center gap-2" style={{ fontWeight: 500 }}>{lim && <i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: col }} />}{a.name}</span><span className="ink-chip shrink-0">Futures</span></span>
                            <span className="flex items-baseline justify-between gap-2 mt-1.5"><span className="text-[17px] ink-num">${r.balance.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span><span className={`text-[12px] ink-tnum ${tone(r.totalPnl)}`}>{money(r.totalPnl, 0)}</span></span>
                            {r.room != null && a.maxDrawdown ? <><span className="ink-track block mt-2.5"><span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, r.room / a.maxDrawdown)) * 100}%`, background: grad(col, "right") }} /></span><span className="block text-[11px] ink-t3 ink-tnum mt-1.5">{r.room > 0 ? `$${Math.round(r.room).toLocaleString()} drawdown room` : "Drawdown breached"}</span></> : null}
                          </button>
                        );
                      })}
                      {shownCfdAccounts.slice(0, 4).map(a => {
                        const pnl = cfd.filter(t => t.accountId === a.id).reduce((x, t) => x + (Number(t.pnl) || 0), 0);
                        return (
                          <button key={a.id} onClick={() => navigate("/accounts")} className="ink-well w-full text-left px-3.5 py-3 cursor-pointer">
                            <span className="flex items-center justify-between gap-2"><span className="text-[13px] truncate" style={{ fontWeight: 500 }}>{a.name}</span><span className="ink-chip shrink-0">{a.firm || "CFD"}</span></span>
                            <span className="flex items-baseline justify-between gap-2 mt-1.5"><span className="text-[17px] ink-num">${((Number(a.initialCapital) || 0) + pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span><span className={`text-[12px] ink-tnum ${tone(pnl)}`}>{money(pnl, 0)}</span></span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </div>
            </>
          )}
        </main>
      </div>
    </MotionConfig>
  );
}
