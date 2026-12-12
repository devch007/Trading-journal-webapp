import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { streamCoachReply } from '../lib/coachRequest';
import { play } from '../lib/sound';
import { useAuth } from '../contexts/AuthContext';
import { coachSystemPrompt, findInsights, normalize, type CoachData } from '../lib/coachContext';

export interface CoachMessage { id: string; role: 'user' | 'ai'; content: string; at: number; error?: boolean; streaming?: boolean }

const KEEP = 60;
const key = (uid?: string) => `tradex_coach_chat_${uid || 'anon'}`;
const load = (uid?: string): CoachMessage[] => { try { return (JSON.parse(localStorage.getItem(key(uid)) || '[]') as CoachMessage[]).filter(m => !m.streaming); } catch { return []; } };

/** The AI coach: one conversation per user, kept on this device, with the whole journal as context */
export function useCoach(data: CoachData, opts: { deep?: boolean } = {}) {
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
        { role: 'system', content: coachSystemPrompt(data) + (opts.deep ? '\n\nThe trader switched on deep mode: give a thorough answer of up to 350 words, with stats tiles and up to two charts where the data supports them.' : '') },
        ...history.map(m => ({ role: m.role === 'ai' ? 'assistant' as const : 'user' as const, content: m.content })),
        { role: 'user', content: q },
      ],
      onText: show,
    });
    reply = out.reply; error = out.error;
    const final: CoachMessage = { id: aid, role: 'ai', content: reply || error, at: Date.now(), error: !reply };
    setMessages(m => m.some(x => x.id === aid) ? m.map(x => x.id === aid ? final : x) : [...m, final]);
    play(reply ? 'receive' : 'error');
    setBusy(false);
  }, [busy, data, opts.deep]);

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
