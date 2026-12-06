import React from 'react';
import { format, isSameDay } from 'date-fns';
import { Check, X, Minus } from 'lucide-react';
import { Card, Kpi } from './futures/InsightsView';

export interface DailyGoalStatus {
  id: string;
  label: string;
  status: 'achieved' | 'breached' | 'in-progress' | 'not-started';
}

export interface DailyHeatmapData {
  date: Date;
  active: boolean;
  score: number; // 0 to 1 representing percentage of positive goals
  breachedLimits: boolean; // True if max loss or something critical was breached
  goals: DailyGoalStatus[];
}

interface GoalHeatmapProps {
  data: DailyHeatmapData[];
  mode: 'week' | 'month';
}

const mix = (token: string, pct: number) => `color-mix(in srgb, var(${token}) ${pct}%, transparent)`;
const wash = (token: string, pct: number) => `linear-gradient(155deg, ${mix(token, Math.round(pct * 1.35))}, ${mix(token, Math.round(pct * 0.4))})`;

/** Token and strength for a day: red for a breach, amber under half, green scaled by score */
function dayTone(day: DailyHeatmapData): { token: string; pct: number } | null {
  if (!day.active) return null;
  if (day.breachedLimits) return { token: '--i-down', pct: 46 };
  if (day.score < 0.5) return { token: '--i-warn', pct: 30 };
  return { token: '--i-up', pct: Math.round(16 + day.score * 50) };
}

const dayTip = (day: DailyHeatmapData) =>
  `${format(day.date, 'EEE, MMM d')} · ${!day.active ? 'No trades' : day.breachedLimits ? 'A limit was broken' : `${Math.round(day.score * 100)}% of goals met`}`;

function Legend() {
  const items: [string, string][] = [
    [wash('--i-up', 66), 'All goals met'],
    [wash('--i-up', 30), 'Most met'],
    [wash('--i-warn', 30), 'Under half'],
    [wash('--i-down', 46), 'Limit broken'],
    ['var(--i-raised)', 'No trades'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-4 mt-5 border-t" style={{ borderColor: 'var(--i-line)' }}>
      {items.map(([bg, label]) => (
        <span key={label} className="inline-flex items-center gap-2 text-[11.5px] ink-t3">
          <i className="w-3 h-3 rounded-[4px] border" style={{ background: bg, borderColor: 'var(--i-line)' }} />{label}
        </span>
      ))}
    </div>
  );
}

function MonthGrid({ label, days, large }: { label: string; days: DailyHeatmapData[]; large: boolean }) {
  const now = new Date();
  const active = days.filter(d => d.active);
  const clean = active.filter(d => d.score === 1 && !d.breachedLimits).length;
  const pad = days.length ? (days[0].date.getDay() + 6) % 7 : 0; // Monday first
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between mb-2.5">
        <h4 className="text-[13px]">{label}</h4>
        <span className="text-[11.5px] ink-t3 ink-tnum">{active.length ? `${clean} of ${active.length} clean` : 'No trades'}</span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="ink-label text-center pb-1">{d}</span>)}
        {Array.from({ length: pad }).map((_, i) => <span key={`pad-${i}`} />)}
        {days.map(day => {
          const t = dayTone(day);
          return (
            <div
              key={day.date.toDateString()}
              title={dayTip(day)}
              className={`${large ? 'h-11 sm:h-14' : 'h-9'} rounded-lg flex flex-col items-center justify-center leading-none`}
              style={{
                color: t ? 'var(--i-tx)' : 'var(--i-tx-3)',
                background: t ? wash(t.token, t.pct) : 'var(--i-raised)',
                border: `1px solid ${isSameDay(day.date, now) ? 'var(--i-line-2)' : 'transparent'}`,
              }}
            >
              <span className="text-[11px] ink-tnum">{format(day.date, 'd')}</span>
              {t && large && <span className="hidden sm:block text-[9px] ink-tnum mt-1" style={{ opacity: 0.8 }}>{day.breachedLimits ? 'Broken' : `${Math.round(day.score * 100)}%`}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const GoalHeatmap: React.FC<GoalHeatmapProps> = ({ data, mode }) => {
  if (data.length === 0) return null;
  const now = new Date();

  if (mode === 'week') {
    const goals = data[0]?.goals || [];
    const cols = { gridTemplateColumns: 'minmax(120px, 1.6fr) repeat(7, minmax(36px, 1fr))' };
    const active = data.filter(d => d.active);
    const clean = active.filter(d => d.score === 1 && !d.breachedLimits).length;

    return (
      <Card title="This week, day by day" right={active.length ? `${clean} of ${active.length} clean day${active.length === 1 ? '' : 's'}` : 'No trades yet'}>
        <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
          <div className="min-w-[460px]">
            <div className="grid gap-1.5 items-end pb-2" style={cols}>
              <span className="ink-label">Goal</span>
              {data.map(day => {
                const today = isSameDay(day.date, now);
                return (
                  <span key={day.date.toDateString()} className="flex flex-col items-center gap-1">
                    <span className="ink-label" style={today ? { color: 'var(--i-tx)' } : undefined}>{format(day.date, 'EEE')}</span>
                    <span className={`text-[13px] ink-num ${today ? '' : 'ink-t3'}`}>{format(day.date, 'd')}</span>
                  </span>
                );
              })}
            </div>

            {goals.map(goal => (
              <div key={goal.id} className="grid gap-1.5 items-center py-1.5 border-t" style={{ ...cols, borderColor: 'var(--i-line)' }}>
                <span className="text-[12.5px] ink-t2 truncate pr-2" title={goal.label}>{goal.label}</span>
                {data.map(day => {
                  const status = day.active ? (day.goals.find(g => g.id === goal.id)?.status || 'not-started') : 'not-started';
                  const token = status === 'achieved' ? '--i-up' : status === 'breached' ? '--i-down' : status === 'in-progress' ? '--i-warn' : null;
                  const text = !day.active ? 'No trades' : status === 'achieved' ? 'Met' : status === 'breached' ? 'Broken' : status === 'in-progress' ? 'Partly met' : 'Not met';
                  return (
                    <span key={day.date.toDateString()} className="flex justify-center">
                      <span
                        title={`${format(day.date, 'EEE, MMM d')} · ${text}`}
                        className="w-full max-w-[40px] h-8 rounded-lg flex items-center justify-center"
                        style={{ background: token ? wash(token, 34) : 'var(--i-raised)', color: token ? `var(${token})` : 'var(--i-tx-4)' }}
                      >
                        {status === 'achieved' ? <Check className="w-3.5 h-3.5" /> : status === 'breached' ? <X className="w-3.5 h-3.5" /> : status === 'in-progress' ? <i className="w-1.5 h-1.5 rounded-full" style={{ background: 'currentColor' }} /> : <Minus className="w-3 h-3" />}
                      </span>
                    </span>
                  );
                })}
              </div>
            ))}

            <div className="grid gap-1.5 items-center pt-3 border-t" style={{ ...cols, borderColor: 'var(--i-line)' }}>
              <span className="ink-label">Day overall</span>
              {data.map(day => {
                const t = dayTone(day);
                return (
                  <span key={day.date.toDateString()} className="flex justify-center" title={dayTip(day)}>
                    <span className="w-full max-w-[40px] h-1.5 rounded-full" style={{ background: t ? `var(${t.token})` : 'var(--i-chip)', opacity: t ? 0.35 + (t.pct / 66) * 0.65 : 1 }} />
                  </span>
                );
              })}
            </div>
          </div>
        </div>
        <Legend />
      </Card>
    );
  }

  // Month view: one calendar per month in the data
  const months: { label: string; days: DailyHeatmapData[] }[] = [];
  data.forEach(d => {
    const label = format(d.date, 'MMMM yyyy');
    const last = months[months.length - 1];
    if (last && last.label === label) last.days.push(d); else months.push({ label, days: [d] });
  });
  const single = months.length === 1;

  const activeDays = data.filter(d => d.active);
  const cleanDays = activeDays.filter(d => d.score === 1 && !d.breachedLimits).length;
  const breachedDays = activeDays.filter(d => d.breachedLimits).length;
  const adherence = activeDays.length ? Math.round((cleanDays / activeDays.length) * 100) : 0;

  return (
    <Card title="Discipline calendar" right={single ? months[0].label : `Last ${months.length} months`}>
      <div className="flex flex-wrap gap-2 mb-5">
        <Kpi label="Clean day rate" value={activeDays.length ? `${adherence}%` : '—'} cls={activeDays.length && adherence >= 50 ? 'ink-up' : ''} />
        <Kpi label="Clean days" value={`${cleanDays} of ${activeDays.length}`} />
        <Kpi label="Days with a broken limit" value={String(breachedDays)} cls={breachedDays ? 'ink-down' : ''} />
      </div>
      <div className={single ? '' : 'grid grid-cols-1 md:grid-cols-3 gap-6'}>
        {months.map(m => <MonthGrid key={m.label} label={m.label} days={m.days} large={single} />)}
      </div>
      <Legend />
    </Card>
  );
};
