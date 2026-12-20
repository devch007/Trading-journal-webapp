import { useState, useEffect, type CSSProperties } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import '../styles/ink.css';
import { Sidebar } from '../lib/Sidebar';
import { CommandPalette } from './CommandPalette';
import { PublicProfileSync } from './PublicProfileSync';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { installTapSound, play } from '../lib/sound';
import { artFor } from '../lib/pageArt';

export function Layout() {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();

  // Global shortcuts: 1-5, 9 and 0 to move around, [ or ⌘B for the sidebar, N for a new trade
  useKeyboardShortcuts();

  useEffect(() => installTapSound(), []);

  useEffect(() => {
    const toggle = () => setIsMobileOpen(prev => !prev);
    const openPalette = () => { setPaletteOpen(true); play('open'); };
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); } };
    document.addEventListener('toggleMobileSidebar', toggle);
    window.addEventListener('openCommandPalette', openPalette);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('toggleMobileSidebar', toggle); window.removeEventListener('openCommandPalette', openPalette); window.removeEventListener('keydown', key); };
  }, []);

  useEffect(() => { setIsMobileOpen(false); }, [location.pathname]);
  const art = artFor(location.pathname);

  return (
    <div className="ink flex h-screen w-full overflow-hidden relative">
      <AnimatePresence>
        {isMobileOpen && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 ink-backdrop z-[45] md:hidden" onClick={() => setIsMobileOpen(false)} />}
      </AnimatePresence>

      <Sidebar isMobileOpen={isMobileOpen} setIsMobileOpen={setIsMobileOpen} />
      <PublicProfileSync />

      <main className="flex-1 flex flex-col h-full overflow-hidden relative z-10 w-full max-w-full min-w-0">
        {art && <div key={art} className="ink-art" style={{ "--art": `url(${art})` } as CSSProperties} aria-hidden />}
        <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar pb-16 w-full max-w-full min-w-0 relative z-[1]">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.34, ease: [0.2, 0.9, 0.3, 1] }} className="ink-stage w-full h-full min-w-0">
            <Outlet />
          </motion.div>
        </div>
      </main>

      <CommandPalette isOpen={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
