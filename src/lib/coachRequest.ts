import { supabase } from './supabase';
import { getAiApiKey } from './aiVision';

export interface CoachTurn { role: 'system' | 'user' | 'assistant'; content: string }

/**
 * Sends one question to the coach and reads the answer as it is written.
 * `image` is a picture (data URL) the coach should look at with the first question.
 * Returns the full reply, or an error message that is safe to show.
 */
export async function streamCoachReply(opts: { messages: CoachTurn[]; image?: string | null; onText?: (soFar: string) => void }): Promise<{ reply: string; error: string }> {
  let reply = '', error = '';
  try {
    const { data: s } = await supabase.auth.getSession();
    const token = s.session?.access_token;
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ messages: opts.messages, userKey: getAiApiKey() || undefined, stream: true, ...(opts.image ? { image: opts.image } : {}) }),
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
        if (reply && Date.now() - last > 50) { last = Date.now(); opts.onText?.(reply); }
      }
      reply = reply.trim();
      if (error) reply = '';
      else if (!reply) error = 'The coach returned an empty answer. Try again.';
    } else {
      const raw = await res.text();
      let body: any = {};
      try { body = JSON.parse(raw); } catch {}
      if (res.ok && body.reply) reply = body.reply;
      else error = body.message || (typeof body.error === 'string' && body.error !== 'API_KEY_REQUIRED' ? body.error : '')
        || (res.status === 404 ? 'The coach is not available on this build.' : res.status === 413 ? 'That picture is too large to send to the coach.' : `The coach hit a server error (${res.status}${raw && !raw.trim().startsWith('<') ? `: ${raw.trim().slice(0, 160)}` : ''}).`);
    }
  } catch {
    if (reply.trim()) reply = reply.trim(); // keep what arrived if the connection dropped mid-answer
    else error = 'Could not reach the coach. Check your connection and try again.';
  }
  return { reply, error };
}
