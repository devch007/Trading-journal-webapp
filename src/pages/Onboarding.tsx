import React, { useLayoutEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Check } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { EASE, Rise } from '../components/futures/ui';
import { Orb } from '../components/coach/CoachChat';
import { play } from '../lib/sound';
import '../styles/ink.css';

const LEVELS = [
  ['Beginner', 'Still learning the basics, or under a year of live trading.'],
  ['Intermediate', 'Trading a plan regularly and working on consistency.'],
  ['Advanced', 'Several years in, with a defined edge and risk rules.'],
] as const;

export function Onboarding() {
  const { completeOnboarding } = useAuth();
  const navigate = useNavigate();
  const [experience, setExperience] = useState('Beginner');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // This page sits outside the app layout, so it applies the saved theme itself (dark unless light was chosen)
  useLayoutEffect(() => {
    let dark = true;
    try { dark = localStorage.theme !== 'light'; } catch {}
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('light', !dark);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await completeOnboarding({ experience });
      play('success');
      navigate('/');
    } catch (err: any) {
      console.error('Failed to complete onboarding', err);
      setError(err.message || 'Your profile could not be saved. Try again in a moment.');
      play('error');
      setLoading(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink min-h-screen w-full flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[58%] w-[560px] max-w-[130vw] h-[420px] rounded-full" style={{ background: 'var(--i-up)', opacity: 0.1, filter: 'blur(110px)' }} />

        <div className="relative w-full max-w-[440px]">
          <Rise i={0} className="flex items-center justify-center gap-2.5 mb-7">
            <span className="w-9 h-9 rounded-[11px] flex items-center justify-center text-[15px]" style={{ background: 'var(--i-cta)', color: 'var(--i-cta-tx)', fontWeight: 700 }}>X</span>
            <span className="text-[20px]" style={{ fontWeight: 600, letterSpacing: '-0.04em', color: 'var(--i-tx)' }}>TradeX</span>
          </Rise>

          <Rise i={1}>
            <div className="ink-card ink-hero p-6 sm:p-7">
              <div className="flex items-end gap-3">
                <Orb size={44} live />
                <div className="ink-well px-3.5 py-2.5 text-[13px] ink-t2" style={{ borderRadius: '16px 16px 16px 5px' }}>Hi, I'm your coach. One question and we start.</div>
              </div>
              <h1 className="text-[26px] ink-grad mt-5" style={{ fontWeight: 600, letterSpacing: '-0.035em' }}>Welcome to TradeX</h1>
              <p className="text-[13px] ink-t3 mt-2">How experienced are you as a trader? It is saved to your profile.</p>

              <AnimatePresence initial={false}>
                {error && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden">
                    <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[12.5px] leading-snug" style={{ color: 'var(--i-down)', background: 'color-mix(in srgb, var(--i-down) 9%, transparent)', borderColor: 'color-mix(in srgb, var(--i-down) 24%, transparent)' }}>
                      <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                      <div>
                        <p style={{ fontWeight: 500 }}>Could not save your profile</p>
                        <p className="mt-0.5" style={{ opacity: 0.85 }}>{error}</p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={handleSubmit} className="mt-5">
                <div role="radiogroup" aria-label="Trading experience" className="space-y-2">
                  {LEVELS.map(([level, hint]) => {
                    const on = experience === level;
                    return (
                      <label key={level} className="ink-well ink-press relative flex items-center gap-3 px-4 py-3.5 cursor-pointer" style={{ borderColor: on ? 'transparent' : undefined }}>
                        {on && <motion.span layoutId="onboarding-level" className="absolute inset-0 rounded-[12px] border pointer-events-none" style={{ borderColor: 'color-mix(in srgb, var(--i-up) 55%, transparent)', background: 'color-mix(in srgb, var(--i-up) 7%, transparent)' }} transition={{ duration: 0.3, ease: EASE }} />}
                        <input type="radio" name="experience" value={level} checked={on} onChange={e => setExperience(e.target.value)} className="sr-only" />
                        <span className="relative min-w-0 flex-1">
                          <span className="block text-[14px]" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{level}</span>
                          <span className="block text-[12.5px] ink-t3 mt-0.5">{hint}</span>
                        </span>
                        <span className="relative w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors" style={on ? { background: 'var(--i-up)', borderColor: 'transparent', color: 'var(--i-bg)' } : { borderColor: 'var(--i-line-2)', color: 'transparent' }}>
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </span>
                      </label>
                    );
                  })}
                </div>

                <button type="submit" disabled={loading} className="ink-btn w-full !h-11 mt-6">
                  {loading ? 'Saving' : 'Continue'}
                </button>
              </form>
            </div>
          </Rise>

        </div>
      </div>
    </MotionConfig>
  );
}
