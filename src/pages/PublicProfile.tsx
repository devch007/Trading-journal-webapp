import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import '../styles/ink.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { BootScreen } from '../components/BootScreen';
import { PublicProfileView } from '../components/PublicProfileView';
import { cleanHandle } from '../lib/publicProfile';
import { loadPublic, type PublicPage } from '../lib/publicProfileStore';

/** A trader's public page at /u/<handle>. Anyone can open it, signed in or not. */
export function PublicProfile() {
  const handle = cleanHandle(useParams().handle || '');
  const [page, setPage] = useState<PublicPage | null>(null);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    let live = true;
    setPage(null);
    loadPublic(handle).then(p => { if (live) setPage(p); });
    return () => { live = false; };
  }, [handle]);

  useEffect(() => {
    const before = document.title;
    if (page?.state === 'ready') document.title = `${page.snap.name} (@${handle}) · TradeX`;
    return () => { document.title = before; };
  }, [page, handle]);

  useEffect(() => { if (!shared) return; const t = setTimeout(() => setShared(false), 1800); return () => clearTimeout(t); }, [shared]);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) { await navigator.share({ title: document.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setShared(true);
    } catch { /* closed the share sheet, or copying is blocked */ }
  };

  if (!page) return <BootScreen label="Loading profile" late />;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink h-dvh overflow-y-auto">
        <header className="max-w-[1080px] mx-auto px-4 sm:px-8 h-[68px] flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5" aria-label="TradeX home">
            <span className="w-8 h-8 rounded-[10px] flex items-center justify-center text-[14px] text-white" style={{ background: 'linear-gradient(140deg, #7c5cff, #b06bff 55%, #34e2a0)', fontWeight: 700 }}>X</span>
            <span className="text-[17px]" style={{ fontWeight: 600, letterSpacing: '-0.04em' }}>TradeX</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/login" className="ink-btn">Start your journal<ArrowRight className="w-3.5 h-3.5" /></Link>
          </div>
        </header>

        <main className="max-w-[1080px] mx-auto px-4 sm:px-8 pt-2 pb-10">
          {page.state === 'ready' ? (
            <PublicProfileView snap={page.snap} handle={handle} updatedAt={page.updatedAt} onShare={share} shared={shared} />
          ) : (
            <div className="ink-card p-10 sm:p-14 text-center mt-10">
              <h1 className="text-[24px] ink-grad">{page.state === 'none' ? 'No profile here' : 'This page could not load'}</h1>
              <p className="text-[13.5px] ink-t3 mt-2">{page.state === 'none' ? `Nobody has published a profile at @${handle || 'this name'}.` : 'Check your connection and try again.'}</p>
              <Link to="/login" className="ink-btn mt-6">Make your own</Link>
            </div>
          )}

          <section className="ink-card relative overflow-hidden mt-5 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(480px 200px at 100% 0%, color-mix(in srgb, var(--i-violet) 22%, transparent), transparent 70%)' }} />
            <div className="relative">
              <h2 className="text-[20px]">Journal your trades. Share what you want.</h2>
              <p className="text-[13.5px] ink-t3 mt-1.5">TradeX turns your trades into stats, a coach and a page like this one.</p>
            </div>
            <Link to="/login" className="ink-btn relative shrink-0">Get your own page<ArrowRight className="w-3.5 h-3.5" /></Link>
          </section>
        </main>
      </div>
    </MotionConfig>
  );
}
