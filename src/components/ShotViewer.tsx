import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, ChevronLeft, ChevronRight, ImageOff, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { format } from 'date-fns';
import { EASE, SideChip, money } from './futures/ui';
import { Answer, Md, Orb } from './coach/CoachChat';
import { useShotCoach } from '../hooks/useShotCoach';
import { loadProof } from '../hooks/useScreenshots';
import { SHOT_ASKS, SHOT_REVIEW, type Shot } from '../lib/screenshots';
import type { CoachData } from '../lib/coachContext';

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0"><div className="ink-label" style={{ fontSize: 9.5 }}>{label}</div><div className="text-[13px] mt-0.5 truncate tabular-nums" style={{ color: 'var(--i-tx)' }}>{children}</div></div>
);

/**
 * One chart, full size, with its trade beside it and the coach underneath.
 * `ask` starts a review as soon as the window opens (the card's "Ask coach" button).
 */
export function ShotViewer({ shots, index, onIndex, onClose, data, ask, onRemove, paused }: { shots: Shot[]; index: number; onIndex: (i: number) => void; onClose: () => void; data: CoachData; ask?: boolean; onRemove?: (s: Shot) => void; paused?: boolean }) {
  const shot = shots[index] || null;
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const picture = useCallback(() => (shot ? loadProof(shot.src, shot.rawId) : Promise.resolve(null)), [shot?.id]);
  const { messages, busy, send, clear } = useShotCoach(data, shot, picture);

  useEffect(() => {
    if (!shot) return;
    let live = true;
    setSrc(undefined); setText('');
    picture().then(p => { if (live) setSrc(p); });
    return () => { live = false; };
  }, [shot?.id]);

  // Opened from "Ask coach": review this trade once, unless it already has a conversation
  const asked = useRef(false);
  useEffect(() => { if (ask && shot && !asked.current) { asked.current = true; if (!messages.length) send(SHOT_REVIEW); } }, [ask, shot?.id]);

  const go = useCallback((d: number) => { const n = index + d; if (n >= 0 && n < shots.length) onIndex(n); }, [index, shots.length, onIndex]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (paused) return; // a question on top of this window owns the keyboard
      if (e.key === 'Escape') onClose();
      const typing = (e.target as HTMLElement)?.tagName === 'TEXTAREA';
      if (!typing && e.key === 'ArrowLeft') go(-1);
      if (!typing && e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', k);
    const was = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = was; };
  }, [go, onClose, paused]);

  const tail = messages[messages.length - 1];
  useEffect(() => { if (messages.length) end.current?.scrollIntoView({ block: 'end' }); }, [messages.length, busy, tail?.content.length]);
  useEffect(() => { const t = box.current; if (t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 110)}px`; } }, [text]);

  if (!shot) return null;
  const submit = (q = text) => { if (!q.trim() || busy) return; setText(''); send(q); };
  const facts: [string, React.ReactNode][] = ([
    ['Date', format(shot.at, 'EEE d MMM yyyy, HH:mm')],
    ['Account', shot.account || 'No account'],
    ['Entry', shot.entry], ['Exit', shot.exit], ['Size', shot.size],
    ['R multiple', shot.r != null ? `${shot.r > 0 ? '+' : ''}${shot.r}R` : null],
    ['Held', shot.mins != null ? `${shot.mins} min` : null],
    ['Session', shot.session], ['Setup', shot.setup],
  ] as [string, React.ReactNode][]).filter(f => f[1] != null && f[1] !== '');

  return createPortal(
    <div className="ink fixed inset-0 z-[60]" style={{ background: 'transparent' }}>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0" style={{ background: 'rgb(6 6 10 / .82)', backdropFilter: 'blur(10px)' }} onClick={onClose} />
      <motion.div role="dialog" aria-modal="true" aria-label={`Chart for ${shot.symbol}`} initial={{ opacity: 0, scale: 0.975, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.34, ease: EASE }}
        className="absolute inset-0 sm:inset-4 lg:inset-6 flex flex-col lg:flex-row overflow-hidden sm:rounded-[20px] border" style={{ background: 'var(--i-overlay)', borderColor: 'var(--i-line-2)', boxShadow: '0 30px 100px rgb(0 0 0 / .5)' }}>

        {/* The chart */}
        <div className="relative flex-1 min-h-0 max-lg:h-[42dvh] max-lg:flex-none flex items-center justify-center" style={{ background: '#08080b' }}>
          <AnimatePresence mode="wait">
            {src === undefined ? <motion.div key="load" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="ink-skel absolute inset-6" style={{ opacity: 0.35 }} />
              : src ? <motion.img key={shot.id} src={src} alt={`Chart for the ${shot.symbol} trade`} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="max-w-full max-h-full object-contain select-none" draggable={false} />
              : <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center text-[13px] px-6" style={{ color: 'rgb(255 255 255 / .55)' }}><ImageOff className="w-5 h-5 mx-auto mb-2" />This picture could not be loaded.</motion.div>}
          </AnimatePresence>
          {index > 0 && <button onClick={() => go(-1)} aria-label="Previous chart" className="sv-nav left-3"><ChevronLeft className="w-4 h-4" /></button>}
          {index < shots.length - 1 && <button onClick={() => go(1)} aria-label="Next chart" className="sv-nav right-3"><ChevronRight className="w-4 h-4" /></button>}
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] tabular-nums px-2 py-1 rounded-full" style={{ background: 'rgb(0 0 0 / .55)', color: 'rgb(255 255 255 / .7)' }}>{index + 1} / {shots.length}</span>
        </div>

        {/* The trade and the coach */}
        <aside className="lg:w-[410px] shrink-0 flex flex-col min-h-0 flex-1 lg:flex-none border-t lg:border-t-0 lg:border-l" style={{ borderColor: 'var(--i-line)' }}>
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[18px] truncate">{shot.symbol}</h2>
                <SideChip direction={shot.long ? 'LONG' : 'SHORT'} />
                <span className="ink-chip">{shot.src === 'cfd' ? 'CFD' : 'Futures'}</span>
              </div>
              <div className={`text-[26px] tabular-nums mt-1 ${shot.pnl > 0 ? 'ink-up' : shot.pnl < 0 ? 'ink-down' : ''}`} style={{ fontWeight: 600, letterSpacing: '-0.03em' }}>{money(shot.pnl)}</div>
            </div>
            <div className="flex items-center shrink-0 -mr-1.5">
              {onRemove && <button className="ink-icon-btn" onClick={() => onRemove(shot)} aria-label="Remove this chart" title="Remove chart"><Trash2 className="w-4 h-4" /></button>}
              <button className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto ink-scroll px-5 pb-3">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 pb-4">{facts.map(([l, v]) => <Fact key={l} label={l}>{v}</Fact>)}</div>
            {(shot.tags.length > 0 || shot.mistakes.length > 0) && (
              <div className="flex flex-wrap gap-1.5 pb-4">
                {shot.tags.map(t => <span key={`t${t}`} className="ink-chip">{t}</span>)}
                {shot.mistakes.map(t => <span key={`m${t}`} className="ink-chip ink-chip-down">{t}</span>)}
              </div>
            )}
            {shot.notes && <p className="text-[12.5px] ink-t2 leading-relaxed pb-4 whitespace-pre-wrap">{shot.notes}</p>}

            <div className="border-t pt-4" style={{ borderColor: 'var(--i-line)' }}>
              {messages.length === 0 ? (
                <div className="ink-well p-4">
                  <div className="flex items-center gap-2.5"><Orb size={26} live /><div><div className="text-[13.5px]" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>Ask the coach about this trade</div><div className="text-[11.5px] ink-t3 mt-0.5">It looks at this chart, the trade and your history.</div></div></div>
                  <button className="ink-btn w-full mt-3.5" onClick={() => submit(SHOT_REVIEW)} disabled={busy || src === undefined}><Sparkles className="w-3.5 h-3.5" /> Review this trade</button>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">{SHOT_ASKS.map(a => <button key={a} className="ink-chip" onClick={() => submit(a)} disabled={busy}>{a}</button>)}</div>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((m, mi) => m.role === 'user' ? (
                    <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.3 }} className="flex justify-end">
                      <div className="max-w-[88%] text-[13px] leading-relaxed px-3 py-2 rounded-2xl rounded-br-md whitespace-pre-wrap" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)' }}>{m.content}</div>
                    </motion.div>
                  ) : (
                    <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.35 }} className="flex gap-2.5">
                      <span className="mt-0.5"><Orb size={20} /></span>
                      <div className={`min-w-0 flex-1 text-[13px] leading-relaxed ${m.error ? '' : 'ink-t2'}`} style={m.error ? { color: 'var(--i-warn)' } : undefined}>
                        {m.error ? <Md text={m.content} /> : <Answer text={m.content} onPick={submit} live={mi === messages.length - 1 && !m.streaming} busy={busy} />}
                        {m.streaming && <motion.span aria-hidden className="inline-block w-1.5 h-3.5 rounded-sm align-middle mt-1" style={{ background: 'var(--i-up)' }} animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />}
                      </div>
                    </motion.div>
                  ))}
                  {busy && tail?.role === 'user' && (
                    <div className="flex items-center gap-2.5"><Orb size={20} live /><span className="text-[12.5px] ink-t3">Looking at the chart<motion.span animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.4, repeat: Infinity }}>…</motion.span></span></div>
                  )}
                </div>
              )}
              <div ref={end} className="h-1" />
            </div>
          </div>

          <div className="px-5 pb-4 pt-2 shrink-0">
            <div className="flex items-end gap-2 rounded-2xl pl-3.5 pr-2 py-1.5 border transition-colors focus-within:border-[var(--i-line-2)]" style={{ background: 'var(--i-raised)', borderColor: 'var(--i-line)' }}>
              <textarea ref={box} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder="Ask about this trade…" aria-label="Ask the coach about this trade"
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                className="flex-1 min-w-0 bg-transparent resize-none outline-none text-[13.5px] leading-6 py-1 placeholder:text-[var(--i-tx-4)]" style={{ color: 'var(--i-tx)' }} />
              <button onClick={() => submit()} disabled={!text.trim() || busy} aria-label="Send" className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-opacity disabled:opacity-30 disabled:cursor-default" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)' }}><ArrowUp className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center justify-between mt-1.5 px-1">
              <span className="text-[10.5px] ink-t4">Coaching on your own trade, not market advice.</span>
              {messages.length > 0 && !busy && <button onClick={clear} className="text-[11px] ink-t3 inline-flex items-center gap-1 cursor-pointer hover:opacity-80"><RotateCcw className="w-3 h-3" /> Start over</button>}
            </div>
          </div>
        </aside>
      </motion.div>
    </div>,
    document.body
  );
}
