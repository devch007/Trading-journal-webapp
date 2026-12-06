/** Draws one trade as a picture made for sharing: result, the move, a few numbers and a line from the coach. */

export interface ShareTrade {
  id: string;
  symbol: string;
  name?: string;
  side: 'Long' | 'Short' | 'Buy' | 'Sell';
  size?: string;
  date: Date;
  pnl: number;
  entry?: string;
  exit?: string;
  ticks?: number | null;
  r?: number | null;
  held?: string;
  setup?: string;
}

export const W = 1080, H = 1350;

const WIN_LINES = [
  'Clocked in. Got paid. Clocked out.',
  'Market opened. I took my share. Goodbye.',
  'Plan said buy. I bought. Wild concept.',
  'Printer was on today.',
  'In, out, lunch.',
  'No hopium needed. Just the plan.',
  'Somebody had to be right. Today it was me.',
  'My stop loss got bored waiting.',
];
const LOSS_LINES = [
  'Tuition paid. Class dismissed.',
  'Great trade, until the market had a say.',
  'Stop loss did its job. I am fine. Really.',
  'Humbled before lunch.',
  'The market and I agreed to disagree.',
  'Small loss, big ego damage.',
  'Donated to someone else\'s win of the day.',
  'Plan followed. Result pending a better day.',
];
const FLAT_LINES = ['A lot of effort to end up exactly here.', 'Broke even. The broker still won.'];

export function captionsFor(pnl: number): string[] {
  return pnl > 0 ? WIN_LINES : pnl < 0 ? LOSS_LINES : FLAT_LINES;
}

/** The same trade always starts on the same line */
export function firstCaption(id: string, pnl: number): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % captionsFor(pnl).length;
}

const FONT = 'Geist, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';
const C = { bg: '#0b0a12', tx: '#f3f1fb', tx2: '#b9b5cc', tx3: '#8a86a0', line: 'rgba(255,255,255,.10)', violet: '#8f7bff', up: '#34e2a0', down: '#ff6b6b' };

const money = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100) / 100}`;

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** The coach: happy on a win, a little rattled on a loss */
function face(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, mood: 'happy' | 'sad' | 'flat') {
  glow(ctx, cx, cy, r * 2.1, C.up, 0.28);
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#9af5d2'); g.addColorStop(0.55, '#34e2a0'); g.addColorStop(1, '#159a6b');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b2a1f';
  for (const dx of [-0.33, 0.33]) { ctx.beginPath(); ctx.ellipse(cx + dx * r, cy - r * 0.12, r * 0.09, r * (mood === 'happy' ? 0.13 : 0.11), 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#0b2a1f'; ctx.lineWidth = r * 0.085; ctx.lineCap = 'round'; ctx.beginPath();
  if (mood === 'happy') ctx.arc(cx, cy + r * 0.12, r * 0.3, Math.PI * 0.15, Math.PI * 0.85);
  else if (mood === 'sad') ctx.arc(cx, cy + r * 0.56, r * 0.26, Math.PI * 1.2, Math.PI * 1.8);
  else { ctx.moveTo(cx - r * 0.22, cy + r * 0.34); ctx.lineTo(cx + r * 0.22, cy + r * 0.34); }
  ctx.stroke();
  if (mood === 'happy') {
    ctx.fillStyle = 'rgba(255,120,150,.35)';
    for (const dx of [-0.56, 0.56]) { ctx.beginPath(); ctx.ellipse(cx + dx * r, cy + r * 0.2, r * 0.13, r * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  if (mood === 'sad') {
    // one sweat drop
    ctx.fillStyle = '#bfe9ff'; ctx.beginPath();
    ctx.moveTo(cx + r * 0.72, cy - r * 0.62); ctx.quadraticCurveTo(cx + r * 0.9, cy - r * 0.3, cx + r * 0.72, cy - r * 0.26); ctx.quadraticCurveTo(cx + r * 0.54, cy - r * 0.3, cx + r * 0.72, cy - r * 0.62); ctx.fill();
  }
}

export interface ShareOptions { caption: string; hideMoney?: boolean; showCaption?: boolean }

export function drawTradeCard(canvas: HTMLCanvasElement, t: ShareTrade, o: ShareOptions) {
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const win = t.pnl > 0, loss = t.pnl < 0;
  const tone = win ? C.up : loss ? C.down : C.tx;
  const P = 84;

  // background
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  glow(ctx, 120, 60, 760, C.violet, 0.34);
  glow(ctx, W - 80, H - 260, 720, tone === C.tx ? C.violet : tone, 0.2);
  ctx.fillStyle = 'rgba(255,255,255,.055)';
  for (let y = 70; y < 430; y += 28) for (let x = W - 420; x < W - 50; x += 28) { ctx.globalAlpha = Math.max(0, 1 - (y - 70) / 360) * Math.max(0, (x - (W - 420)) / 370); ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  round(ctx, 28, 28, W - 56, H - 56, 56); ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();

  // brand and date
  ctx.textBaseline = 'middle';
  round(ctx, P, 84, 64, 64, 18); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = C.bg; ctx.font = `700 30px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('X', P + 32, 118);
  ctx.textAlign = 'left'; ctx.fillStyle = C.tx; ctx.font = `600 38px ${FONT}`; ctx.fillText('TradeX', P + 82, 117);
  ctx.textAlign = 'right'; ctx.fillStyle = C.tx3; ctx.font = `400 28px ${FONT}`;
  ctx.fillText(t.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }), W - P, 117);

  // market
  ctx.textAlign = 'left'; ctx.fillStyle = C.tx; ctx.font = `600 92px ${FONT}`;
  ctx.fillText(t.symbol, P, 290);
  let x = P + ctx.measureText(t.symbol).width + 28;
  const sideUp = t.side === 'Long' || t.side === 'Buy', sc = sideUp ? C.up : C.down;
  ctx.font = `600 30px ${FONT}`;
  const sw = ctx.measureText(t.side).width + 44;
  round(ctx, x, 262, sw, 56, 16); ctx.fillStyle = sideUp ? 'rgba(52,226,160,.13)' : 'rgba(255,107,107,.13)'; ctx.fill(); ctx.strokeStyle = sideUp ? 'rgba(52,226,160,.4)' : 'rgba(255,107,107,.4)'; ctx.stroke();
  ctx.fillStyle = sc; ctx.fillText(t.side, x + 22, 291);
  x += sw + 20;
  if (t.size) { ctx.fillStyle = C.tx3; ctx.font = `400 32px ${FONT}`; ctx.fillText(t.size, x, 292); }
  if (t.name) { ctx.fillStyle = C.tx3; ctx.font = `400 30px ${FONT}`; ctx.fillText(t.name, P, 362); }

  // the result
  const hero = o.hideMoney ? (t.r != null ? `${signed(t.r)}R` : t.ticks != null ? `${signed(t.ticks)} ticks` : win ? 'Win' : loss ? 'Loss' : 'Flat') : money(t.pnl);
  let size = 190;
  ctx.font = `600 ${size}px ${FONT}`;
  while (ctx.measureText(hero).width > W - P * 2 && size > 90) { size -= 8; ctx.font = `600 ${size}px ${FONT}`; }
  ctx.save(); ctx.shadowColor = tone; ctx.shadowBlur = 60; ctx.globalAlpha = 0.55; ctx.fillStyle = tone; ctx.fillText(hero, P - 6, 520); ctx.restore();
  ctx.fillStyle = tone; ctx.fillText(hero, P - 6, 520);
  ctx.fillStyle = C.tx2; ctx.font = `400 32px ${FONT}`;
  ctx.fillText([win ? 'Winning trade' : loss ? 'Losing trade' : 'Break-even trade', t.setup].filter(Boolean).join('  ·  '), P, 630);

  // entry to exit
  let y = 708;
  if (t.entry && t.exit) {
    ctx.font = `500 22px ${MONO}`; ctx.fillStyle = C.tx3;
    ctx.textAlign = 'left'; ctx.fillText('ENTRY', P, y); ctx.textAlign = 'right'; ctx.fillText('EXIT', W - P, y);
    ctx.font = `600 40px ${FONT}`; ctx.fillStyle = C.tx;
    ctx.textAlign = 'left'; ctx.fillText(t.entry, P, y + 50); ctx.textAlign = 'right'; ctx.fillText(t.exit, W - P, y + 50);
    const ly = y + 108, g = ctx.createLinearGradient(P, 0, W - P, 0);
    g.addColorStop(0, 'rgba(255,255,255,.25)'); g.addColorStop(1, tone);
    ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(P + 12, ly); ctx.lineTo(W - P - 14, ly); ctx.stroke();
    ctx.fillStyle = C.bg; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(P + 12, ly, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.shadowColor = tone; ctx.shadowBlur = 26; ctx.fillStyle = tone; ctx.beginPath(); ctx.arc(W - P - 14, ly, 15, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    y = ly + 62;
  }

  // a few numbers
  const tiles = ([
    t.ticks != null ? ['Ticks', signed(t.ticks), t.ticks > 0 ? C.up : t.ticks < 0 ? C.down : C.tx] : null,
    t.r != null ? ['R multiple', `${signed(t.r)}R`, t.r > 0 ? C.up : t.r < 0 ? C.down : C.tx] : null,
    t.held ? ['Held', t.held, C.tx] : null,
  ].filter(Boolean) as [string, string, string][]);
  if (tiles.length) {
    const gap = 20, tw = (W - P * 2 - gap * (tiles.length - 1)) / tiles.length, th = 120;
    tiles.forEach(([k, v, c], i) => {
      const tx = P + i * (tw + gap);
      round(ctx, tx, y, tw, th, 26); ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = 'left'; ctx.fillStyle = C.tx3; ctx.font = `400 26px ${FONT}`; ctx.fillText(k, tx + 28, y + 38);
      ctx.fillStyle = c; ctx.font = `600 44px ${FONT}`; ctx.fillText(v, tx + 28, y + 84);
    });
    y += th + 28;
  }

  // the coach has a line
  if (o.showCaption !== false && o.caption) {
    const r = 62, cx = P + r;
    ctx.font = `600 42px ${FONT}`;
    const maxW = W - P * 2 - r * 2 - 40 - 64;
    const lines = wrap(ctx, o.caption, maxW).slice(0, 3);
    const bh = lines.length * 56 + 52, bw = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width))) + 64, bx = P + r * 2 + 40;
    // Sits just above the footer line, and never over the numbers
    const low = H - 132 - 38 - bh;
    // With few numbers on the card, the line sits in the middle of the free space instead of leaving a hole
    const by = low - y > 220 ? Math.round(y + (low + 38 - y - bh) / 2 + bh / 2) : Math.max(y, low);
    const cy = by + bh - r;
    face(ctx, cx, cy, r, win ? 'happy' : loss ? 'sad' : 'flat');
    round(ctx, bx, by, bw, bh, 34); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill(); ctx.strokeStyle = 'rgba(143,123,255,.45)'; ctx.lineWidth = 2; ctx.stroke();
    // tail towards the face
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.moveTo(bx + 2, by + bh - 54); ctx.lineTo(bx - 24, by + bh - 30); ctx.lineTo(bx + 2, by + bh - 22); ctx.closePath(); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = C.tx;
    lines.forEach((l, i) => ctx.fillText(l, bx + 32, by + 54 + i * 56));
  }

  // footer
  ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(P, H - 132); ctx.lineTo(W - P, H - 132); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = C.tx3; ctx.font = `400 26px ${FONT}`; ctx.fillText('Journaled with TradeX', P, H - 88);
  ctx.textAlign = 'right'; ctx.fillStyle = C.violet; ctx.font = `500 26px ${FONT}`; ctx.fillText('tradexjournal.vercel.app', W - P, H - 88);
}

export const cardBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));

/* ───────────────────────── poster style ───────────────────────── */

export const PW = 1080, PH = 1080;

const POSTER_WIN = ['Another Disciplined Trade', 'Plan. Execute. Collect.', 'Paid To Be Patient', 'Waited For My Setup', 'Clean Entry, Clean Exit'];
const POSTER_LOSS = ['Small Loss, Big Lesson', 'Stopped Out, Still Standing', 'Risk Managed, Ego Bruised', 'Took The Loss Like A Pro'];
const POSTER_FLAT = ['Broke Even, Stayed Calm'];
export const posterLinesFor = (pnl: number) => (pnl > 0 ? POSTER_WIN : pnl < 0 ? POSTER_LOSS : POSTER_FLAT);

const SERIF = 'Georgia, "Times New Roman", serif';
const GREEN = '#4df08f';

/** The built-in backdrop: a dim room of soft lights with the coach raising a glass */
function scene(ctx: CanvasRenderingContext2D, mood: 'happy' | 'sad' | 'flat') {
  const g = ctx.createLinearGradient(0, 0, PW, PH);
  g.addColorStop(0, '#15122a'); g.addColorStop(0.55, '#0c0b16'); g.addColorStop(1, '#0a1512');
  ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
  // soft lights, always in the same places
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const x = rnd() * PW, y = rnd() * PH * 0.72, r = 14 + rnd() * 46;
    glow(ctx, x, y, r, ['#ffd58a', '#8f7bff', '#34e2a0', '#ffffff'][Math.floor(rnd() * 4)], 0.1 + rnd() * 0.16);
  }
  glow(ctx, 300, 430, 520, mood === 'sad' ? '#ff6b6b' : '#34e2a0', 0.2);
  const cx = 300, cy = 440, r = 190;
  face(ctx, cx, cy, r, mood);
  if (mood !== 'sad') {
    // a glass, raised
    ctx.save(); ctx.translate(cx + r * 0.98, cy - r * 0.62); ctx.rotate(0.22);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-42, -120); ctx.lineTo(42, -120); ctx.quadraticCurveTo(46, -20, 0, 0); ctx.quadraticCurveTo(-46, -20, -42, -120); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-39, -78); ctx.lineTo(39, -78); ctx.quadraticCurveTo(40, -18, 0, -5); ctx.quadraticCurveTo(-40, -18, -39, -78); ctx.closePath();
    ctx.fillStyle = 'rgba(255,214,120,.85)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 92); ctx.moveTo(-34, 94); ctx.lineTo(34, 94); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const [bx, by, br] of [[-14, -40, 4], [10, -56, 3], [18, -30, 3.5], [-4, -64, 2.5]]) { ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}

export interface PosterOptions { headline: string; hideMoney?: boolean; bg?: CanvasImageSource | null; bgW?: number; bgH?: number }

export function drawPoster(canvas: HTMLCanvasElement, t: ShareTrade, o: PosterOptions) {
  canvas.width = PW; canvas.height = PH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const win = t.pnl > 0, loss = t.pnl < 0;
  const accent = loss ? C.down : GREEN;
  ctx.textBaseline = 'middle';

  // backdrop: your photo, filled edge to edge, or the built-in scene
  if (o.bg && o.bgW && o.bgH) {
    const s = Math.max(PW / o.bgW, PH / o.bgH), w = o.bgW * s, h = o.bgH * s;
    ctx.drawImage(o.bg, (PW - w) / 2, (PH - h) / 2, w, h);
  } else scene(ctx, win ? 'happy' : loss ? 'sad' : 'flat');
  // darken so the words always read
  let sh = ctx.createLinearGradient(0, 0, 0, PH);
  sh.addColorStop(0, 'rgba(0,0,0,.42)'); sh.addColorStop(0.3, 'rgba(0,0,0,.08)'); sh.addColorStop(0.62, 'rgba(0,0,0,.5)'); sh.addColorStop(1, 'rgba(0,0,0,.88)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, PW, PH);
  sh = ctx.createLinearGradient(PW * 0.45, 0, PW, 0);
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, PW, PH * 0.62);

  // brand, top left
  round(ctx, 64, 60, 60, 60, 17); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = '#0b0a12'; ctx.font = `700 29px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('X', 94, 92);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = `600 36px ${FONT}`; ctx.fillText('TradeX', 142, 91);

  // "Trade Recap" tag, top right, a little crooked like a marker stroke
  ctx.save(); ctx.translate(PW - 64, 90); ctx.rotate(-0.045);
  ctx.font = `italic 700 32px ${FONT}`;
  const tw = ctx.measureText('Trade Recap').width + 52;
  ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(-tw, -26); ctx.lineTo(4, -32); ctx.lineTo(-2, 28); ctx.lineTo(-tw - 6, 32); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#07110b'; ctx.textAlign = 'right'; ctx.fillText('Trade Recap', -24, 0);
  ctx.restore();

  // four facts along the bottom, from what this trade has
  const facts = ([
    t.entry ? ['Entry', t.entry] : null, t.exit ? ['Exit', t.exit] : null,
    t.r != null ? ['Risk', '1.00R'] : null, t.r != null && t.r > 0 ? ['RR', `1 : ${Math.round(t.r * 100) / 100}`] : null,
    t.ticks != null ? ['Ticks', signed(t.ticks)] : null, t.held ? ['Held', t.held] : null, t.setup ? ['Setup', t.setup] : null,
  ].filter(Boolean) as [string, string][]).slice(0, 4);
  // the card sits on the same bottom line; without facts it is shorter and the picture gets the room
  const ch = facts.length ? 330 : 212, cardY = 970 - ch;

  // the headline, right side, last word under the marker
  const words = `“${o.headline.trim() || 'My Trade'}”`.split(/\s+/);
  let size = 104;
  const maxW = 470;
  let lines: string[] = [];
  for (; size >= 48; size -= 4) {
    ctx.font = `italic 700 ${size}px ${SERIF}`;
    lines = [];
    let line = '';
    for (const w of words) { const n = line ? `${line} ${w}` : w; if (ctx.measureText(n).width > maxW && line) { lines.push(line); line = w; } else line = n; }
    if (line) lines.push(line);
    if (lines.length * size * 1.08 <= cardY - 310 && lines.every(l => ctx.measureText(l).width <= maxW + 40)) break;
  }
  const lh = size * 1.08, right = PW - 70;
  let hy = 210 + lh / 2;
  ctx.textAlign = 'right';
  lines.forEach((l, i) => {
    const last = i === lines.length - 1;
    if (last) {
      const ws = l.split(' '), lastWord = ws[ws.length - 1], before = ws.slice(0, -1).join(' ');
      const lw = ctx.measureText(lastWord).width;
      ctx.save(); ctx.translate(right - lw / 2, hy); ctx.rotate(-0.03);
      ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(-lw / 2 - 22, -size * 0.52); ctx.lineTo(lw / 2 + 20, -size * 0.58); ctx.lineTo(lw / 2 + 14, size * 0.5); ctx.lineTo(-lw / 2 - 28, size * 0.56); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#07110b'; ctx.textAlign = 'center'; ctx.fillText(lastWord, 0, 4);
      ctx.restore();
      if (before) { ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 18; ctx.fillText(before, right - lw - size * 0.42, hy); ctx.shadowBlur = 0; }
    } else { ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 18; ctx.fillText(l, right, hy); ctx.shadowBlur = 0; }
    hy += lh;
  });

  // a hand-drawn arrow down to the card
  const ax = right - 150, ay = Math.min(hy - lh / 2 + 34, cardY - 96);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(ax + 70, ay); ctx.quadraticCurveTo(ax + 60, ay + 54, ax, ay + 62); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ax + 26, ay + 40); ctx.lineTo(ax, ay + 62); ctx.lineTo(ax + 30, ay + 78); ctx.stroke();

  // the glass card with the trade
  const cx = 60, cw = PW - 120;
  ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 44; ctx.globalAlpha = 0.5; round(ctx, cx, cardY, cw, ch, 46); ctx.fillStyle = '#000'; ctx.fill(); ctx.restore();
  round(ctx, cx, cardY, cw, ch, 46);
  const cg = ctx.createLinearGradient(0, cardY, 0, cardY + ch);
  cg.addColorStop(0, 'rgba(26,28,30,.93)'); cg.addColorStop(1, 'rgba(8,9,10,.95)');
  ctx.fillStyle = cg; ctx.fill(); ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.stroke();

  // market tile, name and side
  const sideUp = t.side === 'Long' || t.side === 'Buy';
  round(ctx, cx + 54, cardY + 52, 108, 108, 28);
  const tg = ctx.createLinearGradient(cx + 54, cardY + 52, cx + 162, cardY + 160);
  tg.addColorStop(0, '#7c5cff'); tg.addColorStop(1, '#34e2a0');
  ctx.fillStyle = tg; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `700 44px ${FONT}`;
  ctx.fillText((t.symbol || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase(), cx + 108, cardY + 108);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
  let ss = 56; ctx.font = `700 ${ss}px ${FONT}`;
  while (ctx.measureText(t.symbol).width > 300 && ss > 34) { ss -= 4; ctx.font = `700 ${ss}px ${FONT}`; }
  ctx.fillText(t.symbol, cx + 190, cardY + 84);
  ctx.font = `700 26px ${FONT}`;
  const sideText = t.side.toUpperCase(), pw = ctx.measureText(sideText).width + 44;
  round(ctx, cx + 190, cardY + 118, pw, 44, 22); ctx.fillStyle = sideUp ? GREEN : C.down; ctx.fill();
  ctx.fillStyle = '#07110b'; ctx.fillText(sideText, cx + 212, cardY + 141);
  if (t.size) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = `400 26px ${FONT}`; ctx.fillText(t.size, cx + 190 + pw + 16, cardY + 141); }

  // divider, then the result
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx + cw * 0.54, cardY + 46); ctx.lineTo(cx + cw * 0.54, cardY + 164); ctx.stroke();
  const big = t.r != null ? `${signed(t.r)}R` : o.hideMoney ? (t.ticks != null ? `${signed(t.ticks)} ticks` : win ? 'WIN' : loss ? 'LOSS' : 'FLAT') : money(t.pnl);
  const small = t.r != null && !o.hideMoney ? money(t.pnl).replace(/^([+-])/, '$1 ') : '';
  let bs = 88; ctx.font = `italic 800 ${bs}px ${FONT}`;
  const room = cw * 0.46 - 70;
  while (ctx.measureText(big).width > room && bs > 44) { bs -= 4; ctx.font = `italic 800 ${bs}px ${FONT}`; }
  ctx.textAlign = 'right';
  ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 30; ctx.fillStyle = accent; ctx.fillText(big, cx + cw - 54, cardY + (small ? 88 : 106)); ctx.restore();
  if (small) { ctx.fillStyle = '#fff'; ctx.font = `500 38px ${FONT}`; ctx.fillText(small, cx + cw - 56, cardY + 150); }

  if (facts.length) { ctx.beginPath(); ctx.moveTo(cx + 54, cardY + 196); ctx.lineTo(cx + cw - 54, cardY + 196); ctx.stroke(); }

  const fw = (cw - 108) / Math.max(facts.length, 1);
  facts.forEach(([k, v], i) => {
    const fx = cx + 54 + i * fw + (i ? 30 : 0);
    if (i) { ctx.beginPath(); ctx.moveTo(cx + 54 + i * fw, cardY + 226); ctx.lineTo(cx + 54 + i * fw, cardY + 298); ctx.stroke(); }
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `400 28px ${FONT}`; ctx.fillText(k, fx, cardY + 240);
    let fs = 36; ctx.font = `500 ${fs}px ${FONT}`;
    while (ctx.measureText(v).width > fw - 44 && fs > 20) { fs -= 2; ctx.font = `500 ${fs}px ${FONT}`; }
    ctx.fillStyle = '#fff'; ctx.fillText(v, fx, cardY + 284);
  });

  // date, small, under the card
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `400 24px ${FONT}`;
  ctx.fillText(`${t.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}  ·  tradexjournal.vercel.app`, PW / 2, cardY + ch + 46);
}
