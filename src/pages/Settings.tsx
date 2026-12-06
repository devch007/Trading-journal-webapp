import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { Link } from 'react-router-dom';
import {
  SlidersHorizontal, BarChart2, Globe, Mail, Bell, ScanLine, Keyboard, Database,
  Check, Send, Loader2, Eye, EyeOff, Download, RotateCcw, LogOut, Trash2, User,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAccountContext } from '../contexts/AccountContext';
import { supabase } from '../lib/supabase';
import { useTrades } from '../hooks/useTrades';
import { ThemeToggle } from '../components/ThemeToggle';
import { PageHeader, Modal, Toggle, Seg, Rise, EASE } from '../components/futures/ui';
import { play, soundEnabled, setSoundEnabled } from '../lib/sound';
import { getAiApiKey, setAiApiKey, getGeminiApiKey, setGeminiApiKey } from '../lib/aiVision';

// ─── Building blocks ─────────────────────────────────────────────────────────

/** One setting: label and a one-line explanation on the left, the control on the right */
function Row({ label, hint, children, stack = false, danger = false }: { label: React.ReactNode; hint?: React.ReactNode; children?: React.ReactNode; stack?: boolean; danger?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 sm:gap-6 py-4 border-t first:border-t-0 ${stack ? 'flex-col sm:flex-row sm:items-center' : 'items-center'}`} style={{ borderColor: 'var(--i-line)' }}>
      <div className="min-w-0">
        <p className="text-[13px]" style={{ color: danger ? 'var(--i-down)' : 'var(--i-tx)', fontWeight: 500 }}>{label}</p>
        {hint && <p className="text-[12px] ink-t3 mt-0.5">{hint}</p>}
      </div>
      {children && <div className={`shrink-0 ${stack ? 'max-sm:w-full' : ''}`}>{children}</div>}
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="ink-card p-5 sm:p-6">
      <h2 className="text-[14px]">{title}</h2>
      {sub && <p className="text-[12.5px] ink-t3 mt-1 max-w-[60ch]">{sub}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[] }) {
  return (
    <div className="w-full sm:w-[230px]">
      <select aria-label={label} className="ink-input" value={value} onChange={e => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

/** An API key kept in this browser only */
function KeyField({ label, hint, placeholder, read, write, onSaved }: { label: string; hint: string; placeholder: string; read: () => string; write: (k: string) => void; onSaved: () => void }) {
  const [stored, setStored] = useState(read);
  const [val, setVal] = useState(read);
  const [show, setShow] = useState(false);
  const dirty = val.trim() !== stored;

  const save = () => {
    write(val);
    const now = read();
    setStored(now); setVal(now);
    play('success'); onSaved();
  };
  const remove = () => {
    write('');
    const now = read();
    setStored(now); setVal(now);
    onSaved();
  };

  return (
    <div className="py-4 border-t first:border-t-0" style={{ borderColor: 'var(--i-line)' }}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px]" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{label}</p>
        <span className={`ink-chip ${stored ? 'ink-chip-up' : ''}`}>{stored ? 'Saved on this device' : 'Not set'}</span>
      </div>
      <p className="text-[12px] ink-t3 mt-0.5">{hint}</p>
      <form className="flex flex-col sm:flex-row gap-2 mt-3" onSubmit={e => { e.preventDefault(); if (dirty) save(); }}>
        <div className="relative flex-1 min-w-0">
          <input className="ink-input ink-mono !pr-10" type={show ? 'text' : 'password'} value={val} onChange={e => setVal(e.target.value)} placeholder={placeholder} aria-label={label} autoComplete="off" spellCheck={false} />
          <button type="button" className="ink-icon-btn !w-7 !h-7 absolute right-1.5 top-1/2 -translate-y-1/2" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide key' : 'Show key'}>
            {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
        <div className="flex gap-2">
          <button type="submit" className="ink-btn flex-1 sm:flex-none" disabled={!dirty}>Save</button>
          {stored && <button type="button" className="ink-btn-ghost flex-1 sm:flex-none" onClick={remove}>Remove</button>}
        </div>
      </form>
    </div>
  );
}

// ─── Preferences ─────────────────────────────────────────────────────────────

const PREFS_KEY = 'app_preferences';

const DEFAULT_PREFS = {
  theme: 'dark',
  defaultCurrency: 'USD',
  dateFormat: 'MM/DD/YYYY',
  timezone: 'auto',
  defaultRR: '2',
  lotSizeDisplay: 'lots',
  chartStyle: 'area',
  equityPeriod: 'ALL',
  showPnlOnDash: true,
  compactMode: false,
  animationsEnabled: true,
  confirmBeforeDelete: true,
  journalReminder: true,
  weeklyReport: true,
  breakoutAlerts: false,
  sessionAlerts: true,
};

const SECTIONS = [
  ['general', 'General', SlidersHorizontal],
  ['trading', 'Trading', BarChart2],
  ['region', 'Region', Globe],
  ['email', 'Email', Mail],
  ['alerts', 'Alerts', Bell],
  ['ai', 'Screenshots', ScanLine],
  ['keys', 'Shortcuts', Keyboard],
  ['data', 'Data', Database],
] as const;
type SectionId = typeof SECTIONS[number][0];

const isDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
const MOD = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';

const SHORTCUTS: { action: string; keys: string[] }[] = [
  { action: 'Search and jump anywhere', keys: [MOD, 'K'] },
  { action: 'Log a trade', keys: ['N'] },
  { action: 'Collapse the sidebar', keys: ['['] },
  { action: 'Overview', keys: ['1'] },
  { action: 'CFD trades', keys: ['2'] },
  { action: 'Coach', keys: ['3'] },
  { action: 'Accounts', keys: ['4'] },
  { action: 'Goals', keys: ['5'] },
  { action: 'Futures journal', keys: ['0'] },
  { action: 'Settings', keys: ['9'] },
];

export function Settings() {
  const { user, logout } = useAuth();
  const { accounts } = useAccountContext();
  const { trades: allTrades } = useTrades();

  const [section, setSection] = useState<SectionId>('general');

  const [prefs, setPrefs] = useState<Record<string, any>>(() => {
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
    } catch { return DEFAULT_PREFS; }
  });

  const [savedAnim, setSavedAnim] = useState(false);
  const flashSaved = () => {
    setSavedAnim(true);
    setTimeout(() => setSavedAnim(false), 1800);
  };

  // Theme: the same switch as the button in the header, kept in step with it
  const [dark, setDark] = useState(isDark);
  const [themeKey, setThemeKey] = useState(0);
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(isDark()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  const setTheme = (next: 'dark' | 'light') => {
    localStorage.setItem('theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    document.documentElement.classList.toggle('light', next !== 'dark');
    setThemeKey(k => k + 1);
    update('theme', next);
  };

  // Sounds: shared with the speaker button in the sidebar
  const [sound, setSound] = useState(soundEnabled);
  useEffect(() => {
    const onSound = (e: Event) => setSound(!!(e as CustomEvent).detail);
    window.addEventListener('tradex-sound', onSound);
    return () => window.removeEventListener('tradex-sound', onSound);
  }, []);

  // Email Notification Settings State
  const [emailSettings, setEmailSettings] = useState({
    daily_summary_enabled: true,
    daily_summary_time: '21:00',
    timezone: 'Asia/Kolkata',
    weekly_summary_enabled: true,
    monthly_summary_enabled: false,
    ai_insights_enabled: true,
  });

  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testCooldown, setTestCooldown] = useState(0);
  const [testStatusMsg, setTestStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Fetch saved notification settings from Supabase
  useEffect(() => {
    if (!user?.id) return;
    const fetchSettings = async () => {
      try {
        const { data, error } = await supabase
          .from('user_notification_settings')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();

        if (data && !error) {
          setEmailSettings({
            daily_summary_enabled: data.daily_summary_enabled ?? true,
            daily_summary_time: data.daily_summary_time ?? '21:00',
            timezone: data.timezone ?? 'Asia/Kolkata',
            weekly_summary_enabled: data.weekly_summary_enabled ?? true,
            monthly_summary_enabled: data.monthly_summary_enabled ?? false,
            ai_insights_enabled: data.ai_insights_enabled ?? true,
          });
        }
      } catch (err) {
        console.warn('Could not load user notification settings:', err);
      }
    };
    fetchSettings();
  }, [user?.id]);

  // Handle cooldown timer
  useEffect(() => {
    if (testCooldown <= 0) return;
    const timer = setInterval(() => {
      setTestCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [testCooldown]);

  const updateEmailSetting = async (key: string, val: any) => {
    const updated = { ...emailSettings, [key]: val };
    setEmailSettings(updated);
    flashSaved();

    if (user?.id) {
      try {
        await supabase.from('user_notification_settings').upsert(
          {
            user_id: user.id,
            ...updated,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
      } catch (err) {
        console.error('Failed saving notification settings to Supabase:', err);
      }
    }
  };

  const handleSendTestEmail = async () => {
    if (isSendingTest || testCooldown > 0) return;
    setIsSendingTest(true);
    setTestStatusMsg(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      if (!token) {
        throw new Error('Sign in to send a test email.');
      }

      // Filter today's trades on client as direct source of truth
      const now = new Date();
      const todayFormatted = new Intl.DateTimeFormat('en-CA', {
        timeZone: emailSettings.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);

      const clientTodayTrades = (allTrades || []).filter(t => {
        const dStr = t.date || t.createdAt || '';
        if (typeof dStr === 'string' && (dStr.startsWith('Today') || dStr.toLowerCase().includes('today'))) return true;
        const mt5Match = String(dStr).match(/^(\d{4})[./-](\d{2})[./-](\d{2})/);
        if (mt5Match) return `${mt5Match[1]}-${mt5Match[2]}-${mt5Match[3]}` === todayFormatted;
        try {
          const parsed = new Date(dStr);
          if (!isNaN(parsed.getTime())) {
            const tradeDateStr = new Intl.DateTimeFormat('en-CA', {
              timeZone: emailSettings.timezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(parsed);
            return tradeDateStr === todayFormatted;
          }
        } catch {}
        return false;
      }).map(t => ({
        symbol: t.symbol,
        type: t.action || 'BUY',
        pnl: Number(t.pnl || 0),
        entry_price: t.entry ? parseFloat(t.entry) : null,
        exit_price: t.exit ? parseFloat(t.exit) : null,
        setup: t.strategy || (Array.isArray(t.tags) ? t.tags[0] : t.tag) || 'Standard Execution',
        emotions: t.emotions || [],
        session: t.session || 'Else',
        rules_followed: t.checklist ? t.checklist.every(c => c.checked) : true,
      }));

      const response = await fetch('/api/email/daily-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          timezone: emailSettings.timezone,
          isTest: true,
          clientTrades: clientTodayTrades.length > 0 ? clientTodayTrades : undefined,
        }),
      });

      const textResponse = await response.text();
      let resData: any = {};
      try {
        resData = JSON.parse(textResponse);
      } catch {
        resData = { error: textResponse || `Server returned status ${response.status}` };
      }

      if (!response.ok || !resData.success) {
        throw new Error(resData.error || `The test email could not be sent (HTTP ${response.status})`);
      }

      setTestStatusMsg({
        type: 'success',
        text: `Test email sent to ${user?.email || 'your email'}.`,
      });
      setTestCooldown(60); // 60s cooldown
      play('success');
    } catch (err: any) {
      setTestStatusMsg({
        type: 'error',
        text: err.message || 'The test email could not be sent.',
      });
      play('error');
    } finally {
      setIsSendingTest(false);
    }
  };

  const update = (key: string, val: any) => {
    setPrefs(prev => {
      const updated = { ...prev, [key]: val };
      localStorage.setItem(PREFS_KEY, JSON.stringify(updated));
      return updated;
    });
    flashSaved();
  };

  const accountSummary = useMemo(() => {
    const active = accounts?.filter(a => a.status === 'ACTIVE') ?? [];
    const totalCapital = active.reduce((s, a) => s + (a.currentEquity ?? a.initialCapital ?? 0), 0);
    return { activeCount: active.length, totalCapital };
  }, [accounts]);

  const handleExportData = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      user: user?.email,
      preferences: prefs,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `tradex_settings_${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(url);
    play('success');
  };

  const handleResetPrefs = () => {
    setPrefs(DEFAULT_PREFS);
    localStorage.removeItem(PREFS_KEY);
    flashSaved();
  };

  // Delete all trades
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteText, setDeleteText] = useState('');
  const handleDeleteAll = async () => {
    if (!user?.id || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const { error } = await supabase.from('trades').delete().eq('user_id', user.id);
      if (error) throw error;
      play('success');
      window.location.reload();
    } catch (err: any) {
      setDeleteError(err?.message || 'The trades could not be deleted.');
      play('error');
      setDeleting(false);
    }
  };

  const testBusy = isSendingTest || testCooldown > 0;

  const body: Record<SectionId, React.ReactNode> = {
    general: (
      <Section title="General" sub="How TradeX looks and sounds on this device.">
        <Row label="Theme" hint="Dark is black with bright text. Light is for daylight.">
          <Seg value={dark ? 'dark' : 'light'} onChange={setTheme} options={[['dark', 'Dark'], ['light', 'Light']] as const} />
        </Row>
        <Row label="Sounds" hint="Quiet taps and chimes when you press, save or get a reply.">
          <Toggle on={sound} onChange={v => { setSound(v); setSoundEnabled(v); }} label="Sounds" />
        </Row>
        <Row label="Compact mode" hint="Tighter spacing to fit more on screen.">
          <Toggle on={!!prefs.compactMode} onChange={v => update('compactMode', v)} label="Compact mode" />
        </Row>
        <Row label="Animations" hint="Small transitions as things appear and move.">
          <Toggle on={!!prefs.animationsEnabled} onChange={v => update('animationsEnabled', v)} label="Animations" />
        </Row>
        <Row label="Profile" hint="Your name, contact details and default risk.">
          <Link to="/profile" className="ink-btn-ghost"><User className="w-3.5 h-3.5" />Open profile</Link>
        </Row>
      </Section>
    ),

    trading: (
      <Section title="Trading" sub="Defaults for logging trades and reading your results.">
        <Row stack label="Currency" hint="The currency your results are shown in.">
          <Pick label="Currency" value={prefs.defaultCurrency} onChange={v => update('defaultCurrency', v)} options={[
            ['USD', 'USD · US dollar'], ['EUR', 'EUR · Euro'], ['GBP', 'GBP · British pound'], ['INR', 'INR · Indian rupee'], ['JPY', 'JPY · Japanese yen'],
          ]} />
        </Row>
        <Row stack label="Default risk to reward" hint="Filled in for you when you log a trade.">
          <Seg value={String(prefs.defaultRR)} onChange={v => update('defaultRR', v)} options={[['1', '1:1'], ['1.5', '1:1.5'], ['2', '1:2'], ['3', '1:3']] as const} />
        </Row>
        <Row stack label="Position size" hint="Show size in lots (1.00) or units (100,000).">
          <Seg value={String(prefs.lotSizeDisplay)} onChange={v => update('lotSizeDisplay', v)} options={[['lots', 'Lots'], ['units', 'Units']] as const} />
        </Row>
        <Row stack label="Equity chart style" hint="How the equity curve is drawn.">
          <Seg value={String(prefs.chartStyle)} onChange={v => update('chartStyle', v)} options={[['area', 'Area'], ['line', 'Line'], ['bar', 'Bars']] as const} />
        </Row>
        <Row stack label="Equity chart period" hint="The range the equity chart opens on.">
          <Seg value={String(prefs.equityPeriod)} onChange={v => update('equityPeriod', v)} options={[['1D', 'Day'], ['1W', 'Week'], ['1M', 'Month'], ['ALL', 'All']] as const} />
        </Row>
        <Row label="Show P&L on the overview" hint="Turn off to hide money figures at a glance.">
          <Toggle on={!!prefs.showPnlOnDash} onChange={v => update('showPnlOnDash', v)} label="Show P&L on the overview" />
        </Row>
        <Row label="Confirm before deleting" hint="Ask first whenever you delete a trade.">
          <Toggle on={!!prefs.confirmBeforeDelete} onChange={v => update('confirmBeforeDelete', v)} label="Confirm before deleting" />
        </Row>
      </Section>
    ),

    region: (
      <Section title="Region" sub="Time and date conventions.">
        <Row stack label="Time zone" hint="Used to tag sessions and show dates.">
          <Pick label="Time zone" value={prefs.timezone} onChange={v => update('timezone', v)} options={[
            ['auto', 'Detect automatically'], ['UTC', 'UTC'], ['America/New_York', 'New York'], ['Europe/London', 'London'], ['Asia/Tokyo', 'Tokyo'], ['Asia/Kolkata', 'India'],
          ]} />
        </Row>
        <Row stack label="Date format" hint="How dates are written across the app.">
          <Pick label="Date format" value={prefs.dateFormat} onChange={v => update('dateFormat', v)} options={[
            ['MM/DD/YYYY', 'MM/DD/YYYY'], ['DD/MM/YYYY', 'DD/MM/YYYY'], ['YYYY-MM-DD', 'YYYY-MM-DD'],
          ]} />
        </Row>
      </Section>
    ),

    email: (
      <Section title="Email" sub={<>Summaries are sent to <span className="ink-mono" style={{ color: 'var(--i-tx-2)' }}>{user?.email || 'no email on file'}</span>.</>}>
        <Row label="Daily summary" hint="An evening email with your P&L, stats and coach notes.">
          <Toggle on={emailSettings.daily_summary_enabled} onChange={v => updateEmailSetting('daily_summary_enabled', v)} label="Daily summary" />
        </Row>
        <Row stack label="Send at" hint="The local time your daily summary goes out.">
          <Pick label="Send at" value={emailSettings.daily_summary_time} onChange={v => updateEmailSetting('daily_summary_time', v)} options={[
            ['18:00', '6:00 pm'], ['19:00', '7:00 pm'], ['20:00', '8:00 pm'], ['21:00', '9:00 pm'], ['22:00', '10:00 pm'], ['23:00', '11:00 pm'],
          ]} />
        </Row>
        <Row stack label="Summary time zone" hint="Decides which trades count as today and when the email is sent.">
          <Pick label="Summary time zone" value={emailSettings.timezone} onChange={v => updateEmailSetting('timezone', v)} options={[
            ['Asia/Kolkata', 'Kolkata (IST)'],
            ['UTC', 'UTC'],
            ['America/New_York', 'New York (ET)'],
            ['America/Chicago', 'Chicago (CT)'],
            ['America/Los_Angeles', 'Los Angeles (PT)'],
            ['Europe/London', 'London (GMT/BST)'],
            ['Europe/Frankfurt', 'Frankfurt (CET)'],
            ['Asia/Dubai', 'Dubai (GST)'],
            ['Asia/Singapore', 'Singapore (SGT)'],
            ['Asia/Tokyo', 'Tokyo (JST)'],
            ['Australia/Sydney', 'Sydney (AET)'],
          ]} />
        </Row>
        <Row label="Weekly review" hint="A recap of your week, sent on Sundays.">
          <Toggle on={emailSettings.weekly_summary_enabled} onChange={v => updateEmailSetting('weekly_summary_enabled', v)} label="Weekly review" />
        </Row>
        <Row label="Monthly review" hint="Your equity curve and setup breakdown for the month.">
          <Toggle on={emailSettings.monthly_summary_enabled} onChange={v => updateEmailSetting('monthly_summary_enabled', v)} label="Monthly review" />
        </Row>
        <Row label="Coach notes in summaries" hint="Include what the coach noticed and what to work on.">
          <Toggle on={emailSettings.ai_insights_enabled} onChange={v => updateEmailSetting('ai_insights_enabled', v)} label="Coach notes in summaries" />
        </Row>
        <Row stack label="Test email" hint="Send today's summary to yourself now to see how it looks.">
          <button onClick={handleSendTestEmail} disabled={testBusy} className="ink-btn max-sm:w-full">
            {isSendingTest ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Sending</>
              : testCooldown > 0 ? <span className="ink-tnum">Send again in {testCooldown}s</span>
              : <><Send className="w-3.5 h-3.5" />Send test email</>}
          </button>
        </Row>
        <AnimatePresence>
          {testStatusMsg && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden" role="status">
              <div className="ink-well px-3.5 py-2.5 text-[12.5px]" style={{ color: testStatusMsg.type === 'success' ? 'var(--i-up)' : 'var(--i-down)' }}>{testStatusMsg.text}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </Section>
    ),

    alerts: (
      <Section title="Alerts" sub="Reminders shown inside the app.">
        <Row label="Daily review reminder" hint="An evening nudge to log and review your trades.">
          <Toggle on={!!prefs.journalReminder} onChange={v => update('journalReminder', v)} label="Daily review reminder" />
        </Row>
        <Row label="Session opens" hint="Let you know when London and New York open.">
          <Toggle on={!!prefs.sessionAlerts} onChange={v => update('sessionAlerts', v)} label="Session opens" />
        </Row>
        <Row label="Key level alerts" hint="Tell you when price reaches a level you are watching.">
          <Toggle on={!!prefs.breakoutAlerts} onChange={v => update('breakoutAlerts', v)} label="Key level alerts" />
        </Row>
      </Section>
    ),

    ai: (
      <Section title="Screenshot reading" sub="When you import trades from a screenshot of your broker history, TradeX sends the image to an AI model using your own key. These keys are only for reading screenshots. The coach runs on the server and needs no key here.">
        <KeyField label="Groq key" hint="Tried first. Free keys are available at console.groq.com." placeholder="gsk_..." read={getAiApiKey} write={setAiApiKey} onSaved={flashSaved} />
        <KeyField label="Gemini key" hint="Used when there is no Groq key, or when Groq finds no trades. Get one at aistudio.google.com." placeholder="AIza..." read={getGeminiApiKey} write={setGeminiApiKey} onSaved={flashSaved} />
        <p className="text-[12px] ink-t4 pt-3 border-t" style={{ borderColor: 'var(--i-line)' }}>One key is enough. Keys stay in this browser and are not saved to your account.</p>
      </Section>
    ),

    keys: (
      <Section title="Shortcuts" sub="Work when you are not typing in a field.">
        {SHORTCUTS.map(s => (
          <div key={s.action} className="flex items-center justify-between gap-4 py-3 border-t first:border-t-0" style={{ borderColor: 'var(--i-line)' }}>
            <span className="text-[13px] ink-t2">{s.action}</span>
            <span className="flex items-center gap-1 shrink-0">{s.keys.map(k => <kbd key={k} className="ink-kbd">{k}</kbd>)}</span>
          </div>
        ))}
      </Section>
    ),

    data: (
      <>
        <Section title="Data" sub="Back up or reset the preferences on this page.">
          <Row label="Export preferences" hint="Download your settings as a JSON file.">
            <button onClick={handleExportData} className="ink-btn-ghost"><Download className="w-3.5 h-3.5" />Export</button>
          </Row>
          <Row label="Reset preferences" hint="Put every preference back to its default. Email settings and keys are kept.">
            <button onClick={handleResetPrefs} className="ink-btn-ghost"><RotateCcw className="w-3.5 h-3.5" />Reset</button>
          </Row>
          <Row label="About TradeX" hint="Trading journal by DC Technologies.">
            <span className="ink-chip ink-mono">v2.0.0</span>
          </Row>
        </Section>
        <Section title="Account">
          <Row label="Sign out" hint="Log out of TradeX on this device.">
            <button onClick={() => logout()} className="ink-btn-ghost"><LogOut className="w-3.5 h-3.5" />Sign out</button>
          </Row>
          <Row danger label="Delete all trades" hint="Permanently erase every trade in every account.">
            <button onClick={() => { setDeleteText(''); setDeleteError(null); setDeleteOpen(true); }} className="ink-btn-danger"><Trash2 className="w-3.5 h-3.5" />Delete</button>
          </Row>
        </Section>
      </>
    ),
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader
          title="Settings"
          sub={<>{accountSummary.activeCount} active account{accountSummary.activeCount !== 1 ? 's' : ''} · ${accountSummary.totalCapital.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} total equity</>}
        >
          <AnimatePresence>
            {savedAnim && (
              <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: EASE }} className="ink-chip ink-chip-up" role="status">
                <Check className="w-3 h-3" />Saved
              </motion.span>
            )}
          </AnimatePresence>
          <div className="hidden md:block"><ThemeToggle key={themeKey} /></div>
        </PageHeader>

        <main className="ink-page">
          <div className="grid grid-cols-1 lg:grid-cols-[210px_minmax(0,1fr)] gap-5 lg:gap-10">
            {/* Section list: a segmented control on small screens, a list beside the content on large ones */}
            <Rise className="min-w-0">
              <div className="lg:hidden overflow-x-auto no-scrollbar -mx-4 px-4">
                <Seg<SectionId> value={section} onChange={setSection} options={SECTIONS.map(([id, label]) => [id, label] as const)} />
              </div>
              <nav className="hidden lg:block sticky top-24 space-y-0.5" aria-label="Settings sections">
                {SECTIONS.map(([id, label, Icon]) => {
                  const on = section === id;
                  return (
                    <button key={id} type="button" data-on={on} aria-current={on ? 'true' : undefined} onClick={() => setSection(id)} className="ink-nav w-full text-left cursor-pointer">
                      {on && <motion.span layoutId="settings-pill" className="absolute inset-0 rounded-[10px] border" style={{ background: 'var(--i-chip)', borderColor: 'var(--i-line)' }} transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                      <Icon className="relative w-4 h-4 shrink-0" style={on ? { color: 'var(--i-up)' } : undefined} />
                      <span className="relative truncate" style={{ fontWeight: on ? 500 : 400 }}>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </Rise>

            <Rise i={1} className="min-w-0 max-w-[760px] w-full">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={section} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: EASE }} className="space-y-5">
                  {body[section]}
                </motion.div>
              </AnimatePresence>
            </Rise>
          </div>
        </main>

        <Modal
          open={deleteOpen}
          onClose={() => { if (!deleting) setDeleteOpen(false); }}
          title="Delete all trades"
          sub="This erases every trade in every account. It cannot be undone."
          width={460}
          footer={<>
            <button className="ink-btn-ghost" onClick={() => setDeleteOpen(false)} disabled={deleting}>Cancel</button>
            <button className="ink-btn-danger disabled:opacity-40 disabled:cursor-not-allowed" onClick={handleDeleteAll} disabled={deleting || deleteText.trim().toUpperCase() !== 'DELETE'}>
              {deleting ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Deleting</> : 'Delete everything'}
            </button>
          </>}
        >
          <label className="block">
            <span className="ink-label block mb-1.5">Type DELETE to confirm</span>
            <input className="ink-input" value={deleteText} onChange={e => setDeleteText(e.target.value)} placeholder="DELETE" autoComplete="off" autoFocus />
          </label>
          {deleteError && <p className="text-[12.5px] mt-3" style={{ color: 'var(--i-down)' }} role="alert">{deleteError}</p>}
        </Modal>
      </div>
    </MotionConfig>
  );
}
