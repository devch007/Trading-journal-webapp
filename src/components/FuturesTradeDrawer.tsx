import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Star, Pencil, Trash2, UploadCloud, Image as ImageIcon, Loader2, Shield, Target, Clock, Zap, BookOpen, AlertTriangle, Save, CheckCircle2 } from "lucide-react";
import { cn } from "../lib/utils";
import { TRADE_MISTAKES, EMOTION_OPTIONS, getContractSpec } from "../constants/futuresContracts";
import type { FuturesTrade } from "../types/database";
import { fmtDuration } from "./FuturesTradeModal";

interface Props {
  trade: FuturesTrade | null;
  onClose: () => void;
  onEdit: (t: FuturesTrade) => void;
  onDelete: (id: string) => Promise<void> | void;
  onSave: (id: string, data: Partial<FuturesTrade>) => Promise<void> | void;
  fetchProof: (id: string) => Promise<string | null>;
}

const money = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FuturesTradeDrawer({ trade, onClose, onEdit, onDelete, onSave, fetchProof }: Props) {
  const [notes, setNotes] = useState("");
  const [lessons, setLessons] = useState("");
  const [rating, setRating] = useState(0);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState<string[]>([]);
  const [proof, setProof] = useState<string | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!trade) return;
    setNotes(trade.notes || "");
    setLessons(trade.lessons || "");
    setRating(trade.rating || 0);
    setEmotions(Array.isArray(trade.emotions) ? trade.emotions : []);
    setMistakes(Array.isArray(trade.mistakes) ? trade.mistakes : []);
    setProof(trade.proof || null);
    setConfirmDelete(false);
    setSaved(false);
    if (!trade.proof) {
      setLoadingProof(true);
      fetchProof(trade.id).then(p => { setProof(p); setLoadingProof(false); }).catch(() => setLoadingProof(false));
    }
  }, [trade?.id]);

  if (!trade) return null;

  const spec = getContractSpec(trade.symbol);
  const isLong = trade.direction === 'LONG';
  const isPos = trade.pnl >= 0;
  const entryDate = new Date(trade.date);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(trade.id, { notes: notes || null, lessons: lessons || null, rating: rating || null, emotions, mistakes, proof });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally { setSaving(false); }
  };

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setProof(dataUrl);
      await onSave(trade.id, { proof: dataUrl });
    };
    reader.readAsDataURL(file);
  };

  const dirty = notes !== (trade.notes || "") || lessons !== (trade.lessons || "") || rating !== (trade.rating || 0)
    || JSON.stringify(emotions) !== JSON.stringify(trade.emotions || []) || JSON.stringify(mistakes) !== JSON.stringify(trade.mistakes || []);

  return (
    <AnimatePresence>
      <motion.div key="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] bg-slate-950/40 dark:bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.aside
        key="drawer"
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        className="fixed inset-y-0 right-0 z-[70] w-full sm:w-[520px] bg-white dark:bg-[#13141b] border-l border-gray-200/80 dark:border-neutral-800 shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-gray-100 dark:border-neutral-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className={cn("w-10 h-10 rounded-2xl flex items-center justify-center text-xs font-black border", isLong ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" : "bg-rose-500/10 text-rose-500 border-rose-500/20")}>
              {isLong ? 'L' : 'S'}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white font-headline">{trade.symbol}{trade.contractMonth ? <span className="text-gray-400 text-sm font-semibold ml-1">{trade.contractMonth}</span> : null}</h2>
                <span className={cn("px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase", isLong ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400")}>{trade.direction}</span>
                <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-gray-100 dark:bg-neutral-800 text-gray-500">×{trade.contracts}</span>
              </div>
              <p className="text-[11px] text-gray-400 font-medium tabular-nums">
                {entryDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} · {entryDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                {spec ? ` · ${spec.name}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => onEdit(trade)} title="Edit" className="p-2 rounded-xl text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"><Pencil className="w-4 h-4" /></button>
            {confirmDelete ? (
              <button onClick={async () => { await onDelete(trade.id); onClose(); }} className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer">Confirm</button>
            ) : (
              <button onClick={() => setConfirmDelete(true)} title="Delete" className="p-2 rounded-xl text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"><Trash2 className="w-4 h-4" /></button>
            )}
            <button onClick={onClose} className="p-2 rounded-xl text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar p-6 space-y-5">
          {/* P&L hero */}
          <div className={cn("rounded-3xl p-5 border flex items-center justify-between gap-4", isPos ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/60 dark:border-emerald-800/40" : "bg-rose-50 dark:bg-rose-950/30 border-rose-200/60 dark:border-rose-800/40")}>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Net P&L</p>
              <h3 className={cn("text-3xl font-black tabular-nums tracking-tight font-headline", isPos ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>{money(trade.pnl)}</h3>
              <p className="text-[11px] text-gray-500 tabular-nums mt-0.5">Gross {money(trade.grossPnl)} · Fees -${Number(trade.fees).toFixed(2)}</p>
            </div>
            <div className="text-right space-y-1">
              <p className={cn("text-xl font-black tabular-nums font-headline", trade.ticks >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>{trade.ticks > 0 ? '+' : ''}{trade.ticks} <span className="text-xs font-semibold text-gray-400">ticks</span></p>
              {trade.rMultiple != null && <p className={cn("text-sm font-bold tabular-nums", trade.rMultiple >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>{trade.rMultiple > 0 ? '+' : ''}{trade.rMultiple}R</p>}
            </div>
          </div>

          {/* Execution grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <Cell label="Entry" value={String(trade.entry)} />
            <Cell label="Exit" value={String(trade.exit)} />
            <Cell label="Points" value={`${trade.points > 0 ? '+' : ''}${Number(Number(trade.points).toFixed(4))}`} />
            <Cell label="Stop" value={trade.stopLoss != null ? String(trade.stopLoss) : '—'} icon={<Shield className="w-3 h-3 text-rose-500" />} />
            <Cell label="Target" value={trade.takeProfit != null ? String(trade.takeProfit) : '—'} icon={<Target className="w-3 h-3 text-emerald-500" />} />
            <Cell label="Risk" value={trade.riskDollars != null ? `$${trade.riskDollars.toFixed(2)}` : '—'} />
            <Cell label="Duration" value={trade.durationMinutes != null ? fmtDuration(trade.durationMinutes) : '—'} icon={<Clock className="w-3 h-3 text-gray-400" />} />
            <Cell label="MAE / MFE" value={`${trade.mae ?? '—'} / ${trade.mfe ?? '—'}`} />
            <Cell label="Tick" value={`${trade.tickSize} = $${trade.tickValue}`} />
          </div>

          {/* Context chips */}
          <div className="flex flex-wrap gap-1.5">
            {[trade.session, trade.timeframe, trade.setup, trade.strategy, trade.marketCondition, trade.bias, trade.confidence && `${trade.confidence} conf.`].filter(Boolean).map((c, i) => (
              <span key={i} className="px-2.5 py-1 rounded-xl bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-300 text-[11px] font-semibold">{c}</span>
            ))}
            {(trade.tags || []).map(t => (
              <span key={t} className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 text-[11px] font-semibold">{t}</span>
            ))}
          </div>

          {/* Screenshot */}
          <section className="space-y-2">
            <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5"><ImageIcon className="w-3.5 h-3.5 text-blue-500" /> Chart Screenshot</h4>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
            {loadingProof ? (
              <div className="h-40 rounded-2xl bg-gray-50 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800 flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>
            ) : proof ? (
              <div className="relative group rounded-2xl overflow-hidden border border-gray-200/70 dark:border-neutral-800">
                <img src={proof} alt="trade proof" className="w-full max-h-72 object-cover cursor-zoom-in" onClick={() => setExpanded(true)} />
                <button onClick={() => fileRef.current?.click()} className="absolute bottom-2 right-2 px-2.5 py-1.5 rounded-xl bg-black/60 text-white text-[10px] font-bold opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">Replace</button>
              </div>
            ) : (
              <button onClick={() => fileRef.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); e.dataTransfer.files?.[0] && handleFile(e.dataTransfer.files[0]); }}
                className="w-full h-32 rounded-2xl border border-dashed border-gray-300 dark:border-neutral-700 bg-gray-50/50 dark:bg-neutral-900/30 flex flex-col items-center justify-center gap-1.5 text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors cursor-pointer">
                <UploadCloud className="w-5 h-5" />
                <span className="text-[11px] font-semibold">Drop or click to upload chart</span>
              </button>
            )}
          </section>

          {/* Rating */}
          <section className="space-y-2">
            <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5"><Star className="w-3.5 h-3.5 text-amber-500" /> Execution Quality</h4>
            <div className="flex items-center gap-1">
              {Array.from({ length: 10 }).map((_, i) => (
                <button key={i} onClick={() => setRating(i + 1)} className="p-0.5 cursor-pointer">
                  <Star className={cn("w-5 h-5 transition-colors", i < rating ? "fill-amber-400 text-amber-400" : "text-gray-300 dark:text-neutral-700")} />
                </button>
              ))}
              <span className="ml-2 text-xs font-bold tabular-nums text-gray-500">{rating || '—'}/10</span>
            </div>
          </section>

          {/* Emotions */}
          <section className="space-y-2">
            <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-violet-500" /> Mental State</h4>
            <div className="flex flex-wrap gap-1.5">
              {EMOTION_OPTIONS.map(e => (
                <button key={e} onClick={() => toggle(emotions, setEmotions, e)} className={cn("w-9 h-9 rounded-xl text-lg transition-all cursor-pointer border", emotions.includes(e) ? "bg-violet-50 dark:bg-violet-950/40 border-violet-300 dark:border-violet-700 scale-105" : "bg-gray-50 dark:bg-neutral-800 border-transparent hover:border-gray-300 dark:hover:border-neutral-600")}>{e}</button>
              ))}
            </div>
          </section>

          {/* Mistakes */}
          <section className="space-y-2">
            <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 text-rose-500" /> Mistakes</h4>
            <div className="flex flex-wrap gap-1.5">
              {TRADE_MISTAKES.map(m => (
                <button key={m} onClick={() => toggle(mistakes, setMistakes, m)} className={cn("px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-all cursor-pointer border", mistakes.includes(m) ? "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800" : "bg-gray-50 dark:bg-neutral-800 text-gray-500 border-transparent hover:border-gray-300 dark:hover:border-neutral-600")}>{m}</button>
              ))}
            </div>
          </section>

          {/* Notes & lessons */}
          <section className="space-y-2">
            <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5 text-blue-500" /> Trade Notes</h4>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder="Setup, context, what you saw and why you entered…" className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-2xl px-3.5 py-2.5 text-xs text-gray-900 dark:text-white placeholder:text-gray-400 font-medium focus:outline-none focus:ring-1 focus:ring-black/10 dark:focus:ring-white/20 resize-none" />
            <textarea value={lessons} onChange={e => setLessons(e.target.value)} rows={2} placeholder="Lesson: what would you do differently next time?" className="w-full bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 rounded-2xl px-3.5 py-2.5 text-xs text-gray-900 dark:text-white placeholder:text-gray-400 font-medium focus:outline-none focus:ring-1 focus:ring-amber-400/30 resize-none" />
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-neutral-800 flex items-center justify-between gap-3 bg-white dark:bg-[#13141b]">
          <span className="text-[11px] text-gray-400 font-medium">{dirty ? 'Unsaved changes' : saved ? <span className="inline-flex items-center gap-1 text-emerald-500"><CheckCircle2 className="w-3.5 h-3.5" /> Saved</span> : 'Journal up to date'}</span>
          <button onClick={handleSave} disabled={saving || !dirty} className="btn-primary disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Journal
          </button>
        </div>

        {expanded && proof && (
          <div className="fixed inset-0 z-[90] bg-black/90 flex items-center justify-center p-6 cursor-zoom-out" onClick={() => setExpanded(false)}>
            <img src={proof} alt="" className="max-w-full max-h-full rounded-2xl shadow-2xl" />
          </div>
        )}
      </motion.aside>
    </AnimatePresence>
  );
}

function Cell({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="p-3 rounded-2xl bg-gray-50/70 dark:bg-neutral-900/50 border border-gray-100 dark:border-neutral-800/60">
      <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider flex items-center gap-1">{icon}{label}</p>
      <p className="text-xs font-bold text-gray-800 dark:text-gray-200 tabular-nums mt-0.5 truncate">{value}</p>
    </div>
  );
}
