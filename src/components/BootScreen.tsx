import React from "react";

/**
 * The full-screen loading state: the logo inside a turning ring, and an equity line that draws itself.
 * Its styles are in index.html (`#boot-css`), where the same markup is shown before any script has loaded,
 * so a refresh goes from the page shell to this without a jump. Keep the two in step.
 * `late` holds it back for a moment, so a page that loads at once never flashes it.
 */
export function BootScreen({ label, late }: { label: string; late?: boolean }) {
  return (
    <div className={`boot${late ? " boot-late" : ""}`} role="status" aria-live="polite">
      <div className="boot-aurora" aria-hidden><i></i><i></i><i></i></div>
      <div className="boot-grid" aria-hidden></div>
      <div className="boot-core">
        <div className="boot-mark" aria-hidden><span className="boot-ring"></span><span className="boot-ring boot-ring2"></span><span className="boot-tile"><svg viewBox="0 0 48 48" width="62" height="62"><path d="M14.5 14.5 20.5 20.5M27.5 27.5 33.5 33.5" stroke="#fff" strokeOpacity=".55" strokeWidth="5.2" strokeLinecap="round"></path><path d="M14.5 33.5 32.5 15.5" stroke="#fff" strokeWidth="5.2" strokeLinecap="round"></path><path d="M22 14.5H33.5V26" stroke="#fff" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" fill="none"></path></svg></span></div>
        <div className="boot-name">TradeX</div>
        <svg className="boot-chart" viewBox="0 0 240 72" aria-hidden>
          <defs>
            <linearGradient id="boot-g" x1="0" x2="1"><stop offset="0" stopColor="#8f7bff"/><stop offset="1" stopColor="#34e2a0"/></linearGradient>
            <linearGradient id="boot-f" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#34e2a0" stopOpacity=".3"/><stop offset="1" stopColor="#34e2a0" stopOpacity="0"/></linearGradient>
            <clipPath id="boot-c"><rect className="boot-clip" x="0" y="0" width="240" height="72"/></clipPath>
          </defs>
          <g className="boot-bars"><rect x="8" y="58" width="9" height="14" rx="2.5" style={{ animationDelay: '0.00s' }}/><rect x="27" y="52" width="9" height="20" rx="2.5" style={{ animationDelay: '0.09s' }}/><rect x="46" y="56" width="9" height="16" rx="2.5" style={{ animationDelay: '0.18s' }}/><rect x="65" y="46" width="9" height="26" rx="2.5" style={{ animationDelay: '0.27s' }}/><rect x="84" y="50" width="9" height="22" rx="2.5" style={{ animationDelay: '0.36s' }}/><rect x="103" y="38" width="9" height="34" rx="2.5" style={{ animationDelay: '0.45s' }}/><rect x="122" y="44" width="9" height="28" rx="2.5" style={{ animationDelay: '0.54s' }}/><rect x="141" y="32" width="9" height="40" rx="2.5" style={{ animationDelay: '0.63s' }}/><rect x="160" y="36" width="9" height="36" rx="2.5" style={{ animationDelay: '0.72s' }}/><rect x="179" y="24" width="9" height="48" rx="2.5" style={{ animationDelay: '0.81s' }}/><rect x="198" y="28" width="9" height="44" rx="2.5" style={{ animationDelay: '0.90s' }}/><rect x="217" y="16" width="9" height="56" rx="2.5" style={{ animationDelay: '0.99s' }}/></g>
          <g className="boot-run">
            <path className="boot-area" clipPath="url(#boot-c)" fill="url(#boot-f)" d="M4 58 C 22 57, 30 40, 46 44 S 70 60, 86 46 S 108 22, 124 30 S 146 44, 162 28 S 196 6, 236 10 L236 72 L4 72 Z"/>
            <path id="boot-p" className="boot-line" pathLength="1" d="M4 58 C 22 57, 30 40, 46 44 S 70 60, 86 46 S 108 22, 124 30 S 146 44, 162 28 S 196 6, 236 10"/>
            <circle className="boot-dot" r="3.6" />
          </g>
        </svg>
        <div className="boot-label">{label}</div>
        <div className="boot-bar" aria-hidden><i></i></div>
      </div>
    </div>
  );
}
