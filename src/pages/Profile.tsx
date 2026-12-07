import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { Link } from 'react-router-dom';
import { Check, Globe, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTrades } from '../hooks/useTrades';
import { useAccountContext } from '../contexts/AccountContext';
import { ThemeToggle } from '../components/ThemeToggle';
import { PageHeader, Rise, CountUp, Field, money, tone, EASE } from '../components/futures/ui';
import { getTradeDate } from '../lib/timeUtils';
import { play } from '../lib/sound';
import { pushDoc, syncDoc } from '../lib/cloudDocs';

/** The same green avatar as the sidebar, larger */
function Avatar({ name }: { name: string }) {
  return (
    <span className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-[20px] flex items-center justify-center text-[26px] sm:text-[30px] shrink-0"
      style={{ background: 'linear-gradient(140deg, color-mix(in srgb, var(--i-up) 80%, white), color-mix(in srgb, var(--i-up) 55%, black))', color: 'var(--i-cta-tx)', fontWeight: 700 }}>
      {(name.trim().charAt(0) || 'T').toUpperCase()}
    </span>
  );
}

/** A text field that saves when you leave it or press Enter */
function EditableField({ label, value, onChange, placeholder, type = 'text', inputMode }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'] }) {
  const [val, setVal] = useState(value);
  const [saved, setSaved] = useState(false);
  useEffect(() => { setVal(value); }, [value]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1600);
    return () => clearTimeout(t);
  }, [saved]);

  const commit = () => {
    const next = val.trim();
    if (next === value) { setVal(next); return; }
    onChange(next);
    setSaved(true);
    play('success');
  };

  return (
    <Field label={label} hint={<AnimatePresence>{saved && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1 ink-up"><Check className="w-3 h-3" />Saved</motion.span>}</AnimatePresence>}>
      <input className="ink-input" type={type} inputMode={inputMode} value={val} placeholder={placeholder}
        onChange={e => setVal(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setVal(value); }} />
    </Field>
  );
}

function Stat({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="ink-label">{label}</p>
      <p className={`ink-num text-[22px] sm:text-[24px] mt-1 ${className || ''}`}>{children}</p>
    </div>
  );
}

export function Profile() {
  const { userProfile, user } = useAuth();
  const { trades: allTrades } = useTrades();
  const { selectedAccount, selectedAccountId } = useAccountContext();

  const email = userProfile?.email || user?.email || '';
  const fallbackName = (userProfile as any)?.displayName || (email ? email.split('@')[0] : 'Trader');

  const trades = useMemo(() => {
    if (!selectedAccountId) return allTrades;
    return allTrades.filter(t => t.accountId === selectedAccountId);
  }, [allTrades, selectedAccountId]);

  const [profileData, setProfileData] = useState<Record<string, string>>(() => {
    const blank = { fullName: '', phone: '', location: '', currency: 'USD ($)', riskPerTrade: '1.0%' };
    try {
      const saved = localStorage.getItem('user_profile_data');
      return saved ? { ...blank, ...JSON.parse(saved) } : blank;
    } catch { return blank; }
  });

  const updateProfileData = (key: string, value: string) => {
    const updated = { ...profileData, [key]: value };
    setProfileData(updated);
    profileTouched.current = true;
    try { localStorage.setItem('user_profile_data', JSON.stringify(updated)); } catch { /* still saved to the account */ }
    if (user?.id) pushDoc(user.id, 'profile', updated);
  };

  // Saved to the account, so it follows you between devices. The account copy wins when there is one.
  const profileTouched = useRef(false);
  const profileRef = useRef(profileData);
  profileRef.current = profileData;
  useEffect(() => {
    if (!user?.id) return;
    profileTouched.current = false;
    return syncDoc(user.id, 'profile', {
      local: () => (Object.values(profileRef.current).some((v, i) => i < 3 && v) ? profileRef.current : null),
      touched: () => profileTouched.current,
      onAccount: data => {
        if (!data || typeof data !== 'object') return;
        const next = { ...profileRef.current, ...Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([, v]) => typeof v === 'string')) } as Record<string, string>;
        setProfileData(next);
        try { localStorage.setItem('user_profile_data', JSON.stringify(next)); } catch { /* shown from the account */ }
      },
    });
  }, [user?.id]);

  const name = profileData.fullName || fallbackName;

  const stats = useMemo(() => {
    if (!trades.length) return { totalTrades: 0, winRate: 0, netPnl: 0, bestTrade: 0, worstTrade: 0, avgRR: 0 };

    const wins = trades.filter(t => t.isPositive);
    const winRate = (wins.length / trades.length) * 100;
    const netPnl = trades.reduce((sum, t) => sum + (Number(t.pnl) || 0), 0);
    const bestTrade = Math.max(...trades.map(t => Number(t.pnl) || 0));
    const worstTrade = Math.min(...trades.map(t => Number(t.pnl) || 0));

    const avgWin = wins.length ? wins.reduce((s, t) => s + (Number(t.pnl) || 0), 0) / wins.length : 0;
    const losses = trades.filter(t => !t.isPositive);
    const avgLoss = losses.length ? Math.abs(losses.reduce((s, t) => s + (Number(t.pnl) || 0), 0) / losses.length) : 0;
    const avgRR = avgLoss === 0 ? avgWin : avgWin / avgLoss;

    return { totalTrades: trades.length, winRate, netPnl, bestTrade, worstTrade, avgRR };
  }, [trades]);

  /** Share of trading days that ended green. Null until there is a trade. */
  const consistencyScore = useMemo<number | null>(() => {
    if (!trades.length) return null;
    const byDay = new Map<string, number>();
    trades.forEach(t => {
      const d = getTradeDate(t.date).toDateString();
      byDay.set(d, (byDay.get(d) || 0) + (Number(t.pnl) || 0));
    });
    let positiveDays = 0;
    byDay.forEach(p => { if (p > 0) positiveDays++; });
    return Math.round((positiveDays / byDay.size) * 100);
  }, [trades]);

  const has = stats.totalTrades > 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Profile">
          <Link to="/public-profile" className="ink-btn-ghost"><Globe className="w-3.5 h-3.5" /><span className="hidden sm:inline">Public profile</span></Link>
          <Link to="/settings" className="ink-btn-ghost"><SettingsIcon className="w-3.5 h-3.5" /><span className="hidden sm:inline">Settings</span></Link>
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <main className="ink-page space-y-5">
          {/* Who you are, and the headline numbers */}
          <Rise>
            <section className="ink-card ink-hero ink-hero-up p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex items-center gap-4 sm:gap-5 min-w-0">
                <Avatar name={name} />
                <div className="min-w-0">
                  <h2 className="text-[22px] sm:text-[26px] ink-grad truncate" style={{ letterSpacing: '-0.02em' }}>{name}</h2>
                  <p className="text-[13px] ink-t3 truncate mt-0.5">{email || 'No email on file'}</p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    {user?.email_confirmed_at && <span className="ink-chip ink-chip-up">Email verified</span>}
                    {selectedAccount && <span className="ink-chip">{selectedAccount.name}</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 sm:gap-8 pt-5 lg:pt-0 border-t lg:border-t-0 shrink-0" style={{ borderColor: 'var(--i-line)' }}>
                <Stat label="Trades"><CountUp value={stats.totalTrades} format={v => Math.round(v).toLocaleString()} /></Stat>
                <Stat label="Win rate">{has ? <CountUp value={stats.winRate} format={v => `${v.toFixed(1)}%`} /> : '—'}</Stat>
                <Stat label="Net result" className={tone(stats.netPnl)}>{has ? <CountUp value={stats.netPnl} format={v => money(v)} /> : '—'}</Stat>
              </div>
            </section>
          </Rise>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <Rise i={1}>
              <section className="ink-card p-5 sm:p-6">
                <h2 className="text-[14px]">Your details</h2>
                <p className="text-[12.5px] ink-t3 mt-1">Saved to your account as you leave each field.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                  <EditableField label="Full name" value={profileData.fullName} placeholder={fallbackName} onChange={v => updateProfileData('fullName', v)} />
                  <Field label="Email" hint={user?.email_confirmed_at ? 'Verified' : undefined}>
                    <input className="ink-input" value={email} readOnly disabled style={{ color: 'var(--i-tx-3)' }} />
                  </Field>
                  <EditableField label="Phone" type="tel" inputMode="tel" value={profileData.phone} placeholder="Add a number" onChange={v => updateProfileData('phone', v)} />
                  <EditableField label="Location and time zone" value={profileData.location} placeholder="City, time zone" onChange={v => updateProfileData('location', v)} />
                  <EditableField label="Preferred currency" value={profileData.currency} placeholder="USD ($)" onChange={v => updateProfileData('currency', v)} />
                </div>
              </section>
            </Rise>

            <Rise i={2}>
              <section className="ink-card p-5 sm:p-6">
                <h2 className="text-[14px]">Trading</h2>
                <p className="text-[12.5px] ink-t3 mt-1">{selectedAccount ? `Based on ${selectedAccount.name}.` : 'Based on all accounts.'}</p>
                <div className="grid grid-cols-2 gap-3 mt-5">
                  <div className="ink-well p-4">
                    <p className="ink-label">Consistency</p>
                    <p className={`ink-num text-[26px] mt-1 ${consistencyScore === null ? 'ink-t3' : consistencyScore >= 50 ? 'ink-up' : ''}`}>
                      {consistencyScore === null ? '—' : <CountUp value={consistencyScore} format={v => `${Math.round(v)}%`} />}
                    </p>
                    <p className="text-[11.5px] ink-t3 mt-1">{consistencyScore === null ? 'No trades yet' : 'Trading days that ended green'}</p>
                  </div>
                  <div className="ink-well p-4">
                    <p className="ink-label">Risk rule</p>
                    <p className="ink-num text-[26px] mt-1">{profileData.riskPerTrade || '—'}</p>
                    <p className="text-[11.5px] ink-t3 mt-1">Most you risk on one trade</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                  <EditableField label="Default risk per trade" value={profileData.riskPerTrade} placeholder="1.0%" onChange={v => updateProfileData('riskPerTrade', v)} />
                  <Field label="Account starting balance" hint={<Link to="/accounts" className="ink-t3 hover:underline">Change in Accounts</Link>}>
                    <input className="ink-input ink-tnum" value={selectedAccount ? `$${selectedAccount.initialCapital.toLocaleString()}` : 'No account selected'} readOnly disabled style={{ color: 'var(--i-tx-3)' }} />
                  </Field>
                </div>
                {has && (
                  <div className="grid grid-cols-3 gap-3 mt-5 pt-5 border-t" style={{ borderColor: 'var(--i-line)' }}>
                    <div className="min-w-0"><p className="ink-label">Best trade</p><p className={`ink-tnum text-[14px] mt-1 truncate ${tone(stats.bestTrade)}`}>{money(stats.bestTrade)}</p></div>
                    <div className="min-w-0"><p className="ink-label">Worst trade</p><p className={`ink-tnum text-[14px] mt-1 truncate ${tone(stats.worstTrade)}`}>{money(stats.worstTrade)}</p></div>
                    <div className="min-w-0"><p className="ink-label">Win to loss</p><p className="ink-tnum text-[14px] mt-1 truncate">{stats.avgRR.toFixed(2)}</p></div>
                  </div>
                )}
              </section>
            </Rise>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
