import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Trash2, X } from "lucide-react";
import { shrinkImage } from "../lib/imageShrink";
import { format } from "date-fns";
import { useAccountContext } from "../contexts/AccountContext";
import { useStrategies } from "../contexts/StrategyContext";
import { Modal, Seg, Field } from "./futures/ui";
import { play } from "../lib/sound";

const SYMBOLS = ["EURUSD", "XAUUSD", "GBPUSD", "USDJPY", "USDCAD", "GBPJPY", "EURJPY", "AUDUSD", "NZDUSD", "USDCHF", "US30", "NAS100"];
const SIDES = [["BUY", "Buy"], ["SELL", "Sell"]] as const;
const SESSIONS = [["London", "London"], ["NY", "NY"], ["Asian", "Asian"], ["Else", "Other"]] as const;
const CONFIDENCE = [["High", "High"], ["Medium", "Medium"], ["Low", "Low"]] as const;

interface TradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (trade: any) => void;
  /** Loads the chart picture of a saved trade; the trade list leaves it out because it is heavy */
  fetchProof?: (tradeId: string) => Promise<string | null>;
  trade?: any;
}

export function TradeModal({ isOpen, onClose, onSubmit, trade, fetchProof }: TradeModalProps) {
  const [proof, setProof] = useState<string | null>(null);
  const [proofTouched, setProofTouched] = useState(false);
  const [proofState, setProofState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [proofError, setProofError] = useState('');
  const [zoom, setZoom] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // The saved picture is fetched when a trade is opened; a newer open wins over a slow older one
  useEffect(() => {
    setProof(null); setProofTouched(false); setProofState('idle'); setProofError(''); setZoom(false);
    if (!isOpen || !trade?.id || !fetchProof) return;
    let live = true;
    setProofState('loading');
    fetchProof(trade.id).then(p => { if (live) { setProof(p || null); setProofState('idle'); } }).catch(() => { if (live) setProofState('idle'); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, trade?.id]);

  const pickChart = async (file?: File | null) => {
    if (!file) return;
    try { setProof(await shrinkImage(file)); setProofTouched(true); setProofError(''); }
    catch (e: any) { setProofError(e?.message || 'That picture could not be used.'); }
  };
  const { accounts, selectedAccountId } = useAccountContext();
  const [accountId, setAccountId] = useState(selectedAccountId || "");
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const [symbol, setSymbol] = useState("EURUSD");
  const [action, setAction] = useState("BUY");
  const [size, setSize] = useState("1.00");
  const [entry, setEntry] = useState("");
  const [exit, setExit] = useState("");
  const [pnl, setPnl] = useState("");
  const [commission, setCommission] = useState("");
  const [session, setSession] = useState<'Asian' | 'London' | 'NY' | 'Else'>("Else");
  const [confidence, setConfidence] = useState<'High' | 'Medium' | 'Low'>("High");
  const [duration, setDuration] = useState("");
  const [tags, setTags] = useState<string[]>(["BREAKOUT"]);
  const [tagInput, setTagInput] = useState("");
  const [strategy, setStrategy] = useState("");
  const { strategies } = useStrategies();

  const parseDateForPicker = (dStr: string) => {
    if (!dStr) return null;
    let d = new Date();
    if (dStr.startsWith('Today, ')) {
      const timeParts = dStr.split(', ')[1]?.split(':') || ['00', '00'];
      d.setHours(parseInt(timeParts[0]), parseInt(timeParts[1]), parseInt(timeParts[2] || "0"));
    } else if (dStr.startsWith('Yesterday, ')) {
      d.setDate(d.getDate() - 1);
      const timeParts = dStr.split(', ')[1]?.split(':') || ['00', '00'];
      d.setHours(parseInt(timeParts[0]), parseInt(timeParts[1]), parseInt(timeParts[2] || "0"));
    } else {
      const parsed = new Date(dStr);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
        if (d.getFullYear() < 2020) {
          d.setFullYear(2026);
        }
      }
    }
    return d;
  };

  useEffect(() => {
    if (trade) {
      setAccountId(trade.accountId || selectedAccountId || (accounts[0]?.id || ""));
      setSelectedDate(parseDateForPicker(trade.date));
      setSymbol(trade.symbol || "EURUSD");
      setAction(trade.action || "BUY");
      setSize(trade.size ? String(trade.size).replace(" Lot", "").replace(" Lots", "") : "1.00");
      setEntry(trade.entry != null ? String(trade.entry) : "");
      setExit(trade.exit != null ? String(trade.exit) : "");
      setPnl(trade.pnl != null ? String(trade.pnl) : "");
      setCommission(trade.commission != null ? String(trade.commission) : "");
      setSession(trade.session || "Else");
      setConfidence(trade.confidence || "High");
      setDuration(trade.duration || "");
      setTags(Array.isArray(trade.tags) ? trade.tags : (trade.tag ? [trade.tag] : []));
      setStrategy(trade.strategy || "");
    } else {
      setAccountId(selectedAccountId || (accounts[0]?.id || ""));
      setSelectedDate(new Date());
      setSymbol("EURUSD");
      setAction("BUY");
      setSize("1.00");
      setEntry("");
      setExit("");
      setPnl("");
      setCommission("");
      setSession("Else");
      setConfidence("High");
      setDuration("");
      setTags(["BREAKOUT"]);
      setStrategy("");
    }
  }, [trade, isOpen, selectedAccountId, accounts]);


  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && tagInput.trim()) {
      e.preventDefault();
      const newTag = tagInput.trim().toUpperCase();
      if (!tags.includes(newTag)) {
        setTags([...tags, newTag]);
      }
      setTagInput("");
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter(t => t !== tagToRemove));
  };

  // The page saves; this only reports how it went
  const submit = (data: any) => {
    Promise.resolve()
      .then(() => onSubmit(data))
      .then(() => play('success'))
      .catch(() => play('error'));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // A full timestamp: words like "Today" would point at a different day tomorrow
    const formattedDate = (selectedDate || new Date()).toISOString();

    const finalPnl = pnl ? parseFloat(pnl) : 0;
    const isPositive = finalPnl >= 0;

    if (trade) {
      const updatedTrade = {
        ...trade,
        accountId: accountId || undefined,
        date: formattedDate,
        symbol,
        action,
        size: `${parseFloat(size || "1").toFixed(2)} Lot`,
        entry: entry || undefined,
        exit: exit || undefined,
        result: `${isPositive ? '+' : '-'}$${Math.abs(finalPnl).toFixed(2)}`,
        isPositive,
        pnl: finalPnl,
        commission: commission ? parseFloat(commission) : undefined,
        session,
        confidence,
        duration: duration || undefined,
        tags,
        tag: tags[0] || undefined,
        strategy: strategy || undefined,
        ...(proofTouched ? { proof } : {}),
      };
      submit(updatedTrade);
    } else {
      const newTrade = {
        accountId: accountId || undefined,
        date: formattedDate,
        symbol,
        action,
        size: `${parseFloat(size || "1").toFixed(2)} Lot`,
        entry: entry || "0.0000",
        exit: exit || "0.0000",
        result: `${isPositive ? '+' : '-'}$${Math.abs(finalPnl).toFixed(2)}`,
        isPositive,
        pnl: finalPnl,
        commission: commission ? parseFloat(commission) : undefined,
        session,
        confidence,
        duration: duration || "",
        tags,
        tag: tags[0] || "",
        strategy,
        ...(proof ? { proof } : {}),
      };
      submit(newTrade);
    }
    
    onClose();
  };

  const pnlValue = parseFloat(pnl);
  const side = action === "SELL" ? "SELL" : "BUY";
  const symbols = SYMBOLS.includes(symbol) || !symbol ? SYMBOLS : [symbol, ...SYMBOLS];
  const strategyNames = strategies.map(s => s.name);
  const activeAccounts = accounts.filter(acc => acc.status === 'ACTIVE');

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={trade ? 'Edit trade' : 'Log a trade'}
      sub={trade ? 'Change the details and save.' : 'Fill in what you took and how it ended.'}
      footer={
        <>
          <button type="button" className="ink-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="cfd-trade-form" className="ink-btn">{trade ? 'Save changes' : 'Log trade'}</button>
        </>
      }
    >
      <form id="cfd-trade-form" onSubmit={handleSubmit} className="space-y-4">
        {accounts.length > 0 && (
          <Field label="Account">
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="ink-input" required>
              {activeAccounts.map(acc => (
                <option key={acc.id} value={acc.id}>{acc.firm} — {acc.name}</option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Symbol">
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="ink-input">
              {symbols.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Date and time">
            <input
              type="datetime-local"
              className="ink-input ink-tnum"
              value={selectedDate ? format(selectedDate, "yyyy-MM-dd'T'HH:mm") : ''}
              onChange={(e) => { const d = new Date(e.target.value); setSelectedDate(isNaN(d.getTime()) ? null : d); }}
            />
          </Field>
        </div>

        <div>
          <span className="ink-label block mb-1.5">Direction</span>
          <Seg value={side} onChange={(v) => setAction(v)} options={SIDES} className="w-full [&>button]:flex-1 [&>button]:h-8" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Entry price">
            <input type="number" step="0.00001" value={entry} onChange={(e) => setEntry(e.target.value)} className="ink-input ink-tnum" placeholder="1.08500" />
          </Field>
          <Field label="Exit price">
            <input type="number" step="0.00001" value={exit} onChange={(e) => setExit(e.target.value)} className="ink-input ink-tnum" placeholder="1.09000" />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Size (lots)">
            <input type="number" step="0.01" min="0.01" value={size} onChange={(e) => setSize(e.target.value)} className="ink-input ink-tnum" placeholder="1.00" required />
          </Field>
          <Field label="P&L ($)">
            <input
              type="number" step="0.01" value={pnl} onChange={(e) => setPnl(e.target.value)}
              className={`ink-input ink-tnum ${pnlValue > 0 ? 'ink-up' : pnlValue < 0 ? 'ink-down' : ''}`}
              placeholder="150.00" required
            />
          </Field>
          <Field label="Fees ($)">
            <input type="number" step="0.01" value={commission} onChange={(e) => setCommission(e.target.value)} className="ink-input ink-tnum" placeholder="-5.00" />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="ink-label block mb-1.5">Session</span>
            <Seg value={session} onChange={(v) => setSession(v)} options={SESSIONS} className="w-full [&>button]:flex-1 [&>button]:px-1" />
          </div>
          <div>
            <span className="ink-label block mb-1.5">Confidence</span>
            <Seg value={confidence} onChange={(v) => setConfidence(v)} options={CONFIDENCE} className="w-full [&>button]:flex-1 [&>button]:px-1" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Strategy" hint="optional">
            <select value={strategy} onChange={(e) => setStrategy(e.target.value)} className="ink-input">
              <option value="">No strategy</option>
              {strategy && !strategyNames.includes(strategy) && <option value={strategy}>{strategy}</option>}
              {strategies.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Time in trade" hint="optional">
            <input type="text" value={duration} onChange={(e) => setDuration(e.target.value)} className="ink-input" placeholder="1h 30m" />
          </Field>
        </div>

        <div>
          <Field label="Tags" hint="press Enter to add">
            <input type="text" value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={handleAddTag} className="ink-input" placeholder="Breakout, FVG, trend" />
          </Field>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {tags.map(t => (
                <span key={t} className="ink-chip">
                  {t}
                  <button type="button" onClick={() => removeTag(t)} className="ink-t3 cursor-pointer" aria-label={`Remove ${t}`}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <Field label="Chart" hint="A screenshot of the entry and exit, kept with the trade">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { pickChart(e.target.files?.[0]); e.target.value = ''; }} />
          {proofState === 'loading' ? (
            <div className="ink-skel h-28 rounded-xl" />
          ) : proof ? (
            <div className="relative rounded-xl overflow-hidden" style={{ border: '1px solid var(--i-line)' }}>
              <img src={proof} alt="Chart of this trade" className="block w-full max-h-56 object-cover cursor-zoom-in" onClick={() => setZoom(true)} />
              <div className="absolute bottom-2 right-2 flex gap-1.5">
                <button type="button" className="ink-btn ink-btn-sm" onClick={() => fileRef.current?.click()}>Replace</button>
                <button type="button" className="ink-btn ink-btn-sm" onClick={() => { setProof(null); setProofTouched(true); }} aria-label="Remove the chart"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pickChart(e.dataTransfer.files?.[0]); }}
              className="w-full h-24 rounded-xl flex items-center justify-center gap-2 text-[12.5px] ink-t3 cursor-pointer transition-colors hover:text-[var(--i-tx)]" style={{ border: '1px dashed var(--i-line-2)' }}>
              <ImagePlus className="w-4 h-4" /> Drop a screenshot here or click to choose one
            </button>
          )}
          {proofError && <div className="text-[12px] ink-down mt-1.5" role="alert">{proofError}</div>}
        </Field>
      </form>
      {zoom && proof && createPortal(
        <div className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4 sm:p-8 cursor-zoom-out" onClick={() => setZoom(false)} role="dialog" aria-label="Chart, full size">
          <img src={proof} alt="Chart of this trade, full size" className="max-w-full max-h-full rounded-xl" />
        </div>, document.body)}
    </Modal>
  );
}
