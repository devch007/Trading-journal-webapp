import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getAiApiKey } from '../lib/aiVision';
import { play } from '../lib/sound';
import { useAuth } from '../contexts/AuthContext';
import { coachSystemPrompt, findInsights, normalize, type CoachData } from '../lib/coachContext';

export interface CoachMessage { id: string; role: 'user' | 'ai'; content: string; at: number; error?: boolean }

const KEEP = 60;
const key = (uid?: string) => `tradex_coach_chat_${uid || 'anon'}`;
const load = (uid?: string): CoachMessage[] => { try { return JSON.parse(localStorage.getItem(key(uid)) || '[]'); } catch { return []; } };

/** The AI coach: one conversation per user, kept on this device, with the whole journal as context */
export function useCoach(data: CoachData, opts: { deep?: boolean } = {}) {
  const { user } = useAuth() as any;
  const uid: string | undefined = user?.id;
  const [messages, setMessages] = useState<CoachMessage[]>(() => load(uid));
  const [busy, setBusy] = useState(false);
  const ref = useRef(messages); ref.current = messages;

  useEffect(() => { setMessages(load(uid)); }, [uid]);
  useEffect(() => { try { localStorage.setItem(key(uid), JSON.stringify(messages.slice(-KEEP))); } catch {} }, [messages, uid]);

  const rows = useMemo(() => normalize(data), [data.cfd, data.fut, data.cfdAccounts, data.futAccounts]);
  const insights = useMemo(() => findInsights(rows), [rows]);

  const send = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history = ref.current.filter(m => !m.error).slice(-10);
    setMessages(m => [...m, { id: `u${Date.now()}`, role: 'user', content: q, at: Date.now() }]);
    setBusy(true);
    play('send');
    let reply = '', error = '';
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: coachSystemPrompt(data) + (opts.deep ? '\n\nThe trader switched on deep mode: give a thorough answer of up to 350 words, with stats tiles and up to two charts where the data supports them.' : '') },
            ...history.map(m => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.content })),
            { role: 'user', content: q },
          ],
          userKey: getAiApiKey() || undefined,
        }),
      });
      const raw = await res.text();
      let body: any = {};
      try { body = JSON.parse(raw); } catch {}
      if (res.ok && body.reply) reply = body.reply;
      else error = body.message || (typeof body.error === 'string' && body.error !== 'API_KEY_REQUIRED' ? body.error : '') || (res.status === 404 ? 'The coach is not available on this build.' : `The coach hit a server error (${res.status}${raw && !raw.trim().startsWith('<') ? `: ${raw.trim().slice(0, 160)}` : ''}).`);
    } catch {
      error = 'Could not reach the coach. Check your connection and try again.';
    }
    setMessages(m => [...m, { id: `a${Date.now()}`, role: 'ai', content: reply || error, at: Date.now(), error: !reply }]);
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
