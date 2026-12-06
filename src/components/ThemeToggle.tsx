import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Sun, Moon } from 'lucide-react';

const apply = (dark: boolean) => {
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.classList.toggle('light', !dark);
};

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(() => typeof window === 'undefined' || localStorage.theme !== 'light');

  useEffect(() => { apply(localStorage.theme !== 'light'); }, []);

  const toggle = () => {
    const next = !isDark;
    setIsDark(next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
    apply(next);
  };

  return (
    <button onClick={toggle} className="ink-icon-btn border overflow-hidden" style={{ borderColor: 'var(--i-line)', background: 'var(--i-panel)' }} title={`Switch to ${isDark ? 'light' : 'dark'} mode`} aria-label="Switch theme">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={isDark ? 'sun' : 'moon'} initial={{ y: 10, opacity: 0, rotate: -40 }} animate={{ y: 0, opacity: 1, rotate: 0 }} exit={{ y: -10, opacity: 0, rotate: 40 }} transition={{ duration: 0.22 }} className="inline-flex">
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
