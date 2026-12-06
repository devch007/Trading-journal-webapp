import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Star, Pencil, Trash2, UploadCloud, Check, ArrowRight, Plus, Sparkles, Share2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { TRADE_MISTAKES, EMOTION_OPTIONS, FUTURES_SETUPS, getContractSpec } from "../constants/futuresContracts";
import type { FuturesTrade } from "../types/database";
import { EASE, money, tone, signed, fmtDuration, SideChip, CountUp } from "./futures/ui";
import { FEELING_NAMES } from "../lib/futuresInsights";
import { ShareTradeModal } from "./ShareTradeModal";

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
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [proof, setProof] = useState<string | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!trade) return;
    setNotes(trade.notes || ""); setLessons(trade.lessons || ""); setSetup(trade.setup || "");
    setRating(trade.rating ? Math.min(5, trade.rating > 5 ? Math.round(trade.rating / 2) : trade.rating) : 0);
    setEmotions(Array.isArray(trade.emotions) ? trade.emotions : []);
    setMistakes(Array.isArray(trade.mistakes) ? trade.mistakes : []);
    setTags(Array.isArray(trade.tags) ? trade.tags : []); setTagDraft("");
    setProof(trade.proof || null); setConfirmDelete(false); setState('idle');
    if (!trade.proof) {
      setLoadingProof(true);
      fetchProof(trade.id).then(p => { setProof(p); setLoadingProof(false); }).catch(() => setLoadingProof(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade?.id]);

  const [sharing, setSharing] = useState(false);
  const sharingRef = useRef(false);
  sharingRef.current = sharing;

  useEffect(() => {
    // Escape closes the share picture first, then the trade
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !sharingRef.current) onClose(); };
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
  const context = [trade.session, trade.timeframe, trade.strategy, trade.marketCondition].filter(Boolean) as string[];
  const shownTags = tags.filter(t => !['IMPORTED', 'OCR'].includes(t.toUpperCase()));
  const addTag = () => {
    const add = tagDraft.split(',').map(x => x.trim()).filter(x => x && !tags.some(y => y.toLowerCase() === x.toLowerCase()));
    setTagDraft("");
    if (add.length) { const v = [...tags, ...add]; setTags(v); save({ tags: v }); }
  };
  const win = trade.pnl > 0, loss = trade.pnl < 0;
  const askCoach = () => {
    const q = `Review my ${trade.symbol} ${trade.direction === 'LONG' ? 'long' : 'short'} futures trade from ${format(when, 'EEEE, d MMMM yyyy')} at ${format(when, 'HH:mm')}: `
      + `${trade.contracts} contract${trade.contracts === 1 ? '' : 's'}, in at ${trade.entry}, out at ${trade.exit}, result ${money(trade.pnl)} after fees. What did I do well and what should I change?`;
    onClose();
    navigate('/ai-engine?ask=' + encodeURIComponent(q));
  };
  const accent = win ? 'var(--i-up)' : loss ? 'var(--i-down)' : 'var(--i-tx-3)';
  const tiles: [string, string, string?][] = [
    ['Ticks', signed(trade.ticks), tone(trade.ticks)],
    ['R multiple', trade.rMultiple != null ? signed(trade.rMultiple, 'R') : '—', trade.rMultiple != null ? tone(trade.rMultiple) : 'ink-t4'],
    ['Held', trade.durationMinutes != null ? fmtDuration(trade.durationMinutes) : '—'],
    ['Fees', `$${Number(trade.fees || 0).toFixed(2)}`],
  ];

  return (
    <>
      <motion.div className="fixed inset-0 z-[60] ink-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
      <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 340, damping: 36 }}
        className="fixed inset-y-0 right-0 sm:inset-y-3 sm:right-3 z-[70] w-full sm:w-[500px] flex flex-col overflow-hidden sm:rounded-[22px] border-l sm:border" style={{ background: 'var(--i-panel)', borderColor: 'var(--i-line-2)', boxShadow: '-24px 0 80px rgb(0 0 0 / .4)' }}>
        <span className="absolute pointer-events-none" style={{ left: -90, top: -170, width: 480, height: 420, borderRadius: '50%', background: accent, filter: 'blur(90px)', opacity: 0.16 }} />
        <div className="px-5 h-14 flex items-center justify-between gap-3 shrink-0 relative z-10">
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

        <div className="flex-1 overflow-y-auto ink-scroll relative">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.08, ease: EASE }}>
            {/* Result */}
            <div className="relative px-6 pt-3 pb-6">
              <div className="relative">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <h2 className="text-[20px]">{trade.symbol}</h2>
                  <span className="text-[13px] ink-t3 ink-tnum">× {trade.contracts}</span>
                  {trade.contractMonth && <span className="ink-chip">{trade.contractMonth}</span>}
                  {spec && <span className="text-[12px] ink-t3 truncate">{spec.name}</span>}
                </div>
                <div className={`text-[52px] ink-num leading-none mt-5 ${tone(trade.pnl)}`}><CountUp value={trade.pnl} format={v => money(v)} /></div>
                <div className="flex items-center gap-1.5 mt-3.5 flex-wrap">
                  <span className={`ink-chip ${win ? 'ink-chip-up' : loss ? 'ink-chip-down' : ''}`}>{win ? 'Win' : loss ? 'Loss' : 'Flat'}</span>
                  <span className="ink-chip ink-tnum">Gross {money(trade.grossPnl)}</span>
                  <span className="ink-chip ink-tnum">Fees ${Number(trade.fees || 0).toFixed(2)}</span>
                  <span className="ml-auto flex items-center gap-1.5">
                    <button type="button" className="ink-chip" onClick={askCoach} title="Ask the coach about this trade"><Sparkles className="w-3 h-3" /> Ask coach</button>
                    <button type="button" className="ink-share" onClick={() => setSharing(true)} title="Make a picture of this trade to share"><Share2 className="w-3 h-3" /> Share</button>
                  </span>
                </div>
                <PriceTrack trade={trade} accent={accent} />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 px-6">
              {tiles.map(([l, v, c], i) => (
                <motion.div key={l} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.14 + i * 0.04, ease: EASE }} className="ink-well px-3 py-2.5 min-w-0">
                  <div className="text-[11px] ink-t3 truncate">{l}</div>
                  <div className={`text-[15px] ink-num mt-0.5 truncate ${c || ''}`}>{v}</div>
                </motion.div>
              ))}
            </div>

            <div className="px-6 py-6 space-y-6">
              <Block label="Tags">
                <div className="flex flex-wrap items-center gap-1.5">
                  {context.map(c => <span key={`c-${c}`} className="ink-chip">{c}</span>)}
                  {shownTags.map(t => <button key={t} className="ink-chip ink-chip-on cursor-pointer" title="Remove tag" onClick={() => { const v = tags.filter(x => x !== t); setTags(v); save({ tags: v }); }}>{t} <X className="w-2.5 h-2.5" /></button>)}
                  <span className="inline-flex items-center gap-1 rounded-full pl-2 pr-1" style={{ border: '1px dashed var(--i-line-2)' }}>
                    <Plus className="w-3 h-3 ink-t3" />
                    <input value={tagDraft} onChange={e => setTagDraft(e.target.value)} onBlur={addTag} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} className="w-[84px] bg-transparent outline-none text-[12px] py-1" placeholder="Add tag" aria-label="Add tag" />
                  </span>
                </div>
              </Block>

              <Block label="Setup">
                <input className="ink-input" list="drawer-setups" value={setup} onChange={e => setSetup(e.target.value)} onBlur={() => setup !== (trade.setup || '') && save({ setup: setup || null })} placeholder="What kind of trade was this?" />
                <datalist id="drawer-setups">{FUTURES_SETUPS.map(s => <option key={s} value={s} />)}</datalist>
              </Block>

              <Block label="How well did you execute?">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map(n => (
                    <motion.button key={n} whileTap={{ scale: 0.85 }} onClick={() => { const v = rating === n ? 0 : n; setRating(v); save({ rating: v || null }); }} className="p-1 cursor-pointer" aria-label={`${n} of 5`}>
                      <Star className="w-5 h-5 transition-colors" style={{ color: n <= rating ? 'var(--i-warn)' : 'var(--i-tx-4)', fill: n <= rating ? 'var(--i-warn)' : 'transparent', filter: n <= rating ? 'drop-shadow(0 0 6px color-mix(in srgb, var(--i-warn) 45%, transparent))' : undefined }} />
                    </motion.button>
                  ))}
                  <span className="ml-2 text-[12px] ink-t3">{['Not rated', 'Poor', 'Sloppy', 'Okay', 'Good', 'Textbook'][rating]}</span>
                </div>
              </Block>

              <Block label="How did you feel?">
                <div className="flex flex-wrap gap-1.5">
                  {EMOTION_OPTIONS.map(e => {
                    const on = emotions.includes(e);
                    return <motion.button key={e} whileTap={{ scale: 0.94 }} onClick={() => { const v = flip(emotions, e); setEmotions(v); save({ emotions: v }); }} aria-pressed={on}
                      className="inline-flex items-center gap-1.5 rounded-full pl-2 pr-3 py-1.5 text-[12px] cursor-pointer transition-colors"
                      style={{ background: on ? 'var(--i-cta)' : 'var(--i-raised)', color: on ? 'var(--i-cta-tx)' : 'var(--i-tx-2)', border: `1px solid ${on ? 'transparent' : 'var(--i-line)'}` }}><span className="text-[14px] leading-none">{e}</span>{FEELING_NAMES[e] || ''}</motion.button>;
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
      <ShareTradeModal onClose={() => setSharing(false)} trade={sharing ? {
        id: trade.id, symbol: trade.symbol, name: spec?.name, side: trade.direction === 'SHORT' ? 'Short' : 'Long', size: `× ${trade.contracts}`,
        date: new Date(trade.date), pnl: trade.pnl, entry: String(trade.entry), exit: String(trade.exit), ticks: trade.ticks, r: trade.rMultiple ?? null,
        held: trade.durationMinutes != null ? fmtDuration(trade.durationMinutes) : undefined, setup: trade.setup || undefined,
      } : null} />
    </>
  );
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return <section><div className="ink-label mb-2">{label}</div>{children}</section>;
}

/** Where the trade got in and out, with the stop and target if they were set. Lower prices sit on the left. */
function PriceTrack({ trade, accent }: { trade: FuturesTrade; accent: string }) {
  const marks = [trade.entry, trade.exit, trade.stopLoss, trade.takeProfit].filter((v): v is number => v != null && isFinite(Number(v))).map(Number);
  const lo = Math.min(...marks), hi = Math.max(...marks); const span = hi - lo;
  if (!span) return null;
  const at = (v: number) => 6 + ((v - lo) / span) * 88;
  const e = at(trade.entry), x = at(trade.exit);
  const entryLeft = e <= x;
  const side = (label: string, v: number, bold?: boolean) => (
    <span className={entryLeft === (label === 'Entry') ? 'text-left' : 'text-right'}><span className="block ink-label">{label}</span><span className="block text-[13px] ink-tnum mt-0.5" style={{ fontWeight: bold ? 600 : 500 }}>{v}</span></span>
  );
  const extra = ([['Stop', trade.stopLoss, 'var(--i-down)'], ['Target', trade.takeProfit, 'var(--i-up)']] as const).filter(m => m[1] != null);
  return (
    <div className="mt-6">
      <div className="flex items-end justify-between gap-3">
        {entryLeft ? side('Entry', trade.entry) : side('Exit', trade.exit, true)}
        <span className="inline-flex items-center gap-1 text-[11px] ink-t3 pb-0.5">{trade.direction === 'LONG' ? 'Bought' : 'Sold'} <ArrowRight className="w-3 h-3" style={{ transform: entryLeft ? undefined : 'rotate(180deg)' }} /> {trade.direction === 'LONG' ? 'sold' : 'bought back'}</span>
        {entryLeft ? side('Exit', trade.exit, true) : side('Entry', trade.entry)}
      </div>
      <div className="relative h-5 mt-2">
        <span className="absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ background: 'var(--i-chip)' }} />
        <motion.span className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ left: `${Math.min(e, x)}%`, background: `linear-gradient(to ${entryLeft ? 'right' : 'left'}, color-mix(in srgb, ${accent} 15%, transparent), ${accent})`, boxShadow: `0 0 12px color-mix(in srgb, ${accent} 45%, transparent)` }}
          initial={{ width: 0 }} animate={{ width: `${Math.abs(x - e)}%` }} transition={{ duration: 0.7, delay: 0.2, ease: EASE }} />
        <span className="absolute top-1/2 w-2.5 h-2.5 rounded-full -translate-x-1/2 -translate-y-1/2" style={{ left: `${e}%`, background: 'var(--i-panel)', border: '2px solid var(--i-tx-3)' }} />
        <motion.span className="absolute top-1/2 w-3 h-3 rounded-full -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, background: accent, boxShadow: `0 0 0 4px color-mix(in srgb, ${accent} 22%, transparent)` }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.3, delay: 0.75, ease: EASE }} />
        {extra.map(([l, v, c]) => <span key={l} className="absolute top-0 bottom-0 w-[2px] rounded-full -translate-x-1/2" style={{ left: `${at(Number(v))}%`, background: c }} />)}
      </div>
      {extra.length > 0 && (
        <div className="relative h-4 mt-1">
          {extra.map(([l, v, c]) => { const pos = at(Number(v)); return <span key={l} className="absolute text-[10.5px] ink-tnum whitespace-nowrap" style={{ color: c, ...(pos > 50 ? { right: `${100 - pos}%` } : { left: `${pos}%` }) }}>{l} {v}</span>; })}
        </div>
      )}
    </div>
  );
}
