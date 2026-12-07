import React from 'react';

export const LOGO_COLOR = '#6d54f5';

/** The X itself: one stroke is cut where the rising arrow crosses it */
export function LogoMark({ soft = 'rgba(255,255,255,.55)', strong = '#fff' }: { soft?: string; strong?: string }) {
  return (
    <>
      <path d="M14.5 14.5 20.5 20.5M27.5 27.5 33.5 33.5" stroke={soft} strokeWidth="5.2" strokeLinecap="round" />
      <path d="M14.5 33.5 32.5 15.5" stroke={strong} strokeWidth="5.2" strokeLinecap="round" />
      <path d="M22 14.5H33.5V26" stroke={strong} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  );
}

/** The TradeX logo: a flat violet tile with an X whose rising stroke is an arrow */
export function Logo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={`shrink-0 ${className || ''}`} role="img" aria-label="TradeX">
      <rect width="48" height="48" rx="13" fill={LOGO_COLOR} />
      <LogoMark />
    </svg>
  );
}
