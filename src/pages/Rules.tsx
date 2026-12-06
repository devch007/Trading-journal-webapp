import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { Plus, Pencil, Trash2, ChevronDown, Check, X, MessageCircle } from 'lucide-react';
import { format } from 'date-fns';
import '../styles/ink.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { useRules } from '../hooks/useRules';
import { normalize } from '../lib/coachContext';
import { PageHeader, Modal, Toggle, Empty, Rise, CountUp, Seg, Field, money, tone, grad, EASE } from '../components/futures/ui';
import { play } from '../lib/sound';
import {
  RULE_TYPES, WEEKDAYS, dayKey, evaluate, hasTime, isValid, newRule, recentDays, ruleTitle, todayStatus,
  type DayAdherence, type Rule, type RuleResult, type RuleType, type TodayStatus, type Violation,
} from '../lib/rules';

const UP = 'var(--i-up)', DOWN = 'var(--i-down)', WARN = 'var(--i-warn)';
type Range = '30' | '90' | 'all';
const RANGE_LABEL: Record<Range, string> = { '30': 'last 30 days', '90': 'last 90 days', all: 'all time' };
/** Monday first */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const SHOW = 12;

const dateOf = (key: string) => new Date(`${key}T12:00:00`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const daysAgo = (now: Date, n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);

/** Small number box that saves when you leave it or press Enter */
function Num({ value, onCommit, label, width = 64, int }: { value: number; onCommit: (v: number) => void; label: string; width?: number; int?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const done = () => {
    const v = int ? Math.floor(Number(text)) : Number(text);
    if (text.trim() && Number.isFinite(v) && v > 0) { setText(String(v)); if (v !== value) onCommit(v); } else setText(String(value));
  };
  return (
    <input className="ink-input ink-tnum text-center" style={{ width, padding: '5px 6px' }} inputMode={int ? 'numeric' : 'decimal'} aria-label={label} value={text}
      onChange={e => setText(e.target.value.replace(int ? /\D/g : /[^\d.]/g, ''))} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

function Clock({ value, onCommit, label }: { value?: string; onCommit: (v: string) => void; label: string }) {
  return <input type="time" className="ink-input ink-tnum" style={{ width: 112, padding: '5px 8px' }} aria-label={label} value={value || ''} onChange={e => { if (e.target.value && e.target.value !== value) onCommit(e.target.value); }} />;
}

function DayChips({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {WEEK.map(d => {
        const on = days.includes(d);
        return <button key={d} type="button" aria-pressed={on} className={`ink-chip ${on ? 'ink-chip-on' : ''}`} onClick={() => onChange(on ? days.filter(x => x !== d) : [...days, d])}>{WEEKDAYS[d].slice(0, 3)}</button>;
      })}
    </span>
  );
}

/** The rule written as a sentence, with its numbers editable in place */
function RuleLine({ rule, onChange }: { rule: Rule; onChange: (patch: Partial<Rule>) => void }) {
  const num = (label: string, width?: number, int = true) => <Num value={rule.value} label={label} width={width} int={int} onCommit={value => onChange({ value })} />;
  const body = (() => {
    switch (rule.type) {
      case 'max_trades_day': return <>Max {num('Trades per day', 52)} {rule.value === 1 ? 'trade' : 'trades'} a day</>;
      case 'max_loss_day': return <>Stop for the day at <span className="ink-t3">$</span>{num('Daily loss limit', 76, false)} down</>;
      case 'max_loss_trade': return <>Max <span className="ink-t3">$</span>{num('Loss per trade', 76, false)} loss per trade</>;
      case 'max_consec_losses': return <>Stop after {num('Losses in a row', 52)} {rule.value === 1 ? 'loss' : 'losses in a row'}</>;
      case 'cooloff': return <>Wait {num('Minutes to wait', 56)} min after a loss</>;
      case 'hours': return <>Trade only <Clock value={rule.start} label="First allowed time" onCommit={start => onChange({ start })} /> to <Clock value={rule.end} label="Last allowed time" onCommit={end => onChange({ end })} /></>;
      case 'weekdays': return <>No trading on <DayChips days={rule.days || []} onChange={days => onChange({ days })} /></>;
    }
  })();
  return <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[14px]" style={{ fontWeight: 500 }}>{body}</div>;
}

function Stat({ label, children, cls }: { label: string; children: React.ReactNode; cls?: string }) {
  return <div className="ink-well px-3 py-2.5 min-w-0"><div className="ink-label truncate">{label}</div><div className={`text-[16px] ink-num mt-1 truncate ${cls || ''}`}>{children}</div></div>;
}

const tradeLabel = (v: Violation) => `${v.trade.symbol} ${v.trade.long ? 'long' : 'short'}${hasTime(v.trade) ? ` at ${format(v.trade.at, 'HH:mm')}` : ''}`;

function RuleCard({ result, tradedDays, onChange, onEdit, onDelete, onAsk }: { result: RuleResult; tradedDays: number; onChange: (patch: Partial<Rule>) => void; onEdit: () => void; onDelete: () => void; onAsk: (v: Violation) => void }) {
  const { rule, violations } = result;
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const valid = isValid(rule);
  const list = useMemo(() => [...violations].reverse(), [violations]);
  const shown = all ? list : list.slice(0, SHOW);

  return (
    <div className="ink-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <RuleLine rule={rule} onChange={onChange} />
          {rule.note && <p className="text-[12.5px] ink-t3 mt-2 break-words">{rule.note}</p>}
        </div>
        <Toggle on={rule.enabled} onChange={enabled => onChange({ enabled })} label={`${ruleTitle(rule)}: ${rule.enabled ? 'on' : 'off'}`} />
      </div>

      <div className="mt-4">
        {!valid ? (
          <p className="text-[12.5px]" style={{ color: WARN }}>{rule.type === 'weekdays' ? 'Pick at least one day.' : rule.type === 'hours' ? 'Set a start and an end time that differ.' : 'Enter a number above zero.'}</p>
        ) : tradedDays === 0 ? (
          <p className="text-[12.5px] ink-t3">No trades in this range.</p>
        ) : violations.length === 0 ? (
          <p className="text-[12.5px]"><span className={rule.enabled ? 'ink-up' : 'ink-t3'}>{rule.enabled ? 'Kept' : 'Off. Would have been kept'} on all {plural(tradedDays, 'trading day')}.</span></p>
        ) : (
          <>
            {!rule.enabled && <p className="text-[12px] ink-t3 mb-2">Off. If it had been on:</p>}
            <div className="grid grid-cols-3 gap-2" style={rule.enabled ? undefined : { opacity: 0.7 }}>
              <Stat label="Days broken">{result.daysBroken}</Stat>
              <Stat label="Trades">{result.trades}</Stat>
              <Stat label={result.cost > 0 ? 'Made' : 'Cost'} cls={tone(result.cost)}>{money(result.cost, 0)}</Stat>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 mt-3 -mb-1.5">
        {violations.length > 0 && valid ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex items-center gap-1.5 text-[12.5px] ink-t2 cursor-pointer hover:opacity-80 py-1.5">
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25, ease: EASE }} className="inline-flex"><ChevronDown className="w-3.5 h-3.5" /></motion.span>
            {open ? 'Hide' : 'Show'} {plural(violations.length, 'trade')}
          </button>
        ) : <span />}
        <div className="flex items-center -mr-1.5">
          <button className="ink-icon-btn" onClick={onEdit} title="Edit rule" aria-label="Edit rule"><Pencil className="w-3.5 h-3.5" /></button>
          <button className="ink-icon-btn" onClick={onDelete} title="Delete rule" aria-label="Delete rule"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && violations.length > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
            <div className="mt-3">
              {shown.map(v => (
                <div key={v.trade.id} className="flex items-start gap-3 py-3 border-t" style={{ borderColor: 'var(--i-line)' }}>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px]"><span className="ink-tnum">{format(dateOf(v.date), 'EEE, MMM d')}</span> <span className="ink-t3">· {tradeLabel(v)}</span></div>
                    <div className="text-[12px] ink-t3 mt-0.5">{v.reason}</div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    <span className={`text-[13px] ink-tnum ${tone(v.trade.pnl)}`}>{money(v.trade.pnl)}</span>
                    <button type="button" onClick={() => onAsk(v)} className="flex items-center gap-1 text-[11.5px] ink-t2 cursor-pointer hover:opacity-80"><MessageCircle className="w-3 h-3" />Ask coach</button>
                  </div>
                </div>
              ))}
              {list.length > SHOW && <button type="button" className="ink-btn-ghost ink-btn-sm mt-1" onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Add or edit a rule */
function RuleForm({ open, initial, onClose, onSave }: { open: boolean; initial: Rule | null; onClose: () => void; onSave: (r: Rule) => void }) {
  const [draft, setDraft] = useState<Rule>(() => newRule('max_trades_day', '', true));
  useEffect(() => { if (open) setDraft(initial ? { ...initial } : newRule('max_trades_day', '', true)); }, [open, initial]);
  const set = (patch: Partial<Rule>) => setDraft(d => ({ ...d, ...patch }));
  const meta = RULE_TYPES.find(t => t.type === draft.type)!;
  const ok = isValid(draft);
  const unit = { max_trades_day: 'Trades', max_loss_day: 'Dollars', max_loss_trade: 'Dollars', max_consec_losses: 'Losses in a row', cooloff: 'Minutes', hours: '', weekdays: '' }[draft.type];
  const numeric = draft.type !== 'hours' && draft.type !== 'weekdays';

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit rule' : 'Add rule'} sub={ok ? ruleTitle(draft) : meta.hint} width={460}
      footer={<><button className="ink-btn-ghost" onClick={onClose}>Cancel</button><button className="ink-btn" disabled={!ok} onClick={() => onSave({ ...draft, note: draft.note?.trim() || undefined })}>Save rule</button></>}>
      <div className="space-y-4">
        <Field label="Kind of rule">
          <select className="ink-input" value={draft.type} onChange={e => { const type = e.target.value as RuleType; setDraft(d => ({ ...newRule(type, d.id, d.enabled), note: d.note })); }}>
            {RULE_TYPES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
        </Field>
        {numeric && (
          <Field label={unit}>
            <input className="ink-input ink-tnum" inputMode="decimal" value={draft.value ? String(draft.value) : ''} placeholder="0" onChange={e => set({ value: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} />
          </Field>
        )}
        {draft.type === 'hours' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="From"><input type="time" className="ink-input ink-tnum" value={draft.start || ''} onChange={e => set({ start: e.target.value })} /></Field>
            <Field label="To"><input type="time" className="ink-input ink-tnum" value={draft.end || ''} onChange={e => set({ end: e.target.value })} /></Field>
          </div>
        )}
        {draft.type === 'weekdays' && (
          <div><span className="ink-label block mb-2">Days with no trading</span><DayChips days={draft.days || []} onChange={days => set({ days })} /></div>
        )}
        <p className="text-[12.5px] ink-t3">{meta.hint}</p>
        <Field label="Why this rule" hint="Optional">
          <input className="ink-input" maxLength={140} value={draft.note || ''} placeholder="In your own words" onChange={e => set({ note: e.target.value })} />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] ink-t2">Switched on</span>
          <Toggle on={draft.enabled} onChange={enabled => set({ enabled })} label="Switched on" />
        </div>
      </div>
    </Modal>
  );
}

const STATE_COLOR: Record<TodayStatus['state'], string> = { ok: UP, limit: WARN, broken: DOWN };

function TodayRow({ s }: { s: TodayStatus }) {
  const col = STATE_COLOR[s.state];
  const ratio = s.limit ? Math.max(0, Math.min(1, (s.used || 0) / s.limit)) : null;
  return (
    <div>
      <div className="flex items-start gap-2.5">
        <i className="w-1.5 h-1.5 rounded-full mt-[7px] shrink-0" style={{ background: col }} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px]" style={s.state === 'ok' ? undefined : { color: col }}>{s.text}</div>
          <div className="text-[11.5px] ink-t3 mt-0.5">{ruleTitle(s.rule)}</div>
        </div>
      </div>
      {ratio != null && (
        <div className="ink-track mt-2 ml-4">
          <motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${ratio * 100}%` }} transition={{ duration: 0.4, ease: EASE }} style={{ background: grad(s.state === 'ok' && ratio >= 0.7 ? WARN : col, 'right') }} />
        </div>
      )}
    </div>
  );
}

export function Rules() {
  const navigate = useNavigate();
  const { trades: cfd } = useTrades();
  const { trades: fut } = useFuturesTrades();
  const { rules, checklist, ticks, addRule, updateRule, removeRule, addCheck, removeCheck, toggleTick } = useRules();

  const [range, setRange] = useState<Range>('30');
  const [form, setForm] = useState<{ open: boolean; rule: Rule | null }>({ open: false, rule: null });
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [editList, setEditList] = useState(false);
  const [line, setLine] = useState('');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(id); }, []);

  const rows = useMemo(() => normalize({ cfd: cfd || [], fut: fut || [] }), [cfd, fut]);
  const today = dayKey(now);
  const tracking = rules.some(r => r.enabled && isValid(r));

  // Whole history: streak, the 30-day share and the day grid. Range: the per-rule results and the cost.
  const whole = useMemo(() => evaluate(rules, rows), [rules, rows]);
  const ranged = useMemo(() => (range === 'all' ? whole : evaluate(rules, rows, { from: daysAgo(now, Number(range) - 1) })), [rules, rows, range, whole, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const status = useMemo(() => todayStatus(rules, rows, now), [rules, rows, now]);
  const dayMap = useMemo(() => new Map(whole.days.map(d => [d.date, d])), [whole]);

  const last30 = useMemo(() => {
    const from = dayKey(daysAgo(now, 29));
    const l = whole.days.filter(d => d.date >= from && d.date <= today);
    return { traded: l.length, clean: l.filter(d => d.clean).length };
  }, [whole, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const share = last30.traded ? Math.round((last30.clean / last30.traded) * 100) : 0;

  const weeks = range === '30' ? 5 : 13;
  const cells = useMemo(() => recentDays(whole.days, now, (weeks - 1) * 7 + ((now.getDay() + 6) % 7) + 1), [whole, weeks, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickedDay: DayAdherence | undefined = picked ? dayMap.get(picked) : undefined;
  const todayDay = dayMap.get(today);
  const ticked = ticks[today] || [];
  const doneCount = checklist.filter(c => ticked.includes(c.id)).length;

  const saved = (ok: boolean) => play(ok ? 'success' : 'error');
  const ask = (q: string) => navigate('/ai-engine?ask=' + encodeURIComponent(q));
  const askViolation = (rule: Rule, v: Violation) =>
    ask(`On ${format(dateOf(v.date), 'EEEE, MMM d yyyy')} I broke my rule "${ruleTitle(rule)}": ${tradeLabel(v)} for ${money(v.trade.pnl)}. ${v.reason}. What led to it that day and how do I keep the rule next time?`);
  const askDay = (d: DayAdherence) => {
    const names = d.broken.map(id => rules.find(r => r.id === id)).filter(Boolean).map(r => `"${ruleTitle(r!)}"`).join(', ');
    ask(`On ${format(dateOf(d.date), 'EEEE, MMM d yyyy')} I took ${plural(d.trades, 'trade')} for ${money(d.pnl)} and broke ${names}. Walk me through that day and what I should do differently.`);
  };
  const saveForm = (r: Rule) => {
    const { id, ...rest } = r;
    saved(form.rule ? updateRule(form.rule.id, rest) : addRule(rest));
    setForm(f => ({ ...f, open: false }));
  };
  const addLine = () => { if (!line.trim()) return; saved(addCheck(line.slice(0, 120))); setLine(''); };
  const cellColor = (c: { status: string }) => (c.status === 'none' ? 'var(--i-chip)' : !tracking ? 'var(--i-tx-4)' : c.status === 'clean' ? UP : DOWN);

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Rules" sub="Your rules, the days you broke them and what it cost">
          <Seg<Range> value={range} onChange={setRange} options={[['30', '30D'], ['90', '90D'], ['all', 'All']]} />
          <button className="ink-btn max-sm:!px-2.5" onClick={() => setForm({ open: true, rule: null })} aria-label="Add rule"><Plus className="w-4 h-4" /><span className="hidden sm:inline">Add rule</span></button>
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <RuleForm open={form.open} initial={form.rule} onClose={() => setForm(f => ({ ...f, open: false }))} onSave={saveForm} />
        <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete rule" sub={deleting ? `"${ruleTitle(deleting)}" will be removed.` : undefined} width={420}
          footer={<><button className="ink-btn-ghost" onClick={() => setDeleting(null)}>Cancel</button><button className="ink-btn-danger" onClick={() => { if (deleting) { if (!removeRule(deleting.id)) play('error'); setDeleting(null); } }}>Delete</button></>}>
          <p className="text-[13px] ink-t2">Your trades are not touched. To pause a rule instead, switch it off.</p>
        </Modal>

        <main className="ink-page space-y-5">
          {/* Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Rise i={0}>
              <div className={`ink-card ink-hero ${!tracking || !last30.traded || share >= 50 ? 'ink-hero-up' : 'ink-hero-down'} p-5 sm:p-6 h-full`}>
                <p className="ink-label">Clean days, last 30 days</p>
                <p className="text-[36px] sm:text-[40px] ink-num mt-2 leading-none">{tracking && last30.traded ? <CountUp value={share} format={v => `${Math.round(v)}%`} /> : '–'}</p>
                <p className="text-[13px] ink-t3 mt-3">{!tracking ? 'Switch a rule on to start tracking.' : last30.traded ? `${last30.clean} of ${plural(last30.traded, 'trading day')} with no rule broken` : 'No trades in the last 30 days.'}</p>
              </div>
            </Rise>
            <Rise i={1}>
              <div className="ink-card p-5 sm:p-6 h-full">
                <p className="ink-label">Clean streak</p>
                <p className="text-[36px] sm:text-[40px] ink-num mt-2 leading-none">{tracking ? <><CountUp value={whole.streak.current} format={v => String(Math.round(v))} /><span className="text-[14px] ink-t3 ml-2" style={{ letterSpacing: 0 }}>{whole.streak.current === 1 ? 'day' : 'days'}</span></> : '–'}</p>
                <p className="text-[13px] ink-t3 mt-3">{tracking ? `Best run ${plural(whole.streak.best, 'trading day')}` : 'Trading days in a row with no rule broken.'}</p>
              </div>
            </Rise>
            <Rise i={2}>
              <div className="ink-card p-5 sm:p-6 h-full">
                <p className="ink-label">Rule-breaking trades</p>
                <p className={`text-[36px] sm:text-[40px] ink-num mt-2 leading-none ${tracking ? tone(ranged.cost) : ''}`}>{tracking ? <CountUp value={ranged.cost} format={v => money(v, 0)} /> : '–'}</p>
                <p className="text-[13px] ink-t3 mt-3">{tracking ? `${plural(ranged.brokenTrades, 'trade')} on ${plural(ranged.tradedDays - ranged.cleanDays, 'day')}, ${RANGE_LABEL[range]}` : 'What the trades that broke a rule made or lost.'}</p>
              </div>
            </Rise>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
            {/* Rules */}
            <div className="space-y-4 min-w-0">
              {rules.length === 0 ? (
                <Rise i={3}><div className="ink-card"><Empty title="No rules yet" action={<button className="ink-btn" onClick={() => setForm({ open: true, rule: null })}><Plus className="w-4 h-4" />Add rule</button>}>Write the rules you want to trade by. Each one is checked against every trade you log.</Empty></div></Rise>
              ) : (
                <AnimatePresence initial={false} mode="popLayout">
                  {ranged.results.map((res, i) => (
                    <motion.div key={res.rule.id} layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35, delay: Math.min(i, 8) * 0.04, ease: EASE }}>
                      <RuleCard result={res} tradedDays={ranged.tradedDays}
                        onChange={patch => { const ok = updateRule(res.rule.id, patch); if (!('enabled' in patch) || !ok) saved(ok); }}
                        onEdit={() => setForm({ open: true, rule: res.rule })} onDelete={() => setDeleting(res.rule)} onAsk={v => askViolation(res.rule, v)} />
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
              {rules.length > 0 && <p className="text-[12px] ink-t3">Rules are checked against all your trades, CFD and futures together, using your local time. They are saved to your account.</p>}
            </div>

            <aside className="space-y-4 min-w-0">
              {/* Today so far */}
              <Rise i={3} className="ink-card p-5 sm:p-6">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[14px]">Today so far</h3>
                  <span className="text-[12px] ink-t3 ink-tnum">{todayDay ? <>{plural(todayDay.trades, 'trade')} · <span className={tone(todayDay.pnl)}>{money(todayDay.pnl, 0)}</span></> : 'No trades yet'}</span>
                </div>
                {status.length === 0 ? <p className="text-[13px] ink-t3 mt-3">Switch a rule on to see how much room you have left today.</p> : <div className="space-y-4 mt-4">{status.map(s => <TodayRow key={s.rule.id} s={s} />)}</div>}
              </Rise>

              {/* Checklist */}
              <Rise i={4} className="ink-card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[14px]">Before you trade</h3>
                    <p className="text-[12px] ink-t3 mt-1 ink-tnum">{checklist.length ? `${doneCount} of ${checklist.length} ticked today` : 'Lines to tick each day before your first trade.'}</p>
                  </div>
                  {checklist.length > 0 && <button type="button" className="ink-btn-ghost ink-btn-sm" onClick={() => setEditList(e => !e)}>{editList ? 'Done' : 'Edit'}</button>}
                </div>
                <div className="mt-3 -mx-2">
                  <AnimatePresence initial={false}>
                    {checklist.map(c => {
                      const on = ticked.includes(c.id);
                      return (
                        <motion.div key={c.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }} className="flex items-center">
                          <button type="button" role="checkbox" aria-checked={on} onClick={() => toggleTick(c.id, today)} className="ink-row flex-1 min-w-0 flex items-start gap-2.5 px-2 py-2 rounded-lg text-left">
                            <span className="w-[18px] h-[18px] rounded-md shrink-0 mt-px flex items-center justify-center" style={{ border: `1px solid ${on ? 'transparent' : 'var(--i-line-2)'}`, background: on ? UP : 'transparent', color: 'var(--i-bg)', transition: 'background-color .2s, border-color .2s' }}>{on && <Check className="w-3 h-3" strokeWidth={3} />}</span>
                            <span className={`text-[13px] break-words min-w-0 ${on ? 'ink-t3' : ''}`}>{c.text}</span>
                          </button>
                          {editList && <button type="button" className="ink-icon-btn shrink-0" onClick={() => removeCheck(c.id)} aria-label={`Remove "${c.text}"`}><X className="w-3.5 h-3.5" /></button>}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
                {(editList || checklist.length === 0) && (
                  <form className="flex gap-2 mt-3" onSubmit={e => { e.preventDefault(); addLine(); }}>
                    <input className="ink-input" value={line} maxLength={120} placeholder="Add a line" aria-label="New checklist line" onChange={e => setLine(e.target.value)} />
                    <button type="submit" className="ink-btn-ghost shrink-0" disabled={!line.trim()}>Add</button>
                  </form>
                )}
              </Rise>

              {/* Recent days */}
              <Rise i={5} className="ink-card p-5 sm:p-6">
                <h3 className="text-[14px]">Recent days</h3>
                <p className="text-[12px] ink-t3 mt-1">Last {weeks} weeks. Tap a day.</p>
                <div className="flex gap-2 mt-4 overflow-x-auto no-scrollbar">
                  <div className="grid shrink-0 text-[10px] ink-t4" style={{ gridTemplateRows: 'repeat(7, 16px)', rowGap: 4, lineHeight: '16px' }}>
                    {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((d, i) => <span key={i}>{d}</span>)}
                  </div>
                  <div className="grid grid-flow-col" style={{ gridTemplateRows: 'repeat(7, 16px)', gridAutoColumns: 16, gap: 4 }}>
                    {cells.map(c => (
                      <button key={c.date} type="button" disabled={!c.day} onClick={() => setPicked(p => (p === c.date ? null : c.date))}
                        title={`${format(dateOf(c.date), 'EEE, MMM d')}: ${!c.day ? 'no trades' : !tracking ? plural(c.day.trades, 'trade') : c.status === 'clean' ? 'clean' : 'rule broken'}`}
                        aria-label={`${format(dateOf(c.date), 'EEEE, MMM d')}: ${!c.day ? 'no trades' : !tracking ? plural(c.day.trades, 'trade') : c.status === 'clean' ? 'clean' : 'rule broken'}`}
                        className={`rounded-[4px] ${c.day ? 'cursor-pointer ink-press' : ''}`}
                        style={{ background: cellColor(c), opacity: c.status === 'none' ? 1 : c.status === 'clean' && tracking ? 0.75 : 1, boxShadow: picked === c.date ? '0 0 0 2px var(--i-panel), 0 0 0 3px var(--i-tx)' : c.date === today ? '0 0 0 1px var(--i-tx-3)' : undefined }} />
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-4 text-[11.5px] ink-t3">
                  {tracking ? <>
                    <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-[3px]" style={{ background: UP }} />Clean</span>
                    <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-[3px]" style={{ background: DOWN }} />Rule broken</span>
                  </> : <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-[3px]" style={{ background: 'var(--i-tx-4)' }} />Traded</span>}
                  <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-[3px]" style={{ background: 'var(--i-chip)', border: '1px solid var(--i-line)' }} />No trades</span>
                </div>
                <AnimatePresence initial={false}>
                  {pickedDay && (
                    <motion.div key={pickedDay.date} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden">
                      <div className="ink-well px-3.5 py-3 mt-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[13px]" style={{ fontWeight: 500 }}>{format(dateOf(pickedDay.date), 'EEE, MMM d')}</span>
                          <span className="text-[12px] ink-t3 ink-tnum">{plural(pickedDay.trades, 'trade')} · <span className={tone(pickedDay.pnl)}>{money(pickedDay.pnl, 0)}</span></span>
                        </div>
                        {!tracking ? <p className="text-[12.5px] ink-t3 mt-1.5">No rules were on.</p> : pickedDay.clean ? <p className="text-[12.5px] ink-up mt-1.5">No rule broken.</p> : (
                          <>
                            <ul className="mt-2 space-y-1">
                              {pickedDay.broken.map(id => { const r = rules.find(x => x.id === id); return r ? <li key={id} className="ink-note" data-tone="warn" style={{ fontSize: 12.5 }}><i style={{ background: DOWN }} />{ruleTitle(r)}</li> : null; })}
                            </ul>
                            <div className="flex items-center justify-between gap-2 mt-2.5">
                              <span className="text-[12px] ink-t3 ink-tnum">{plural(pickedDay.violations, 'trade')} · <span className={tone(pickedDay.cost)}>{money(pickedDay.cost, 0)}</span></span>
                              <button type="button" onClick={() => askDay(pickedDay)} className="flex items-center gap-1 text-[11.5px] ink-t2 cursor-pointer hover:opacity-80"><MessageCircle className="w-3 h-3" />Ask coach</button>
                            </div>
                          </>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Rise>
            </aside>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
