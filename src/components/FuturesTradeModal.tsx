import React, { useState, useEffect, useMemo } from "react";
import { X, Calculator, Shield, Target, Zap, ChevronDown, Info } from "lucide-react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { useAccountContext } from "../contexts/AccountContext";
import { useStrategies } from "../contexts/StrategyContext";
import { cn } from "../lib/utils";
import {
  FUTURES_CONTRACTS, FUTURES_CATEGORIES, FUTURES_SESSIONS, FUTURES_TIMEFRAMES, FUTURES_SETUPS,
  MARKET_CONDITIONS, getContractSpec, detectFuturesSession,
} from "../constants/futuresContracts";
import { calculateFuturesPnl, calculateRiskDollars, calculateRewardDollars, calculateRMultiple } from "../lib/futuresMath";
import type { FuturesTrade } from "../types/database";

interface FuturesTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (trade: any) => Promise<void> | void;
  trade?: FuturesTrade | null;
}

const fmtMoney = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FuturesTradeModal({ isOpen, onClose, onSubmit, trade }: FuturesTradeModalProps) {
  const { accounts, selectedAccountId } = useAccountContext();
  const { strategies } = useStrategies();

  const [accountId, setAccountId] = useState(selectedAccountId || "");
  const [entryDate, setEntryDate] = useState<Date | null>(new Date());
  const [exitDate, setExitDate] = useState<Date | null>(null);
  const [symbol, setSymbol] = useState("MES");
  const [customSymbol, setCustomSymbol] = useState("");
  const [contractMonth, setContractMonth] = useState("");
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>("LONG");
  const [contracts, setContracts] = useState("1");
  const [entry, setEntry] = useState("");
  const [exit, setExit] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [tickSize, setTickSize] = useState("");
  const [tickValue, setTickValue] = useState("");
  const [fees, setFees] = useState("");
  const [manualPnl, setManualPnl] = useState("");
  const [useManualPnl, setUseManualPnl] = useState(false);
  const [mae, setMae] = useState("");
  const [mfe, setMfe] = useState("");
  const [session, setSession] = useState<string>("NY Open");
  const [autoSession, setAutoSession] = useState(true);
  const [timeframe, setTimeframe] = useState("5m");
  const [setup, setSetup] = useState("");
  const [strategy, setStrategy] = useState("");
  const [marketCondition, setMarketCondition] = useState("");
  const [bias, setBias] = useState("Neutral");
  const [confidence, setConfidence] = useState<'High' | 'Medium' | 'Low'>("Medium");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [notes, setNotes] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  const firstAccountId = accounts[0]?.id || "";
  const isCustom = symbol === "__CUSTOM__";
  const effectiveSymbol = isCustom ? customSymbol.toUpperCase().trim() : symbol;
  const spec = getContractSpec(effectiveSymbol);

  // Reset / hydrate form
  useEffect(() => {
    if (!isOpen) return;
    if (trade) {
      const known = getContractSpec(trade.symbol);
      setAccountId(trade.accountId || selectedAccountId || firstAccountId);
      setEntryDate(trade.date ? new Date(trade.date) : new Date());
      setExitDate(trade.exitDate ? new Date(trade.exitDate) : null);
      setSymbol(known ? trade.symbol : "__CUSTOM__");
      setCustomSymbol(known ? "" : trade.symbol);
      setContractMonth(trade.contractMonth || "");
      setDirection(trade.direction || "LONG");
      setContracts(String(trade.contracts || 1));
      setEntry(trade.entry != null ? String(trade.entry) : "");
      setExit(trade.exit != null ? String(trade.exit) : "");
      setStopLoss(trade.stopLoss != null ? String(trade.stopLoss) : "");
      setTakeProfit(trade.takeProfit != null ? String(trade.takeProfit) : "");
      setTickSize(String(trade.tickSize ?? known?.tickSize ?? ""));
      setTickValue(String(trade.tickValue ?? known?.tickValue ?? ""));
      setFees(trade.fees != null ? String(trade.fees) : "");
      setManualPnl(String(trade.pnl ?? ""));
      setUseManualPnl(false);
      setMae(trade.mae != null ? String(trade.mae) : "");
      setMfe(trade.mfe != null ? String(trade.mfe) : "");
      setSession(trade.session || "NY Open");
      setAutoSession(false);
      setTimeframe(trade.timeframe || "5m");
      setSetup(trade.setup || "");
      setStrategy(trade.strategy || "");
      setMarketCondition(trade.marketCondition || "");
      setBias(trade.bias || "Neutral");
      setConfidence((trade.confidence as any) || "Medium");
      setTags(Array.isArray(trade.tags) ? trade.tags : []);
      setNotes(trade.notes || "");
      setShowAdvanced(Boolean(trade.mae || trade.mfe || trade.contractMonth));
    } else {
      const def = getContractSpec("MES")!;
      setAccountId(selectedAccountId || firstAccountId);
      setEntryDate(new Date());
      setExitDate(null);
      setSymbol("MES");
      setCustomSymbol("");
      setContractMonth("");
      setDirection("LONG");
      setContracts("1");
      setEntry(""); setExit(""); setStopLoss(""); setTakeProfit("");
      setTickSize(String(def.tickSize));
      setTickValue(String(def.tickValue));
      setFees(String(def.defaultFees));
      setManualPnl(""); setUseManualPnl(false);
      setMae(""); setMfe("");
      setSession(detectFuturesSession(new Date()));
      setAutoSession(true);
      setTimeframe("5m"); setSetup(""); setStrategy(""); setMarketCondition(""); setBias("Neutral");
      setConfidence("Medium"); setTags([]); setNotes(""); setShowAdvanced(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade, isOpen, selectedAccountId, firstAccountId]);

  // When symbol changes (new trade), pull spec defaults
  useEffect(() => {
    if (!isOpen || trade) return;
    if (spec) {
      setTickSize(String(spec.tickSize));
      setTickValue(String(spec.tickValue));
      setFees(prev => prev === "" ? String(spec.defaultFees * (parseInt(contracts) || 1)) : String(spec.defaultFees * (parseInt(contracts) || 1)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSymbol, isOpen]);

  // Fees scale with contracts for a new trade
  useEffect(() => {
    if (!isOpen || trade || !spec) return;
    setFees(String(Number((spec.defaultFees * (parseInt(contracts) || 1)).toFixed(2))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contracts]);

  // Auto-session from entry time
  useEffect(() => {
    if (autoSession && entryDate) setSession(detectFuturesSession(entryDate));
  }, [entryDate, autoSession]);

  const calc = useMemo(() => {
    const e = parseFloat(entry); const x = parseFloat(exit); const c = parseInt(contracts) || 0;
    const ts = parseFloat(tickSize) || undefined; const tv = parseFloat(tickValue) || undefined;
    const f = parseFloat(fees) || 0;
    const valid = !isNaN(e) && !isNaN(x) && c > 0;
    const pnl = valid ? calculateFuturesPnl({ symbol: effectiveSymbol, direction, entry: e, exit: x, contracts: c, fees: f, tickSize: ts, tickValue: tv }) : null;
    const sl = parseFloat(stopLoss); const tp = parseFloat(takeProfit);
    const risk = !isNaN(e) && !isNaN(sl) && c > 0 ? calculateRiskDollars(effectiveSymbol, direction, e, sl, c, ts, tv) : 0;
    const reward = !isNaN(e) && !isNaN(tp) && c > 0 ? calculateRewardDollars(effectiveSymbol, direction, e, tp, c, ts, tv) : 0;
    const plannedRR = risk > 0 && reward > 0 ? reward / risk : 0;
    const netForR = useManualPnl ? (parseFloat(manualPnl) || 0) : (pnl?.netPnl ?? 0);
    const r = calculateRMultiple(netForR, risk);
    const stopWrongSide = !isNaN(e) && !isNaN(sl) && ((direction === 'LONG' && sl >= e) || (direction === 'SHORT' && sl <= e));
    const durationMinutes = entryDate && exitDate ? Math.max(0, Math.round((exitDate.getTime() - entryDate.getTime()) / 60000)) : null;
    return { pnl, risk, reward, plannedRR, r, stopWrongSide, durationMinutes, netForR };
  }, [entry, exit, contracts, tickSize, tickValue, fees, effectiveSymbol, direction, stopLoss, takeProfit, useManualPnl, manualPnl, entryDate, exitDate]);

  if (!isOpen) return null;

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && tagInput.trim()) {
      e.preventDefault();
      const t = tagInput.trim().toUpperCase();
      if (!tags.includes(t)) setTags([...tags, t]);
      setTagInput("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSymbol) return;
    const e0 = parseFloat(entry); const x0 = parseFloat(exit); const c = parseInt(contracts) || 1;
    if (isNaN(e0) || isNaN(x0)) return;
    const ts = parseFloat(tickSize) || spec?.tickSize || 0.25;
    const tv = parseFloat(tickValue) || spec?.tickValue || 12.5;
    const f = parseFloat(fees) || 0;
    const computed = calculateFuturesPnl({ symbol: effectiveSymbol, direction, entry: e0, exit: x0, contracts: c, fees: f, tickSize: ts, tickValue: tv });
    const net = useManualPnl && manualPnl !== "" ? parseFloat(manualPnl) : computed.netPnl;

    const payload: any = {
      accountId: accountId || null,
      date: (entryDate || new Date()).toISOString(),
      exitDate: exitDate ? exitDate.toISOString() : null,
      symbol: effectiveSymbol,
      contractMonth: contractMonth || null,
      direction,
      contracts: c,
      entry: e0,
      exit: x0,
      stopLoss: stopLoss !== "" ? parseFloat(stopLoss) : null,
      takeProfit: takeProfit !== "" ? parseFloat(takeProfit) : null,
      tickSize: ts,
      tickValue: tv,
      ticks: computed.ticks,
      points: computed.points,
      grossPnl: useManualPnl && manualPnl !== "" ? Number((net + f).toFixed(2)) : computed.grossPnl,
      fees: f,
      pnl: Number(net.toFixed(2)),
      isPositive: net >= 0,
      riskDollars: calc.risk > 0 ? calc.risk : null,
      rMultiple: calc.risk > 0 ? calculateRMultiple(net, calc.risk) : null,
      mae: mae !== "" ? parseFloat(mae) : null,
      mfe: mfe !== "" ? parseFloat(mfe) : null,
      durationMinutes: calc.durationMinutes,
      session,
      timeframe: timeframe || null,
      setup: setup || null,
      strategy: strategy || null,
      marketCondition: marketCondition || null,
      bias: bias || null,
      confidence,
      tags,
      notes: notes || null,
    };
    if (trade) payload.id = trade.id;

    try {
      setSaving(true);
      await onSubmit(payload);
      onClose();
    } catch (err: any) {
      alert(`Could not save trade: ${err?.message || 'Unknown error'}\n\nIf this is the first futures trade, make sure the futures_trades table exists (see supabase/migrations/20261205_futures_journal.sql).`);
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "w-full bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-2xl px-3.5 py-2.5 text-xs text-gray-900 dark:text-white placeholder:text-gray-400 font-semibold focus:outline-none focus:ring-1 focus:ring-black/10 dark:focus:ring-white/20 transition-all shadow-2xs";
  const labelClass = "text-xs font-semibold text-gray-900 dark:text-white block mb-1";
  const hintClass = "text-[10px] text-gray-400 font-medium";

  const netPreview = useManualPnl ? (parseFloat(manualPnl) || 0) : (calc.pnl?.netPnl ?? 0);
  const previewPositive = netPreview >= 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/40 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-white dark:bg-[#16181f] w-full max-w-3xl rounded-3xl border border-gray-200/90 dark:border-neutral-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex justify-between items-center px-6 py-5 border-b border-gray-100 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">{trade ? 'Edit Futures Trade' : 'Log Futures Trade'}</h2>
              <p className="text-xs text-gray-400">Tick-accurate P&L, risk, R-multiple and setup intelligence</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto no-scrollbar">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px]">
            {/* ── Left: Form ── */}
            <div className="p-6 flex flex-col gap-4 border-b lg:border-b-0 lg:border-r border-gray-100 dark:border-neutral-800">
              {/* Account + Entry/Exit time */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {accounts.length > 0 && (
                  <div>
                    <label className={labelClass}>Account</label>
                    <select value={accountId} onChange={e => setAccountId(e.target.value)} className={inputClass}>
                      <option value="">— None —</option>
                      {accounts.filter(a => a.status === 'ACTIVE').map(a => (
                        <option key={a.id} value={a.id}>{a.firm} — {a.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={accounts.length > 0 ? "" : "sm:col-span-1"}>
                  <label className={labelClass}>Entry Time</label>
                  <DatePicker selected={entryDate} onChange={d => setEntryDate(d)} showTimeSelect timeIntervals={1} timeFormat="HH:mm" dateFormat="MMM d, yyyy HH:mm" className={inputClass} wrapperClassName="w-full" />
                </div>
                <div>
                  <label className={labelClass}>Exit Time <span className="text-gray-400 font-normal">(optional)</span></label>
                  <DatePicker selected={exitDate} onChange={d => setExitDate(d)} showTimeSelect timeIntervals={1} timeFormat="HH:mm" dateFormat="MMM d, yyyy HH:mm" className={inputClass} wrapperClassName="w-full" placeholderText="Auto duration" isClearable />
                </div>
              </div>

              {/* Symbol + Direction */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Contract</label>
                  <select value={symbol} onChange={e => setSymbol(e.target.value)} className={inputClass}>
                    {FUTURES_CATEGORIES.map(cat => (
                      <optgroup key={cat} label={cat}>
                        {FUTURES_CONTRACTS.filter(c => c.category === cat).map(c => (
                          <option key={c.symbol} value={c.symbol}>{c.symbol} — {c.name}</option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="__CUSTOM__">Custom symbol…</option>
                  </select>
                  {isCustom && (
                    <input type="text" value={customSymbol} onChange={e => setCustomSymbol(e.target.value)} placeholder="e.g. FESX" className={cn(inputClass, "mt-2 uppercase")} required />
                  )}
                  {spec && <p className={cn(hintClass, "mt-1")}>{spec.exchange} · tick {spec.tickSize} = ${spec.tickValue} · {spec.rth}</p>}
                </div>
                <div>
                  <label className={labelClass}>Direction</label>
                  <div className="flex bg-gray-100 dark:bg-neutral-800 p-1 rounded-2xl gap-1">
                    <button type="button" onClick={() => setDirection("LONG")} className={cn("flex-1 py-2 rounded-xl text-xs font-bold transition-all", direction === "LONG" ? "bg-emerald-600 text-white shadow-xs" : "text-gray-500 hover:text-gray-900 dark:hover:text-white")}>LONG</button>
                    <button type="button" onClick={() => setDirection("SHORT")} className={cn("flex-1 py-2 rounded-xl text-xs font-bold transition-all", direction === "SHORT" ? "bg-rose-600 text-white shadow-xs" : "text-gray-500 hover:text-gray-900 dark:hover:text-white")}>SHORT</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <input type="number" min="1" step="1" value={contracts} onChange={e => setContracts(e.target.value)} className={inputClass} placeholder="Contracts" required />
                    <input type="text" value={contractMonth} onChange={e => setContractMonth(e.target.value.toUpperCase())} className={inputClass} placeholder="Month e.g. Z25" />
                  </div>
                </div>
              </div>

              {/* Prices */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelClass}>Entry</label>
                  <input type="number" step="any" value={entry} onChange={e => setEntry(e.target.value)} className={inputClass} placeholder="5000.25" required />
                </div>
                <div>
                  <label className={labelClass}>Exit</label>
                  <input type="number" step="any" value={exit} onChange={e => setExit(e.target.value)} className={inputClass} placeholder="5004.50" required />
                </div>
                <div>
                  <label className={labelClass}><span className="inline-flex items-center gap-1"><Shield className="w-3 h-3 text-rose-500" /> Stop</span></label>
                  <input type="number" step="any" value={stopLoss} onChange={e => setStopLoss(e.target.value)} className={cn(inputClass, calc.stopWrongSide && "border-rose-400 dark:border-rose-500")} placeholder="4997.00" />
                  {calc.stopWrongSide && <p className="text-[10px] text-rose-500 mt-1 font-medium">Stop is on the wrong side</p>}
                </div>
                <div>
                  <label className={labelClass}><span className="inline-flex items-center gap-1"><Target className="w-3 h-3 text-emerald-500" /> Target</span></label>
                  <input type="number" step="any" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} className={inputClass} placeholder="5008.00" />
                </div>
              </div>

              {/* Tick spec + fees */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Tick Size</label>
                  <input type="number" step="any" value={tickSize} onChange={e => setTickSize(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Tick Value ($)</label>
                  <input type="number" step="any" value={tickValue} onChange={e => setTickValue(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Fees ($ total)</label>
                  <input type="number" step="0.01" value={fees} onChange={e => setFees(e.target.value)} className={inputClass} placeholder="4.20" />
                </div>
              </div>

              {/* Context: session / timeframe / setup */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Session {autoSession && <span className="text-[10px] text-blue-500 font-semibold ml-1">auto</span>}</label>
                  <select value={session} onChange={e => { setSession(e.target.value); setAutoSession(false); }} className={inputClass}>
                    {FUTURES_SESSIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Timeframe</label>
                  <select value={timeframe} onChange={e => setTimeframe(e.target.value)} className={inputClass}>
                    {FUTURES_TIMEFRAMES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Setup</label>
                  <select value={setup} onChange={e => setSetup(e.target.value)} className={inputClass}>
                    <option value="">— Select —</option>
                    {FUTURES_SETUPS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelClass}>Market</label>
                  <select value={marketCondition} onChange={e => setMarketCondition(e.target.value)} className={inputClass}>
                    <option value="">— Select —</option>
                    {MARKET_CONDITIONS.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>HTF Bias</label>
                  <select value={bias} onChange={e => setBias(e.target.value)} className={inputClass}>
                    <option>Bullish</option><option>Bearish</option><option>Neutral</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Confidence</label>
                  <select value={confidence} onChange={e => setConfidence(e.target.value as any)} className={inputClass}>
                    <option>High</option><option>Medium</option><option>Low</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Strategy</label>
                  <select value={strategy} onChange={e => setStrategy(e.target.value)} className={inputClass}>
                    <option value="">— None —</option>
                    {strategies.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                  </select>
                </div>
              </div>

              {/* Tags */}
              <div>
                <label className={labelClass}>Tags <span className="text-gray-400 font-normal">(Enter to add)</span></label>
                <input type="text" value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={handleAddTag} className={inputClass} placeholder="e.g. ORB, A+, NEWS" />
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {tags.map(t => (
                      <span key={t} className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 rounded-xl text-xs font-semibold">
                        {t}
                        <button type="button" onClick={() => setTags(tags.filter(x => x !== t))} className="hover:text-rose-600 transition-colors cursor-pointer"><X className="w-3 h-3" /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className={labelClass}>Quick Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className={cn(inputClass, "resize-none")} placeholder="Why did you take it? What did price do?" />
              </div>

              {/* Advanced */}
              <button type="button" onClick={() => setShowAdvanced(v => !v)} className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors self-start">
                <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", showAdvanced && "rotate-180")} /> Advanced (MAE / MFE, manual P&L)
              </button>
              {showAdvanced && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800">
                  <div>
                    <label className={labelClass}>MAE (ticks)</label>
                    <input type="number" step="any" value={mae} onChange={e => setMae(e.target.value)} className={inputClass} placeholder="Max adverse" />
                  </div>
                  <div>
                    <label className={labelClass}>MFE (ticks)</label>
                    <input type="number" step="any" value={mfe} onChange={e => setMfe(e.target.value)} className={inputClass} placeholder="Max favourable" />
                  </div>
                  <div>
                    <label className={labelClass}>
                      <span className="inline-flex items-center gap-2">
                        <input type="checkbox" checked={useManualPnl} onChange={e => setUseManualPnl(e.target.checked)} className="accent-amber-500" /> Manual Net P&L
                      </span>
                    </label>
                    <input type="number" step="0.01" value={manualPnl} onChange={e => setManualPnl(e.target.value)} disabled={!useManualPnl} className={cn(inputClass, !useManualPnl && "opacity-50")} placeholder="Broker statement" />
                  </div>
                </div>
              )}
            </div>

            {/* ── Right: Live Calculator ── */}
            <div className="p-6 bg-gray-50/60 dark:bg-[#12131a] flex flex-col gap-4">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
                <Calculator className="w-3.5 h-3.5" /> Live Calculator
              </div>

              <div className={cn("rounded-3xl p-5 border", previewPositive ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/40" : "bg-rose-50 dark:bg-rose-950/30 border-rose-200/60 dark:border-rose-800/40")}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Net P&L</p>
                <h3 className={cn("text-3xl font-black tabular-nums tracking-tight font-headline mt-1", previewPositive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                  {calc.pnl || useManualPnl ? fmtMoney(netPreview) : '—'}
                </h3>
                {calc.pnl && (
                  <p className="text-[11px] text-gray-500 mt-1 tabular-nums">
                    Gross {fmtMoney(calc.pnl.grossPnl)} · Fees -${calc.pnl.fees.toFixed(2)}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <Stat label="Ticks" value={calc.pnl ? `${calc.pnl.ticks > 0 ? '+' : ''}${calc.pnl.ticks}` : '—'} tone={calc.pnl ? (calc.pnl.ticks >= 0 ? 'pos' : 'neg') : 'muted'} />
                <Stat label="Points" value={calc.pnl ? `${calc.pnl.points > 0 ? '+' : ''}${Number(calc.pnl.points.toFixed(4))}` : '—'} />
                <Stat label="$/Point" value={calc.pnl ? `$${calc.pnl.pointValue}` : spec ? `$${(spec.tickValue / spec.tickSize).toFixed(2)}` : '—'} />
                <Stat label="Per Contract" value={calc.pnl ? fmtMoney(calc.pnl.perContractNet) : '—'} />
                <Stat label="Risk ($)" value={calc.risk > 0 ? `$${calc.risk.toFixed(2)}` : '—'} tone={calc.risk > 0 ? 'neg' : 'muted'} />
                <Stat label="Planned R:R" value={calc.plannedRR > 0 ? `1 : ${calc.plannedRR.toFixed(2)}` : '—'} />
                <Stat label="Realised R" value={calc.risk > 0 ? `${calc.r > 0 ? '+' : ''}${calc.r}R` : '—'} tone={calc.risk > 0 ? (calc.r >= 0 ? 'pos' : 'neg') : 'muted'} />
                <Stat label="Duration" value={calc.durationMinutes != null ? fmtDuration(calc.durationMinutes) : '—'} />
              </div>

              <div className="flex items-start gap-2 p-3 rounded-2xl bg-white dark:bg-neutral-900/60 border border-gray-100 dark:border-neutral-800 text-[10px] text-gray-500 leading-relaxed">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-500" />
                <span>Net P&L = ticks × tick value × contracts − fees. Enter a stop to get risk and R-multiple. Session is detected from New York time.</span>
              </div>

              <button type="submit" disabled={saving} className={cn("mt-auto w-full py-3.5 rounded-2xl font-bold text-xs text-white shadow-xs transition-all cursor-pointer disabled:opacity-60", direction === 'LONG' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700')}>
                {saving ? 'Saving…' : trade ? 'Save Changes' : `Log ${direction} ${effectiveSymbol || ''} ×${contracts || 1}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'pos' | 'neg' | 'muted' | 'default' }) {
  return (
    <div className="bg-white dark:bg-[#16181f] rounded-2xl p-3 border border-gray-200/70 dark:border-neutral-800">
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{label}</p>
      <p className={cn("text-sm font-bold tabular-nums mt-0.5",
        tone === 'pos' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'neg' ? 'text-rose-600 dark:text-rose-400' : tone === 'muted' ? 'text-gray-400' : 'text-gray-900 dark:text-white')}>
        {value}
      </p>
    </div>
  );
}

export function fmtDuration(mins: number) {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60); const m = Math.round(mins % 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}
