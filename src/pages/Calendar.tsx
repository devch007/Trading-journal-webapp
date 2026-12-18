import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { ChevronLeft, ChevronRight, ArrowUpRight, Sparkles } from "lucide-react";
import { format } from "date-fns";
import "../styles/ink.css";
import { ThemeToggle } from "../components/ThemeToggle";
import { useTrades } from "../hooks/useTrades";
import { useFuturesTrades } from "../hooks/useFuturesTrades";
import { useFuturesAccounts } from "../hooks/useFuturesAccounts";
import { useFuturesAccountStatus } from "../hooks/useFuturesAccountStatus";
import { useAccountContext } from "../contexts/AccountContext";
import { normalize, type CoachTrade } from "../lib/coachContext";
import { buildMonth, intensity, compactMoney, type DayCell } from "../lib/calendarMath";
import { EASE, money, tone, Rise, CountUp, Seg, PageHeader, Modal, SideChip } from "../components/futures/ui";

type Source = "all" | "cfd" | "futures";
type Day = DayCell<CoachTrade>;
/** "all", every "active" or "inactive" account, or one account as "cfd:<id>" / "futures:<id>" */
type AccountPick = string;
type Status = "active" | "passed" | "failed";
interface AccountOpt { key: string; src: "cfd" | "futures"; id: string; name: string; status: Status }

const STATUS_LABEL: Record<Status, string> = { active: "Active", passed: "Passed", failed: "Failed" };
const STATUS_CHIP: Record<Status, string> = { active: "", passed: "ink-chip-up", failed: "ink-chip-down" };

const SOURCES = [["all", "Everything"], ["cfd", "CFD"], ["futures", "Futures"]] as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const dayColor = (net: number) => (net > 0 ? "var(--i-up)" : net < 0 ? "var(--i-down)" : "var(--i-tx-4)");
/** Cell fill: stronger the closer the day is to the month's biggest day */
const dayFill = (net: number, maxAbs: number) => {
  if (!net) return "var(--i-chip)";
  const pct = Math.round(14 + intensity(net, maxAbs) * 46);
  const c = dayColor(net);
  return `linear-gradient(155deg, color-mix(in srgb, ${c} ${Math.round(pct * 1.3)}%, transparent), color-mix(in srgb, ${c} ${Math.round(pct * 0.4)}%, transparent))`;
};

/** Every trade from both journals on one month grid */
export function Calendar() {
  const navigate = useNavigate();
  const { trades: cfd, loading: cfdLoading } = useTrades();
  const { trades: fut, loading: futLoading } = useFuturesTrades();
  const { accounts: cfdAccounts } = useAccountContext();
  const { accounts: futAccounts } = useFuturesAccounts();
  const { closed } = useFuturesAccountStatus();

  const [source, setSource] = useState<Source>("all");
  const [pick, setPick] = useState<AccountPick>("all");
  const [cursor, setCursor] = useState(() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; });
  const [dir, setDir] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const all = useMemo(() => normalize({ cfd, fut, cfdAccounts, futAccounts }), [cfd, fut, cfdAccounts, futAccounts]);
  // Every account with its state: futures accounts can be closed as passed or failed, CFD accounts stay active
  const accountOpts = useMemo<AccountOpt[]>(() => [
    ...cfdAccounts.map(a => ({ key: `cfd:${a.id}`, src: "cfd" as const, id: a.id, name: a.name, status: "active" as Status })),
    ...futAccounts.map(a => ({ key: `futures:${a.id}`, src: "futures" as const, id: a.id, name: a.name, status: (closed[a.id]?.status || "active") as Status })),
  ], [cfdAccounts, futAccounts, closed]);
  const shownOpts = source === "all" ? accountOpts : accountOpts.filter(o => o.src === source);
  const activeOpts = shownOpts.filter(o => o.status === "active"), inactiveOpts = shownOpts.filter(o => o.status !== "active");
  const both = source === "all" && cfdAccounts.length > 0 && futAccounts.length > 0;
  // A pick that the source switch or a deleted account ruled out falls back to every account
  const picked = pick.includes(":") ? shownOpts.find(o => o.key === pick) || null : null;
  const scope: AccountPick = pick.includes(":") ? (picked ? pick : "all") : pick;

  const rows = useMemo(() => {
    const bySrc = source === "all" ? all : all.filter(t => t.src === source);
    if (scope === "all") return bySrc;
    const state = new Map(accountOpts.map(o => [`${o.src}:${o.id}`, o.status]));
    const of = (t: CoachTrade) => (t.accountId ? state.get(`${t.src}:${t.accountId}`) : undefined);
    if (scope === "active") return bySrc.filter(t => (of(t) || "active") === "active");
    if (scope === "inactive") return bySrc.filter(t => { const st = of(t); return st === "passed" || st === "failed"; });
    return bySrc.filter(t => `${t.src}:${t.accountId}` === scope);
  }, [all, source, scope, accountOpts]);
  const scopeLabel = picked ? picked.name : scope === "active" ? "active accounts" : scope === "inactive" ? "passed and failed accounts" : null;
  const now = new Date();
  const todayKey = format(now, "yyyy-MM-dd");
  const grid = useMemo(() => buildMonth(cursor.y, cursor.m, rows, new Date()), [cursor, rows, todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = grid.summary;
  const monthDate = new Date(grid.year, grid.month, 1);
  const monthKey = `${grid.year}-${grid.month}`;
  const onThisMonth = grid.year === now.getFullYear() && grid.month === now.getMonth();
  const loading = (cfdLoading || futLoading) && all.length === 0;

  const move = (by: number) => { setDir(by); setCursor(c => { const d = new Date(c.y, c.m + by, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };
  const goToday = () => { const before = grid.year * 12 + grid.month, after = now.getFullYear() * 12 + now.getMonth(); setDir(Math.sign(after - before)); setCursor({ y: now.getFullYear(), m: now.getMonth() }); };

  // The open day is looked up fresh so it follows the source switch and new data
  const openDay = useMemo<Day | null>(() => {
    if (!openKey) return null;
    for (const w of grid.weeks) for (const d of w.days) if (d.key === openKey) return d;
    return null;
  }, [openKey, grid]);
  // Keep the last day on screen while the dialog fades out
  const [lastDay, setLastDay] = useState<Day | null>(null);
  if (openDay && openDay !== lastDay) setLastDay(openDay);
  const shown = openDay || lastDay;

  const tiles: { label: string; value: React.ReactNode; sub?: string; cls?: string; day?: Day | null }[] = [
    { label: "Trading days", value: String(s.tradingDays), sub: plural(s.trades, "trade") },
    { label: "Green / red days", value: <><span className="ink-up">{s.greenDays}</span><span className="ink-t4"> / </span><span className="ink-down">{s.redDays}</span></>, sub: s.tradingDays ? `${Math.round((s.greenDays / s.tradingDays) * 100)}% green${s.flatDays ? ` · ${s.flatDays} flat` : ""}` : undefined },
    { label: "Best day", value: s.best ? money(s.best.net, 0) : "—", cls: s.best ? tone(s.best.net) : "ink-t4", sub: s.best ? format(s.best.date, "EEE, MMM d") : undefined, day: s.best },
    { label: "Worst day", value: s.worst ? money(s.worst.net, 0) : "—", cls: s.worst ? tone(s.worst.net) : "ink-t4", sub: s.worst ? format(s.worst.date, "EEE, MMM d") : undefined, day: s.worst },
    { label: "Average per day", value: s.tradingDays ? money(s.avgPerDay, 0) : "—", cls: s.tradingDays ? tone(s.avgPerDay) : "ink-t4", sub: s.tradingDays ? "per day traded" : undefined },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Calendar" sub="Every trade from both journals, day by day">
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>
        <main className="ink-page space-y-5">
          {/* Month and controls */}
          <Rise className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h2 key={monthKey} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: EASE }} className="text-[30px] sm:text-[40px] leading-none">
                  <span className="ink-grad">{format(monthDate, "MMMM")}</span> <span className="ink-t3">{format(monthDate, "yyyy")}</span>
                </motion.h2>
              </AnimatePresence>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Seg value={source} onChange={v => setSource(v)} options={SOURCES} />
              {accountOpts.length > 0 && (
                <select className="ink-input !w-auto min-w-0 max-w-[240px] !py-2 text-[13px]" aria-label="Account" value={scope} onChange={e => setPick(e.target.value)}>
                  <option value="all">All accounts</option>
                  <option value="active">All active accounts ({activeOpts.length})</option>
                  <option value="inactive" disabled={!inactiveOpts.length}>All inactive accounts ({inactiveOpts.length})</option>
                  {activeOpts.length > 0 && (
                    <optgroup label="Active">
                      {activeOpts.map(o => <option key={o.key} value={o.key}>{o.name}{both ? ` · ${o.src === "cfd" ? "CFD" : "Futures"}` : ""}</option>)}
                    </optgroup>
                  )}
                  {inactiveOpts.length > 0 && (
                    <optgroup label="Inactive · passed or failed">
                      {inactiveOpts.map(o => <option key={o.key} value={o.key}>{o.name} · {STATUS_LABEL[o.status]}</option>)}
                    </optgroup>
                  )}
                </select>
              )}
              <span className="flex-1 md:hidden" />
              <div className="flex items-center gap-1">
                <button className="ink-icon-btn" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
                <button className="ink-btn-ghost ink-btn-sm" onClick={goToday} disabled={onThisMonth}>Today</button>
                <button className="ink-icon-btn" onClick={() => move(1)} aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          </Rise>

          {/* Month summary */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <Rise i={1} className={`ink-card ink-hero ${s.net >= 0 ? "ink-hero-up" : "ink-hero-down"} overflow-hidden px-4 py-3.5 min-w-0 col-span-2 md:col-span-1`}>
              <div className="flex items-center gap-2 min-w-0">
                <div className="ink-label shrink-0">Net P&L</div>
                {picked && <span className={`ink-chip shrink-0 ${STATUS_CHIP[picked.status]}`} style={{ fontSize: 10 }}>{STATUS_LABEL[picked.status]}</span>}
              </div>
              <div className={`text-[32px] xl:text-[24px] 2xl:text-[30px] ink-num leading-tight mt-1 truncate ${tone(s.net)}`}><CountUp value={s.net} format={v => money(v)} /></div>
              <div className="text-[11px] ink-t3 mt-1 truncate">{scopeLabel ? `${scopeLabel} · ` : ""}{s.trades ? `${format(monthDate, "MMMM")} · after fees` : "No trades this month"}</div>
            </Rise>
            {tiles.map((x, i) => {
              const body = (
                <>
                  <div className="ink-label">{x.label}</div>
                  <div className={`text-[17px] sm:text-[19px] ink-num leading-tight mt-1.5 truncate ${x.cls || ""}`}>{x.value}</div>
                  <div className="text-[11px] ink-t3 ink-tnum mt-1 truncate">{x.sub || " "}</div>
                </>
              );
              return (
                <Rise key={x.label} i={1.5 + i * 0.5} className={`min-w-0 ${i === 4 ? "col-span-2 md:col-span-1" : ""}`}>
                  {x.day
                    ? <button type="button" className="ink-card ink-lift block w-full h-full text-left px-4 py-3.5 cursor-pointer" onClick={() => setOpenKey(x.day!.key)} title="Open this day">{body}</button>
                    : <div className="ink-card h-full px-4 py-3.5">{body}</div>}
                </Rise>
              );
            })}
          </div>

          {/* Grid */}
          <Rise i={4} className="ink-card p-3 sm:p-6 overflow-hidden">
            <div className="grid grid-cols-7 lg:grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.15fr)] gap-1 sm:gap-2 pb-2">
              {WEEKDAYS.map(d => <span key={d} className="ink-label text-center"><span className="sm:hidden">{d[0]}</span><span className="hidden sm:inline">{d}</span></span>)}
              <span className="ink-label text-right pr-3 hidden lg:block">Week</span>
            </div>
            {loading ? (
              <div className="space-y-1 sm:space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="ink-skel h-[52px] sm:h-[84px]" />)}</div>
            ) : (
              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.div key={`${monthKey}-${source}-${scope}`} custom={dir}
                  variants={{ enter: (d: number) => ({ opacity: 0, x: d * 14 }), show: { opacity: 1, x: 0 }, leave: (d: number) => ({ opacity: 0, x: d * -14 }) }}
                  initial="enter" animate="show" exit="leave" transition={{ duration: 0.22, ease: EASE }} className="space-y-1 sm:space-y-2">
                  {grid.weeks.map((w, wi) => (
                    <div key={wi} className="grid grid-cols-7 lg:grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.15fr)] gap-1 sm:gap-2">
                      {w.days.map(d => <DayButton key={d.key} d={d} maxAbs={s.maxAbs} onOpen={() => setOpenKey(d.key)} />)}
                      <div className="hidden lg:flex ink-well flex-col items-end justify-center px-3 min-w-0">
                        {w.n ? (
                          <>
                            <span className={`text-[14px] ink-num truncate max-w-full ${tone(w.net)}`}>{money(w.net, 0)}</span>
                            <span className="text-[10.5px] ink-t3 ink-tnum truncate max-w-full">{plural(w.n, "trade")} · {plural(w.tradingDays, "day")}</span>
                          </>
                        ) : <span className="text-[12px] ink-t4">—</span>}
                      </div>
                    </div>
                  ))}
                </motion.div>
              </AnimatePresence>
            )}
            <div className="flex items-center justify-between gap-3 pt-4 text-[11.5px] ink-t3">
              <span>{loading ? "Loading your trades" : all.length === 0 ? "Log or import a trade and it shows up here." : s.trades ? "Pick a day to see its trades." : `No ${source === "all" ? "" : source === "cfd" ? "CFD " : "futures "}trades${scopeLabel ? ` on ${scopeLabel}` : ""} in ${format(monthDate, "MMMM")}.`}</span>
              <span className="hidden sm:inline-flex items-center gap-1.5 shrink-0" aria-hidden>
                Bigger win
                {[1, 0.5, 0.15].map(v => <span key={v} className="w-3 h-3 rounded-[4px]" style={{ background: dayFill(v, 1) }} />)}
                {[0.15, 0.5, 1].map(v => <span key={v} className="w-3 h-3 rounded-[4px]" style={{ background: dayFill(-v, 1) }} />)}
                Bigger loss
              </span>
            </div>
          </Rise>
        </main>

        <DayPanel day={shown} open={!!openDay} source={source} scopeLabel={scopeLabel} onClose={() => setOpenKey(null)} go={navigate} />
      </div>
    </MotionConfig>
  );
}

/* ───────────────────────── Day cell ───────────────────────── */

function DayButton({ d, maxAbs, onOpen }: { d: Day; maxAbs: number; onOpen: () => void }) {
  const base = "relative h-[52px] sm:h-[84px] rounded-[10px] sm:rounded-xl min-w-0 flex flex-col text-left px-1.5 py-1.5 sm:px-2.5 sm:py-2";
  const ring = d.isToday ? "var(--i-tx-2)" : "transparent";
  const num = (
    <span className={`text-[11px] sm:text-[12px] ink-tnum leading-none inline-flex items-center gap-1 ${d.isToday ? "" : d.n && d.inMonth ? "ink-t2" : "ink-t3"}`} style={d.isToday ? { fontWeight: 600 } : undefined}>
      {format(d.date, "d")}
      {d.isToday && <span className="hidden sm:inline ink-label" style={{ fontSize: 9 }}>Today</span>}
    </span>
  );
  // Days from the months either side only hold the grid's shape
  if (!d.inMonth) return <div className={base} style={{ opacity: 0.3 }} aria-hidden>{num}</div>;
  if (!d.n) return <div className={base} style={{ background: "var(--i-raised)", border: `1px solid ${d.isToday ? ring : "var(--i-line)"}` }} aria-label={`${format(d.date, "EEEE, d MMMM")}, no trades`}>{num}</div>;
  return (
    <button type="button" onClick={onOpen} className={`${base} ink-press cursor-pointer`} style={{ background: dayFill(d.net, maxAbs), border: `1px solid ${d.isToday ? ring : `color-mix(in srgb, ${dayColor(d.net)} 22%, transparent)`}` }}
      aria-label={`${format(d.date, "EEEE, d MMMM")}, ${money(d.net)}, ${plural(d.n, "trade")}`} title={`${money(d.net)} · ${plural(d.n, "trade")}`}>
      {num}
      <span className="mt-auto min-w-0">
        <span className="block sm:hidden text-[10px] ink-num leading-none truncate" style={{ color: "var(--i-tx)" }}>{compactMoney(d.net)}</span>
        <span className="hidden sm:block text-[14px] ink-num leading-tight truncate" style={{ color: "var(--i-tx)" }}>{money(d.net, 0)}</span>
        <span className="hidden sm:block text-[10.5px] ink-tnum leading-tight truncate ink-t2">{plural(d.n, "trade")}</span>
      </span>
    </button>
  );
}

/* ───────────────────────── Day panel ───────────────────────── */

function DayPanel({ day, open, source, scopeLabel, onClose, go }: { day: Day | null; open: boolean; source: Source; scopeLabel: string | null; onClose: () => void; go: (to: string) => void }) {
  const trades = day?.trades || [];
  const hasCfd = trades.some(t => t.src === "cfd"), hasFut = trades.some(t => t.src === "futures");
  const both = hasCfd && hasFut;
  const fees = trades.reduce((a, t) => a + (t.fees || 0), 0);
  const ask = () => {
    if (!day) return;
    const kind = source === "cfd" ? "CFD trades" : source === "futures" ? "futures trades" : "trades";
    const scope = scopeLabel ? ` (${kind} on ${scopeLabel} only)` : source === "all" ? "" : ` (${kind} only)`;
    const q = `Review my trading on ${format(day.date, "EEEE, d MMMM yyyy")}${scope}: ${plural(day.n, "trade")}, net ${money(day.net)}, ${day.wins} won and ${day.losses} lost. What went well and what should I change?`;
    go("/ai-engine?ask=" + encodeURIComponent(q));
  };
  const totals: [string, string, string?][] = day ? [
    ["Net P&L", money(day.net), tone(day.net)],
    ["Trades", String(day.n)],
    ["Won / lost", `${day.wins} / ${day.losses}`],
    ["Fees", `$${fees.toFixed(2)}`],
  ] : [];
  return (
    <Modal open={open} onClose={onClose} width={560}
      title={day ? format(day.date, "EEEE, d MMMM") : ""}
      sub={day ? `${plural(day.n, "trade")}${both ? " across CFD and futures" : hasFut ? " · futures" : hasCfd ? " · CFD" : ""}` : undefined}
      footer={day && (
        <div className="flex items-center gap-2 flex-wrap justify-end w-full">
          <button className="ink-btn-ghost mr-auto" onClick={ask}><Sparkles className="w-3.5 h-3.5" /> Ask coach about this day</button>
          {hasCfd && <button className={hasFut ? "ink-btn-ghost" : "ink-btn"} onClick={() => go(`/trades?date=${day.key}`)}>{both ? "Open CFD journal" : "Open in journal"} <ArrowUpRight className="w-3.5 h-3.5" /></button>}
          {hasFut && <button className="ink-btn" onClick={() => go(`/futures?date=${day.key}`)}>{both ? "Open futures journal" : "Open in journal"} <ArrowUpRight className="w-3.5 h-3.5" /></button>}
        </div>
      )}>
      {day && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {totals.map(([l, v, c]) => (
              <div key={l} className="ink-well px-3 py-2.5 min-w-0"><div className="text-[11px] ink-t3">{l}</div><div className={`text-[15px] ink-num mt-0.5 truncate ${c || ""}`}>{v}</div></div>
            ))}
          </div>
          <div className="ink-well overflow-hidden">
            {trades.map((t, i) => (
              <div key={t.id} className={`flex items-center gap-2.5 px-3 py-2.5 ${i ? "border-t" : ""}`} style={{ borderColor: "var(--i-line)" }}>
                <span className="text-[12px] ink-t3 ink-tnum w-[38px] shrink-0">{format(t.at, "HH:mm")}</span>
                <span className="text-[13px] min-w-0 truncate" style={{ fontWeight: 600 }}>{t.symbol}</span>
                <SideChip direction={t.long ? "LONG" : "SHORT"} />
                {t.account && <span className="text-[11.5px] ink-t3 min-w-0 truncate hidden sm:inline">{t.account}</span>}
                <span className="ink-chip shrink-0">{t.src === "cfd" ? "CFD" : "Futures"}</span>
                <span className={`text-[13px] ink-num ml-auto shrink-0 ${tone(t.pnl) || "ink-t3"}`}>{money(t.pnl)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
