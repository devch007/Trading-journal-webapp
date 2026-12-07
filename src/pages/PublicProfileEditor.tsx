import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Check, Copy, ExternalLink, Globe, Lock } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { PageHeader, Rise, Seg, Toggle, Field } from '../components/futures/ui';
import { PublicProfileView } from '../components/PublicProfileView';
import { useAuth } from '../contexts/AuthContext';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { normalize } from '../lib/coachContext';
import { BIO_MAX, NAME_MAX, SECTIONS, buildSnapshot, canon, cleanHandle, defaultSettings, handleProblem, readSettings, type Period, type ProfileSettings, type SectionId, type Source } from '../lib/publicProfile';
import { saveMine, useMyProfile } from '../lib/publicProfileStore';
import { play } from '../lib/sound';

const SOURCES = [['all', 'Everything'], ['cfd', 'CFD'], ['futures', 'Futures']] as const;
const PERIODS = [['all', 'All time'], ['year', '12 months'], ['90', '90 days']] as const;

/** The name already on the profile page, never the email address */
function savedName(): string {
  try { return String(JSON.parse(localStorage.getItem('user_profile_data') || '{}').fullName || ''); } catch { return ''; }
}

function Switch({ title, note, on, onChange }: { title: string; note?: string; on: boolean; onChange: (v: boolean) => void; key?: React.Key }) {
  return (
    <label className="flex items-center justify-between gap-4 py-2.5 border-t first:border-t-0 cursor-pointer" style={{ borderColor: 'var(--i-line)' }}>
      <span className="min-w-0"><span className="block text-[13px]" style={{ fontWeight: 500 }}>{title}</span>{note && <span className="block text-[11.5px] ink-t3 mt-0.5">{note}</span>}</span>
      <Toggle on={on} onChange={onChange} label={title} />
    </label>
  );
}

/** Where the trader builds their public page: choices on the left, the page itself on the right */
export function PublicProfileEditor() {
  const { user } = useAuth() as any;
  const { trades: cfd } = useTrades();
  const { trades: fut } = useFuturesTrades();
  const mine = useMyProfile(user?.id);

  const [handle, setHandle] = useState('');
  const [set, setSet] = useState<ProfileSettings>(() => defaultSettings(savedName()));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Fill the form once from what is saved on the account
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || mine.state !== 'ready') return;
    filled.current = true;
    if (mine.row) { setHandle(mine.row.handle); setSet(readSettings(mine.row.settings, savedName())); }
  }, [mine]);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(t); }, [copied]);

  const all = useMemo(() => normalize({ cfd, fut }), [cfd, fut]);
  const snap = useMemo(() => buildSnapshot(all, set), [all, set]);
  const row = mine.state === 'ready' ? mine.row : null;
  const live = !!row?.published;
  const problem = handleProblem(handle);
  const dirty = !row || row.handle !== handle || canon(readSettings(row.settings)) !== canon(set);
  const url = `${window.location.origin}/u/${handle || 'yourname'}`;
  const blocked = mine.state === 'missing' || mine.state === 'offline' || mine.state === 'loading';

  const patch = (p: Partial<ProfileSettings>) => { setSet(s => ({ ...s, ...p })); setNote(null); };
  const showOnly = (id: SectionId, on: boolean) => patch({ show: { ...set.show, [id]: on } });

  const save = async (published: boolean) => {
    if (!user?.id || busy) return;
    if (problem) { setNote({ tone: 'bad', text: problem }); return; }
    setBusy(true);
    const result = await saveMine(user.id, { handle, published, settings: set, snapshot: snap });
    setBusy(false);
    if (result === 'ok') { play('success'); setNote({ tone: 'good', text: published ? (live ? 'Saved. Your page is up to date.' : 'Your page is live.') : live ? 'Your page is now private.' : 'Saved as a draft.' }); }
    else setNote({ tone: 'bad', text: result === 'taken' ? 'That name is taken. Try another.' : result === 'missing' ? 'Public profiles are not switched on for this site yet.' : 'Could not save. Check your connection and try again.' });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* copying is blocked here */ } };

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Public profile" sub="A page you can put in your bio. You decide what it shows.">
          {live && <a className="ink-btn-ghost" href={`/u/${row!.handle}`} target="_blank" rel="noreferrer"><ExternalLink className="w-3.5 h-3.5" /><span className="hidden sm:inline">Open page</span></a>}
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <main className="ink-page">
          {(mine.state === 'missing' || mine.state === 'offline') && (
            <div className="ink-card p-4 mb-5 text-[13px]" style={{ borderColor: 'color-mix(in srgb, var(--i-warn) 40%, transparent)' }}>
              {mine.state === 'missing'
                ? <><b style={{ fontWeight: 500 }}>One step left before this can go live.</b> <span className="ink-t3">The public profiles table has not been created yet (file 20261209_public_profiles.sql in Supabase). You can still design your page below.</span></>
                : <><b style={{ fontWeight: 500 }}>Your account could not be reached.</b> <span className="ink-t3">You can design your page, but it cannot be saved right now.</span></>}
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[380px_minmax(0,1fr)] gap-5 items-start">
            <div className="space-y-5 xl:sticky xl:top-5">
              <Rise>
                <section className="ink-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-[14px]">Your link</h2>
                    <span className={`ink-chip ${live ? 'ink-chip-up' : ''}`}>{live ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}{live ? 'Live' : 'Private'}</span>
                  </div>
                  <div className="flex items-center mt-4 ink-input !p-0 overflow-hidden">
                    <span className="pl-3 text-[13px] ink-t3 shrink-0 select-none">/u/</span>
                    <input className="flex-1 min-w-0 bg-transparent outline-none py-[9px] pr-3 text-[13px]" value={handle} placeholder="yourname" maxLength={24} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Your profile name"
                      onChange={e => { setHandle(cleanHandle(e.target.value)); setNote(null); }} />
                  </div>
                  <div className="flex items-center gap-2 mt-2.5">
                    <p className="text-[11.5px] ink-t3 truncate flex-1 ink-mono">{url.replace(/^https?:\/\//, '')}</p>
                    <button type="button" className="ink-btn-ghost ink-btn-sm" onClick={copy} disabled={!live}>{copied ? <Check className="w-3 h-3 ink-up" /> : <Copy className="w-3 h-3" />}{copied ? 'Copied' : 'Copy'}</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-4">
                    <button type="button" className="ink-btn flex-1" onClick={() => save(true)} disabled={busy || blocked || (live && !dirty)}>{busy ? 'Saving' : live ? (dirty ? 'Save changes' : 'Up to date') : 'Publish'}</button>
                    {live
                      ? <button type="button" className="ink-btn-ghost" onClick={() => save(false)} disabled={busy || blocked}>Make private</button>
                      : <button type="button" className="ink-btn-ghost" onClick={() => save(false)} disabled={busy || blocked || !dirty}>Save draft</button>}
                  </div>
                  {note && <p role="status" className={`text-[12px] mt-3 ${note.tone === 'good' ? 'ink-up' : 'ink-down'}`}>{note.text}</p>}
                  {!note && live && <p className="text-[11.5px] ink-t3 mt-3">Numbers refresh on their own whenever you use TradeX.</p>}
                </section>
              </Rise>

              <Rise i={1}>
                <section className="ink-card p-5 space-y-4">
                  <h2 className="text-[14px]">About you</h2>
                  <Field label="Name shown"><input className="ink-input" value={set.name} maxLength={NAME_MAX} placeholder="Trader" onChange={e => patch({ name: e.target.value })} /></Field>
                  <Field label="Short bio" hint={`${set.bio.length}/${BIO_MAX}`}><textarea className="ink-input" rows={3} value={set.bio} maxLength={BIO_MAX} placeholder="What you trade and how" onChange={e => patch({ bio: e.target.value })} /></Field>
                  <Field label="Link (optional)"><input className="ink-input" value={set.link} maxLength={200} placeholder="x.com/yourname" inputMode="url" autoCapitalize="none" onChange={e => patch({ link: e.target.value })} /></Field>
                </section>
              </Rise>

              <Rise i={2}>
                <section className="ink-card p-5">
                  <h2 className="text-[14px]">What it covers</h2>
                  <div className="flex flex-col gap-3 mt-4">
                    <Seg<Source> value={set.source} onChange={v => patch({ source: v })} options={SOURCES} className="self-start" />
                    <Seg<Period> value={set.period} onChange={v => patch({ period: v })} options={PERIODS} className="self-start" />
                  </div>
                  <div className="mt-3">
                    <Switch title="Show dollar amounts" note={set.money ? 'Visitors see your real figures' : 'Hidden: only percentages, counts and chart shapes'} on={set.money} onChange={v => patch({ money: v })} />
                  </div>
                </section>
              </Rise>

              <Rise i={3}>
                <section className="ink-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-[14px]">Sections</h2>
                    <span className="text-[11.5px] ink-t3 ink-tnum">{SECTIONS.filter(([id]) => set.show[id]).length} of {SECTIONS.length} shown</span>
                  </div>
                  <div className="mt-3">
                    {SECTIONS.map(([id, title, sub]) => <Switch key={id} title={title} note={sub} on={set.show[id]} onChange={v => showOnly(id, v)} />)}
                  </div>
                  <p className="text-[11.5px] ink-t3 mt-3">A hidden section is not sent to the page at all.</p>
                </section>
              </Rise>
            </div>

            <Rise i={1} className="min-w-0">
              <div className="rounded-[22px] border overflow-hidden" style={{ borderColor: 'var(--i-line-2)', background: 'var(--i-bg)' }}>
                <div className="flex items-center gap-2 px-4 h-10 border-b" style={{ borderColor: 'var(--i-line)', background: 'var(--i-panel)' }}>
                  <i className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--i-chip)' }} /><i className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--i-chip)' }} /><i className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--i-chip)' }} />
                  <span className="ink-mono text-[11px] ink-t3 truncate mx-auto">{url.replace(/^https?:\/\//, '')}</span>
                  <span className="ink-label">Preview</span>
                </div>
                <div className="p-3 sm:p-5">
                  <PublicProfileView snap={snap} handle={handle} />
                </div>
              </div>
            </Rise>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
