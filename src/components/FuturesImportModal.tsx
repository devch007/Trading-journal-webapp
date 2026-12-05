import React, { useState, useMemo, useRef, useCallback } from "react";
import { X, UploadCloud, FileSpreadsheet, Image as ImageIcon, Loader2, CheckSquare, Square, AlertTriangle, CheckCircle2, Sparkles, Layers, Info } from "lucide-react";
import { cn } from "../lib/utils";
import { parseFuturesCsv, extractedToFutures, isDuplicate, stripImportMeta, type ImportedFuturesTrade } from "../lib/futuresImport";
import { analyzeTradeScreenshot } from "../lib/aiVision";
import { fmtDuration } from "./FuturesTradeModal";
import type { FuturesTrade } from "../types/database";
import { format } from "date-fns";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  existing: FuturesTrade[];
  onImport: (trades: Omit<FuturesTrade, 'id' | 'createdAt' | 'userId'>[]) => Promise<void>;
}

const money = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FuturesImportModal({ isOpen, onClose, existing, onImport }: Props) {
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
    return parseFuturesCsv(rawCsv, { groupScaledFills: groupFills, feesPerContract: feeOpt }).trades;
  }, [rawCsv, groupFills, feeOpt, visionRows]);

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
      const { format, trades } = parseFuturesCsv(text, { groupScaledFills: groupFills, feesPerContract: feeOpt });
      setFormat(format); setRawCsv(text);
      if (format === 'unknown') setError('Could not recognise this CSV. Supported: Tradovate Position History, or any CSV with symbol, side, qty, entry, exit columns.');
      else if (trades.length === 0) setError('The file was recognised but contained no complete fill pairs.');
    } catch (e: any) { setError(e?.message || 'Could not read file'); }
    finally { setBusy(null); }
  }, [groupFills, feeOpt]);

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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/40 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-white dark:bg-[#16181f] w-full max-w-5xl rounded-3xl border border-gray-200/90 dark:border-neutral-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col">
        <div className="flex justify-between items-center px-6 py-5 border-b border-gray-100 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center"><UploadCloud className="w-4 h-4" /></div>
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">Import Futures Trades</h2>
              <p className="text-xs text-gray-400">Tradovate Position History CSV, generic CSV, or a platform screenshot (Vision AI)</p>
            </div>
          </div>
          <button onClick={() => { reset(); onClose(); }} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar p-6 space-y-5">
          {/* Drop zone */}
          {rows.length === 0 && done == null && (
            <div
              onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
              onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
              onClick={() => fileRef.current?.click()}
              className={cn("rounded-3xl border-2 border-dashed p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-colors", dragging ? "border-amber-500 bg-amber-50/60 dark:bg-amber-950/20" : "border-gray-200 dark:border-neutral-800 bg-gray-50/50 dark:bg-neutral-900/30 hover:border-amber-400")}
            >
              <input ref={fileRef} type="file" accept=".csv,text/csv,image/*" className="hidden" onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
              {busy ? (
                <><Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-3" /><p className="text-sm font-bold text-gray-900 dark:text-white">{busy === 'vision' ? 'Vision AI is reading your screenshot…' : 'Parsing file…'}</p></>
              ) : (
                <>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center"><FileSpreadsheet className="w-6 h-6" /></span>
                    <span className="w-12 h-12 rounded-2xl bg-violet-500/10 text-violet-500 flex items-center justify-center"><ImageIcon className="w-6 h-6" /></span>
                  </div>
                  <p className="text-sm font-bold text-gray-900 dark:text-white">Drop a CSV or screenshot here, or click to browse</p>
                  <p className="text-xs text-gray-400 mt-1 max-w-md">CSV is parsed exactly from the broker's fill data. Screenshots go through Vision AI and should be reviewed before import.</p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 mt-4">
                    {['Tradovate Position History', 'Symbol / Side / Qty / Entry / Exit CSV', 'Tradovate · NinjaTrader · Topstep screenshots'].map(t => <span key={t} className="px-2.5 py-1 rounded-xl bg-gray-100 dark:bg-neutral-800 text-gray-500 text-[10px] font-semibold">{t}</span>)}
                  </div>
                </>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/40 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /><p className="font-medium">{error}</p>
            </div>
          )}

          {done != null && (
            <div className="rounded-3xl p-8 text-center bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/40">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <h3 className="text-base font-bold text-gray-900 dark:text-white">{done} trade{done === 1 ? '' : 's'} imported</h3>
              <p className="text-xs text-gray-500 mt-1">They're tagged IMPORTED. Open any trade to add setup, stop, screenshot and notes.</p>
              <div className="flex items-center justify-center gap-2 mt-4">
                <button onClick={reset} className="btn-secondary text-xs">Import another file</button>
                <button onClick={() => { reset(); onClose(); }} className="btn-primary text-xs">Done</button>
              </div>
            </div>
          )}

          {rows.length > 0 && done == null && (
            <>
              {/* Options bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={cn("px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider", format_ === 'vision' ? 'bg-violet-500/10 text-violet-500' : 'bg-emerald-500/10 text-emerald-500')}>{format_ === 'tradovate' ? 'Tradovate CSV' : format_ === 'generic' ? 'Generic CSV' : 'Vision AI'}</span>
                  <span className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate">{fileName}</span>
                  <button onClick={reset} className="text-[11px] font-semibold text-gray-400 hover:text-rose-500 transition-colors cursor-pointer">change</button>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  {format_ === 'tradovate' && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-200 cursor-pointer">
                      <button type="button" onClick={() => setGroupFills(v => !v)} className={cn("w-9 h-5 rounded-full relative transition-colors", groupFills ? 'bg-amber-500' : 'bg-gray-300 dark:bg-neutral-700')}><span className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all", groupFills ? 'left-4.5 translate-x-[2px]' : 'left-0.5')} /></button>
                      <Layers className="w-3.5 h-3.5 text-gray-400" /> Group scaled fills
                    </label>
                  )}
                  {format_ !== 'vision' && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
                      Fees / contract
                      <input type="number" step="0.01" placeholder="auto" value={feesPerContract} onChange={e => setFeesPerContract(e.target.value)} className="w-20 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-xl px-2.5 py-1.5 text-xs text-gray-900 dark:text-white tabular-nums focus:outline-none focus:ring-1 focus:ring-amber-500/40" />
                    </label>
                  )}
                </div>
              </div>

              {format_ === 'vision' && (
                <div className="flex items-start gap-2 p-3 rounded-2xl bg-violet-50 dark:bg-violet-950/20 border border-violet-200/60 dark:border-violet-800/40 text-[11px] text-violet-800 dark:text-violet-300"><Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" /><span>Extracted by Vision AI. Check contract, direction, quantity and prices before importing. For exact fills, export a CSV from your platform.</span></div>
              )}

              {/* Preview table */}
              <div className="overflow-x-auto rounded-2xl border border-gray-100 dark:border-neutral-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[10px] font-bold text-gray-400 uppercase tracking-wider bg-gray-50/70 dark:bg-neutral-900/50">
                      <th className="py-2.5 pl-3 w-8"><button onClick={() => setSelected(selected.size === rows.length ? new Set() : new Set(rows.map(r => r.importKey)))} className="p-0.5 cursor-pointer">{selected.size === rows.length ? <CheckSquare className="w-4 h-4 text-amber-500" /> : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}</button></th>
                      <th className="py-2.5 px-2">Entry time</th><th className="py-2.5 px-2">Contract</th><th className="py-2.5 px-2">Side</th>
                      <th className="py-2.5 px-2 text-right">Qty</th><th className="py-2.5 px-2 text-right">Entry</th><th className="py-2.5 px-2 text-right">Exit</th>
                      <th className="py-2.5 px-2 text-right">Ticks</th><th className="py-2.5 px-2">Hold</th><th className="py-2.5 px-2 text-right">Fees</th><th className="py-2.5 px-2 text-right">Net P&L</th><th className="py-2.5 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100/80 dark:divide-neutral-800/50">
                    {rows.map(r => {
                      const dup = dupKeys.has(r.importKey); const sel = selected.has(r.importKey); const isLong = r.direction === 'LONG';
                      return (
                        <tr key={r.importKey} onClick={() => toggle(r.importKey)} className={cn("cursor-pointer transition-colors", sel ? 'bg-amber-50/60 dark:bg-amber-950/15' : 'hover:bg-gray-50/80 dark:hover:bg-neutral-800/40', dup && 'opacity-60')}>
                          <td className="py-2.5 pl-3">{sel ? <CheckSquare className="w-4 h-4 text-amber-500" /> : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}</td>
                          <td className="py-2.5 px-2 text-gray-500 tabular-nums whitespace-nowrap">{format(new Date(r.date), 'MMM d, yyyy HH:mm:ss')}</td>
                          <td className="py-2.5 px-2 font-bold text-gray-900 dark:text-white">{r.symbol}{r.contractMonth && <span className="text-gray-400 font-semibold text-[10px] ml-1">{r.contractMonth}</span>}</td>
                          <td className="py-2.5 px-2"><span className={cn("px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase border", isLong ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20')}>{r.direction}</span></td>
                          <td className="py-2.5 px-2 text-right tabular-nums font-semibold text-gray-700 dark:text-gray-200">{r.contracts}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-gray-600 dark:text-gray-300">{r.entry}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-gray-600 dark:text-gray-300">{r.exit}</td>
                          <td className={cn("py-2.5 px-2 text-right tabular-nums font-bold", r.ticks >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{r.ticks > 0 ? '+' : ''}{r.ticks}</td>
                          <td className="py-2.5 px-2 text-gray-500 tabular-nums whitespace-nowrap">{r.durationMinutes != null ? fmtDuration(r.durationMinutes) : '—'}</td>
                          <td className="py-2.5 px-2 text-right tabular-nums text-gray-500">${r.fees.toFixed(2)}</td>
                          <td className={cn("py-2.5 px-2 text-right tabular-nums font-black font-headline", r.pnl >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{money(r.pnl)}</td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            {dup && <span className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-neutral-800 text-gray-500 text-[9px] font-bold uppercase">Already in journal</span>}
                            {r.warnings && r.warnings.length > 0 && <span title={r.warnings.join('\n')} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 text-[9px] font-bold uppercase ml-1"><Info className="w-3 h-3" /> note</span>}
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
          <div className="px-6 py-4 border-t border-gray-100 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-gray-500 font-medium">
              <span className="font-bold text-gray-900 dark:text-white tabular-nums">{chosen.length}</span> of {rows.length} selected · net <span className={cn("font-bold tabular-nums", netSelected >= 0 ? 'text-emerald-500' : 'text-rose-500')}>{money(netSelected)}</span>
              {dupKeys.size > 0 && <span className="ml-2 text-gray-400">· {dupKeys.size} already in journal (skipped)</span>}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={reset} className="btn-secondary text-xs">Cancel</button>
              <button onClick={handleImport} disabled={busy === 'importing' || chosen.length === 0} className="btn-primary text-xs disabled:opacity-50">
                {busy === 'importing' ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />} Import {chosen.length} trade{chosen.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
