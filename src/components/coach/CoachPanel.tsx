import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Maximize2, X } from 'lucide-react';
import type { Coach } from '../../hooks/useCoach';
import { EASE } from '../futures/ui';
import { CoachChat, Orb } from './CoachChat';

/** The coach as a side panel that slides over any page */
export function CoachPanel({ open, onClose, onExpand, coach, asks }: { open: boolean; onClose: () => void; onExpand?: () => void; coach: Coach; asks?: string[] }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="bd" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] ink-backdrop" onClick={onClose} />
          <motion.aside key="panel" role="dialog" aria-label="Coach" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ ease: EASE, duration: 0.35 }}
            className="fixed z-[61] inset-0 sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[440px] ink-overlay flex flex-col overflow-hidden max-sm:rounded-none max-sm:border-0">
            <span className="absolute -top-24 -right-16 w-72 h-56 rounded-full pointer-events-none" style={{ background: 'var(--i-up)', filter: 'blur(80px)', opacity: 0.12 }} />
            <header className="relative flex items-center gap-3 px-5 h-16 shrink-0 border-b" style={{ borderColor: 'var(--i-line)' }}>
              <Orb size={26} live={coach.busy} />
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] leading-tight">Coach</h2>
                <p className="text-[11.5px] ink-t3 leading-tight mt-0.5">{coach.rows.length ? `Knows all ${coach.rows.length} of your trades` : 'Waiting for your first trades'}</p>
              </div>
              {onExpand && <button className="ink-icon-btn" onClick={onExpand} aria-label="Open full page"><Maximize2 className="w-3.5 h-3.5" /></button>}
              <button className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
            </header>
            <div className="relative flex-1 min-h-0"><CoachChat coach={coach} asks={asks} /></div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
