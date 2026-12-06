import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { RULE_TYPES, dayKey, starterRules, type Rule } from '../lib/rules';
import { pushDoc, syncDoc } from '../lib/cloudDocs';

export interface ChecklistItem { id: string; text: string }
export interface RulesState {
  rules: Rule[];
  /** Short lines the trader ticks before trading */
  checklist: ChecklistItem[];
  /** Ticked checklist ids per day, keyed yyyy-MM-dd */
  ticks: Record<string, string[]>;
}

const KEY = 'tradex_rules_';
const KEEP_TICK_DAYS = 60;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const starter = (): RulesState => ({
  rules: starterRules(),
  checklist: ['I know my max loss for today', 'I have marked my levels', 'I checked the news calendar', 'I am calm and rested'].map((text, i) => ({ id: `starter-${i}`, text })),
  ticks: {},
});

const TYPES = new Set<string>(RULE_TYPES.map(t => t.type));
function clean(raw: any): RulesState | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rules)) return null;
  const rules: Rule[] = raw.rules.filter((r: any) => r && typeof r.id === 'string' && TYPES.has(r.type)).map((r: any) => ({
    id: r.id, type: r.type, enabled: !!r.enabled, value: Number(r.value) || 0,
    ...(typeof r.start === 'string' ? { start: r.start } : {}), ...(typeof r.end === 'string' ? { end: r.end } : {}),
    ...(Array.isArray(r.days) ? { days: r.days.map(Number).filter((d: number) => d >= 0 && d <= 6) } : {}),
    ...(typeof r.note === 'string' && r.note ? { note: r.note } : {}),
  }));
  const checklist: ChecklistItem[] = (Array.isArray(raw.checklist) ? raw.checklist : []).filter((c: any) => c && typeof c.id === 'string' && typeof c.text === 'string');
  const ticks: Record<string, string[]> = {};
  if (raw.ticks && typeof raw.ticks === 'object') for (const [k, v] of Object.entries(raw.ticks)) if (Array.isArray(v)) ticks[k] = v.map(String);
  return { rules, checklist, ticks };
}

/**
 * The copy in this browser. It paints the page at once and is the fallback when the account copy
 * cannot be reached; the account copy (see cloudDocs) is what follows the trader between devices.
 */
export function loadRules(userId: string): RulesState {
  try {
    const saved = clean(JSON.parse(localStorage.getItem(KEY + userId) || 'null'));
    if (saved) return saved;
  } catch { /* unreadable: start again from the starter set */ }
  return starter();
}

const trimmed = (state: RulesState): RulesState => {
  const oldest = dayKey(new Date(Date.now() - KEEP_TICK_DAYS * 864e5));
  return { ...state, ticks: Object.fromEntries(Object.entries(state.ticks).filter(([k, v]) => k >= oldest && v.length)) };
};

export function saveRules(userId: string, state: RulesState): boolean {
  const doc = trimmed(state);
  pushDoc(userId, 'rules', doc);
  try {
    localStorage.setItem(KEY + userId, JSON.stringify(doc));
    return true;
  } catch { return false; }
}

/** The trader's rules and pre-trade checklist, saved to their account */
export function useRules() {
  const { user } = useAuth();
  const userId = user?.id || '';
  const [state, setState] = useState<RulesState>(() => (userId ? loadRules(userId) : starter()));
  const ref = useRef(state);
  const owner = useRef(userId);
  const touched = useRef(false);

  useEffect(() => {
    if (owner.current === userId) return;
    owner.current = userId;
    const next = userId ? loadRules(userId) : starter();
    ref.current = next; setState(next);
  }, [userId]);

  // Line up with the account: its copy wins, otherwise this device's rules are uploaded
  useEffect(() => {
    touched.current = false;
    return syncDoc(userId, 'rules', {
      local: () => trimmed(ref.current),
      touched: () => touched.current,
      onAccount: data => {
        const saved = clean(data);
        if (!saved) return;
        ref.current = saved; setState(saved);
        try { localStorage.setItem(KEY + userId, JSON.stringify(saved)); } catch { /* the account copy is still shown */ }
      },
    });
  }, [userId]);

  /** Apply a change and store it. Returns false when it could not be stored. */
  const commit = useCallback((change: (s: RulesState) => RulesState): boolean => {
    const next = change(ref.current);
    touched.current = true;
    ref.current = next; setState(next);
    return owner.current ? saveRules(owner.current, next) : true;
  }, []);

  const addRule = useCallback((rule: Omit<Rule, 'id'>) => commit(s => ({ ...s, rules: [...s.rules, { ...rule, id: uid() }] })), [commit]);
  const updateRule = useCallback((id: string, patch: Partial<Omit<Rule, 'id'>>) => commit(s => ({ ...s, rules: s.rules.map(r => (r.id === id ? { ...r, ...patch } : r)) })), [commit]);
  const removeRule = useCallback((id: string) => commit(s => ({ ...s, rules: s.rules.filter(r => r.id !== id) })), [commit]);

  const addCheck = useCallback((text: string) => commit(s => ({ ...s, checklist: [...s.checklist, { id: uid(), text: text.trim() }] })), [commit]);
  const removeCheck = useCallback((id: string) => commit(s => ({ ...s, checklist: s.checklist.filter(c => c.id !== id) })), [commit]);
  /** Tick or untick a checklist line for one day (today unless a day is given) */
  const toggleTick = useCallback((id: string, day = dayKey(new Date())) => commit(s => {
    const had = s.ticks[day] || [];
    return { ...s, ticks: { ...s.ticks, [day]: had.includes(id) ? had.filter(x => x !== id) : [...had, id] } };
  }), [commit]);

  return { rules: state.rules, checklist: state.checklist, ticks: state.ticks, addRule, updateRule, removeRule, addCheck, removeCheck, toggleTick };
}
