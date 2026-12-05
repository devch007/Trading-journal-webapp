import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Star, Pencil, Trash2, UploadCloud, Loader2, Check } from "lucide-react";
import { format } from "date-fns";
import { TRADE_MISTAKES, EMOTION_OPTIONS, FUTURES_SETUPS, getContractSpec } from "../constants/futuresContracts";
import type { FuturesTrade } from "../types/database";
import { EASE, money, tone, signed, fmtDuration, SideChip } from "./futures/ui";

interface Props {
  trade: FuturesTrade | null;
  onClose: () => void;
  onEdit: (t: FuturesTrade) => void;
  onDelete: (id: string) => Promise<void> | void;
  onSave: (id: string, data: Partial<FuturesTrade>) => Promise<void> | void;
  fetchProof: (id: string) => Promise<string | null>;
}

/** Trade detail: the numbers on top, then a short review that saves itself. */
export function FuturesTradeDrawer({ trade, onClose, onEdit, onDelete, onSave, fetchProof }: Props) {
  const [notes, setNotes] = useState("");
  const [lessons, setLessons] = useState("");
  const [setup, setSetup] = useState("");
  const [rating, setRating] = useState(0);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState<string[]>([]);
  const [proof, setProof] = useState<string | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!trade) return;
    setNotes(trade.notes || ""); setLessons(trade.lessons || ""); setSetup(trade.setup || "");
    setRating(trade.rating ? Math.min(5, trade.rating > 5 ? Math.round(trade.rating / 2) : trade.rating) : 0);
    setEmotions(Array.isArray(trade.emotions) ? trade.emotions : []);
    setMistakes(Array.isArray(trade.mistakes) ? trade.mistakes : []);
    setProof(trade.proof || null); setConfirmDelete(false); setState('idle');
    if (!trade.proof) {
      setLoadingProof(true);
      fetchProof(trade.id).then(p => { setProof(p); setLoadingProof(false); }).catch(() => setLoadingProof(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!trade) return null;

  const save = async (data: Partial<FuturesTrade>) => {
    setState('saving');
    try { await onSave(trade.id, data); setState('saved'); } catch { setState('error'); }
  };
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => { const url = reader.result as string; setProof(url); save({ proof: url }); };
    reader.readAsDataURL(file);
  };

  const spec = getContractSpec(trade.symbol);
  const when = new Date(trade.date);
  const facts: [string, string][] = [
    ['Entry', String(trade.entry)], ['Exit', String(trade.exit)], ['Ticks', signed(trade.ticks)],
    ['R', trade.rMultiple != null ? signed(trade.rMultiple, 'R') : '—'],
    ['Stop', trade.stopLoss != null ? String(trade.stopLoss) : '—'], ['Target', trade.takeProfit != null ? String(trade.takeProfit) : '—'],
    ['Held', trade.durationMinutes != null ? fmtDuration(trade.durationMinutes) : '—'], ['Fees', `$${Number(trade.fees || 0).toFixed(2)}`],
  ];
  const context = [trade.session, trade.timeframe, trade.strategy, trade.marketCondition, ...(trade.tags || [])].filter(Boolean) as string[];

  return (
    <>
      <motion.div className="fixed inset-0 z-[60] ink-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
      <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 340, damping: 36 }}
        className="fixed inset-y-0 right-0 z-[70] w-full sm:w-[480px] flex flex-col border-l" style={{ background: 'var(--i-panel)', borderColor: 'var(--i-line-2)', boxShadow: '-24px 0 80px rgb(0 0 0 / .35)' }}>
        <div className="px-6 h-16 flex items-center justify-between gap-3 border-b shrink-0" style={{ borderColor: 'var(--i-line)' }}>
          <div className="flex items-center gap-2 min-w-0">
            <SideChip direction={trade.direction} />
            <span className="text-[12px] ink-t3 ink-tnum truncate">{format(when, 'EEE, MMM d · HH:mm')}</span>
            <AnimatePresence mode="wait">
              {state !== 'idle' && (
                <motion.span key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[11px] ink-t3 inline-flex items-center gap-1">
                  {state === 'saving' ? 'Saving…' : state === 'saved' ? <><Check className="w-3 h-3" /> Saved</> : <span className="ink-down">Couldn't save</span>}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button className="ink-icon-btn" onClick={() => onEdit(trade)} title="Edit trade"><Pencil className="w-3.5 h-3.5" /></button>
            {confirmDelete
              ? <button className="ink-btn-ghost ink-btn-sm" style={{ color: 'var(--i-down)', borderColor: 'var(--i-down)' }} onClick={async () => { await onDelete(trade.id); onClose(); }}>Delete?</button>
              : <button className="ink-icon-btn" onClick={() => setConfirmDelete(true)} title="Delete trade"><Trash2 className="w-3.5 h-3.5" /></button>}
            <button className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto ink-scroll">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.08, ease: EASE }}>
            {/* Result */}
            <div className="px-6 pt-6 pb-5">
              <h2 className="text-[22px]">{trade.symbol} <span className="ink-t3">×{trade.contracts}</span>{trade.contractMonth && <span className="ink-t4 text-[13px] ml-2">{trade.contractMonth}</span>}</h2>
              {spec && <p className="text-[12px] ink-t3 mt-1">{spec.name}</p>}
              <div className={`text-[44px] ink-num leading-none mt-5 ${tone(trade.pnl)}`}>{money(trade.pnl)}</div>
              <p className="text-[12px] ink-t3 ink-tnum mt-2">Gross {money(trade.grossPnl)} · after ${Number(trade.fees || 0).toFixed(2)} fees</p>
            </div>
            <div className="grid grid-cols-4 border-y" style={{ borderColor: 'var(--i-line)' }}>
              {facts.map(([l, v], i) => (
                <div key={l} className="px-4 py-3" style={{ borderRight: i % 4 !== 3 ? '1px solid var(--i-line)' : undefined, borderTop: i > 3 ? '1px solid var(--i-line)' : undefined }}>
                  <div className="ink-label">{l}</div>
                  <div className="text-[13px] ink-tnum mt-1 truncate" style={{ fontWeight: 500 }}>{v}</div>
                </div>
              ))}
            </div>

            <div className="px-6 py-6 space-y-6">
              {context.length > 0 && <div className="flex flex-wrap gap-1.5">{context.map((c, i) => <span key={i} className="ink-chip">{c}</span>)}</div>}

              <Block label="Setup">
                <input className="ink-input" list="drawer-setups" value={setup} onChange={e => setSetup(e.target.value)} onBlur={() => setup !== (trade.setup || '') && save({ setup: setup || null })} placeholder="What kind of trade was this?" />
                <datalist id="drawer-setups">{FUTURES_SETUPS.map(s => <option key={s} value={s} />)}</datalist>
              </Block>

              <Block label="How well did you execute?">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map(n => (
                    <motion.button key={n} whileTap={{ scale: 0.85 }} onClick={() => { const v = rating === n ? 0 : n; setRating(v); save({ rating: v || null }); }} className="p-1 cursor-pointer" aria-label={`${n} of 5`}>
                      <Star className="w-5 h-5 transition-colors" style={{ color: n <= rating ? 'var(--i-tx)' : 'var(--i-tx-4)', fill: n <= rating ? 'var(--i-tx)' : 'transparent' }} />
                    </motion.button>
                  ))}
                  <span className="ml-2 text-[12px] ink-t3">{['Not rated', 'Poor', 'Sloppy', 'Okay', 'Good', 'Textbook'][rating]}</span>
                </div>
              </Block>

              <Block label="How did you feel?">
                <div className="flex flex-wrap gap-1.5">
                  {EMOTION_OPTIONS.map(e => {
                    const on = emotions.includes(e);
                    return <motion.button key={e} whileTap={{ scale: 0.9 }} onClick={() => { const v = flip(emotions, e); setEmotions(v); save({ emotions: v }); }} className="w-9 h-9 rounded-[10px] text-[16px] cursor-pointer transition-all"
                      style={{ background: on ? 'var(--i-chip)' : 'var(--i-raised)', border: `1px solid ${on ? 'var(--i-line-2)' : 'var(--i-line)'}`, filter: on ? undefined : 'grayscale(1) opacity(.55)' }}>{e}</motion.button>;
                  })}
                </div>
              </Block>

              <Block label="Any mistakes?">
                <div className="flex flex-wrap gap-1.5">
                  {TRADE_MISTAKES.map(m => (
                    <button key={m} onClick={() => { const v = flip(mistakes, m); setMistakes(v); save({ mistakes: v }); }} className={`ink-chip ${mistakes.includes(m) ? 'ink-chip-down' : ''}`} style={{ padding: '5px 10px' }}>{m}</button>
                  ))}
                </div>
              </Block>

              <Block label="Notes">
                <textarea className="ink-input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => notes !== (trade.notes || '') && save({ notes: notes || null })} placeholder="What you saw and why you took it." />
              </Block>
              <Block label="Lesson">
                <textarea className="ink-input" rows={2} value={lessons} onChange={e => setLessons(e.target.value)} onBlur={() => lessons !== (trade.lessons || '') && save({ lessons: lessons || null })} placeholder="What would you do differently?" />
              </Block>

              <Block label="Chart">
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
                {loadingProof ? (
                  <div className="ink-skel h-32" />
                ) : proof ? (
                  <div className="relative group rounded-xl overflow-hidden" style={{ border: '1px solid var(--i-line)' }}>
                    <img src={proof} alt="Trade chart" className="w-full max-h-64 object-cover cursor-zoom-in" onClick={() => setExpanded(true)} />
                    <button onClick={() => fileRef.current?.click()} className="ink-btn ink-btn-sm absolute bottom-2 right-2 opacity-0 group-hover:opacity-100">Replace</button>
                  </div>
                ) : (
                  <button onClick={() => fileRef.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); e.dataTransfer.files?.[0] && handleFile(e.dataTransfer.files[0]); }}
                    className="w-full h-24 rounded-xl flex items-center justify-center gap-2 text-[12px] ink-t3 cursor-pointer transition-colors hover:text-[var(--i-tx)]" style={{ border: '1px dashed var(--i-line-2)' }}>
                    <UploadCloud className="w-4 h-4" /> Drop a screenshot or click to upload
                  </button>
                )}
              </Block>
            </div>
          </motion.div>
        </div>

        <AnimatePresence>
          {expanded && proof && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] bg-black/90 flex items-center justify-center p-6 cursor-zoom-out" onClick={() => setExpanded(false)}>
              <img src={proof} alt="" className="max-w-full max-h-full rounded-xl" />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>
    </>
  );
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return <section><div className="ink-label mb-2">{label}</div>{children}</section>;
}
