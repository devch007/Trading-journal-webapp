import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, ChevronDown } from "lucide-react";
import { format, isSameDay } from "date-fns";
import { useStrategies } from "../contexts/StrategyContext";
import {
  FUTURES_CONTRACTS, FUTURES_CATEGORIES, FUTURES_SESSIONS, FUTURES_TIMEFRAMES, FUTURES_SETUPS,
  MARKET_CONDITIONS, getContractSpec, detectFuturesSession,
} from "../constants/futuresContracts";
import { calculateFuturesPnl, calculateRiskDollars, calculateRewardDollars, calculateRMultiple } from "../lib/futuresMath";
import type { FuturesTrade } from "../types/database";
import { EASE, money, tone, signed, fmtDuration, Seg, Field } from "./futures/ui";

export { fmtDuration };

const toLocal = (d: Date | null) => (d ? format(d, "yyyy-MM-dd'T'HH:mm:ss") : "");
const fromLocal = (v: string) => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d; };

interface FuturesTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (trade: any) => Promise<void> | void;
  trade?: FuturesTrade | null;
  /** Day to pre-fill for a new trade (the journal day being viewed) */
  defaultDate?: Date;
  accounts?: { id: string; name: string }[];
  /** Account a new trade goes into */
  defaultAccountId?: string | null;
}


export function FuturesTradeModal({ isOpen, onClose, onSubmit, trade, defaultDate, accounts = [], defaultAccountId: selectedAccountId = null }: FuturesTradeModalProps) {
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

  const firstAccountId = accounts.length === 1 ? accounts[0].id : "";
  const isCustom = symbol === "__CUSTOM__";
  const effectiveSymbol = isCustom ? customSymbol.toUpperCase().trim() : symbol;
  const spec = getContractSpec(effectiveSymbol);

  // Reset / hydrate form
  useEffect(() => {
    if (!isOpen) return;
    if (trade) {
      const known = getContractSpec(trade.symbol);
      setAccountId(trade.accountId && accounts.some(a => a.id === trade.accountId) ? trade.accountId : "");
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
      setShowAdvanced(false);
    } else {
      const def = getContractSpec("MES")!;
      setAccountId(selectedAccountId || firstAccountId);
      const now = new Date();
      const start = defaultDate && !isSameDay(defaultDate, now) ? new Date(defaultDate.getFullYear(), defaultDate.getMonth(), defaultDate.getDate(), 9, 30, 0) : now;
      setEntryDate(start);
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
      setSession(detectFuturesSession(start));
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

  const netPreview = useManualPnl ? (parseFloat(manualPnl) || 0) : (calc.pnl?.netPnl ?? 0);
  const hasResult = useManualPnl ? manualPnl !== "" : calc.pnl != null;
  const canSave = Boolean(effectiveSymbol) && entry !== "" && exit !== "" && !saving;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div key="trade-modal" className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4 ink-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.form onSubmit={handleSubmit} initial={{ opacity: 0, y: 16, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.99 }} transition={{ duration: 0.32, ease: EASE }}
            className="ink-overlay w-full sm:max-w-[560px] max-h-[94vh] flex flex-col overflow-hidden rounded-b-none sm:rounded-b-[20px]">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 shrink-0">
              <div>
                <span className="ink-label">{trade ? 'Edit' : 'New'}</span>
                <h2 className="text-[20px] mt-1">{trade ? 'Edit trade' : 'Log a trade'}</h2>
              </div>
              <button type="button" className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto ink-scroll px-6 pb-5 space-y-4">
              {/* Essentials */}
              <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
                <Field label="Contract" hint={spec ? `${spec.tickSize} tick = $${spec.tickValue}` : undefined}>
                  <select className="ink-input" value={symbol} onChange={e => setSymbol(e.target.value)}>
                    {FUTURES_CATEGORIES.map(cat => (
                      <optgroup key={cat} label={cat}>
                        {FUTURES_CONTRACTS.filter(c => c.category === cat).map(c => <option key={c.symbol} value={c.symbol}>{c.symbol} · {c.name}</option>)}
                      </optgroup>
                    ))}
                    <option value="__CUSTOM__">Other…</option>
                  </select>
                </Field>
                <Field label="Side">
                  <Seg value={direction} onChange={v => setDirection(v)} options={[["LONG", "Long"], ["SHORT", "Short"]] as const} className="h-[38px] [&>button]:h-full [&>button]:px-4" />
                </Field>
              </div>
              {isCustom && <Field label="Symbol"><input className="ink-input" value={customSymbol} onChange={e => setCustomSymbol(e.target.value)} placeholder="e.g. FDAX" autoFocus /></Field>}

              <div className="grid grid-cols-3 gap-3">
                <Field label="Contracts"><input className="ink-input ink-tnum" type="number" min="1" step="1" inputMode="numeric" value={contracts} onChange={e => setContracts(e.target.value)} required /></Field>
                <Field label="Entry"><input className="ink-input ink-tnum" type="number" step="any" inputMode="decimal" value={entry} onChange={e => setEntry(e.target.value)} placeholder="0.00" required /></Field>
                <Field label="Exit"><input className="ink-input ink-tnum" type="number" step="any" inputMode="decimal" value={exit} onChange={e => setExit(e.target.value)} placeholder="0.00" required /></Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Entry time"><input className="ink-input ink-tnum" type="datetime-local" step="1" value={toLocal(entryDate)} onChange={e => setEntryDate(fromLocal(e.target.value) || entryDate)} /></Field>
                <Field label="Exit time" hint="optional"><input className="ink-input ink-tnum" type="datetime-local" step="1" value={toLocal(exitDate)} onChange={e => setExitDate(fromLocal(e.target.value))} /></Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Stop" hint={calc.risk > 0 ? `risk $${calc.risk.toFixed(0)}` : 'for R-multiple'}>
                  <input className="ink-input ink-tnum" type="number" step="any" inputMode="decimal" value={stopLoss} onChange={e => setStopLoss(e.target.value)} placeholder="optional" style={calc.stopWrongSide ? { borderColor: 'var(--i-down)' } : undefined} />
                </Field>
                <Field label="Setup">
                  <input className="ink-input" list="futures-setups" value={setup} onChange={e => setSetup(e.target.value)} placeholder="optional" />
                  <datalist id="futures-setups">{FUTURES_SETUPS.map(s => <option key={s} value={s} />)}</datalist>
                </Field>
              </div>
              {calc.stopWrongSide && <p className="text-[12px] ink-down -mt-2">For a {direction === 'LONG' ? 'long' : 'short'}, the stop should be {direction === 'LONG' ? 'below' : 'above'} the entry.</p>}

              {/* More details */}
              <button type="button" onClick={() => setShowAdvanced(v => !v)} className="w-full flex items-center justify-between py-2 text-[13px] ink-t2 cursor-pointer">
                <span>More details</span>
                <motion.span animate={{ rotate: showAdvanced ? 180 : 0 }} transition={{ duration: 0.25, ease: EASE }}><ChevronDown className="w-4 h-4" /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {showAdvanced && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                    <div className="space-y-4 pb-1">
                      <div className="grid grid-cols-3 gap-3">
                        <Field label="Target"><input className="ink-input ink-tnum" type="number" step="any" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} /></Field>
                        <Field label="Fees $"><input className="ink-input ink-tnum" type="number" step="any" value={fees} onChange={e => setFees(e.target.value)} /></Field>
                        <Field label="Month"><input className="ink-input" value={contractMonth} onChange={e => setContractMonth(e.target.value.toUpperCase())} placeholder="Z6" /></Field>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <Field label="Session">
                          <select className="ink-input" value={session} onChange={e => { setSession(e.target.value); setAutoSession(false); }}>{FUTURES_SESSIONS.map(s => <option key={s}>{s}</option>)}</select>
                        </Field>
                        <Field label="Timeframe">
                          <select className="ink-input" value={timeframe} onChange={e => setTimeframe(e.target.value)}>{FUTURES_TIMEFRAMES.map(s => <option key={s}>{s}</option>)}</select>
                        </Field>
                        <Field label="Market">
                          <select className="ink-input" value={marketCondition} onChange={e => setMarketCondition(e.target.value)}><option value="">—</option>{MARKET_CONDITIONS.map(s => <option key={s}>{s}</option>)}</select>
                        </Field>
                        {strategies.length > 0 && (
                          <Field label="Strategy">
                            <select className="ink-input" value={strategy} onChange={e => setStrategy(e.target.value)}><option value="">—</option>{strategies.map((s: any) => <option key={s.id || s.name} value={s.name}>{s.name}</option>)}</select>
                          </Field>
                        )}
                        {accounts.length > 0 && (
                          <Field label="Account">
                            <select className="ink-input" value={accountId} onChange={e => setAccountId(e.target.value)}><option value="">No account</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                          </Field>
                        )}
                        <Field label="Confidence">
                          <select className="ink-input" value={confidence} onChange={e => setConfidence(e.target.value as any)}><option>High</option><option>Medium</option><option>Low</option></select>
                        </Field>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <Field label="Tick size"><input className="ink-input ink-tnum" type="number" step="any" value={tickSize} onChange={e => setTickSize(e.target.value)} /></Field>
                        <Field label="Tick value $"><input className="ink-input ink-tnum" type="number" step="any" value={tickValue} onChange={e => setTickValue(e.target.value)} /></Field>
                        <Field label="MAE ticks"><input className="ink-input ink-tnum" type="number" step="any" value={mae} onChange={e => setMae(e.target.value)} /></Field>
                        <Field label="MFE ticks"><input className="ink-input ink-tnum" type="number" step="any" value={mfe} onChange={e => setMfe(e.target.value)} /></Field>
                      </div>
                      <Field label="Tags" hint="Enter to add">
                        <div className="ink-input flex flex-wrap items-center gap-1.5" style={{ padding: '6px 8px' }}>
                          {tags.map(t => <button type="button" key={t} className="ink-chip" onClick={() => setTags(tags.filter(x => x !== t))}>{t} <X className="w-2.5 h-2.5" /></button>)}
                          <input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={handleAddTag} className="flex-1 min-w-[80px] bg-transparent outline-none text-[13px] py-0.5 px-1" placeholder={tags.length ? '' : 'A+, news, revenge…'} />
                        </div>
                      </Field>
                      <Field label="Notes"><textarea className="ink-input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Why you took it." /></Field>
                      <label className="flex items-center gap-2.5 text-[13px] ink-t2 cursor-pointer">
                        <input type="checkbox" checked={useManualPnl} onChange={e => setUseManualPnl(e.target.checked)} style={{ accentColor: 'var(--i-tx)' }} />
                        Use my broker's net P&L instead of the calculated one
                      </label>
                      {useManualPnl && <Field label="Net P&L $"><input className="ink-input ink-tnum" type="number" step="any" value={manualPnl} onChange={e => setManualPnl(e.target.value)} placeholder="-125.50" /></Field>}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Live result + save */}
            <div className="shrink-0 px-6 py-4 border-t flex items-center justify-between gap-4" style={{ borderColor: 'var(--i-line)', background: 'var(--i-raised)' }}>
              <div className="min-w-0">
                <div className="ink-label">Net result</div>
                <div className={`text-[24px] ink-num leading-tight ${hasResult ? tone(netPreview) : 'ink-t4'}`}>{hasResult ? money(netPreview) : '$0.00'}</div>
                <div className="text-[11px] ink-t3 ink-tnum truncate">
                  {calc.pnl ? `${signed(calc.pnl.ticks)} ticks` : 'Enter entry and exit'}
                  {calc.risk > 0 && hasResult ? ` · ${signed(calc.r, 'R')}` : ''}
                  {calc.durationMinutes != null ? ` · ${fmtDuration(calc.durationMinutes)}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" className="ink-btn-ghost" onClick={onClose}>Cancel</button>
                <button type="submit" className="ink-btn" disabled={!canSave}>{saving ? 'Saving…' : trade ? 'Save changes' : 'Save trade'}</button>
              </div>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
