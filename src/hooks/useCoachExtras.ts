import { useEffect, useMemo, useState } from 'react';
import { format, startOfMonth, subMonths } from 'date-fns';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { loadRules } from './useRules';
import { buildExtras, type CoachExtras } from '../lib/coachExtras';
import { notesKey, shiftWeek, weekLabel, weekStart } from '../lib/weeklyReport';
import type { CoachTrade } from '../lib/coachContext';

const text = (raw: string | null): string => {
  if (!raw) return '';
  try { const v = JSON.parse(raw); return typeof v === 'string' ? v : typeof v?.text === 'string' ? v.text : raw; } catch { return raw; }
};

/** Notes the trader typed on recent weekly and monthly reports, as kept in this browser */
function reportNotes(uid: string, now: Date): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  try {
    for (let i = 0; i < 6; i++) {
      const start = shiftWeek(weekStart(now), -i);
      const t = text(localStorage.getItem(notesKey(uid, start))).trim();
      if (t) out.push({ label: `Week of ${weekLabel(start)}`, text: t });
    }
    for (let i = 0; i < 3; i++) {
      const m = startOfMonth(subMonths(now, i));
      const t = text(localStorage.getItem(`tradex_report_notes_${uid}_m${format(m, 'yyyy-MM')}`)).trim();
      if (t) out.push({ label: format(m, 'MMMM yyyy'), text: t });
    }
  } catch { /* storage not available */ }
  return out;
}

/**
 * Everything the coach should know beyond the trades: rules and how often they
 * were broken, the checklist, goals, report notes and how many charts are saved.
 * Returns text to add to the coach's statement.
 */
export function useCoachExtras(rows: CoachTrade[]): string {
  const { user } = useAuth() as any;
  const uid: string | undefined = user?.id;
  const [remote, setRemote] = useState<{ goals?: Record<string, number>; charts?: number }>({});

  useEffect(() => {
    if (!uid) return;
    let live = true;
    (async () => {
      const next: { goals?: Record<string, number>; charts?: number } = {};
      try {
        const { data } = await supabase.from('goal_targets').select('goal_id, target').eq('userId', uid);
        if (data?.length) next.goals = Object.fromEntries((data as any[]).map(r => [r.goal_id, Number(r.target)]));
      } catch { /* goals are optional */ }
      try {
        const count = async (table: string) => (await supabase.from(table).select('id', { count: 'exact', head: true }).eq('userId', uid).not('proof', 'is', null)).count || 0;
        const [c, f] = await Promise.all([count('trades').catch(() => 0), count('futures_trades').catch(() => 0)]);
        next.charts = c + f;
      } catch { /* chart count is optional */ }
      if (live) setRemote(next);
    })();
    return () => { live = false; };
  }, [uid]);

  return useMemo(() => {
    if (!uid) return '';
    const now = new Date();
    const state = loadRules(uid);
    const x: CoachExtras = {
      rules: state.rules, checklist: state.checklist.map(c => c.text), tickedToday: (state.ticks[format(now, 'yyyy-MM-dd')] || []).length,
      goals: remote.goals, charts: remote.charts, notes: reportNotes(uid, now),
    };
    try { return buildExtras(x, rows, now); } catch { return ''; }
  }, [uid, rows, remote]);
}
