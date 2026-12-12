import React from 'react';
import { format, isSameDay } from 'date-fns';
import { LogoMark } from './Logo';
import { overall, type CoachTrade, type Group, type Insight } from '../lib/coachContext';
import type { Change, DayRow, Takeaway, WeekChanges } from '../lib/weeklyReport';

/**
 * The weekly report as it goes on paper: a black and white sheet, separate from
 * the screen page. Gains are solid black, losses are hatched, and every number
 * carries its sign, so nothing depends on colour.
 */

const usd = (v: number, digits = 2) => `${v < 0 ? '−' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const plain = (v: number, digits = 2) => `$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const HATCH = 'repeating-linear-gradient(135deg, #000 0 1px, #fff 1px 3.5px)';

function Delta({ c, fmt }: { c: Change | null | undefined; fmt: (diff: number) => string }) {
  if (!c) return <div className="rpp-sub">&nbsp;</div>;
  if (c.verdict === 'same') return <div className="rpp-sub">same as last week</div>;
  return <div className="rpp-sub">{c.diff > 0 ? '▲' : '▼'} {fmt(Math.abs(c.diff))} vs last week</div>;
}

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rpp-stat">
      <div className="rpp-label">{label}</div>
      <div className="rpp-value">{value}</div>
      {children}
    </div>
  );
}

/** A bar that grows right from the middle for a gain (solid) and left for a loss (hatched) */
function SplitBar({ value, max }: { value: number; max: number }) {
  const w = `${Math.max(1.5, (Math.abs(value) / max) * 50)}%`;
  return (
    <span className="rpp-bar" aria-hidden>
      <i className="rpp-bar-mid" />
      {value !== 0 && <i className="rpp-bar-fill" style={{ width: w, ...(value > 0 ? { left: '50%', background: '#000' } : { right: '50%', background: HATCH }) }} />}
    </span>
  );
}

function GroupTable({ title, head, rows }: { title: string; head: string; rows: Group[] }) {
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.map(g => Math.abs(g.net)));
  return (
    <section className="rpp-block">
      <h3 className="rpp-h3">{title}</h3>
      <table className="rpp-table">
        <thead><tr><th>{head}</th><th className="r">Trades</th><th className="r">Won</th><th className="bar" /><th className="r">Net</th></tr></thead>
        <tbody>
          {rows.map(g => (
            <tr key={g.label}>
              <td className="name">{g.label}</td><td className="r">{g.n}</td><td className="r">{g.wr}%</td>
              <td className="bar"><SplitBar value={g.net} max={max} /></td>
              <td className="r b">{usd(g.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Running total through the week, one step per trade */
function Curve({ rows }: { rows: CoachTrade[] }) {
  const W = 700, H = 150, L = 50, R = 8, T = 10, B = 20;
  let eq = 0;
  const pts = [0, ...rows.map(t => (eq += t.pnl))];
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const x = (i: number) => L + (i / Math.max(1, pts.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / span) * (H - T - B);
  const marks: { i: number; label: string }[] = [];
  rows.forEach((t, i) => { if (i === 0 || !isSameDay(t.at, rows[i - 1].at)) marks.push({ i, label: format(t.at, 'EEE') }); });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rpp-curve" role="img" aria-label="Running total through the week">
      {[hi, lo].filter((v, i, a) => a.indexOf(v) === i && v !== 0).map(v => (
        <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#000" strokeWidth=".4" strokeDasharray="1 3" /><text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="#000">{usd(v, 0)}</text></g>
      ))}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#000" strokeWidth=".7" />
      <text x={L - 6} y={y(0) + 3} textAnchor="end" fontSize="9" fill="#000">$0</text>
      {marks.map(m => (
        <g key={m.i}><line x1={x(m.i)} x2={x(m.i)} y1={T} y2={H - B} stroke="#000" strokeWidth=".4" strokeDasharray="2 3" /><text x={x(m.i) + 3} y={H - 6} fontSize="9" fill="#000">{m.label}</text></g>
      ))}
      <polyline points={pts.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="#000" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      {pts.length <= 60 && pts.slice(1).map((v, i) => <circle key={i} cx={x(i + 1)} cy={y(v)} r="2.2" fill={rows[i].pnl >= 0 ? '#000' : '#fff'} stroke="#000" strokeWidth="1" />)}
    </svg>
  );
}

function Hours({ rows }: { rows: Group[] }) {
  if (rows.length < 2) return null;
  const max = Math.max(1, ...rows.map(g => Math.abs(g.net)));
  return (
    <section className="rpp-block">
      <h3 className="rpp-h3">By hour of entry</h3>
      <div className="rpp-hours">
        {rows.map(g => (
          <div key={g.label} className="rpp-hour">
            <div className="rpp-hour-num">{usd(g.net, 0)}</div>
            <div className="rpp-hour-track">
              <i style={{ height: `${Math.max(3, (Math.abs(g.net) / max) * 50)}%`, ...(g.net >= 0 ? { bottom: '50%', background: '#000' } : { top: '50%', background: HATCH }) }} />
            </div>
            <div className="rpp-hour-label">{g.label}</div>
            <div className="rpp-hour-n">{g.n}</div>
          </div>
        ))}
      </div>
      <p className="rpp-key">Number under each hour is the trade count.</p>
    </section>
  );
}

function Points({ title, mark, items }: { title: string; mark: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="rpp-points">
      <h3 className="rpp-h3">{title}</h3>
      <ul>{items.map((x, i) => <li key={i}><b className={mark === '+' ? 'solid' : ''}>{mark}</b><span>{x}</span></li>)}</ul>
    </div>
  );
}

export interface ReportPrintProps {
  name: string; label: string; sourceName: string; current: boolean;
  rows: CoachTrade[]; days: DayRow[]; changes: WeekChanges;
  headline: string; takeaways: Takeaway[]; insights: Insight[];
  markets: Group[]; sessions: Group[]; hours: Group[]; setups: Group[]; tags: Group[]; mistakes: Group[];
  notes: string;
}

export function ReportPrint({ name, label, sourceName, current, rows, days, changes, headline, takeaways, insights, markets, sessions, hours, setups, tags, mistakes, notes }: ReportPrintProps) {
  const o = overall(rows);
  const dayMax = Math.max(1, ...days.map(d => Math.abs(d.net)));
  const longs = rows.filter(t => t.long), shorts = rows.filter(t => !t.long);
  const side = (labelText: string, l: CoachTrade[]): Group => ({ label: labelText, n: l.length, net: l.reduce((a, t) => a + t.pnl, 0), wr: l.length ? Math.round((l.filter(t => t.pnl > 0).length / l.length) * 100) : 0, avg: 0 });
  const sides = [side('Long', longs), side('Short', shorts)].filter(g => g.n);
  const good = takeaways.filter(t => t.tone === 'good').map(t => t.text);
  const bad = takeaways.filter(t => t.tone === 'warn').map(t => t.text);
  const info = takeaways.filter(t => t.tone === 'info').map(t => t.text);
  // The statements above already cover these, so the patterns list leaves them out
  const patterns = insights.filter(n => !['edge', 'best-day', 'worst-day', 'best-sym', 'worst-sym', 'worst'].includes(n.id)).slice(0, 8);
  let running = 0;

  return (
    <div className="rpp">
      <header className="rpp-head">
        <div className="rpp-brand">
          <svg width="30" height="30" viewBox="0 0 48 48" aria-hidden><rect width="48" height="48" rx="13" fill="#000" /><LogoMark soft="#fff" strong="#fff" /></svg>
          <div><div className="rpp-brand-name">TradeX</div><div className="rpp-label">Weekly report</div></div>
        </div>
        <div className="rpp-head-right">
          <div className="rpp-week">{label}</div>
          <div className="rpp-sub">{name} · {sourceName}{current ? ' · week in progress' : ''} · printed {format(new Date(), 'MMM d, yyyy')}</div>
        </div>
      </header>

      <p className="rpp-headline">{headline}</p>

      {rows.length > 0 && (<>
        <div className="rpp-stats">
          <Stat label="Net P&L" value={usd(o.net)}><Delta c={changes.net} fmt={d => plain(d, 0)} /></Stat>
          <Stat label="Trades" value={String(o.n)}><Delta c={changes.n} fmt={d => String(Math.round(d))} /></Stat>
          <Stat label="Win rate" value={`${Math.round(o.wr)}%`}><div className="rpp-sub">{o.wins} won · {o.losses} lost</div></Stat>
          <Stat label="Profit factor" value={o.pf != null ? o.pf.toFixed(2) : '–'}>{o.pf == null ? <div className="rpp-sub">{o.wins ? 'no losing trades' : 'no winning trades'}</div> : <Delta c={changes.pf} fmt={d => d.toFixed(2)} />}</Stat>
          <Stat label="Average win" value={o.wins ? usd(o.avgWin) : '–'}><Delta c={changes.avgWin} fmt={d => plain(d, 0)} /></Stat>
          <Stat label="Average loss" value={o.losses ? usd(-o.avgLoss) : '–'}><Delta c={changes.avgLoss} fmt={d => plain(d, 0)} /></Stat>
          <Stat label="Per trade" value={usd(o.expectancy)}><div className="rpp-sub">average result of a trade</div></Stat>
          <Stat label="Deepest dip" value={o.dd > 0 ? usd(-o.dd) : '–'}><div className="rpp-sub">from the week's high</div></Stat>
        </div>

        {(good.length > 0 || bad.length > 0 || info.length > 0) && (
          <section className="rpp-block rpp-take">
            <h2 className="rpp-h2">What the week says</h2>
            <div className="rpp-two">
              <Points title="What worked" mark="+" items={good} />
              <Points title="What cost you" mark="−" items={bad} />
            </div>
            {info.length > 0 && <Points title="Worth knowing" mark="•" items={info} />}
          </section>
        )}

        <section className="rpp-block">
          <h2 className="rpp-h2">Day by day</h2>
          <table className="rpp-table">
            <thead><tr><th>Day</th><th className="r">Trades</th><th className="r">Won</th><th className="bar" /><th className="r">Net</th><th className="r">Week total</th></tr></thead>
            <tbody>
              {days.map(d => (
                <tr key={d.label} className={d.n ? '' : 'off'}>
                  <td className="name">{d.label} {format(d.date, 'd MMM')}</td>
                  <td className="r">{d.n || '–'}</td><td className="r">{d.n ? d.wins : '–'}</td>
                  <td className="bar"><SplitBar value={d.net} max={dayMax} /></td>
                  <td className="r b">{d.n ? usd(d.net) : '–'}</td><td className="r">{usd(d.running)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="rpp-key"><i className="k" style={{ background: '#000' }} /> gain <i className="k" style={{ background: HATCH }} /> loss</p>
        </section>

        {rows.length >= 2 && (
          <section className="rpp-block">
            <h2 className="rpp-h2">Running total, trade by trade</h2>
            <Curve rows={rows} />
            <p className="rpp-key"><i className="dot" style={{ background: '#000' }} /> winning trade <i className="dot" /> losing trade</p>
          </section>
        )}

        <div className="rpp-two">
          <GroupTable title="By market" head="Market" rows={markets} />
          <div>
            <GroupTable title="Long and short" head="Side" rows={sides} />
            <GroupTable title="By session" head="Session" rows={sessions} />
          </div>
        </div>

        <Hours rows={hours} />

        {(setups.length > 0 || tags.length > 0 || mistakes.length > 0) && (
          <div className="rpp-two">
            <div><GroupTable title="By setup" head="Setup" rows={setups.slice(0, 6)} /><GroupTable title="By tag" head="Tag" rows={tags.slice(0, 6)} /></div>
            <GroupTable title="Mistakes" head="Mistake" rows={mistakes.slice(0, 8)} />
          </div>
        )}

        {patterns.length > 0 && (
          <section className="rpp-block">
            <h2 className="rpp-h2">Patterns this week</h2>
            <table className="rpp-table">
              <tbody>
                {patterns.map(n => (
                  <tr key={n.id}><td className="mark">{n.tone === 'good' ? '+' : n.tone === 'warn' ? '−' : '•'}</td><td className="name">{n.label}<div className="rpp-sub">{n.detail}</div></td><td className="r b">{n.value.replace(/^-/, '−')}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="rpp-block rpp-log">
          <h2 className="rpp-h2">Every trade this week</h2>
          <table className="rpp-table rpp-trades">
            <thead><tr><th className="r">#</th><th>When</th><th>Market</th><th>Side</th><th>Size</th><th className="r">Entry</th><th className="r">Exit</th><th>Setup and tags</th><th className="r">P&L</th><th className="r">Total</th></tr></thead>
            <tbody>
              {rows.map((t, i) => {
                running += t.pnl;
                const what = [t.setup, ...t.tags, ...t.mistakes].filter(Boolean).join(', ');
                return (
                  <tr key={t.id}>
                    <td className="r">{i + 1}</td><td>{format(t.at, 'EEE d, HH:mm')}</td><td className="name">{t.symbol}</td><td>{t.long ? 'Long' : 'Short'}</td>
                    <td>{t.size || '–'}</td><td className="r">{t.entry || '–'}</td><td className="r">{t.exit || '–'}</td><td className="what">{what || '–'}</td>
                    <td className="r b">{usd(t.pnl)}</td><td className="r">{usd(running)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </>)}

      <section className="rpp-block rpp-notes">
        <h2 className="rpp-h2">{notes.trim() ? 'Notes' : 'Notes and plan for next week'}</h2>
        {notes.trim() ? <p className="rpp-note-text">{notes}</p> : <div className="rpp-lines">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>}
      </section>

      <footer className="rpp-foot">TradeX weekly report · {name} · {label} · {sourceName}{rows.length ? ` · ${plural(rows.length, 'trade')}` : ''}</footer>
    </div>
  );
}
