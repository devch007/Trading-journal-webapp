import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowUp, Check, Copy, RefreshCw, RotateCcw } from 'lucide-react';
import type { Coach } from '../../hooks/useCoach';
import { EASE } from '../futures/ui';
import { parseAnswer, ChartBlock, StatsBlock, OptionsBlock } from './CoachBlocks';

/** The coach: a soft green orb with a small friendly face. It blinks, and looks around while it is thinking. */
export function Orb({ size = 28, live = false }: { size?: number; live?: boolean }) {
  const ink = 'color-mix(in srgb, var(--i-up) 22%, #06140e)';
  const big = size >= 30;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }} aria-hidden>
      {live && <motion.span className="absolute inset-0 rounded-full" style={{ background: 'var(--i-up)' }} animate={{ scale: [1, 1.7], opacity: [0.35, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }} />}
      <motion.span className="absolute inset-0 rounded-full" style={{ background: 'radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--i-up) 55%, white), var(--i-up) 55%, color-mix(in srgb, var(--i-up) 55%, black))', boxShadow: '0 0 18px color-mix(in srgb, var(--i-up) 35%, transparent), inset 0 1px 1px rgba(255,255,255,.35)' }}
        animate={live ? { y: [0, -size * 0.05, 0] } : { y: 0 }} transition={live ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.2 }}>
        <svg viewBox="0 0 40 40" className="absolute inset-0 w-full h-full overflow-visible">
          {/* eyes: blink now and then, glance side to side while thinking */}
          <motion.g animate={live ? { x: [0, 2.2, 0, -2.2, 0] } : { x: 0 }} transition={live ? { duration: 2.4, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }}>
            <motion.g style={{ transformOrigin: '20px 18px' }} animate={{ scaleY: [1, 1, 0.12, 1, 1] }} transition={{ duration: 4.2, times: [0, 0.9, 0.94, 0.98, 1], repeat: Infinity }}>
              <ellipse cx="14" cy="18" rx={big ? 2.3 : 2.7} ry={big ? 3.1 : 3.4} fill={ink} />
              <ellipse cx="26" cy="18" rx={big ? 2.3 : 2.7} ry={big ? 3.1 : 3.4} fill={ink} />
              {big && <><circle cx="14.8" cy="16.8" r="0.9" fill="#fff" opacity=".9" /><circle cx="26.8" cy="16.8" r="0.9" fill="#fff" opacity=".9" /></>}
            </motion.g>
          </motion.g>
          {/* smile, with a little blush on the larger sizes */}
          <path d={live ? 'M17.4 26.2 Q20 27.6 22.6 26.2' : 'M15.8 25 Q20 29.4 24.2 25'} fill="none" stroke={ink} strokeWidth={big ? 1.7 : 2.1} strokeLinecap="round" />
          {big && <><ellipse cx="9.6" cy="23.6" rx="2.6" ry="1.5" fill="#ff8fa3" opacity=".45" /><ellipse cx="30.4" cy="23.6" rx="2.6" ry="1.5" fill="#ff8fa3" opacity=".45" /></>}
        </svg>
      </motion.span>
    </span>
  );
}

const TOKEN = /(\*\*[^*\n]+\*\*|`[^`\n]+`|[+\-−]\$[\d,]+(?:\.\d+)?[kK]?)/g;
function inline(s: string): React.ReactNode[] {
  return s.split(TOKEN).map((p, i) => {
    if (!p) return null;
    if (p.startsWith('**')) return <strong key={i} style={{ fontWeight: 600, color: 'var(--i-tx)' }}>{inline(p.slice(2, -2))}</strong>;
    if (p.startsWith('`')) return <code key={i} className="ink-tnum px-1 py-0.5 rounded" style={{ background: 'var(--i-chip)', fontSize: '0.92em' }}>{p.slice(1, -1)}</code>;
    if (/^[+\-−]\$/.test(p)) return <span key={i} className={`ink-tnum ${p[0] === '+' ? 'ink-up' : 'ink-down'}`} style={{ fontWeight: 500 }}>{p}</span>;
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}

/** Enough markdown for a coach's answer: headings, bullets, numbered steps, bold */
export function Md({ text }: { text: string }) {
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((raw, i) => {
        const l = raw.trimEnd();
        if (!l.trim()) return <div key={i} className="h-1" />;
        const h = l.match(/^#{1,4}\s+(.*)$/);
        if (h) return <p key={i} className="pt-1.5" style={{ fontWeight: 600, color: 'var(--i-tx)' }}>{inline(h[1])}</p>;
        const b = l.match(/^(\s*)[-•*]\s+(.*)$/);
        if (b) return <div key={i} className="flex gap-2.5" style={{ paddingLeft: b[1].length >= 2 ? 16 : 0 }}><span className="mt-[9px] w-1 h-1 rounded-full shrink-0" style={{ background: 'var(--i-tx-3)' }} /><p className="min-w-0">{inline(b[2])}</p></div>;
        const n = l.match(/^\s*(\d+)[.)]\s+(.*)$/);
        if (n) return <div key={i} className="flex gap-2.5"><span className="ink-tnum ink-t3 shrink-0 w-4 text-right">{n[1]}.</span><p className="min-w-0">{inline(n[2])}</p></div>;
        return <p key={i}>{inline(l)}</p>;
      })}
    </div>
  );
}

/** A full answer: prose with any charts and stat tiles the coach added, and follow-up choices on the latest one */
export function Answer({ text, onPick, live, busy }: { text: string; onPick: (q: string) => void; live: boolean; busy: boolean }) {
  const parts = useMemo(() => parseAnswer(text), [text]);
  return (
    <div className="space-y-2">
      {parts.map((p, i) => p.t === 'md' ? <Md key={i} text={p.text} />
        : p.t === 'chart' ? <ChartBlock key={i} spec={p.spec} onPick={busy ? undefined : onPick} />
        : p.t === 'stats' ? <StatsBlock key={i} items={p.items} onPick={busy ? undefined : onPick} />
        : live ? <OptionsBlock key={i} items={p.items} onPick={onPick} disabled={busy} /> : null)}
    </div>
  );
}

/** Copy and try-again under an answer */
function Actions({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    const plain = parseAnswer(text).filter(p => p.t === 'md').map(p => (p as any).text).join('\n\n');
    navigator.clipboard?.writeText(plain).then(() => { setDone(true); setTimeout(() => setDone(false), 1400); }).catch(() => {});
  };
  const cls = 'inline-flex items-center gap-1 text-[11px] ink-t3 px-1.5 py-1 rounded-md cursor-pointer hover:bg-[var(--i-chip)] transition-colors';
  return (
    <div className="flex items-center gap-1 mt-2 -ml-1.5">
      <button className={cls} onClick={copy}>{done ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}{done ? 'Copied' : 'Copy'}</button>
      {onRetry && <button className={cls} onClick={onRetry}><RefreshCw className="w-3 h-3" />Try again</button>}
    </div>
  );
}

const TOPICS: { title: string; sub: string; ask: string }[] = [
  { title: 'Full review', sub: 'Everything, with charts', ask: 'Give me a full review of my trading with charts.' },
  { title: 'My equity curve', sub: 'How the account has moved', ask: 'Show me my equity curve and what shaped it.' },
  { title: 'Best and worst', sub: 'Days, hours and markets', ask: 'Chart my best and worst days, hours and markets.' },
  { title: 'Biggest leak', sub: 'What costs me the most', ask: 'What is my biggest leak? Show the numbers.' },
  { title: 'Risk check', sub: 'Size, losses and limits', ask: 'Check my risk: loss sizes, drawdown and account limits.' },
  { title: 'Next session plan', sub: 'Rules to trade by', ask: 'Build me a simple plan for my next session.' },
];

export const DEFAULT_ASKS = ['How did I trade this week?', 'What is my biggest leak?', 'What should I focus on next session?', 'Am I overtrading?'];

export function CoachChat({ coach, asks = DEFAULT_ASKS, roomy = false }: { coach: Coach; asks?: string[]; roomy?: boolean }) {
  const { messages, busy, send, clear, rows, retry } = coach;
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const tail = messages[messages.length - 1];
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length, busy, tail?.content.length]);
  useEffect(() => { const t = box.current; if (t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 140)}px`; } }, [text]);

  const submit = (q = text) => { if (!q.trim() || busy) return; setText(''); send(q); };
  const pad = roomy ? 'px-5 sm:px-8' : 'px-4 sm:px-5';

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className={`flex-1 min-h-0 overflow-y-auto ink-scroll ${pad} py-5`}>
        <div className={roomy ? 'max-w-[720px] mx-auto' : ''}>
          {messages.length === 0 ? (
            <div className="flex flex-col items-center text-center pt-[8vh] pb-4">
              <Orb size={roomy ? 56 : 44} live />
              <h3 className={`${roomy ? 'text-[24px]' : 'text-[19px]'} ink-grad mt-5`}>Ask about your trading</h3>
              <p className="text-[13px] ink-t3 mt-1.5 max-w-[340px]">{rows.length ? `I have read all ${rows.length} of your trades, your tags, notes and account limits.` : 'Log a few trades and I can start finding your patterns.'}</p>
              {roomy ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-6 w-full max-w-[620px]">
                  {TOPICS.map((t, i) => (
                    <motion.button key={t.title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i, ease: EASE }} onClick={() => submit(t.ask)} className="ink-well ink-lift text-left px-3.5 py-3 cursor-pointer">
                      <div className="text-[13px]" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{t.title}</div>
                      <div className="text-[11.5px] ink-t3 mt-0.5">{t.sub}</div>
                    </motion.button>
                  ))}
                </div>
              ) : null}
              <div className={`grid gap-2 ${roomy ? 'mt-2 sm:grid-cols-2 max-w-[620px]' : 'mt-6'} w-full`}>
                {(roomy ? asks.slice(0, 2) : asks).map((a, i) => (
                  <motion.button key={a} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + 0.05 * i, ease: EASE }} onClick={() => submit(a)} className="ink-well text-left text-[13px] px-3.5 py-2.5 cursor-pointer hover:opacity-80 transition-opacity">{a}</motion.button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((m, mi) => m.role === 'user' ? (
                <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.3 }} className="flex justify-end">
                  <div className="max-w-[85%] text-[13.5px] leading-relaxed px-3.5 py-2.5 rounded-2xl rounded-br-md whitespace-pre-wrap" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)' }}>{m.content}</div>
                </motion.div>
              ) : (
                <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE, duration: 0.35 }} className="flex gap-3">
                  <span className="mt-0.5"><Orb size={22} /></span>
                  <div className={`min-w-0 flex-1 text-[13.5px] leading-relaxed ${m.error ? '' : 'ink-t2'}`} style={m.error ? { color: 'var(--i-warn)' } : undefined}>{m.error ? <Md text={m.content} /> : <Answer text={m.content} onPick={submit} live={mi === messages.length - 1 && !m.streaming} busy={busy} />}{m.streaming && <motion.span aria-hidden className="inline-block w-1.5 h-3.5 rounded-sm align-middle mt-1" style={{ background: 'var(--i-up)' }} animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />}{!busy && (!m.error || mi === messages.length - 1) && <Actions text={m.content} onRetry={mi === messages.length - 1 ? retry : undefined} />}</div>
                </motion.div>
              ))}
              <AnimatePresence>
                {busy && tail?.role === 'user' && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3">
                    <Orb size={22} live />
                    <span className="text-[13px] ink-t3">Reading your journal<motion.span animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.4, repeat: Infinity }}>…</motion.span></span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          <div ref={end} className="h-2" />
        </div>
      </div>

      <div className={`${pad} pb-4 pt-2 shrink-0`}>
        <div className={roomy ? 'max-w-[720px] mx-auto' : ''}>
          <div className="flex items-end gap-2 rounded-2xl pl-4 pr-2 py-2 border transition-colors focus-within:border-[var(--i-line-2)]" style={{ background: 'var(--i-raised)', borderColor: 'var(--i-line)' }}>
            <textarea ref={box} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder="Ask your coach…" aria-label="Message the coach"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
              className="flex-1 min-w-0 bg-transparent resize-none outline-none text-[14px] leading-6 py-1 placeholder:text-[var(--i-tx-4)]" style={{ color: 'var(--i-tx)' }} />
            <button onClick={() => submit()} disabled={!text.trim() || busy} aria-label="Send" className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-opacity disabled:opacity-30 disabled:cursor-default" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)' }}><ArrowUp className="w-4 h-4" /></button>
          </div>
          <div className="flex items-center justify-between mt-2 px-1">
            <span className="text-[11px] ink-t4">Coaching on your own journal, not market advice.</span>
            {messages.length > 0 && <button onClick={clear} className="text-[11px] ink-t3 inline-flex items-center gap-1 cursor-pointer hover:opacity-80"><RotateCcw className="w-3 h-3" /> New chat</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
