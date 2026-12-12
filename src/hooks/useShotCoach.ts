import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { play } from '../lib/sound';
import { streamCoachReply } from '../lib/coachRequest';
import { coachSystemPrompt, normalize, type CoachData } from '../lib/coachContext';
import { useCoachExtras } from './useCoachExtras';
import { shrinkDataUrl } from '../lib/imageShrink';
import { shotPrompt, type Shot } from '../lib/screenshots';
import type { CoachMessage } from './useCoach';

// One conversation per trade, kept while the app stays open
const chats = new Map<string, CoachMessage[]>();

/**
 * The coach, asked about one trade and its chart picture. The picture goes with
 * every request so follow-up questions can still refer to it.
 */
export function useShotCoach(data: CoachData, shot: Shot | null, picture: () => Promise<string | null>) {
  const key = shot?.id || '';
  const [messages, setMessages] = useState<CoachMessage[]>(() => chats.get(key) || []);
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => normalize(data), [data.cfd, data.fut, data.cfdAccounts, data.futAccounts]);
  const extra = useCoachExtras(rows);
  const ref = useRef(messages); ref.current = messages;
  const current = useRef(key); current.current = key;
  const small = useRef<{ key: string; p: Promise<string | null> } | null>(null);

  useEffect(() => { setMessages(chats.get(key) || []); }, [key]);

  const send = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || busy || !shot) return;
    const mine = shot.id;
    // Answers for a trade the trader has since left are kept for it, not shown on the next one
    const put = (fn: (m: CoachMessage[]) => CoachMessage[]) => {
      const next = fn(chats.get(mine) || []);
      chats.set(mine, next.filter(m => !m.streaming));
      if (current.current === mine) setMessages(next);
    };
    const history = (chats.get(mine) || ref.current).filter(m => !m.error && !m.streaming).slice(-8);
    put(m => [...m, { id: `u${Date.now()}`, role: 'user', content: q, at: Date.now() }]);
    setBusy(true);
    play('send');

    if (small.current?.key !== mine) small.current = { key: mine, p: picture().then(src => (src ? shrinkDataUrl(src) : null)).catch(() => null) };
    const image = await small.current.p;

    const aid = `a${Date.now()}`;
    const show = (content: string) => { if (current.current === mine) setMessages(m => m.some(x => x.id === aid) ? m.map(x => x.id === aid ? { ...x, content } : x) : [...m, { id: aid, role: 'ai', content, at: Date.now(), streaming: true }]); };
    const { reply, error } = await streamCoachReply({
      messages: [
        { role: 'system', content: coachSystemPrompt({ ...data, extra }) },
        { role: 'system', content: shotPrompt(shot, !!image) },
        ...history.map(m => ({ role: m.role === 'ai' ? 'assistant' as const : 'user' as const, content: m.content })),
        { role: 'user', content: q },
      ],
      image,
      onText: show,
    });
    const final: CoachMessage = { id: aid, role: 'ai', content: reply || error, at: Date.now(), error: !reply };
    put(m => [...m.filter(x => x.id !== aid), final]);
    play(reply ? 'receive' : 'error');
    setBusy(false);
  }, [busy, data, extra, shot, picture]);

  const clear = useCallback(() => { chats.delete(key); setMessages([]); }, [key]);
  return { messages, busy, send, clear };
}
