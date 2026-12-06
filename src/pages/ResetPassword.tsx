import React, { useLayoutEffect, useState } from 'react';
import { Eye, EyeOff, AlertCircle, Link2Off } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { EASE, Field, Rise } from '../components/futures/ui';
import { play } from '../lib/sound';
import '../styles/ink.css';

const MIN_LENGTH = 8;

/** Supabase reports a dead reset link in the URL (hash or query) as error / error_code / error_description */
function linkErrorFromUrl(): boolean {
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    return Boolean(hash.get('error') || hash.get('error_code') || query.get('error') || query.get('error_code'));
  } catch {
    return false;
  }
}

function describeSaveError(err: any): string {
  const text = String(err?.message || '');
  const code = String(err?.code || '');
  if (code === 'same_password' || /different from the old/i.test(text)) return 'Choose a password you have not used on this account before.';
  if (code === 'weak_password' || /weak|should contain|at least/i.test(text)) return text || 'That password is too weak. Try a longer one.';
  if (err?.status === 429 || /rate limit|too many/i.test(text)) return 'Too many attempts. Wait a minute, then try again.';
  if (/session|jwt|not authenticated|missing/i.test(text)) return 'This reset link has expired. Request a new one from the sign-in page.';
  if (!err?.status || /fetch|network/i.test(text)) return 'Could not reach the server. Check your connection and try again.';
  return text || 'The password could not be saved. Try again in a moment.';
}

export function ResetPassword() {
  const { user, loading: authLoading, updatePassword } = useAuth();
  const navigate = useNavigate();
  // Read once on mount: Supabase clears the URL after it has processed the link
  const [linkError] = useState(linkErrorFromUrl);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // This page sits outside the app layout, so it applies the saved theme itself (dark unless light was chosen)
  useLayoutEffect(() => {
    let dark = true;
    try { dark = localStorage.theme !== 'light'; } catch {}
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('light', !dark);
  }, []);

  const fail = (message: string) => { setError(message); play('error'); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (password.length < MIN_LENGTH) {
      fail(`Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      fail('The two passwords do not match.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await updatePassword(password);
      setSaved(true);
      play('success');
      navigate('/dashboard', { replace: true });
    } catch (err: any) {
      fail(describeSaveError(err));
      setSaving(false);
    }
  };

  // The link signs the user in before this page can do anything, so "no session" means the link is dead or was never used
  const noSession = !authLoading && !user && !saved;
  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && password !== confirm;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden">
        {/* Soft glow behind the card */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[58%] w-[560px] max-w-[130vw] h-[420px] rounded-full" style={{ background: 'var(--i-up)', opacity: 0.1, filter: 'blur(110px)' }} />

        <div className="relative w-full max-w-[400px]">
          <Rise i={0} className="flex items-center justify-center gap-2.5 mb-7">
            <span className="w-9 h-9 rounded-[11px] flex items-center justify-center text-[15px]" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)', fontWeight: 700 }}>X</span>
            <span className="text-[20px]" style={{ fontWeight: 600, letterSpacing: '-0.04em', color: 'var(--i-tx)' }}>TradeX</span>
          </Rise>

          <Rise i={1}>
            <div className="ink-card ink-hero p-6 sm:p-7">
              {authLoading ? (
                <div className="flex flex-col items-center gap-3 py-8" role="status" aria-live="polite">
                  <motion.span className="w-2 h-2 rounded-full" style={{ background: 'var(--i-up)' }} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.1, repeat: Infinity }} />
                  <span className="text-[13px] ink-t3">Checking your reset link</span>
                </div>
              ) : noSession ? (
                <div className="text-center">
                  <span className="mx-auto w-11 h-11 rounded-full flex items-center justify-center border" style={{ color: 'var(--i-warn)', background: 'color-mix(in srgb, var(--i-warn) 9%, transparent)', borderColor: 'color-mix(in srgb, var(--i-warn) 24%, transparent)' }}>
                    <Link2Off className="w-5 h-5" />
                  </span>
                  <h1 className="text-[22px] ink-grad mt-4">{linkError ? 'This link has expired' : 'This link is not active'}</h1>
                  <p className="text-[13px] ink-t3 mt-2 leading-relaxed">
                    {linkError
                      ? 'Reset links work once and only for a short time. Request a new one from the sign-in page.'
                      : 'Open this page from the link in your reset email. If the link is old or already used, request a new one from the sign-in page.'}
                  </p>
                  <Link to="/login" className="ink-btn w-full !h-11 mt-6">Back to sign in</Link>
                </div>
              ) : (
                <>
                  <div className="text-center">
                    <h1 className="text-[24px] ink-grad">Set a new password</h1>
                    <p className="text-[13px] ink-t3 mt-2 break-words">
                      {user?.email ? <>For <span className="ink-t2">{user.email}</span></> : 'Choose a password for your account.'}
                    </p>
                  </div>

                  <AnimatePresence initial={false}>
                    {error && (
                      <motion.div key="error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden">
                        <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[12.5px] leading-snug"
                          style={{ color: 'var(--i-down)', background: 'color-mix(in srgb, var(--i-down) 9%, transparent)', borderColor: 'color-mix(in srgb, var(--i-down) 24%, transparent)' }}>
                          <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                          <span>{error}</span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <form className="space-y-4 mt-5" onSubmit={handleSubmit} noValidate>
                    <Field label="New password" hint={`At least ${MIN_LENGTH} characters`}>
                      <div className="relative">
                        <input name="new-password" type={show ? 'text' : 'password'} required minLength={MIN_LENGTH} autoComplete="new-password" autoFocus value={password} onChange={e => setPassword(e.target.value)} placeholder="New password" aria-invalid={tooShort} className="ink-input !py-2.5 !pr-11" />
                        <button type="button" onClick={() => setShow(!show)} className="ink-icon-btn absolute right-1.5 top-1/2 -translate-y-1/2 !w-8 !h-8" aria-label={show ? 'Hide passwords' : 'Show passwords'}>
                          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </Field>

                    <Field label="Confirm password">
                      <input name="confirm-password" type={show ? 'text' : 'password'} required autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Type it again" aria-invalid={mismatch} className="ink-input !py-2.5" />
                    </Field>

                    <p className="text-[12px] min-h-[16px]" aria-live="polite" style={{ color: tooShort || mismatch ? 'var(--i-warn)' : 'var(--i-tx-4)' }}>
                      {tooShort
                        ? `${MIN_LENGTH - password.length} more character${MIN_LENGTH - password.length === 1 ? '' : 's'} needed.`
                        : mismatch
                          ? 'The two passwords do not match yet.'
                          : password && confirm ? 'Passwords match.' : ''}
                    </p>

                    <button type="submit" disabled={saving} className="ink-btn w-full !h-11">
                      {saving ? (
                        <>
                          <motion.span className="w-1.5 h-1.5 rounded-full" style={{ background: 'currentColor' }} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.1, repeat: Infinity }} />
                          <span>Saving password</span>
                        </>
                      ) : (
                        <span>Save password</span>
                      )}
                    </button>
                  </form>
                </>
              )}
            </div>
          </Rise>

          <Rise i={2}>
            <p className="text-center text-[11.5px] ink-t4 mt-6">© 2026 TradeX</p>
          </Rise>
        </div>
      </div>
    </MotionConfig>
  );
}
