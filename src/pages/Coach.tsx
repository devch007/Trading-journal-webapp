import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { Menu } from 'lucide-react';
import '../styles/ink.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { useFuturesAccounts } from '../hooks/useFuturesAccounts';
import { useAccountContext } from '../contexts/AccountContext';
import { useAuth } from '../contexts/AuthContext';
import { useCoach, speaksFirst, setSpeaksFirst } from '../hooks/useCoach';
import { CoachChat, DEFAULT_ASKS, Orb } from '../components/coach/CoachChat';
import { Rise, Seg, Toggle, money } from '../components/futures/ui';
import { Cols } from '../components/futures/InsightsView';
import { Line } from '../components/coach/CoachBlocks';
import { byWeekday } from '../lib/coachContext';

const TONE = { good: 'var(--i-up)', warn: 'var(--i-warn)', info: 'var(--i-tx-4)' } as const;

/** The coach on its own page: the conversation, with what it has noticed alongside */
export function Coach() {
  const { user, userProfile } = useAuth() as any;
  const { trades: cfd, loading: cfdLoading } = useTrades();
  const { trades: fut, dailyJournals, loading: futLoading } = useFuturesTrades();
  const { accounts: cfdAccounts } = useAccountContext();
  const { accounts: futAccounts } = useFuturesAccounts();
  const name = (userProfile?.displayName || userProfile?.fullName || user?.email?.split('@')[0] || 'trader').split(' ')[0];
  const data = useMemo(() => ({ cfd, fut, journals: dailyJournals, cfdAccounts, futAccounts, name }), [cfd, fut, dailyJournals, cfdAccounts, futAccounts, name]);
  const [deep, setDeep] = useState(() => localStorage.getItem('tradex_coach_depth') === 'deep');
  const [range, setRange] = useState<'7' | '30' | 'all'>('all');
  const [first, setFirst] = useState(speaksFirst);
  const coach = useCoach(data, { deep, ready: !cfdLoading && !futLoading });
  // A question handed over from another page (/ai-engine?ask=...) is sent once the journal has loaded
  const [params, setParams] = useSearchParams();
  const handed = useRef(false);
  useEffect(() => {
    const q = params.get('ask');
    if (!q || handed.current || cfdLoading || futLoading || coach.busy) return;
    handed.current = true;
    setParams({}, { replace: true });
    coach.send(q.slice(0, 600));
  }, [params, cfdLoading, futLoading, coach.busy]);

  const asks = useMemo(() => [...coach.insights.slice(0, 2).map(i => i.ask), ...DEFAULT_ASKS].slice(0, 4), [coach.insights]);

  const tagged = coach.rows.filter(t => t.tags.length || t.mistakes.length || t.feelings.length).length;
  const noted = coach.rows.filter(t => t.notes).length;
  const sees: [string, string][] = [
    ['CFD trades', String(cfd.length)], ['Futures trades', String(fut.length)], ['Tagged trades', String(tagged)],
    ['Trade notes', String(noted)], ['Journal days', String(dailyJournals.length)], ['Accounts', String(cfdAccounts.length + futAccounts.length)],
  ];

  const shown = useMemo(() => {
    if (range === 'all') return coach.rows;
    const from = Date.now() - Number(range) * 864e5;
    return coach.rows.filter(t => t.at.getTime() >= from);
  }, [coach.rows, range]);
  // Running P&L, one point per trading day so the curve stays smooth
  const curve = useMemo(() => {
    const byDay = new Map<string, { at: number; net: number }>();
    for (const t of shown) {
      const k = t.at.toDateString();
      const d = byDay.get(k) || { at: t.at.getTime(), net: 0 };
      d.net += t.pnl; byDay.set(k, d);
    }
    let sum = 0;
    const pts = [...byDay.values()].sort((x, y) => x.at - y.at).map(d => ({ label: new Date(d.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: (sum += d.net) }));
    return pts.length === 1 ? [{ label: 'Start', value: 0 }, ...pts] : pts;
  }, [shown]);
  const days = useMemo(() => {
    const g = byWeekday(shown);
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => g.find(x => x.label.startsWith(d))).filter(Boolean).map(x => ({ label: x!.label.slice(0, 3), value: x!.net, tip: `${money(x!.net, 0)} · ${x!.n} trades` }));
  }, [shown]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col -mb-16" style={{ height: 'calc(100% + 4rem)' }}>
        <header className="ink-header shrink-0" style={{ position: "relative" }}>
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-[72px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button className="ink-icon-btn md:hidden -ml-1.5" onClick={() => document.dispatchEvent(new CustomEvent('toggleMobileSidebar'))} aria-label="Menu"><Menu className="w-4 h-4" /></button>
              <Orb size={22} live={coach.busy} />
              <h1 className="ink-title ink-grad">Coach</h1>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="hidden sm:inline-flex items-center gap-2 text-[12px] ink-t3" title="The coach starts the conversation when your journal has something new"><Toggle on={first} onChange={v => { setFirst(v); setSpeaksFirst(v); }} label="Coach speaks first" />Speaks first</span>
              <Seg value={deep ? 'deep' : 'quick'} onChange={v => { setDeep(v === 'deep'); localStorage.setItem('tradex_coach_depth', v); }} options={[['quick', 'Quick'], ['deep', 'Deep']]} />
              <div className="hidden md:block"><ThemeToggle /></div>
            </div>
          </div>
        </header>

        <div className="flex-1 min-h-0 w-full max-w-[1240px] mx-auto px-0 sm:px-8 sm:py-6 flex gap-5">
          <Rise className="ink-card ink-hero ink-hero-up flex-1 min-w-0 overflow-hidden max-sm:rounded-none max-sm:border-0"><CoachChat coach={coach} asks={asks} roomy /></Rise>

          <aside className="hidden lg:flex flex-col gap-5 w-[300px] shrink-0 min-h-0 overflow-y-auto ink-scroll">
            <Rise i={1} className="ink-card p-5">
              <h3 className="text-[14px]">What I can see</h3>
              <p className="text-[12px] ink-t3 mt-1">Sent fresh with every question.</p>
              <div className="grid grid-cols-2 gap-2 mt-4">
                {sees.map(([l, v]) => <div key={l} className="ink-well px-3 py-2.5"><div className="text-[17px] ink-num">{v}</div><div className="text-[11px] ink-t3 mt-0.5">{l}</div></div>)}
              </div>
            </Rise>
            {coach.rows.length >= 2 && (
              <Rise i={1} className="ink-card p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[14px]">Running P&L</h3>
                  <button disabled={coach.busy} onClick={() => coach.send('Show me my equity curve and what shaped it.')} className="text-[11px] ink-t3 cursor-pointer hover:opacity-80 disabled:cursor-default">Ask about it</button>
                </div>
                <div className="mt-3"><Seg value={range} onChange={v => setRange(v)} options={[['7', '7D'], ['30', '30D'], ['all', 'All']]} /></div>
                <div className="mt-4">{curve.length >= 2 ? <Line data={curve} height={96} fmt={v => money(v, 0)} /> : <p className="text-[12px] ink-t4 py-6 text-center">Not enough trades in this range.</p>}</div>
                {days.length >= 2 && (<>
                  <div className="ink-label mt-5 mb-2">By weekday</div>
                  <Cols data={days} height={92} fmt={v => money(v, 0)} onPick={coach.busy ? undefined : d => coach.send(`How do I trade on ${d}? Show the numbers.`)} />
                  <p className="text-[11px] ink-t4 mt-2">Tap a day to ask about it.</p>
                </>)}
              </Rise>
            )}
            {coach.insights.length > 0 && (
              <Rise i={2} className="ink-card p-5">
                <h3 className="text-[14px]">Noticed in your journal</h3>
                <div className="mt-3 -mx-2">
                  {coach.insights.slice(0, 7).map(i => (
                    <button key={i.id} disabled={coach.busy} onClick={() => coach.send(i.ask)} className="ink-row w-full text-left flex items-start gap-2.5 px-2 py-2 rounded-lg cursor-pointer disabled:cursor-default">
                      <i className="w-1.5 h-1.5 rounded-full mt-[7px] shrink-0" style={{ background: TONE[i.tone] }} />
                      <span className="min-w-0 flex-1 text-[12.5px] ink-t2 leading-snug">{i.label}</span>
                      <span className="text-[12px] ink-tnum ink-t3 shrink-0">{i.value}</span>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] ink-t4 mt-3">Tap one to ask about it.</p>
              </Rise>
            )}
          </aside>
        </div>
      </div>
    </MotionConfig>
  );
}
