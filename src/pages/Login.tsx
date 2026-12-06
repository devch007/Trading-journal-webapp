import React, { useState, useEffect, useLayoutEffect } from 'react';
import { Eye, EyeOff, AlertCircle, Info } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { EASE, Field, Rise, Seg } from '../components/futures/ui';
import { AuthShowcase } from '../components/AuthShowcase';
import { play } from '../lib/sound';
import '../styles/ink.css';

/** Google's own mark, in its brand colours */
const GoogleIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-[18px] w-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden>
    <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
    <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
    <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
    <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C42.022 35.026 44 30.038 44 24c0-1.341-.138-2.65-.389-3.917z" />
  </svg>
);

const MODES = [['in', 'Sign in'], ['up', 'Create account']] as const;

export function Login() {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, passwordRecovery, user, loading: authLoading } = useAuth();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const navigate = useNavigate();

  // This page sits outside the app layout, so it applies the saved theme itself (dark unless light was chosen)
  useLayoutEffect(() => {
    let dark = true;
    try { dark = localStorage.theme !== 'light'; } catch {}
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('light', !dark);
  }, []);

  useEffect(() => {
    if (user && !authLoading) {
      // A reset link that landed here still has to set a new password first
      navigate(passwordRecovery ? '/reset-password' : '/dashboard');
    }
  }, [user, authLoading, passwordRecovery, navigate]);

  const fail = (message: string) => { setError(message); play('error'); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    if (!email.trim() || !password.trim()) {
      fail('Enter your email and password.');
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      if (isSignUp) {
        await signUpWithEmail(email, password);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err: any) {
      fail(err.message || 'That did not work. Check your email and password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setIsSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      fail(err.message || 'Google sign-in could not be completed.');
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (isSendingReset) return;
    setNotice('');
    const address = email.trim();
    if (!address) {
      fail('Enter your email above, then choose Forgot password.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      fail('That email does not look right. Check it and try again.');
      return;
    }
    setError('');
    setIsSendingReset(true);
    try {
      await sendPasswordReset(address);
      // Same message whether or not the account exists, so this cannot be used to look up who has an account
      setNotice('If an account exists for that email, a reset link is on its way.');
      play('success');
    } catch (err: any) {
      const status = err?.status;
      const text = String(err?.message || '');
      if (status === 429 || /rate limit|security purposes|too many/i.test(text)) {
        fail('Too many reset requests. Wait a minute, then try again.');
      } else if (!status || /fetch|network/i.test(text)) {
        fail('Could not reach the server. Check your connection and try again.');
      } else {
        fail('The reset email could not be sent. Try again in a moment.');
      }
    } finally {
      setIsSendingReset(false);
    }
  };

  const switchMode = (signUp: boolean) => { setIsSignUp(signUp); setError(''); setNotice(''); };
  const busy = isSubmitting || authLoading;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink min-h-[100dvh] w-full flex items-center justify-center gap-16 xl:gap-24 px-4 lg:px-12 py-10 relative overflow-hidden">
        {/* Soft glow behind the card */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[58%] w-[560px] max-w-[130vw] h-[420px] rounded-full" style={{ background: 'var(--i-up)', opacity: 0.1, filter: 'blur(110px)' }} />

        {/* What the journal looks like: wide screens only */}
        <div className="hidden lg:block relative"><AuthShowcase /></div>

        <div className="relative w-full max-w-[400px] shrink-0">
          <Rise i={0} className="flex items-center justify-center gap-2.5 mb-7">
            <span className="w-9 h-9 rounded-[11px] flex items-center justify-center text-[15px]" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)', fontWeight: 700 }}>X</span>
            <span className="text-[20px]" style={{ fontWeight: 600, letterSpacing: '-0.04em', color: 'var(--i-tx)' }}>TradeX</span>
          </Rise>

          <Rise i={1}>
            <div className="ink-card ink-hero p-6 sm:p-7">
              <div className="text-center">
                <h1 className="text-[24px] ink-grad">{isSignUp ? 'Create your account' : 'Welcome back'}</h1>
                <p className="text-[13px] ink-t3 mt-2">{isSignUp ? 'Start journaling your trades in a minute.' : 'Sign in to your trading journal.'}</p>
              </div>

              <div className="flex justify-center mt-5">
                <Seg value={isSignUp ? 'up' : 'in'} onChange={v => switchMode(v === 'up')} options={MODES} />
              </div>

              <AnimatePresence initial={false}>
                {(error || notice) && (
                  <motion.div key={error ? 'error' : 'notice'} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden">
                    <div role={error ? 'alert' : 'status'} className="mt-5 flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[12.5px] leading-snug"
                      style={error
                        ? { color: 'var(--i-down)', background: 'color-mix(in srgb, var(--i-down) 9%, transparent)', borderColor: 'color-mix(in srgb, var(--i-down) 24%, transparent)' }
                        : { color: 'var(--i-tx-2)', background: 'var(--i-raised)', borderColor: 'var(--i-line)' }}>
                      {error ? <AlertCircle className="w-4 h-4 shrink-0 mt-px" /> : <Info className="w-4 h-4 shrink-0 mt-px" />}
                      <span>{error || notice}</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <button type="button" onClick={handleGoogleSignIn} disabled={busy} className="ink-btn-ghost w-full !h-11 mt-5 gap-2.5">
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 my-5">
                <span className="ink-hr flex-1" />
                <span className="ink-label">or with email</span>
                <span className="ink-hr flex-1" />
              </div>

              <form className="space-y-4" onSubmit={handleSubmit} noValidate>
                <Field label="Email">
                  <input name="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className="ink-input !py-2.5" />
                </Field>

                <Field label="Password">
                  <div className="relative">
                    <input name="password" type={showPassword ? 'text' : 'password'} required autoComplete={isSignUp ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" className="ink-input !py-2.5 !pr-11" />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="ink-icon-btn absolute right-1.5 top-1/2 -translate-y-1/2 !w-8 !h-8" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </Field>

                {!isSignUp && (
                  <div className="flex items-center justify-between gap-3 text-[12.5px]">
                    <label className="flex items-center gap-2 cursor-pointer select-none ink-t2">
                      <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} className="w-3.5 h-3.5" style={{ accentColor: 'var(--i-up)' }} />
                      <span>Keep me signed in</span>
                    </label>
                    <button type="button" onClick={handleForgotPassword} disabled={isSendingReset} className="ink-t2 cursor-pointer underline-offset-4 hover:underline disabled:opacity-60 disabled:cursor-default">
                      {isSendingReset ? 'Sending link' : 'Forgot password?'}
                    </button>
                  </div>
                )}

                <button type="submit" disabled={busy} className="ink-btn w-full !h-11">
                  {isSubmitting ? (
                    <>
                      <motion.span className="w-1.5 h-1.5 rounded-full" style={{ background: 'currentColor' }} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.1, repeat: Infinity }} />
                      <span>{isSignUp ? 'Creating account' : 'Signing in'}</span>
                    </>
                  ) : (
                    <span>{isSignUp ? 'Create account' : 'Sign in'}</span>
                  )}
                </button>
              </form>
            </div>
          </Rise>

          <Rise i={2}>
            <p className="text-center text-[13px] ink-t3 mt-5">
              {isSignUp ? 'Already have an account?' : 'New to TradeX?'}{' '}
              <button type="button" onClick={() => switchMode(!isSignUp)} className="cursor-pointer underline-offset-4 hover:underline" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>
                {isSignUp ? 'Sign in' : 'Create an account'}
              </button>
            </p>
            <p className="text-center text-[11.5px] ink-t4 mt-6">© 2026 TradeX</p>
          </Rise>
        </div>
      </div>
    </MotionConfig>
  );
}
