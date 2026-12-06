import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import '../styles/ink.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { GoalCard } from '../components/GoalCard';
import { GoalsSummary, GoalStatus } from '../components/GoalsSummary';
import { GoalHeatmap, DailyHeatmapData, DailyGoalStatus } from '../components/GoalHeatmap';
import { Card, Cols, Nothing } from '../components/futures/InsightsView';
import { EASE, PageHeader, Rise, Seg, money, tone } from '../components/futures/ui';
import { useTrades } from '../hooks/useTrades';
import { useAuth } from '../contexts/AuthContext';
import { useAccountContext } from '../contexts/AccountContext';
import { getTradeDate } from '../lib/timeUtils';
import { startOfDay, startOfWeek, startOfMonth, subDays, format } from 'date-fns';
import { supabase } from '../lib/supabase';
import { play } from '../lib/sound';

type Timeframe = 'Day' | 'Week' | 'Month';
const TABS = [['Day', 'Day'], ['Week', 'Week'], ['Month', 'Month']] as const;

// ─── Defaults ────────────────────────────────────────────────────────────────

const DEFAULT_TARGETS: Record<string, number> = {
  'day-pnl': 300, 'day-loss': -100, 'day-trades': 5, 'day-winrate': 70, 'day-journal': 1,
  'week-pnl': 1000, 'week-loss': -300, 'week-best': 500, 'week-consistency': 80, 'week-streak': 5,
  'month-pnl': 3000, 'month-winrate': 70, 'month-pf': 2.0, 'month-loss': -1000, 'month-trades': 50,
};

// ─── The selected day ────────────────────────────────────────────────────────

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 07:00 to 20:00

function DayGlance({ dayTrades, selectedDay, onDayChange }: { dayTrades: any[], selectedDay: Date, onDayChange: (d: Date) => void }) {
  const today = startOfDay(new Date());
  const isToday = selectedDay.toDateString() === today.toDateString();
  const step = (n: number) => { const d = new Date(selectedDay); d.setDate(d.getDate() + n); onDayChange(d); };

  const title = isToday ? 'Today' : selectedDay.toDateString() === subDays(today, 1).toDateString() ? 'Yesterday' : format(selectedDay, 'EEEE, MMM d');

  const timeline = useMemo(() => HOURS.map(h => {
    const l = dayTrades.filter(t => getTradeDate(t.date).getHours() === h);
    return { label: String(h).padStart(2, '0'), tip: `${String(h).padStart(2, '0')}:00 · ${l.length} trade${l.length === 1 ? '' : 's'}`, value: l.reduce((s, t) => s + (Number(t.pnl) || 0), 0) };
  }), [dayTrades]);

  const best = dayTrades.reduce<any>((b, t) => (!b || (t.pnl || 0) > (b.pnl || 0) ? t : b), null);
  const worst = dayTrades.reduce<any>((w, t) => (!w || (t.pnl || 0) < (w.pnl || 0) ? t : w), null);

  const streak = useMemo(() => {
    if (!dayTrades.length) return { count: 0, win: false };
    const sorted = [...dayTrades].sort((a, b) => getTradeDate(b.date).getTime() - getTradeDate(a.date).getTime());
    const first = sorted[0].isPositive;
    let count = 0;
    for (const t of sorted) { if (t.isPositive === first) count++; else break; }
    return { count, win: !!first };
  }, [dayTrades]);

  const tiles: { label: string; value: string; cls: string }[] = [
    { label: 'Best trade', value: best ? money(best.pnl || 0) : '—', cls: best ? tone(best.pnl || 0) : 'ink-t4' },
    { label: 'Worst trade', value: worst ? money(worst.pnl || 0) : '—', cls: worst ? tone(worst.pnl || 0) : 'ink-t4' },
    { label: 'Trades', value: dayTrades.length ? String(dayTrades.length) : '—', cls: dayTrades.length ? '' : 'ink-t4' },
    { label: streak.count ? (streak.win ? 'Win streak' : 'Loss streak') : 'Streak', value: streak.count ? `${streak.count} in a row` : '—', cls: streak.count ? (streak.win ? 'ink-up' : 'ink-down') : 'ink-t4' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <Card
        i={1}
        className="lg:col-span-2"
        title={title}
        right={
          <div className="flex items-center gap-1">
            {!isToday && <button className="ink-btn-ghost ink-btn-sm mr-1" onClick={() => onDayChange(today)}>Today</button>}
            <button className="ink-icon-btn" onClick={() => step(-1)} aria-label="Previous day"><ChevronLeft className="w-4 h-4" /></button>
            <button className="ink-icon-btn disabled:opacity-30 disabled:cursor-not-allowed" onClick={() => step(1)} disabled={isToday} aria-label="Next day"><ChevronRight className="w-4 h-4" /></button>
          </div>
        }
      >
        {dayTrades.length === 0
          ? <Nothing>No trades on this day</Nothing>
          : <><Cols data={timeline} height={120} /><p className="text-[11.5px] ink-t3 mt-2">P&L by entry hour</p></>}
      </Card>

      <Rise i={2} className="grid grid-cols-2 gap-3">
        {tiles.map(t => (
          <div key={t.label} className="ink-card p-4 flex flex-col justify-center">
            <span className="text-[11.5px] ink-t3">{t.label}</span>
            <span className={`text-[19px] ink-num mt-1.5 ${t.cls}`}>{t.value}</span>
          </div>
        ))}
      </Rise>
    </div>
  );
}

// ─── Goals Page ───────────────────────────────────────────────────────────────

export function Goals() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Timeframe>('Day');
  const [selectedDay, setSelectedDay] = useState<Date>(startOfDay(new Date()));
  const { trades: allTrades, loading } = useTrades();
  const { user } = useAuth();
  const { selectedAccountId, selectedAccount } = useAccountContext();
  const [targets, setTargets] = useState<Record<string, number>>(DEFAULT_TARGETS);
  const [targetsLoading, setTargetsLoading] = useState(true);

  // Account trading rules
  const accountRules = useMemo(() => selectedAccount?.rules?.filter(r => r.enabled) || [], [selectedAccount]);

  // Load targets from Supabase
  useEffect(() => {
    if (!user) {
      setTargetsLoading(false);
      return;
    }
    supabase
      .from('goal_targets')
      .select('goal_id, target')
      .eq('userId', user.id)
      .then(({ data, error }) => {
        if (error) {
          console.error('[Goals] Failed to load targets from DB:', error.message);
        } else if (data && data.length > 0) {
          const loaded: Record<string, number> = { ...DEFAULT_TARGETS };
          data.forEach((row: any) => { loaded[row.goal_id] = Number(row.target); });
          setTargets(loaded);
        }
        setTargetsLoading(false);
      });
  }, [user]);

  const handleTargetChange = useCallback(async (id: string, newTarget: number) => {
    if (!user) return;
    // Optimistic update
    setTargets(prev => ({ ...prev, [id]: newTarget }));
    const { error } = await supabase.from('goal_targets').upsert(
      { userId: user.id, goal_id: id, target: newTarget },
      { onConflict: 'userId,goal_id' }
    );
    if (error) {
      console.error('[Goals] Failed to save target to DB:', error.message);
      play('error');
    } else {
      play('success');
    }
  }, [user]);

  // ── Data: filter by account ─────────────────────────────────────────────
  const trades = useMemo(() =>
    selectedAccountId ? allTrades.filter(t => t.accountId === selectedAccountId) : [],
  [allTrades, selectedAccountId]);

  // ── Stats (unchanged logic) ─────────────────────────────────────────────
  const stats = useMemo(() => {
    const now = new Date();
    // Use selectedDay for day-level stats so navigation works
    const dayStart = startOfDay(selectedDay);
    const dayEnd = new Date(dayStart); dayEnd.setHours(23, 59, 59, 999);
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const monthStart = startOfMonth(now);
    const dayT = trades.filter(t => { const d = getTradeDate(t.date); return d >= dayStart && d <= dayEnd; });
    const by = (start: Date) => trades.filter(t => getTradeDate(t.date) >= start);
    const weekT = by(weekStart), monthT = by(monthStart);

    const pnl = (tl: any[]) => tl.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
    const wr = (tl: any[]) => !tl.length ? 0 : (tl.filter(t => t.isPositive).length / tl.length) * 100;
    const journaled = (tl: any[]) => tl.filter(t => t.notes || t.strategy).length;
    const best = (tl: any[]) => !tl.length ? 0 : Math.max(...tl.map(t => t.pnl || 0));
    const consistency = (tl: any[]) => {
      if (!tl.length) return 0;
      const days = new Set(tl.map(t => getTradeDate(t.date).toDateString()));
      let pos = 0;
      days.forEach(d => { if (tl.filter(t => getTradeDate(t.date).toDateString() === d).reduce((s, t) => s + t.pnl, 0) > 0) pos++; });
      return (pos / days.size) * 100;
    };
    const streak = () => {
      let s = 0, d = new Date();
      while (true) {
        const dt = trades.filter(t => getTradeDate(t.date).toDateString() === d.toDateString());
        if (dt.some(t => t.notes || t.strategy)) { s++; d = subDays(d, 1); } else break;
        if (s > 365) break;
      }
      return s;
    };
    const pf = (tl: any[]) => {
      const w = tl.filter(t => t.pnl > 0).reduce((s, t) => s + t.pnl, 0);
      const l = Math.abs(tl.filter(t => t.pnl < 0).reduce((s, t) => s + t.pnl, 0));
      return l === 0 ? w : w / l;
    };
    const grossLoss = (tl: any[]) => tl.filter(t => (t.pnl || 0) < 0).reduce((s, t) => s + (Number(t.pnl) || 0), 0);
    return {
      day: { pnl: pnl(dayT), loss: grossLoss(dayT), trades: dayT.length, winrate: wr(dayT), journal: journaled(dayT), totalJournalable: dayT.length },
      week: { pnl: pnl(weekT), loss: Math.min(0, pnl(weekT)), best: best(weekT), consistency: consistency(weekT), streak: streak() },
      month: { pnl: pnl(monthT), winrate: wr(monthT), pf: pf(monthT), loss: Math.min(0, pnl(monthT)), trades: monthT.length },
      dayTrades: dayT,
    };
  }, [trades, selectedDay]);

  // ── 7-day sparkline data ────────────────────────────────────────────────
  const last7DaysPnL = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = subDays(new Date(), 6 - i);
    const ds = startOfDay(d);
    const de = new Date(ds); de.setHours(23, 59, 59, 999);
    return trades.filter(t => { const td = getTradeDate(t.date); return td >= ds && td <= de; })
      .reduce((s, t) => s + (Number(t.pnl) || 0), 0);
  }), [trades]);

  // ── Current goals ───────────────────────────────────────────────────────
  const currentGoals = useMemo(() => {
    const T = targets;
    if (activeTab === 'Day') {
      const equity = selectedAccount?.currentEquity || selectedAccount?.initialCapital || 100000;
      const dayTrades = stats.dayTrades;
      const grossLossAbs = Math.abs(stats.day.loss); // absolute gross loss in $

      // Find the daily_loss_limit account rule (if any)
      const dailyLossRule = accountRules.find(r => r.type === 'daily_loss_limit');

      // Resolve day-loss card: use account rule value if available, else fallback to goal target
      let dayLossTarget: number;
      let dayLossCurrent: number;
      let dayLossType: 'pnl' | 'percentage' = 'pnl';

      if (dailyLossRule) {
        if (dailyLossRule.unit === '%') {
          dayLossType = 'percentage';
          dayLossCurrent = equity > 0 ? (grossLossAbs / equity) * 100 : 0;
          dayLossTarget = -dailyLossRule.value; // stored negative for reverse cards
        } else {
          dayLossType = 'pnl';
          dayLossCurrent = stats.day.loss; // negative gross loss
          dayLossTarget = -dailyLossRule.value; // negative limit
        }
      } else {
        dayLossCurrent = stats.day.loss;
        dayLossTarget = T['day-loss'];
        dayLossType = 'pnl';
      }

      const baseGoals = [
        { id: 'day-pnl',     label: 'Daily P&L target',    current: stats.day.pnl,   target: T['day-pnl'],     type: 'pnl' as const,        isHero: true  },
        { id: 'day-loss',    label: 'Daily loss limit', current: dayLossCurrent,  target: dayLossTarget,    type: dayLossType as 'pnl' | 'percentage', reverse: true },
        { id: 'day-trades',  label: 'Trades today',        current: stats.day.trades, target: T['day-trades']                                              },
        { id: 'day-winrate', label: 'Win rate today',      current: stats.day.winrate, target: T['day-winrate'], type: 'percentage' as const               },
        { id: 'day-journal', label: 'Trades journaled',  current: stats.day.journal, target: stats.day.totalJournalable || T['day-journal']               },
      ];

      // Add account trading rules as goal cards — skip daily_loss_limit (already shown above)
      const ruleGoals = accountRules
        .filter(rule => rule.type !== 'daily_loss_limit')
        .map(rule => {
          const todayPnl = dayTrades.reduce((s: number, t: any) => s + (Number(t.pnl) || 0), 0);

          let current = 0;
          let type: 'count' | 'pnl' | 'percentage' = 'count';
          let reverse = false;
          let unit: string | undefined;

          switch (rule.type) {
            case 'max_trades_per_day':
              current = dayTrades.length;
              reverse = true;
              unit = ' trades';
              break;
            case 'max_loss_per_trade': {
              const worst = dayTrades.reduce((w: number, t: any) => Math.min(w, t.pnl || 0), 0);
              current = Math.abs(worst);
              type = 'pnl';
              reverse = true;
              break;
            }
            case 'custom':
              if (rule.unit === 'trades') {
                current = dayTrades.length;
                reverse = true;
                unit = ' trades';
              } else if (rule.unit === '$') {
                current = Math.abs(Math.min(0, todayPnl));
                type = 'pnl';
                reverse = true;
              } else {
                current = equity > 0 ? (Math.abs(Math.min(0, todayPnl)) / equity) * 100 : 0;
                type = 'percentage';
                reverse = true;
              }
              break;
          }

          return {
            id: `rule-${rule.id}`,
            label: rule.name,
            current,
            target: reverse ? -rule.value : rule.value,
            type,
            reverse,
            unit,
            isRule: true,
          };
        });

      return [...baseGoals, ...ruleGoals];
    }
    if (activeTab === 'Week') return [
      { id: 'week-pnl',         label: 'Weekly P&L target',    current: stats.week.pnl,         target: T['week-pnl'],         type: 'pnl' as const,        isHero: true  },
      { id: 'week-loss',        label: 'Weekly loss limit',  current: stats.week.loss,        target: T['week-loss'],        type: 'pnl' as const,        reverse: true },
      { id: 'week-best',        label: 'Best trade this week',      current: stats.week.best,        target: T['week-best'],        type: 'pnl' as const                        },
      { id: 'week-consistency', label: 'Green days',    current: stats.week.consistency, target: T['week-consistency'], type: 'percentage' as const               },
      { id: 'week-streak',      label: 'Journaling streak',    current: stats.week.streak,      target: T['week-streak'],      unit: ' days'                               },
    ];
    return [
      { id: 'month-pnl',     label: 'Monthly P&L target',     current: stats.month.pnl,     target: T['month-pnl'],     type: 'pnl' as const,        isHero: true },
      { id: 'month-winrate', label: 'Monthly win rate', current: stats.month.winrate, target: T['month-winrate'], type: 'percentage' as const              },
      { id: 'month-pf',      label: 'Profit factor',   current: stats.month.pf,      target: T['month-pf'],      prefix: 'x'                              },
      { id: 'month-loss',    label: 'Monthly loss limit',   current: stats.month.loss,    target: T['month-loss'],    type: 'pnl' as const,        reverse: true },
      { id: 'month-trades',  label: 'Trades this month',    current: stats.month.trades,  target: T['month-trades']                                             },
    ];
  }, [activeTab, stats, targets, accountRules, selectedAccount]);

  // ── Goal statuses for summary bar ───────────────────────────────────────
  const goalStatuses = useMemo((): GoalStatus[] => currentGoals.map(g => {
    const pct = g.reverse
      ? Math.max(0, 100 - (g.target !== 0 ? (Math.abs(g.current) / Math.abs(g.target)) * 100 : 0))
      : Math.min(Math.max(g.target !== 0 ? (g.current / g.target) * 100 : 0, 0), 100);
    let s: GoalStatus['status'] = 'not-started';
    if (g.reverse) {
      if (Math.abs(g.current) === 0) s = 'safe';
      else if (pct <= 0) s = 'danger';
      else if (pct <= 30) s = 'in-progress';
      else s = 'on-track';
    } else {
      if (pct >= 100) s = 'achieved';
      else if (pct >= 80) s = 'almost';
      else if (pct >= 50) s = 'on-track';
      else if (pct > 0) s = 'in-progress';
      else s = 'not-started';
    }
    return { id: g.id, status: s };
  }), [currentGoals]);

  const overallPercent = useMemo(() => {
    if (!currentGoals.length) return 0;
    const total = currentGoals.reduce((sum, g) => {
      const pct = g.reverse
        ? Math.max(0, 100 - (g.target !== 0 ? (Math.abs(g.current) / Math.abs(g.target)) * 100 : 0))
        : Math.min(Math.max(g.target !== 0 ? (g.current / g.target) * 100 : 0, 0), 100);
      return sum + pct;
    }, 0);
    return total / currentGoals.length;
  }, [currentGoals]);

  // ── Best day this week (for hero card) ─────────────────────────────────
  const bestDayThisWeek = useMemo(() => {
    const max = Math.max(...last7DaysPnL);
    return max > 0 ? `Best day in the last 7: +$${max.toFixed(2)}` : undefined;
  }, [last7DaysPnL]);

  // ── Heatmap Data Generation ─────────────────────────────────────────────
  const heatmapData = useMemo<DailyHeatmapData[]>(() => {
    if (activeTab === 'Day') return [];
    
    const days: Date[] = [];
    const now = new Date();
    
    if (activeTab === 'Week') {
      const start = startOfWeek(now, { weekStartsOn: 1 }); // Monday
      for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        days.push(d);
      }
    } else if (activeTab === 'Month') {
      const start = startOfMonth(now);
      start.setMonth(start.getMonth() - 2); // Get current and previous 2 months
      
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0); // End of current month
      
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const daysInPeriod = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
      
      for (let i = 0; i < daysInPeriod; i++) {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        days.push(d);
      }
    }

    return days.map(day => {
      const dayStart = startOfDay(day);
      const dayEnd = new Date(dayStart);
      dayEnd.setHours(23, 59, 59, 999);
      
      const dayT = trades.filter(t => {
        const d = getTradeDate(t.date);
        return d >= dayStart && d <= dayEnd;
      });

      const pnl = dayT.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
      const winrate = dayT.length ? (dayT.filter(t => t.isPositive).length / dayT.length) * 100 : 0;
      const tCount = dayT.length;

      const pnlTarget = targets['day-pnl'] || DEFAULT_TARGETS['day-pnl'];
      const lossLimit = targets['day-loss'] || DEFAULT_TARGETS['day-loss'];
      const winrateTarget = targets['day-winrate'] || DEFAULT_TARGETS['day-winrate'];
      
      const getStat = (current: number, target: number, reverse: boolean) => {
        const pct = reverse 
          ? Math.max(0, 100 - (target !== 0 ? (Math.abs(current) / Math.abs(target)) * 100 : 0))
          : Math.min(Math.max(target !== 0 ? (current / target) * 100 : 0, 0), 100);
        if (reverse) {
          if (pct <= 0) return 'breached';
          if (pct <= 50) return 'in-progress';
          return 'achieved';
        } else {
          if (pct >= 100) return 'achieved';
          if (pct >= 50) return 'in-progress';
          return 'not-started';
        }
      };

      const active = tCount > 0;
      
      const goalStatuses: DailyGoalStatus[] = [
        { id: 'pnl', label: 'Daily P&L target', status: active ? (getStat(pnl, pnlTarget, false) as any) : 'not-started' },
        { id: 'loss', label: 'Daily loss limit', status: active ? (getStat(pnl, lossLimit, true) as any) : 'not-started' },
        { id: 'winrate', label: 'Win rate target', status: active ? (getStat(winrate, winrateTarget, false) as any) : 'not-started' },
      ];

      // Add account rule compliance to heatmap
      const equity = selectedAccount?.currentEquity || selectedAccount?.initialCapital || 100000;
      for (const rule of accountRules) {
        let ruleStatus: DailyGoalStatus['status'] = 'not-started';
        if (active) {
          switch (rule.type) {
            case 'max_trades_per_day':
              ruleStatus = tCount > rule.value ? 'breached' : tCount === rule.value ? 'in-progress' : 'achieved';
              break;
            case 'max_loss_per_trade': {
              const worstTrade = dayT.reduce((w, t) => Math.min(w, t.pnl || 0), 0);
              ruleStatus = Math.abs(worstTrade) > rule.value ? 'breached' : 'achieved';
              break;
            }
            case 'daily_loss_limit': {
              const loss = Math.abs(Math.min(0, pnl));
              if (rule.unit === '%') {
                const lossPct = equity > 0 ? (loss / equity) * 100 : 0;
                ruleStatus = lossPct > rule.value ? 'breached' : lossPct >= rule.value * 0.8 ? 'in-progress' : 'achieved';
              } else {
                ruleStatus = loss > rule.value ? 'breached' : 'achieved';
              }
              break;
            }
            case 'custom': {
              if (rule.unit === 'trades') {
                ruleStatus = tCount > rule.value ? 'breached' : 'achieved';
              } else if (rule.unit === '$') {
                const totalLoss = Math.abs(Math.min(0, pnl));
                ruleStatus = totalLoss > rule.value ? 'breached' : 'achieved';
              } else {
                const lossPct = equity > 0 ? (Math.abs(Math.min(0, pnl)) / equity) * 100 : 0;
                ruleStatus = lossPct > rule.value ? 'breached' : 'achieved';
              }
              break;
            }
          }
        }
        goalStatuses.push({ id: `rule-${rule.id}`, label: rule.name, status: ruleStatus });
      }

      const passedGoals = goalStatuses.filter(g => g.status === 'achieved').length;
      const breachedAny = goalStatuses.some(g => g.status === 'breached');
      const score = active ? passedGoals / goalStatuses.length : 0;
      
      return {
        date: day,
        active,
        breachedLimits: active && breachedAny,
        score,
        goals: goalStatuses
      };
    });
  }, [activeTab, trades, targets, accountRules, selectedAccount]);

  const allZero = stats.day.trades === 0 && activeTab === 'Day';

  const busy = loading || targetsLoading;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Goals" middle={<Seg<Timeframe> value={activeTab} onChange={setActiveTab} options={TABS} />}>
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <main className="ink-page space-y-5">
          {busy ? (
            <>
              <div className="ink-skel h-[150px]" style={{ borderRadius: 18 }} />
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {[0, 1, 2].map(i => <div key={i} className="ink-skel h-[210px]" style={{ borderRadius: 18 }} />)}
              </div>
            </>
          ) : (
            <>
              <Rise>
                <GoalsSummary goals={goalStatuses} overallPercent={overallPercent} />
              </Rise>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE }}
                  className="space-y-5"
                >
                  {activeTab === 'Day' && (
                    <DayGlance dayTrades={stats.dayTrades} selectedDay={selectedDay} onDayChange={setSelectedDay} />
                  )}

                  {allZero && (
                    <div className="ink-card px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[14px]">{selectedAccountId ? 'No trades on this day yet' : 'Pick an account to track goals'}</h3>
                        <p className="text-[12.5px] ink-t3 mt-1">Your targets are set. Progress fills in as you log trades.</p>
                      </div>
                      <button className="ink-btn-ghost ink-btn-sm shrink-0 self-start sm:self-auto" onClick={() => navigate(selectedAccountId ? '/trades' : '/accounts')}>
                        {selectedAccountId ? 'Open trades' : 'Open accounts'} <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {currentGoals.map((goal, i) => (
                      <GoalCard
                        key={`${goal.id}-${activeTab}`}
                        index={i}
                        label={goal.label}
                        current={goal.current}
                        target={goal.target}
                        type={goal.type as 'pnl' | 'count' | 'percentage' | 'streak' | undefined}
                        prefix={(goal as any).prefix}
                        unit={(goal as any).unit}
                        reverse={(goal as any).reverse}
                        isHero={(goal as any).isHero}
                        isRule={(goal as any).isRule}
                        sparklineData={(goal as any).isHero ? last7DaysPnL : undefined}
                        bestStat={(goal as any).isHero ? bestDayThisWeek : undefined}
                        onTargetChange={newVal => handleTargetChange(goal.id, newVal)}
                      />
                    ))}
                  </div>

                  {activeTab !== 'Day' && (
                    <GoalHeatmap data={heatmapData} mode={activeTab === 'Week' ? 'week' : 'month'} />
                  )}
                </motion.div>
              </AnimatePresence>
            </>
          )}
        </main>
      </div>
    </MotionConfig>
  );
}
