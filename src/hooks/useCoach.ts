import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { streamCoachReply } from '../lib/coachRequest';
import { play } from '../lib/sound';
import { useAuth } from '../contexts/AuthContext';
import { coachSystemPrompt, findInsights, normalize, type CoachData } from '../lib/coachContext';
import { isSkip, journalKey, openerPrompt, planOpener, type OpenerState } from '../lib/coachExtras';
import { useCoachExtras } from './useCoachExtras';
import { format } from 'date-fns';

export interface CoachMessage { id: string; role: 'user' | 'ai'; content: string; at: number; error?: boolean; streaming?: boolean; /** The coach said this without being asked */ opener?: boolean }

/** Chat history as the model reads it. A turn the coach started gets a stand-in question, as a conversation must begin with the trader. */
export const toTurns = (history: CoachMessage[]) => history.flatMap(m => [
  ...(m.opener ? [{ role: 'user' as const, content: '(The trader opened the app without asking anything, and you spoke first.)' }] : []),
  { role: m.role === 'ai' ? 'assistant' as const : 'user' as const, content: m.content },
]);

const KEEP = 60;
const key = (uid?: string) => `tradex_coach_chat_${uid || 'anon'}`;
const load = (uid?: string): CoachMessage[] => { try { return (JSON.parse(localStorage.getItem(key(uid)) || '[]') as CoachMessage[]).filter(m => !m.streaming); } catch { return []; } };

/** The AI coach: one conversation per user, kept on this device, with the whole journal as context */
const openerKey = (uid?: string) => `tradex_coach_opener_${uid || 'anon'}`;
/** Whether the coach may start a conversation on its own. On unless the trader switched it off. */
export const speaksFirst = () => { try { return localStorage.getItem('tradex_coach_speaks_first') !== 'off'; } catch { return true; } };
export const setSpeaksFirst = (on: boolean) => { try { localStorage.setItem('tradex_coach_speaks_first', on ? 'on' : 'off'); } catch {} };

export function useCoach(data: CoachData, opts: { deep?: boolean; /** Journal has loaded: the coach may speak first */ ready?: boolean } = {}) {
  const { user } = useAuth() as any;
  const uid: string | undefined = user?.id;
  const [messages, setMessages] = useState<CoachMessage[]>(() => load(uid));
  const [busy, setBusy] = useState(false);
  const ref = useRef(messages); ref.current = messages;

  useEffect(() => { setMessages(load(uid)); }, [uid]);
  // Saved once an answer is complete, not on every streamed piece
  useEffect(() => { if (busy) return; try { localStorage.setItem(key(uid), JSON.stringify(messages.filter(m => !m.streaming).slice(-KEEP))); } catch {} }, [messages, uid, busy]);

  const rows = useMemo(() => normalize(data), [data.cfd, data.fut, data.cfdAccounts, data.futAccounts]);
  const insights = useMemo(() => findInsights(rows), [rows]);
  const extra = useCoachExtras(rows);
  const full = useMemo(() => ({ ...data, extra }), [data, extra]);

  const send = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history = ref.current.filter(m => !m.error && !m.streaming).slice(-10);
    setMessages(m => [...m, { id: `u${Date.now()}`, role: 'user', content: q, at: Date.now() }]);
    setBusy(true);
    play('send');
    let reply = '', error = '';
    const aid = `a${Date.now()}`;
    // Shows the answer as it is written
    const show = (content: string) => setMessages(m => m.some(x => x.id === aid) ? m.map(x => x.id === aid ? { ...x, content } : x) : [...m, { id: aid, role: 'ai', content, at: Date.now(), streaming: true }]);
    const out = await streamCoachReply({
      messages: [
        { role: 'system', content: coachSystemPrompt(full) + (opts.deep ? '\n\nThe trader switched on deep mode: give a thorough answer of up to 350 words, with stats tiles and up to two charts where the data supports them.' : '') },
        ...toTurns(history),
        { role: 'user', content: q },
      ],
      onText: show,
    });
    reply = out.reply; error = out.error;
    const final: CoachMessage = { id: aid, role: 'ai', content: reply || error, at: Date.now(), error: !reply };
    setMessages(m => m.some(x => x.id === aid) ? m.map(x => x.id === aid ? final : x) : [...m, final]);
    play(reply ? 'receive' : 'error');
    setBusy(false);
  }, [busy, full, opts.deep]);

  // The coach speaks first when the journal has changed since it last did, or on a new day
  const opening = useRef(false);
  useEffect(() => {
    if (!opts.ready || busy || opening.current || !uid || !speaksFirst()) return;
    let last: OpenerState | null = null;
    try { last = JSON.parse(localStorage.getItem(openerKey(uid)) || 'null'); } catch {}
    const all = ref.current;
    const now = new Date();
    const plan = planOpener({ rows, last, lastMessageIsOpener: !!all[all.length - 1]?.opener, hasMessages: all.length > 0, now });
    if (!plan) return;
    opening.current = true;
    // Remembered before asking, so a failed or skipped opener is not retried on every page
    try { localStorage.setItem(openerKey(uid), JSON.stringify({ at: now.getTime(), key: journalKey(rows), day: format(now, 'yyyy-MM-dd') } satisfies OpenerState)); } catch {}
    setBusy(true);
    const aid = `o${Date.now()}`;
    const show = (content: string) => { if (/^\W*s(k(i(p)?)?)?\W*$/i.test(content)) return; setMessages(m => m.some(x => x.id === aid) ? m.map(x => x.id === aid ? { ...x, content } : x) : [...m, { id: aid, role: 'ai', content, at: Date.now(), streaming: true, opener: true }]); };
    streamCoachReply({
      messages: [
        { role: 'system', content: coachSystemPrompt(full) },
        ...toTurns(all.filter(m => !m.error && !m.streaming).slice(-6)),
        { role: 'user', content: openerPrompt(plan, now) },
      ],
      onText: show,
    }).then(({ reply }) => {
      // A failure or a SKIP leaves the chat as it was: the trader never asked for anything
      if (!reply || isSkip(reply)) setMessages(m => m.filter(x => x.id !== aid));
      else { const final: CoachMessage = { id: aid, role: 'ai', content: reply, at: Date.now(), opener: true }; setMessages(m => m.some(x => x.id === aid) ? m.map(x => x.id === aid ? final : x) : [...m, final]); play('receive'); }
    }).finally(() => { setBusy(false); opening.current = false; });
  }, [opts.ready, uid, rows, busy]);

  const clear = useCallback(() => setMessages([]), []);
  /** Ask the last question again, replacing its answer */
  const retry = useCallback(() => {
    const all = ref.current;
    let i = all.length - 1;
    while (i >= 0 && all[i].role !== 'user') i--;
    if (i < 0 || busy) return;
    const q = all[i].content;
    ref.current = all.slice(0, i);
    setMessages(ref.current);
    send(q);
  }, [busy, send]);
  return { messages, busy, send, clear, retry, rows, insights };
}

export type Coach = ReturnType<typeof useCoach>;
