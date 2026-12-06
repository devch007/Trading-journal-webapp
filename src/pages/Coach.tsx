import React, { useMemo } from 'react';
import { MotionConfig } from 'motion/react';
import { Menu } from 'lucide-react';
import '../styles/ink.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { useFuturesAccounts } from '../hooks/useFuturesAccounts';
import { useAccountContext } from '../contexts/AccountContext';
import { useAuth } from '../contexts/AuthContext';
import { useCoach } from '../hooks/useCoach';
import { CoachChat, DEFAULT_ASKS, Orb } from '../components/coach/CoachChat';
import { Rise, money } from '../components/futures/ui';
import { Cols } from '../components/futures/InsightsView';
import { Line } from '../components/coach/CoachBlocks';
import { byWeekday } from '../lib/coachContext';

const TONE = { good: 'var(--i-up)', warn: 'var(--i-warn)', info: 'var(--i-tx-4)' } as const;

/** The coach on its own page: the conversation, with what it has noticed alongside */
export function Coach() {
  const { user, userProfile } = useAuth() as any;
  const { trades: cfd } = useTrades();
  const { trades: fut, dailyJournals } = useFuturesTrades();
  const { accounts: cfdAccounts } = useAccountContext();
  const { accounts: futAccounts } = useFuturesAccounts();
  const name = (userProfile?.displayName || userProfile?.fullName || user?.email?.split('@')[0] || 'trader').split(' ')[0];
  const data = useMemo(() => ({ cfd, fut, journals: dailyJournals, cfdAccounts, futAccounts, name }), [cfd, fut, dailyJournals, cfdAccounts, futAccounts, name]);
  const coach = useCoach(data);
  const asks = useMemo(() => [...coach.insights.slice(0, 2).map(i => i.ask), ...DEFAULT_ASKS].slice(0, 4), [coach.insights]);

  const tagged = coach.rows.filter(t => t.tags.length || t.mistakes.length || t.feelings.length).length;
  const noted = coach.rows.filter(t => t.notes).length;
  const sees: [string, string][] = [
    ['CFD trades', String(cfd.length)], ['Futures trades', String(fut.length)], ['Tagged trades', String(tagged)],
    ['Trade notes', String(noted)], ['Journal days', String(dailyJournals.length)], ['Accounts', String(cfdAccounts.length + futAccounts.length)],
  ];

  // Running P&L, one point per trade in time order
  const curve = useMemo(() => {
    let sum = 0;
    return [...coach.rows].sort((x, y) => x.at.getTime() - y.at.getTime()).map(t => ({ label: t.at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: (sum += t.pnl) }));
  }, [coach.rows]);
  const days = useMemo(() => {
    const g = byWeekday(coach.rows);
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => g.find(x => x.label.startsWith(d))).filter(Boolean).map(x => ({ label: x!.label.slice(0, 3), value: x!.net, tip: `${money(x!.net, 0)} · ${x!.n} trades` }));
  }, [coach.rows]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col -mb-16" style={{ height: 'calc(100% + 4rem)' }}>
        <header className="shrink-0 border-b" style={{ borderColor: 'var(--i-line)' }}>
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button className="ink-icon-btn md:hidden -ml-1.5" onClick={() => document.dispatchEvent(new CustomEvent('toggleMobileSidebar'))} aria-label="Menu"><Menu className="w-4 h-4" /></button>
              <Orb size={22} live={coach.busy} />
              <h1 className="text-[19px] ink-grad">Coach</h1>
            </div>
            <div className="hidden md:block"><ThemeToggle /></div>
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
            {curve.length >= 2 && (
              <Rise i={1} className="ink-card p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[14px]">Running P&L</h3>
                  <button disabled={coach.busy} onClick={() => coach.send('Show me my equity curve and what shaped it.')} className="text-[11px] ink-t3 cursor-pointer hover:opacity-80 disabled:cursor-default">Ask about it</button>
                </div>
                <div className="mt-4"><Line data={curve} height={96} fmt={v => money(v, 0)} /></div>
                {days.length >= 2 && (<>
                  <div className="ink-label mt-5 mb-2">By weekday</div>
                  <Cols data={days} height={92} fmt={v => money(v, 0)} />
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
