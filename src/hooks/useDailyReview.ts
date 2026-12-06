import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { coachSystemPrompt, type CoachData, type CoachTrade } from '../lib/coachContext';

const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');
const store = (uid: string | undefined, day: string, scope: string) => `tradex_daily_review_${uid || 'anon'}_${day}${scope === 'all' ? '' : `_${scope}`}`;

/**
 * The coach's short review of the last finished trading day.
 * Written once per day automatically (one request), then kept on this device.
 * Today is only reviewed when the trader asks for it.
 */
export function useDailyReview(data: CoachData, rows: CoachTrade[], ready: boolean, scope: 'all' | 'cfd' | 'futures' = 'all') {
  const { user } = useAuth() as any;
  const uid: string | undefined = user?.id;
  const today = dayKey(new Date());

  // The most recent day with trades before today, and whether today has any
  const { lastDay, tradedToday } = useMemo(() => {
    let last = '';
    let now = false;
    for (const t of rows) {
      const k = dayKey(t.at);
      if (k === today) now = true;
      else if (k < today && k > last) last = k;
    }
    return { lastDay: last, tradedToday: now };
  }, [rows, today]);

  const [day, setDay] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef(new Set<string>());

  const write = useCallback(async (target: string, force = false) => {
    if (!target) return;
    const saved = force ? null : localStorage.getItem(store(uid, target, scope));
    setDay(target); setError('');
    if (saved) { setText(saved); return; }
    setBusy(true); setText('');
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      const label = format(new Date(`${target}T12:00:00`), 'EEEE, MMM d');
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: coachSystemPrompt(data) },
            { role: 'user', content: `${scope === 'all' ? '' : `This statement holds only my ${scope === 'cfd' ? 'CFD' : 'futures'} trades. `}Write my daily review for ${label}${target === today ? ' so far' : ''}. Use only that day's trades, and compare with my usual numbers where it helps. Format: one stats block with three tiles (net P&L, trades and win rate, and the one number that mattered most that day), then three short bullets: what went well, what cost money, and one thing to do next session. Under 90 words. No chart. End with the options block.` },
          ],
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.reply) {
        setText(body.reply);
        try { localStorage.setItem(store(uid, target, scope), body.reply); } catch {}
      } else setError(body.message || (typeof body.error === 'string' && body.error !== 'API_KEY_REQUIRED' ? body.error : '') || 'The review could not be written right now.');
    } catch {
      setError('Could not reach the coach.');
    }
    setBusy(false);
  }, [data, uid, today, scope]);

  // Once the journal has loaded: show the saved review, or write it once
  useEffect(() => {
    if (!ready || !uid) return;
    if (!lastDay) { setDay(''); setText(''); setError(''); return; }
    const k = `${scope}:${lastDay}`;
    // Shown again from this device's copy when the mode changes; written by the coach only once per mode and day
    if (asked.current.has(k) && !localStorage.getItem(store(uid, lastDay, scope))) return;
    asked.current.add(k);
    write(lastDay);
  }, [ready, uid, lastDay, scope]);

  return {
    day, text, busy, error, tradedToday, isToday: day === today,
    label: day ? format(new Date(`${day}T12:00:00`), 'EEEE, MMM d') : '',
    reviewToday: () => write(today, true),
    showLast: () => write(lastDay),
    retry: () => write(day || lastDay, true),
  };
}
