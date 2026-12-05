import React, { useState, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, UploadCloud, Loader2, Check, Info } from "lucide-react";
import { parseFuturesCsv, extractedToFutures, isDuplicate, stripImportMeta, detectFeePlan, FEE_PLANS, type FeePlan, type ImportedFuturesTrade } from "../lib/futuresImport";
import { analyzeTradeScreenshot } from "../lib/aiVision";
import type { FuturesTrade } from "../types/database";
import { format } from "date-fns";
import { EASE, money, tone, signed, fmtDuration, SideChip, Seg } from "./futures/ui";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  existing: FuturesTrade[];
  onImport: (trades: Omit<FuturesTrade, 'id' | 'createdAt' | 'userId'>[]) => Promise<void>;
  /** Fee schedule remembered for this journal */
  feePlan?: FeePlan | null;
  onFeePlanChange?: (plan: FeePlan) => void;
}

export function FuturesImportModal({ isOpen, onClose, existing, onImport, feePlan, onFeePlanChange }: Props) {
  const [plan, setPlanState] = useState<FeePlan>(feePlan || 'none');
  React.useEffect(() => { if (feePlan) setPlanState(feePlan); }, [feePlan]);
  const setPlan = (p: FeePlan) => { setPlanState(p); onFeePlanChange?.(p); };
  const [detected, setDetected] = useState(false);
  const [rawCsv, setRawCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [format_, setFormat] = useState<'tradovate' | 'generic' | 'unknown' | 'vision' | null>(null);
  const [visionRows, setVisionRows] = useState<ImportedFuturesTrade[] | null>(null);
  const [groupFills, setGroupFills] = useState(true);
  const [feesPerContract, setFeesPerContract] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'parsing' | 'vision' | 'importing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const feeOpt = feesPerContract === "" ? null : (parseFloat(feesPerContract) || 0);

  const rows = useMemo<ImportedFuturesTrade[]>(() => {
    if (visionRows) return visionRows;
    if (!rawCsv) return [];
    return parseFuturesCsv(rawCsv, { groupScaledFills: groupFills, feesPerContract: feeOpt, feePlan: plan }).trades;
  }, [rawCsv, groupFills, feeOpt, visionRows, plan]);

  const dupKeys = useMemo(() => new Set(rows.filter(r => isDuplicate(r, existing)).map(r => r.importKey)), [rows, existing]);

  // Select all non-duplicate rows whenever the parsed set changes
  const rowsKey = rows.map(r => r.importKey).join(',');
  React.useEffect(() => { setSelected(new Set(rows.filter(r => !dupKeys.has(r.importKey)).map(r => r.importKey))); }, [rowsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setRawCsv(null); setVisionRows(null); setFileName(""); setFormat(null); setError(null); setDone(null); setSelected(new Set()); };

  const handleFile = useCallback(async (file: File) => {
    setError(null); setDone(null); setFileName(file.name);
    if (file.type.startsWith('image/')) {
      setBusy('vision'); setRawCsv(null);
      try {
        const res = await analyzeTradeScreenshot(file);
        if (res.error === 'MISSING_API_KEY') { setError('Screenshot reading needs a Groq or Gemini API key. Add one in Settings → AI, or import a CSV instead.'); setVisionRows(null); }
        else if (res.trades.length === 0) { setError(res.error ? `Vision AI could not read trades: ${res.error}` : 'Vision AI found no trades in this image. Try a sharper, closer screenshot or export a CSV.'); setVisionRows(null); }
        else { setVisionRows(extractedToFutures(res.trades, { feesPerContract: feeOpt })); setFormat('vision'); }
      } catch (e: any) { setError(e?.message || 'Vision AI failed'); }
      finally { setBusy(null); }
      return;
    }
    setBusy('parsing'); setVisionRows(null);
    try {
      const text = await file.text();
      const found = detectFeePlan(text);
      setDetected(!!found);
      if (found && found !== plan) setPlan(found);
      const { format, trades } = parseFuturesCsv(text, { groupScaledFills: groupFills, feesPerContract: feeOpt, feePlan: found || plan });
      setFormat(format); setRawCsv(text);
      if (format === 'unknown') setError('Could not recognise this CSV. Supported: Tradovate Position History, or any CSV with symbol, side, qty, entry, exit columns.');
      else if (trades.length === 0) setError('The file was recognised but contained no complete fill pairs.');
    } catch (e: any) { setError(e?.message || 'Could not read file'); }
    finally { setBusy(null); }
  }, [groupFills, feeOpt, plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (k: string) => setSelected(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const chosen = rows.filter(r => selected.has(r.importKey));
  const netSelected = chosen.reduce((s, r) => s + r.pnl, 0);

  const handleImport = async () => {
    if (chosen.length === 0) return;
    setBusy('importing'); setError(null);
    try { await onImport(chosen.map(stripImportMeta)); setDone(chosen.length); }
    catch (e: any) { setError(`Import failed: ${e?.message || 'unknown error'}. If this is the first futures trade, run the migration in supabase/migrations/20261205_futures_journal.sql.`); }
    finally { setBusy(null); }
  };

  const close = () => { reset(); onClose(); };
  const Box = ({ on }: { on: boolean }) => (
    <span className="w-4 h-4 rounded-[5px] inline-flex items-center justify-center transition-colors" style={{ background: on ? 'var(--i-cta)' : 'transparent', border: `1px solid ${on ? 'transparent' : 'var(--i-line-2)'}`, color: 'var(--i-cta-tx)' }}>{on && <Check className="w-3 h-3" strokeWidth={3} />}</span>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div key="import-modal" className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4 ink-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
          <motion.div initial={{ opacity: 0, y: 16, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.32, ease: EASE }}
            className={`ink-overlay w-full ${rows.length > 0 && done == null ? 'sm:max-w-[980px]' : 'sm:max-w-[560px]'} max-h-[92vh] flex flex-col overflow-hidden rounded-b-none sm:rounded-b-[20px]`}>
            <div className="flex items-center justify-between px-6 pt-5 pb-4 shrink-0">
              <div>
                <span className="ink-label">Import</span>
                <h2 className="text-[20px] mt-1">Bring in your trades</h2>
              </div>
              <button className="ink-icon-btn" onClick={close} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto ink-scroll px-6 pb-6 space-y-4">
              {rows.length === 0 && done == null && (
                <div
                  onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                  onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
                  onClick={() => fileRef.current?.click()}
                  className="rounded-2xl px-6 py-12 flex flex-col items-center text-center cursor-pointer transition-colors"
                  style={{ border: `1px dashed ${dragging ? 'var(--i-tx)' : 'var(--i-line-2)'}`, background: dragging ? 'var(--i-chip)' : 'var(--i-raised)' }}>
                  <input ref={fileRef} type="file" accept=".csv,text/csv,image/*" className="hidden" onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
                  {busy ? (
                    <><Loader2 className="w-5 h-5 animate-spin ink-t3 mb-3" /><p className="text-[14px]">{busy === 'vision' ? 'Reading your screenshot…' : 'Reading file…'}</p></>
                  ) : (
                    <>
                      <UploadCloud className="w-5 h-5 ink-t3 mb-3" />
                      <p className="text-[15px]" style={{ fontWeight: 500 }}>Drop a CSV or a screenshot</p>
                      <p className="text-[13px] ink-t3 mt-1.5 max-w-sm">A broker CSV is read exactly. A screenshot is read by AI, so check it before importing.</p>
                      <div className="flex flex-wrap justify-center gap-1.5 mt-5">
                        {['Tradovate Position History', 'Any symbol / side / qty / entry / exit CSV', 'Platform screenshot'].map(t => <span key={t} className="ink-chip">{t}</span>)}
                      </div>
                    </>
                  )}
                </div>
              )}

              {error && <div className="ink-well px-4 py-3 text-[13px] ink-down flex items-start gap-2.5" style={{ borderColor: 'color-mix(in srgb, var(--i-down) 30%, transparent)' }}><Info className="w-4 h-4 shrink-0 mt-0.5" /><p>{error}</p></div>}

              {done != null && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }} className="py-8 text-center">
                  <span className="w-10 h-10 rounded-full inline-flex items-center justify-center mb-4" style={{ background: 'color-mix(in srgb, var(--i-up) 14%, transparent)', color: 'var(--i-up)' }}><Check className="w-5 h-5" /></span>
                  <h3 className="text-[18px]">{done} trade{done === 1 ? '' : 's'} imported</h3>
                  <p className="text-[13px] ink-t3 mt-1.5">Open any trade to add its setup, mistakes and notes.</p>
                  <div className="flex items-center justify-center gap-2 mt-5">
                    <button onClick={reset} className="ink-btn-ghost">Import another</button>
                    <button onClick={close} className="ink-btn">Done</button>
                  </div>
                </motion.div>
              )}

              {rows.length > 0 && done == null && (
                <>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="ink-chip">{format_ === 'tradovate' ? 'Tradovate CSV' : format_ === 'generic' ? 'CSV' : 'Screenshot'}</span>
                      <span className="text-[13px] ink-t2 truncate">{fileName}</span>
                      <button onClick={reset} className="text-[12px] ink-t3 underline underline-offset-2 cursor-pointer">change</button>
                    </div>
                    <div className="flex items-center gap-4 flex-wrap">
                      {format_ === 'tradovate' && (
                        <button type="button" onClick={() => setGroupFills(v => !v)} className="flex items-center gap-2 text-[12px] ink-t2 cursor-pointer" title="Treat partial fills that closed together as one trade">
                          <span className="w-8 h-[18px] rounded-full relative transition-colors" style={{ background: groupFills ? 'var(--i-cta)' : 'var(--i-chip)', border: '1px solid var(--i-line-2)' }}>
                            <motion.span layout className="absolute top-[2px] w-3 h-3 rounded-full" style={{ background: groupFills ? 'var(--i-cta-tx)' : 'var(--i-tx-3)', left: groupFills ? 15 : 2 }} transition={{ type: 'spring', stiffness: 500, damping: 34 }} />
                          </span>
                          Combine partial fills
                        </button>
                      )}
                      {format_ !== 'vision' && (
                        <span className="flex items-center gap-2 text-[12px] ink-t2" title="Broker files show profit before commissions. Pick your firm to subtract its fees.">Fees
                          <Seg value={plan} onChange={v => setPlan(v)} options={(Object.keys(FEE_PLANS) as FeePlan[]).map(k => [k, k === 'none' ? 'None' : FEE_PLANS[k].label] as const)} />
                        </span>
                      )}
                      {format_ !== 'vision' && (
                        <label className="flex items-center gap-2 text-[12px] ink-t2" title="Overrides the plan with your own fee per contract.">or per contract
                          <input type="number" step="0.01" placeholder="—" value={feesPerContract} onChange={e => setFeesPerContract(e.target.value)} className="ink-input ink-tnum" style={{ width: 76, padding: '5px 9px', fontSize: 12 }} />
                        </label>
                      )}
                    </div>
                  </div>

                  {format_ !== 'vision' && plan !== 'none' && feeOpt == null && <p className="text-[12px] ink-t3">{detected ? `${FEE_PLANS[plan].label} account detected. ` : ''}Net P&L below is the broker's profit minus {FEE_PLANS[plan].label} fees ({Object.entries(FEE_PLANS[plan].perContract).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(', ')} per contract, round trip).</p>}
                  {format_ === 'vision' && <p className="ink-well px-4 py-3 text-[12px] ink-t2">Read by AI from your screenshot. Check contract, side, size and prices before importing.</p>}

                  <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--i-line)' }}>
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead>
                        <tr style={{ background: 'var(--i-raised)' }}>
                          <th className="py-2.5 pl-3 w-8"><button onClick={() => setSelected(selected.size === rows.length ? new Set() : new Set(rows.map(r => r.importKey)))} className="cursor-pointer align-middle"><Box on={selected.size === rows.length} /></button></th>
                          {['Time', 'Contract', 'Side', 'Qty', 'Entry', 'Exit', 'Ticks', 'Held', 'Fees', 'Net P&L', ''].map((h, i) => <th key={i} className={`py-2.5 px-2 ink-label ${[3, 4, 5, 6, 8, 9].includes(i) ? 'text-right' : ''}`}>{h}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(r => {
                          const dup = dupKeys.has(r.importKey); const sel = selected.has(r.importKey);
                          return (
                            <tr key={r.importKey} onClick={() => toggle(r.importKey)} className="ink-row" style={{ borderTop: '1px solid var(--i-line)', opacity: sel ? 1 : 0.5 }}>
                              <td className="py-2.5 pl-3"><Box on={sel} /></td>
                              <td className="py-2.5 px-2 ink-t3 ink-tnum whitespace-nowrap">{format(new Date(r.date), 'MMM d · HH:mm:ss')}</td>
                              <td className="py-2.5 px-2" style={{ fontWeight: 500 }}>{r.symbol}{r.contractMonth && <span className="ink-t4 text-[10px] ml-1">{r.contractMonth}</span>}</td>
                              <td className="py-2.5 px-2"><SideChip direction={r.direction} /></td>
                              <td className="py-2.5 px-2 text-right ink-tnum ink-t2">{r.contracts}</td>
                              <td className="py-2.5 px-2 text-right ink-tnum ink-t2">{r.entry}</td>
                              <td className="py-2.5 px-2 text-right ink-tnum ink-t2">{r.exit}</td>
                              <td className={`py-2.5 px-2 text-right ink-tnum ${tone(r.ticks)}`}>{signed(r.ticks)}</td>
                              <td className="py-2.5 px-2 ink-t3 ink-tnum whitespace-nowrap">{r.durationMinutes != null ? fmtDuration(r.durationMinutes) : '—'}</td>
                              <td className="py-2.5 px-2 text-right ink-tnum ink-t3">${r.fees.toFixed(2)}</td>
                              <td className={`py-2.5 px-2 text-right ink-num text-[13px] ${tone(r.pnl)}`}>{money(r.pnl)}</td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                {dup && <span className="ink-chip">Already in journal</span>}
                                {r.warnings && r.warnings.length > 0 && <span title={r.warnings.join('\n')} className="ink-chip ml-1"><Info className="w-3 h-3" /> note</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {rows.length > 0 && done == null && (
              <div className="shrink-0 px-6 py-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderColor: 'var(--i-line)', background: 'var(--i-raised)' }}>
                <div className="text-[12px] ink-t3">
                  <span className="ink-tnum" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{chosen.length}</span> of {rows.length} selected · net <span className={`ink-num ${tone(netSelected)}`}>{money(netSelected)}</span>
                  {dupKeys.size > 0 && <span> · {dupKeys.size} already in your journal</span>}
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={reset} className="ink-btn-ghost">Cancel</button>
                  <button onClick={handleImport} disabled={busy === 'importing' || chosen.length === 0} className="ink-btn">
                    {busy === 'importing' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Import {chosen.length} trade{chosen.length === 1 ? '' : 's'}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
