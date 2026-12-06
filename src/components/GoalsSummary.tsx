import React from 'react';
import { motion } from 'motion/react';
import { CountUp, EASE, grad } from './futures/ui';

export interface GoalStatus {
  id: string;
  status: 'achieved' | 'on-track' | 'almost' | 'in-progress' | 'not-started' | 'danger' | 'safe';
}

interface GoalsSummaryProps {
  goals: GoalStatus[];
  overallPercent: number;
}

const STATUS_META: Record<GoalStatus['status'], { color: string; label: string }> = {
  achieved:      { color: 'var(--i-up)',   label: 'reached' },
  safe:          { color: 'var(--i-up)',   label: 'safe' },
  almost:        { color: 'color-mix(in srgb, var(--i-up) 60%, transparent)', label: 'nearly there' },
  'on-track':    { color: 'var(--i-tx-2)', label: 'on track' },
  'in-progress': { color: 'var(--i-warn)', label: 'in progress' },
  'not-started': { color: 'var(--i-tx-4)', label: 'not started' },
  danger:        { color: 'var(--i-down)', label: 'limit hit' },
};

const ORDER: GoalStatus['status'][] = ['achieved', 'safe', 'almost', 'on-track', 'in-progress', 'not-started', 'danger'];

export function GoalsSummary({ goals, overallPercent }: GoalsSummaryProps) {
  const pct = Math.min(Math.max(overallPercent || 0, 0), 100);
  const color = pct >= 50 ? 'var(--i-up)' : pct >= 20 ? 'var(--i-warn)' : 'var(--i-tx-3)';
  const breached = goals.some(g => g.status === 'danger');

  const groups: Partial<Record<GoalStatus['status'], number>> = {};
  goals.forEach(g => { groups[g.status] = (groups[g.status] || 0) + 1; });

  return (
    <div className={`ink-card ink-hero overflow-hidden p-5 sm:p-6 ${breached ? 'ink-hero-down' : pct > 0 ? 'ink-hero-up' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="ink-label">Overall progress</span>
          <div className="flex items-baseline gap-2.5 mt-3">
            <span className="text-[44px] sm:text-[52px] ink-num leading-none" style={{ color: pct > 0 ? color : undefined }}>
              <CountUp value={pct} format={v => `${Math.round(v)}%`} />
            </span>
            <span className="text-[13px] ink-t3">across {goals.length} goal{goals.length === 1 ? '' : 's'}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:justify-end sm:max-w-[60%]">
          {ORDER.map(s => {
            const count = groups[s];
            if (!count) return null;
            const { color: c, label } = STATUS_META[s];
            return (
              <span key={s} className="inline-flex items-center gap-2 text-[12.5px] ink-t2">
                <i className="w-2 h-2 rounded-full shrink-0" style={{ background: c }} />
                <span><span className="ink-num" style={{ color: 'var(--i-tx)' }}>{count}</span> {label}</span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="ink-track mt-5" style={{ height: 8 }}>
        <motion.div
          className="h-full rounded-full"
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: EASE }}
          style={{ background: grad(color, 'right') }}
        />
      </div>
    </div>
  );
}
