import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getAiApiKey } from '../lib/aiVision';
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
          stream: true,
        }),
      });
      if (res.ok && res.body && (res.headers.get('content-type') || '').includes('text/event-stream')) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '', last = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let cut: number;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const line = buf.slice(0, cut).trim(); buf = buf.slice(cut + 2);
            if (!line.startsWith('data:')) continue;
            let ev: any; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
            if (typeof ev.t === 'string') reply += ev.t;
            else if (ev.error) error = String(ev.error);
          }
          // Redraw at most every 50ms so long answers stay smooth
          if (reply && Date.now() - last > 50) { last = Date.now(); show(reply); }
        }
        reply = reply.trim();
        if (error) reply = '';
        else if (!reply) error = 'The coach returned an empty answer. Try again.';
      } else {
        const raw = await res.text();
        let body: any = {};
        try { body = JSON.parse(raw); } catch {}
        if (res.ok && body.reply) reply = body.reply;
        else error = body.message || (typeof body.error === 'string' && body.error !== 'API_KEY_REQUIRED' ? body.error : '') || (res.status === 404 ? 'The coach is not available on this build.' : `The coach hit a server error (${res.status}${raw && !raw.trim().startsWith('<') ? `: ${raw.trim().slice(0, 160)}` : ''}).`);
      }
    } catch {
      if (reply.trim()) reply = reply.trim(); // keep what arrived if the connection dropped mid-answer
      else error = 'Could not reach the coach. Check your connection and try again.';
    }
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
