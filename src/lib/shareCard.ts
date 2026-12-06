/**
 * Draws one trade as a picture made for sharing.
 * The numbers sit on the left; a backdrop (a built-in scene or the trader's own photo) fills the card.
 * Three shapes: portrait, square and wide.
 */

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

export type Shape = 'portrait' | 'square' | 'wide';
export const SHAPES: Record<Shape, { w: number; h: number; name: string }> = {
  portrait: { w: 1080, h: 1350, name: 'Portrait' },
  square: { w: 1080, h: 1080, name: 'Square' },
  wide: { w: 1600, h: 900, name: 'Wide' },
};

export type SceneId = 'coach' | 'candles' | 'fire' | 'zen' | 'moon' | 'plain';
export const SCENES: { id: SceneId; name: string }[] = [
  { id: 'coach', name: 'Coach' }, { id: 'candles', name: 'Candles' }, { id: 'fire', name: 'This is fine' },
  { id: 'zen', name: 'Zen' }, { id: 'moon', name: 'Moon' }, { id: 'plain', name: 'Clean' },
];

/** Pictures that come with the app, served from /share */
export const PRESETS: { id: string; name: string; src: string }[] = [
  { id: 'pointing', name: 'Pointing' }, { id: 'shh', name: 'Shh' }, { id: 'vibing', name: 'Vibing' }, { id: 'rich-cat', name: 'Rich cat' },
  { id: 'boss', name: 'Boss' }, { id: 'fine-cat', name: 'Fine' }, { id: 'lighters', name: 'Lighters' }, { id: 'zen-frog', name: 'Zen frog' },
].map(p => ({ ...p, src: `/share/${p.id}.jpg` }));

/** 'auto' follows the result: green for a win, red for a loss */
export const ACCENTS: { id: string; name: string }[] = [
  { id: 'auto', name: 'Follows the result' }, { id: '#3df0b0', name: 'Mint' }, { id: '#9b87ff', name: 'Violet' }, { id: '#ffcf5c', name: 'Gold' }, { id: '#ffffff', name: 'White' },
];

export interface CardOptions {
  shape: Shape;
  scene: SceneId;
  /** The trader's own picture; when set it replaces the scene */
  photo?: CanvasImageSource | null;
  photoW?: number;
  photoH?: number;
  /** 1 fills the card edge to edge; larger zooms in */
  zoom?: number;
  /** Where the picture sits when it is larger than the card, 0 to 1 each way */
  px?: number;
  py?: number;
  /** How much the picture is darkened behind the words, 0 to 1 */
  dim?: number;
  accent?: string;
  hideMoney?: boolean;
  showPrices?: boolean;
  showDate?: boolean;
  caption?: string;
  name?: string;
}

const WIN_LINES = [
  'Clocked in. Got paid. Clocked out.', 'Plan. Execute. Collect.', 'Paid to be patient.', 'Printer was on today.', 'In, out, lunch.',
  'Another disciplined trade.', 'No hopium needed. Just the plan.', 'My stop loss got bored waiting.', 'Waited for my setup.',
];
const LOSS_LINES = [
  'Tuition paid. Class dismissed.', 'This is fine.', 'Stop loss did its job. I am fine. Really.', 'Humbled before lunch.',
  'Small loss, big lesson.', 'Risk managed, ego bruised.', 'The market and I agreed to disagree.', 'Took the loss like a pro.',
];
const FLAT_LINES = ['A lot of effort to end up exactly here.', 'Broke even. Stayed calm.'];
export const captionsFor = (pnl: number): string[] => (pnl > 0 ? WIN_LINES : pnl < 0 ? LOSS_LINES : FLAT_LINES);

const FONT = 'Geist, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const UP = '#3df0b0', DOWN = '#ff6b6b', VIOLET = '#8f7bff';

const money = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100) / 100}`;
type Ctx = CanvasRenderingContext2D;
type Mood = 'happy' | 'sad' | 'flat' | 'zen';

function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}
/** The same "random" numbers every time, so a scene never changes between redraws */
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function fill(ctx: Ctx, W: number, H: number, a: string, b: string, c: string) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, a); g.addColorStop(0.55, b); g.addColorStop(1, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/** The coach: a round green face */
function face(ctx: Ctx, cx: number, cy: number, r: number, mood: Mood) {
  glow(ctx, cx, cy, r * 2.1, UP, 0.26);
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#9af5d2'); g.addColorStop(0.55, '#34e2a0'); g.addColorStop(1, '#159a6b');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b2a1f'; ctx.strokeStyle = '#0b2a1f'; ctx.lineWidth = r * 0.085; ctx.lineCap = 'round';
  for (const dx of [-0.33, 0.33]) {
    ctx.beginPath();
    if (mood === 'zen') { ctx.arc(cx + dx * r, cy - r * 0.16, r * 0.12, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke(); }
    else { ctx.ellipse(cx + dx * r, cy - r * 0.12, r * 0.09, r * (mood === 'happy' ? 0.13 : 0.11), 0, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.beginPath();
  if (mood === 'happy') ctx.arc(cx, cy + r * 0.12, r * 0.3, Math.PI * 0.15, Math.PI * 0.85);
  else if (mood === 'zen') ctx.arc(cx, cy + r * 0.16, r * 0.2, Math.PI * 0.2, Math.PI * 0.8);
  else if (mood === 'sad') ctx.arc(cx, cy + r * 0.56, r * 0.26, Math.PI * 1.2, Math.PI * 1.8);
  else { ctx.moveTo(cx - r * 0.22, cy + r * 0.34); ctx.lineTo(cx + r * 0.22, cy + r * 0.34); }
  ctx.stroke();
  if (mood === 'happy' || mood === 'zen') {
    ctx.fillStyle = 'rgba(255,120,150,.35)';
    for (const dx of [-0.56, 0.56]) { ctx.beginPath(); ctx.ellipse(cx + dx * r, cy + r * 0.2, r * 0.13, r * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  if (mood === 'sad') {
    ctx.fillStyle = '#bfe9ff'; ctx.beginPath();
    ctx.moveTo(cx + r * 0.72, cy - r * 0.62); ctx.quadraticCurveTo(cx + r * 0.9, cy - r * 0.3, cx + r * 0.72, cy - r * 0.26); ctx.quadraticCurveTo(cx + r * 0.54, cy - r * 0.3, cx + r * 0.72, cy - r * 0.62); ctx.fill();
  }
}

/**
 * A built-in backdrop. (fx, fy) is where its subject sits and u is the subject's size,
 * so the same scene works on every shape and as a small thumbnail.
 */
function paintScene(ctx: Ctx, W: number, H: number, id: SceneId, mood: Mood, fx: number, fy: number, u: number) {
  const tone = mood === 'sad' ? DOWN : UP;
  if (id === 'coach') {
    fill(ctx, W, H, '#15122a', '#0c0b16', '#0a1512');
    const rnd = dice(7);
    for (let i = 0; i < 46; i++) glow(ctx, rnd() * W, rnd() * H * 0.8, (0.07 + rnd() * 0.22) * u, ['#ffd58a', '#8f7bff', '#34e2a0', '#ffffff'][Math.floor(rnd() * 4)], 0.1 + rnd() * 0.16);
    glow(ctx, fx, fy, u * 2.6, tone, 0.2);
    const r = u * 0.86;
    face(ctx, fx, fy, r, mood);
    if (mood !== 'sad') {
      // a glass, raised
      const k = r / 190;
      ctx.save(); ctx.translate(fx + r * 0.98, fy - r * 0.62); ctx.rotate(0.22); ctx.scale(k, k);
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
  } else if (id === 'candles') {
    fill(ctx, W, H, '#0a0d14', '#090a10', mood === 'sad' ? '#170a0d' : '#07140f');
    ctx.strokeStyle = 'rgba(255,255,255,.045)'; ctx.lineWidth = Math.max(1, u * 0.008);
    for (let y = fy - u * 2; y < fy + u * 2; y += u * 0.5) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    glow(ctx, fx + u * 0.6, fy, u * 2.6, tone, 0.2);
    const rnd = dice(mood === 'sad' ? 23 : 11), n = 15, step = u * 0.26, x0 = fx - (n / 2) * step, dir = mood === 'sad' ? 1 : -1;
    let p = fy - dir * u * 0.95;
    for (let i = 0; i < n; i++) {
      const move = (rnd() < 0.7 ? 1 : -0.75) * (0.1 + rnd() * 0.24) * u * dir;
      const o = p, c = p + move; p = c;
      const rising = c < o, x = x0 + i * step;
      ctx.strokeStyle = ctx.fillStyle = rising ? UP : DOWN;
      ctx.save(); ctx.shadowColor = rising ? UP : DOWN; ctx.shadowBlur = u * 0.1;
      ctx.lineWidth = Math.max(1.5, u * 0.016);
      ctx.beginPath(); ctx.moveTo(x, Math.min(o, c) - rnd() * u * 0.14); ctx.lineTo(x, Math.max(o, c) + rnd() * u * 0.14); ctx.stroke();
      round(ctx, x - step * 0.3, Math.min(o, c), step * 0.6, Math.max(Math.abs(c - o), u * 0.02), step * 0.1); ctx.fill();
      ctx.restore();
    }
  } else if (id === 'fire') {
    fill(ctx, W, H, '#1b0d0a', '#130808', '#2a0f05');
    glow(ctx, fx, H, Math.max(W, H) * 0.8, '#ff5a1f', 0.5);
    const flames = (seed: number, count: number, tall: number, colors: [string, string], alpha: number) => {
      const rnd = dice(seed);
      for (let i = 0; i < count; i++) {
        const x = (i + rnd()) * (W / count), w = (0.3 + rnd() * 0.4) * u, h = (0.5 + rnd() * 0.8) * tall, sway = (rnd() - 0.5) * w;
        const g = ctx.createLinearGradient(0, H, 0, H - h);
        g.addColorStop(0, colors[0]); g.addColorStop(1, colors[1]);
        ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.beginPath();
        ctx.moveTo(x - w, H); ctx.quadraticCurveTo(x - w * 0.9, H - h * 0.5, x + sway, H - h); ctx.quadraticCurveTo(x + w * 0.9, H - h * 0.45, x + w, H); ctx.closePath(); ctx.fill(); ctx.restore();
      }
    };
    flames(5, 9, u * 2.4, ['#ff3d00', 'rgba(255,90,0,0)'], 0.8);
    flames(9, 12, u * 1.7, ['#ff8a00', 'rgba(255,170,0,.1)'], 0.85);
    face(ctx, fx, fy, u * 0.8, mood === 'sad' ? 'happy' : mood);
    flames(13, 15, u * 0.95, ['#ffd54a', 'rgba(255,220,120,.1)'], 0.9);
    const rnd = dice(3);
    for (let i = 0; i < 40; i++) glow(ctx, rnd() * W, rnd() * H, (0.02 + rnd() * 0.04) * u, '#ffcf70', 0.5 + rnd() * 0.4);
  } else if (id === 'zen') {
    fill(ctx, W, H, '#1a1238', '#0f0b22', '#0b0a18');
    glow(ctx, fx, fy, u * 3, VIOLET, 0.34);
    ctx.lineWidth = Math.max(1, u * 0.012);
    for (let i = 1; i <= 6; i++) { ctx.strokeStyle = `rgba(190,175,255,${0.3 - i * 0.04})`; ctx.beginPath(); ctx.arc(fx, fy, u * (0.9 + i * 0.36), 0, Math.PI * 2); ctx.stroke(); }
    const rnd = dice(17);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 9; i++) { const a = rnd() * Math.PI * 2, d = u * (1.2 + rnd() * 1.4); ctx.globalAlpha = 0.25 + rnd() * 0.45; ctx.font = `600 ${u * (0.14 + rnd() * 0.14)}px ${FONT}`; ctx.fillText('$', fx + Math.cos(a) * d, fy + Math.sin(a) * d); }
    ctx.globalAlpha = 1;
    // sitting body under the face
    ctx.fillStyle = '#cfd3e6'; ctx.beginPath(); ctx.ellipse(fx, fy + u * 1.18, u * 0.95, u * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    round(ctx, fx - u * 0.5, fy + u * 0.5, u, u * 0.75, u * 0.3); ctx.fill();
    ctx.fillStyle = '#1a1238'; ctx.font = `700 ${u * 0.36}px ${FONT}`; ctx.fillText('$', fx, fy + u * 0.95);
    face(ctx, fx, fy, u * 0.7, 'zen');
  } else if (id === 'moon') {
    fill(ctx, W, H, '#070b1c', '#0a1030', '#120a26');
    const rnd = dice(29);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 130; i++) { ctx.globalAlpha = 0.2 + rnd() * 0.7; ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, (0.006 + rnd() * 0.012) * u, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    const mx = fx + u * 0.3, my = fy - u * 0.4, mr = u * 0.8;
    glow(ctx, mx, my, mr * 2.6, '#ffe9a8', 0.3);
    const g = ctx.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    g.addColorStop(0, '#fff6d6'); g.addColorStop(1, '#e3c873');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(150,120,40,.25)';
    for (const [dx, dy, r] of [[-0.3, 0.2, 0.18], [0.35, -0.25, 0.13], [0.15, 0.45, 0.1], [-0.45, -0.35, 0.08]]) { ctx.beginPath(); ctx.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2); ctx.fill(); }
    // a rocket on its way up (or down, on a red day)
    const up = mood !== 'sad', ax = fx - u * 1.5, ay = fy + u * 1.5, bx = fx - u * 0.55, by = fy + u * 0.35;
    const trail = ctx.createLinearGradient(ax, ay, bx, by);
    trail.addColorStop(0, 'rgba(255,255,255,0)'); trail.addColorStop(1, up ? 'rgba(255,200,120,.9)' : 'rgba(255,107,107,.9)');
    ctx.strokeStyle = trail; ctx.lineWidth = u * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(fx - u * 1.3, fy + u * 0.6, bx, by); ctx.stroke();
    ctx.save(); ctx.translate(bx, by); ctx.rotate(up ? 0.75 : 2.4);
    ctx.fillStyle = '#f3f1fb'; ctx.beginPath(); ctx.moveTo(0, -u * 0.34); ctx.quadraticCurveTo(u * 0.16, -u * 0.1, u * 0.12, u * 0.16); ctx.lineTo(-u * 0.12, u * 0.16); ctx.quadraticCurveTo(-u * 0.16, -u * 0.1, 0, -u * 0.34); ctx.fill();
    ctx.fillStyle = VIOLET; ctx.beginPath(); ctx.arc(0, -u * 0.08, u * 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = DOWN; ctx.beginPath(); ctx.moveTo(-u * 0.12, u * 0.04); ctx.lineTo(-u * 0.24, u * 0.22); ctx.lineTo(-u * 0.12, u * 0.16); ctx.moveTo(u * 0.12, u * 0.04); ctx.lineTo(u * 0.24, u * 0.22); ctx.lineTo(u * 0.12, u * 0.16); ctx.fill();
    ctx.restore();
  } else {
    fill(ctx, W, H, '#12101f', '#0b0a12', '#0a0c12');
    glow(ctx, W * 0.1, 0, Math.max(W, H) * 0.7, VIOLET, 0.34);
    glow(ctx, fx + u, fy + u, u * 3.4, tone, 0.24);
    ctx.fillStyle = '#fff';
    const gap = u * 0.16;
    for (let y = fy - u * 1.4; y < fy + u * 1.4; y += gap) for (let x = fx - u * 1.4; x < fx + u * 1.6; x += gap) {
      const d = Math.hypot(x - fx, y - fy) / (u * 1.5);
      if (d < 1) { ctx.globalAlpha = (1 - d) * 0.22; ctx.beginPath(); ctx.arc(x, y, u * 0.012, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
}

const moodOf = (pnl: number): Mood => (pnl > 0 ? 'happy' : pnl < 0 ? 'sad' : 'flat');

/** A small square preview of a built-in scene, for the picker */
export function drawThumb(canvas: HTMLCanvasElement, id: SceneId, pnl: number) {
  const S = 144;
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (ctx) paintScene(ctx, S, S, id, moodOf(pnl), S * 0.5, S * 0.52, S * 0.3);
}

export function drawCard(canvas: HTMLCanvasElement, t: ShareTrade, o: CardOptions) {
  const { w: W, h: H } = SHAPES[o.shape];
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const win = t.pnl > 0, loss = t.pnl < 0;
  const accent = !o.accent || o.accent === 'auto' ? (win ? UP : loss ? DOWN : '#ffffff') : o.accent;
  const dim = Math.min(1, Math.max(0, o.dim ?? 0.5));
  ctx.textBaseline = 'middle';

  // backdrop
  ctx.fillStyle = '#0b0a12'; ctx.fillRect(0, 0, W, H);
  if (o.photo && o.photoW && o.photoH) {
    const s = Math.max(W / o.photoW, H / o.photoH) * Math.max(1, o.zoom ?? 1), w = o.photoW * s, h = o.photoH * s;
    ctx.drawImage(o.photo, -(w - W) * (o.px ?? 0.5), -(h - H) * (o.py ?? 0.5), w, h);
  } else if (o.shape === 'wide') paintScene(ctx, W, H, o.scene, moodOf(t.pnl), W * 0.73, H * 0.5, H * 0.27);
  else if (o.shape === 'square') paintScene(ctx, W, H, o.scene, moodOf(t.pnl), W * 0.77, H * 0.73, W * 0.2);
  else paintScene(ctx, W, H, o.scene, moodOf(t.pnl), W * 0.68, H * 0.775, W * 0.22);
  ctx.textBaseline = 'middle';

  // darker on the left, where the words are, and along the top and bottom edges
  let g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, `rgba(6,6,11,${0.55 + 0.4 * dim})`); g.addColorStop(0.5, `rgba(6,6,11,${0.2 + 0.5 * dim})`); g.addColorStop(1, `rgba(6,6,11,${0.3 * dim})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(6,6,11,${0.3 + 0.3 * dim})`); g.addColorStop(0.22, 'rgba(6,6,11,0)'); g.addColorStop(0.72, 'rgba(6,6,11,0)'); g.addColorStop(1, `rgba(6,6,11,${0.5 + 0.4 * dim})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  const P = o.shape === 'wide' ? 78 : 84;
  const k0 = o.shape === 'portrait' ? 1 : o.shape === 'square' ? 0.92 : 0.88;
  const soft = () => { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; };
  const hard = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; };

  // header: brand on the left, date on the right
  const hy = P + 22 * k0;
  round(ctx, P, hy - 30 * k0, 60 * k0, 60 * k0, 17 * k0); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = '#0b0a12'; ctx.font = `700 ${29 * k0}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('X', P + 30 * k0, hy + 2);
  soft();
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = `600 ${36 * k0}px ${FONT}`; ctx.fillText('TradeX', P + 78 * k0, hy + 1);
  if (o.showDate !== false) {
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = `400 ${25 * k0}px ${FONT}`;
    ctx.fillText(t.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), W - P, hy + 1);
  }

  // footer: who took the trade, and where the card came from
  const site = 'tradexjournal.vercel.app';
  const name = (o.name || '').trim();
  ctx.textAlign = 'left';
  if (name) {
    const ar = 27 * k0, ax = P + ar, ay = H - P - ar + 6;
    hard();
    const ag = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    ag.addColorStop(0, VIOLET); ag.addColorStop(1, UP);
    ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0b0a12'; ctx.textAlign = 'center'; ctx.font = `700 ${25 * k0}px ${FONT}`; ctx.fillText(name[0].toUpperCase(), ax, ay + 1);
    soft();
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = `600 ${28 * k0}px ${FONT}`; ctx.fillText(name.slice(0, 28), ax + ar + 18 * k0, ay - 14 * k0);
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = `400 ${22 * k0}px ${FONT}`; ctx.fillText(site, ax + ar + 18 * k0, ay + 17 * k0);
  } else { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = `400 ${23 * k0}px ${FONT}`; ctx.fillText(site, P, H - P - 6); }

  // the numbers
  const sideUp = t.side === 'Long' || t.side === 'Buy';
  const big = !o.hideMoney ? money(t.pnl) : t.r != null ? `${signed(t.r)}R` : t.ticks != null ? `${signed(t.ticks)} ticks` : win ? 'WIN' : loss ? 'LOSS' : 'FLAT';
  const second: [string, string] | null = t.r != null && !o.hideMoney ? ['R MULTIPLE', `${signed(t.r)}R`]
    : t.ticks != null && (!o.hideMoney || t.r != null) ? ['TICKS', signed(t.ticks)] : null;
  const prices = (o.showPrices !== false ? [t.entry ? ['Entry', t.entry] : null, t.exit ? ['Exit', t.exit] : null, t.held ? ['Held', t.held] : null] : []).filter(Boolean) as [string, string][];
  const caption = (o.caption || '').trim();
  const colW = o.shape === 'wide' ? W * 0.5 : W - P * 2;

  const top = hy + 70 * k0, bottom = H - P - 90 * k0;
  const layout = (k: number, y0: number, paint: boolean): number => {
    let y = 0;
    const label = (s: string, h: number) => { if (paint) { ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `500 ${23 * k}px ${FONT}`; ctx.fillText(s, P, y0 + y + h / 2); } y += h; };
    ctx.textAlign = 'left';
    label((t.name || 'Trade').toUpperCase().slice(0, 34), 36 * k);
    // market and side
    let ss = 66 * k; ctx.font = `700 ${ss}px ${FONT}`;
    while (ctx.measureText(t.symbol).width > colW * 0.6 && ss > 30) { ss -= 3; ctx.font = `700 ${ss}px ${FONT}`; }
    if (paint) {
      ctx.fillStyle = '#fff'; ctx.fillText(t.symbol, P, y0 + y + 42 * k);
      const sx = P + ctx.measureText(t.symbol).width + 24 * k, sc = sideUp ? UP : DOWN, st = t.side.toUpperCase();
      ctx.font = `600 ${26 * k}px ${FONT}`;
      const sw = ctx.measureText(st).width + 30 * k;
      hard(); round(ctx, sx, y0 + y + 20 * k, sw, 44 * k, 11 * k); ctx.fillStyle = 'rgba(6,6,11,.45)'; ctx.fill(); ctx.strokeStyle = sc; ctx.lineWidth = 2.5 * k; ctx.stroke(); soft();
      ctx.fillStyle = sc; ctx.fillText(st, sx + 15 * k, y0 + y + 43 * k);
      if (t.size) { ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `400 ${26 * k}px ${FONT}`; ctx.fillText(t.size, sx + sw + 16 * k, y0 + y + 43 * k); }
    }
    y += 84 * k + 46 * k;
    label(o.hideMoney ? 'RESULT' : 'PNL', 38 * k);
    let bs = 156 * k; ctx.font = `700 ${bs}px ${FONT}`;
    while (ctx.measureText(big).width > colW && bs > 50) { bs -= 4; ctx.font = `700 ${bs}px ${FONT}`; }
    if (paint) {
      ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 34; ctx.globalAlpha = 0.55; ctx.fillStyle = accent; ctx.fillText(big, P - 4 * k, y0 + y + bs * 0.52); ctx.restore();
      ctx.fillStyle = accent; ctx.fillText(big, P - 4 * k, y0 + y + bs * 0.52);
    }
    y += bs * 1.04;
    if (second) {
      y += 14 * k; label(second[0], 40 * k);
      if (paint) { ctx.fillStyle = accent; ctx.font = `600 ${60 * k}px ${FONT}`; ctx.fillText(second[1], P, y0 + y + 34 * k); }
      y += 68 * k;
    }
    if (prices.length) {
      y += 40 * k;
      let x = P;
      prices.forEach(([a, b], i) => {
        ctx.font = `600 ${38 * k}px ${FONT}`;
        const w = Math.max(ctx.measureText(b).width, 90 * k);
        if (paint) {
          if (i) { hard(); ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 30 * k, y0 + y + 4 * k); ctx.lineTo(x - 30 * k, y0 + y + 86 * k); ctx.stroke(); soft(); }
          ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `400 ${23 * k}px ${FONT}`; ctx.fillText(a, x, y0 + y + 16 * k);
          ctx.fillStyle = '#fff'; ctx.font = `600 ${38 * k}px ${FONT}`; ctx.fillText(b, x, y0 + y + 62 * k);
        }
        x += w + 60 * k;
      });
      y += 90 * k;
    }
    if (caption) {
      y += 38 * k;
      ctx.font = `italic 400 ${36 * k}px ${SERIF}`;
      const lines: string[] = []; let line = '';
      for (const wd of `“${caption}”`.split(/\s+/)) { const n = line ? `${line} ${wd}` : wd; if (ctx.measureText(n).width > Math.min(colW, 760 * k) && line) { lines.push(line); line = wd; } else line = n; }
      if (line) lines.push(line);
      lines.slice(0, 3).forEach((l, i) => { if (paint) { ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillText(l, P, y0 + y + 22 * k + i * 46 * k); } });
      y += Math.min(lines.length, 3) * 46 * k;
    }
    return y;
  };
  // shrink everything a little when the chosen pieces do not fit this shape
  const need = layout(k0, 0, false);
  const k = need > bottom - top ? k0 * (bottom - top) / need : k0;
  const used = k === k0 ? need : layout(k, 0, false);
  layout(k, top + Math.max(0, (bottom - top - used) * (o.shape === 'wide' ? 0.42 : 0.1)), true);
  hard();
}

export const cardBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
