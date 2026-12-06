import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { Link } from 'react-router-dom';
import {
  SlidersHorizontal, Mail, ScanLine, Keyboard, Database,
  Check, Send, Loader2, Eye, EyeOff, Download, LogOut, Trash2, ChevronRight,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAccountContext } from '../contexts/AccountContext';
import { supabase } from '../lib/supabase';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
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

/** A row that opens another page */
function LinkRow({ to, label, hint }: { to: string; label: string; hint: string }) {
  return (
    <Link to={to} className="ink-row flex items-center justify-between gap-3 py-4 border-t first:border-t-0 -mx-2 px-2 rounded-[10px]" style={{ borderColor: 'var(--i-line)' }}>
      <span className="min-w-0">
        <span className="block text-[13px]" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{label}</span>
        <span className="block text-[12px] ink-t3 mt-0.5">{hint}</span>
      </span>
      <ChevronRight className="w-4 h-4 shrink-0 ink-t3" />
    </Link>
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

// ─── Sections ────────────────────────────────────────────────────────────────

const SECTIONS = [
  ['general', 'General', SlidersHorizontal],
  ['email', 'Email', Mail],
  ['ai', 'Screenshots', ScanLine],
  ['keys', 'Shortcuts', Keyboard],
  ['data', 'Data', Database],
] as const;
type SectionId = typeof SECTIONS[number][0];

const isDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
const MOD = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';

const SHORTCUTS: { action: string; keys: string[] }[] = [
  { action: 'Search and jump anywhere', keys: [MOD, 'K'] },
  { action: 'Log a trade, from Overview, CFD trades or Futures', keys: ['N'] },
  { action: 'Collapse the sidebar', keys: ['['] },
  { action: 'Collapse the sidebar, even while typing', keys: [MOD, 'B'] },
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
  const { trades: futuresTrades, dailyJournals } = useFuturesTrades();

  const [section, setSection] = useState<SectionId>('general');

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

  const [emailError, setEmailError] = useState<string | null>(null);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testCooldown, setTestCooldown] = useState(0);
  const [testStatusMsg, setTestStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // What the daily email needs on the server, and the last deliveries
  const [mailStatus, setMailStatus] = useState<{ checks: Record<string, boolean>; tableError: string | null; deliveries: { summary_date: string; status: string; sent_at: string; error: string | null }[] } | null>(null);
  const loadMailStatus = async () => {
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s?.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/email/daily-summary', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setMailStatus(await res.json());
    } catch { /* the status block is optional */ }
  };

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
        // The switch shows as on by default, but the scheduled job only sees it once it is saved.
        // Save the defaults the first time, so "on" on screen means on for the server too.
        if (!data && !error) {
          await supabase.from('user_notification_settings').upsert({ user_id: user.id, ...emailSettings, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        }
        loadMailStatus();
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
    const before = emailSettings;
    const updated = { ...emailSettings, [key]: val };
    setEmailSettings(updated);
    if (!user?.id) return;
    setEmailError(null);
    try {
      const { error } = await supabase.from('user_notification_settings').upsert(
        { user_id: user.id, ...updated, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );
      if (error) throw error;
      flashSaved();
    } catch (err: any) {
      console.error('Failed saving notification settings to Supabase:', err);
      setEmailSettings(before);
      setEmailError(err?.message ? `Not saved: ${err.message}` : 'That change could not be saved.');
      play('error');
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

      const response = await fetch('/api/email/daily-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          timezone: emailSettings.timezone,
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

  const accountSummary = useMemo(() => {
    const active = accounts?.filter(a => a.status === 'ACTIVE') ?? [];
    const totalCapital = active.reduce((s, a) => s + (a.currentEquity ?? a.initialCapital ?? 0), 0);
    return { activeCount: active.length, totalCapital };
  }, [accounts]);

  // Export: every trade and journal entry this page can load, as one JSON file
  const exportCount = (allTrades?.length ?? 0) + (futuresTrades?.length ?? 0);
  const handleExportData = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      user: user?.email,
      accounts: accounts ?? [],
      cfdTrades: allTrades ?? [],
      futuresTrades: futuresTrades ?? [],
      futuresDailyJournals: dailyJournals ?? [],
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `tradex_export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(url);
    play('success');
  };

  // Coach chat: kept in this browser only (see useCoach)
  const chatKey = `tradex_coach_chat_${user?.id || 'anon'}`;
  const countChat = () => {
    try { const m = JSON.parse(localStorage.getItem(chatKey) || '[]'); return Array.isArray(m) ? m.length : 0; } catch { return 0; }
  };
  const [chatCount, setChatCount] = useState(countChat);
  const [chatConfirm, setChatConfirm] = useState(false);
  useEffect(() => { setChatCount(countChat()); setChatConfirm(false); }, [chatKey]);
  const clearChat = () => {
    if (!chatConfirm) { setChatConfirm(true); return; }
    try { localStorage.removeItem(chatKey); } catch {}
    setChatCount(countChat());
    setChatConfirm(false);
    play('success');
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
      // The trades table is keyed on "userId"; older databases used user_id
      let { error } = await supabase.from('trades').delete().eq('userId', user.id);
      if (error) ({ error } = await supabase.from('trades').delete().eq('user_id', user.id));
      if (error) throw error;
      try { localStorage.removeItem(`tradex_trades_cache_${user.id}`); } catch {}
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
      <>
      <Section title="General" sub="How TradeX looks and sounds on this device.">
        <Row label="Theme" hint="Dark is black with bright text. Light is for daylight.">
          <Seg value={dark ? 'dark' : 'light'} onChange={setTheme} options={[['dark', 'Dark'], ['light', 'Light']] as const} />
        </Row>
        <Row label="Sounds" hint="Quiet taps and chimes when you press, save or get a reply.">
          <Toggle on={sound} onChange={v => { setSound(v); setSoundEnabled(v); }} label="Sounds" />
        </Row>
      </Section>
      <Section title="More">
        <LinkRow to="/profile" label="Profile" hint="Your name, contact details and default risk." />
        <LinkRow to="/rules" label="Trading rules" hint="The rules you trade by." />
        <LinkRow to="/report" label="Weekly report" hint="How your week went." />
      </Section>
      </>
    ),

    email: (
      <Section title="Email" sub={<>Summaries are sent to <span className="ink-mono" style={{ color: 'var(--i-tx-2)' }}>{user?.email || 'no email on file'}</span>.</>}>
        <Row label="Daily summary" hint="One email a day: your result, a coach note, what moved the market and the top headlines. It goes out around 9:00 pm in India (15:30 UTC) and can arrive up to an hour later.">
          <Toggle on={emailSettings.daily_summary_enabled} onChange={v => updateEmailSetting('daily_summary_enabled', v)} label="Daily summary" />
        </Row>
        <Row stack label="Summary time zone" hint="Decides which trades count as today.">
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
        <Row stack label="Test email" hint="Send today's summary to yourself now to see how it looks.">
          <button onClick={handleSendTestEmail} disabled={testBusy} className="ink-btn max-sm:w-full">
            {isSendingTest ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Sending</>
              : testCooldown > 0 ? <span className="ink-tnum">Send again in {testCooldown}s</span>
              : <><Send className="w-3.5 h-3.5" />Send test email</>}
          </button>
        </Row>
        {emailError && <div className="ink-well px-3.5 py-2.5 text-[12.5px] mb-2" style={{ color: 'var(--i-down)' }} role="alert">{emailError}</div>}
        <AnimatePresence>
          {testStatusMsg && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden" role="status">
              <div className="ink-well px-3.5 py-2.5 text-[12.5px]" style={{ color: testStatusMsg.type === 'success' ? 'var(--i-up)' : 'var(--i-down)' }}>{testStatusMsg.text}</div>
            </motion.div>
          )}
        </AnimatePresence>
        {mailStatus && (() => {
          const c = mailStatus.checks;
          const problems = [
            !c.tables && `The email tables are missing in Supabase${mailStatus.tableError ? ` (${mailStatus.tableError})` : ''}. Run the daily summary migration in the SQL editor.`,
            !c.serviceKey && 'SUPABASE_SERVICE_ROLE_KEY is not set in Vercel. Without it the scheduled email cannot run; only the test button works.',
            !c.resend && 'RESEND_API_KEY is not set in Vercel, so no email can be sent.',
            c.tables && !c.saved && 'Your email setting is not saved yet. Flip the switch off and on once.',
          ].filter(Boolean) as string[];
          return (
            <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--i-line)' }}>
              <div className="flex items-center justify-between gap-3">
                <span className="ink-label">Scheduled delivery</span>
                <span className="text-[12px]" style={{ color: problems.length ? 'var(--i-down)' : c.enabled ? 'var(--i-up)' : 'var(--i-tx-3)' }}>{problems.length ? `${problems.length} thing${problems.length === 1 ? '' : 's'} to fix` : c.enabled ? 'Ready' : 'Switched off'}</span>
              </div>
              {problems.map(t => <div key={t} className="ink-well px-3.5 py-2.5 text-[12.5px] mt-2" style={{ color: 'var(--i-down)' }} role="alert">{t}</div>)}
              {!c.coach && <p className="text-[12px] ink-t3 mt-2">The coach key is not set on the server, so the email uses plain notes instead of written ones.</p>}
              <div className="mt-3 space-y-1.5">
                {mailStatus.deliveries.length === 0 && <p className="text-[12.5px] ink-t3">No scheduled email has been sent yet.</p>}
                {mailStatus.deliveries.map(d => (
                  <div key={d.summary_date} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                    <span className="ink-tnum ink-t2">{d.summary_date}</span>
                    <span className="min-w-0 truncate text-right" style={{ color: d.status === 'sent' ? 'var(--i-up)' : 'var(--i-down)' }} title={d.error || undefined}>{d.status === 'sent' ? 'Sent' : `Failed${d.error ? `: ${d.error}` : ''}`}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </Section>
    ),

    ai: (
      <Section title="Screenshot reading" sub="When you import trades from a screenshot of your broker history, TradeX sends the image to an AI model using your own key. The coach runs on the server and normally needs no key. If the server has no model of its own, it falls back to your Groq key.">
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
        <Section title="Data" sub="Your trades live in your account. The coach chat lives in this browser.">
          <Row label="Export my data" hint={exportCount ? `Download ${exportCount.toLocaleString()} trade${exportCount !== 1 ? 's' : ''}, your accounts and futures journal notes as one JSON file. Screenshots are not included.` : 'Nothing to export yet.'}>
            <button onClick={handleExportData} disabled={!exportCount} className="ink-btn-ghost disabled:opacity-40 disabled:cursor-not-allowed"><Download className="w-3.5 h-3.5" />Export</button>
          </Row>
          <Row label="Clear coach chat on this device" hint={chatCount ? `${chatCount} message${chatCount !== 1 ? 's' : ''} saved in this browser. Your trades are not touched.` : 'No coach messages saved in this browser.'}>
            <span className="flex items-center gap-2">
              {chatConfirm && <button onClick={() => setChatConfirm(false)} className="ink-btn-ghost">Cancel</button>}
              <button onClick={clearChat} disabled={!chatCount} className={`${chatConfirm ? 'ink-btn-danger' : 'ink-btn-ghost'} disabled:opacity-40 disabled:cursor-not-allowed`}>{chatConfirm ? 'Clear now' : 'Clear'}</button>
            </span>
          </Row>
        </Section>
        <Section title="Account">
          <Row label="Sign out" hint="Log out of TradeX on this device.">
            <button onClick={() => logout()} className="ink-btn-ghost"><LogOut className="w-3.5 h-3.5" />Sign out</button>
          </Row>
          <Row danger label="Delete all CFD trades" hint="Permanently erase every CFD trade in every account. Futures trades are kept.">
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
          title="Delete all CFD trades"
          sub="This erases every CFD trade in every account. Futures trades are kept. It cannot be undone."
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
