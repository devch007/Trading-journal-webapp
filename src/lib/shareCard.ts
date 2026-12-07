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
  /** What is being shared, for the window's wording: a trade unless said otherwise */
  what?: 'day' | 'week';
  /** Replaces the Long/Short chip, for a recap ("3W · 1L"). `up` picks green, red or, when null, white */
  chip?: { text: string; up: boolean | null };
  /** Replaces the line under the big number, and what it becomes when dollars are hidden */
  second?: [string, string] | null;
  secondHidden?: [string, string] | null;
  /** The big number when dollars are hidden */
  bigHidden?: string;
  /** Replaces the entry / exit row, and what it becomes when dollars are hidden */
  facts?: [string, string][];
  factsHidden?: [string, string][];
}

export type Shape = 'portrait' | 'square' | 'wide';
export const SHAPES: Record<Shape, { w: number; h: number; name: string }> = {
  portrait: { w: 1080, h: 1350, name: 'Portrait' },
  square: { w: 1080, h: 1080, name: 'Square' },
  wide: { w: 1600, h: 900, name: 'Wide' },
};

export type SceneId = 'plain';
export const SCENES: { id: SceneId; name: string }[] = [{ id: 'plain', name: 'Clean' }];

/** Pictures that come with the app, served from /share */
export const PRESETS: { id: string; name: string; src: string }[] = [
  { id: 'pointing', name: 'Pointing' }, { id: 'shh', name: 'Shh' }, { id: 'vibing', name: 'Vibing' }, { id: 'rich-cat', name: 'Rich cat' },
  { id: 'boss', name: 'Boss' }, { id: 'fine-cat', name: 'Fine' }, { id: 'lighters', name: 'Lighters' },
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
type Mood = 'happy' | 'sad' | 'flat';

function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}
function fill(ctx: Ctx, W: number, H: number, a: string, b: string, c: string) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, a); g.addColorStop(0.55, b); g.addColorStop(1, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/**
 * A built-in backdrop. (fx, fy) is where its subject sits and u is the subject's size,
 * so the same scene works on every shape and as a small thumbnail.
 */
function paintScene(ctx: Ctx, W: number, H: number, id: SceneId, mood: Mood, fx: number, fy: number, u: number) {
  const tone = mood === 'sad' ? DOWN : UP;
  {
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

/**
 * The deep version of a picture's own main colour, as "r,g,b", for the side the words sit on.
 * Colourful pixels count for more than grey ones, so a red stadium gives maroon rather than mud.
 */
const tints = new WeakMap<object, string>();
function tintOf(photo: CanvasImageSource): string {
  const seen = tints.get(photo as object);
  if (seen) return seen;
  let out = '11,10,18';
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (x) {
      x.drawImage(photo, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data;
      let R = 0, G = 0, B = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        const wgt = 0.05 + (mx ? (mx - mn) / mx : 0) * (mx / 255);
        R += d[i] * wgt; G += d[i + 1] * wgt; B += d[i + 2] * wgt; n += wgt;
      }
      const r = R / n / 255, g = G / n / 255, b = B / n / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
      const h = !dl ? 0 : mx === r ? ((g - b) / dl + 6) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4;
      const sat = Math.min(0.62, Math.max(dl < 0.04 ? 0.06 : 0.34, mx ? dl / mx : 0)), l = 0.115;
      // back from hue, saturation and lightness to red, green, blue
      const ch = (1 - Math.abs(2 * l - 1)) * sat, xx = ch * (1 - Math.abs((h % 2) - 1)), m = l - ch / 2;
      const [r1, g1, b1] = h < 1 ? [ch, xx, 0] : h < 2 ? [xx, ch, 0] : h < 3 ? [0, ch, xx] : h < 4 ? [0, xx, ch] : h < 5 ? [xx, 0, ch] : [ch, 0, xx];
      out = [r1, g1, b1].map(v => Math.round((v + m) * 255)).join(',');
    }
  } catch { /* a picture that cannot be read keeps the plain dark side */ }
  tints.set(photo as object, out);
  return out;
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

  // backdrop: the words get a plain dark side, the picture gets the right side
  // with a picture, that side takes the picture's own colour instead of plain black
  const BG = o.photo && o.photoW && o.photoH ? tintOf(o.photo) : '11,10,18';
  ctx.fillStyle = `rgb(${BG})`; ctx.fillRect(0, 0, W, H);
  if (o.photo && o.photoW && o.photoH) {
    // frosted glass: the whole card is the picture, blurred and tinted with its own colour, so the words read anywhere.
    // Shrinking the picture to a few pixels and stretching it back blurs it in every browser.
    const tiny = document.createElement('canvas'); tiny.width = 28; tiny.height = Math.max(8, Math.round(28 * H / W));
    const tc = tiny.getContext('2d');
    if (tc) {
      const cs = Math.max(tiny.width / o.photoW, tiny.height / o.photoH);
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(o.photo, (tiny.width - o.photoW * cs) / 2, (tiny.height - o.photoH * cs) / 2, o.photoW * cs, o.photoH * cs);
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tiny, -W * 0.04, -H * 0.04, W * 1.08, H * 1.08); ctx.restore();
    }
    ctx.fillStyle = `rgba(${BG},${0.62 + 0.28 * dim})`; ctx.fillRect(0, 0, W, H);

    // the sharp picture: the right side when wide, the lower right when portrait, its edges dissolving into the glass
    const [ax, ay, fx, fy] = o.shape === 'wide' ? [0.3, 0, 0.3, 0] : o.shape === 'square' ? [0.36, 0.14, 0.24, 0.16] : [0.34, 0.42, 0.3, 0.16];
    const rx = W * ax, ry = H * ay, rw = W - rx, rh = H - ry;
    const sc = Math.max(rw / o.photoW, rh / o.photoH) * Math.max(1, o.zoom ?? 1), w = o.photoW * sc, h = o.photoH * sc;
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const lc = layer.getContext('2d');
    if (lc) {
      lc.save(); lc.beginPath(); lc.rect(rx, ry, rw, rh); lc.clip();
      lc.drawImage(o.photo, rx - (w - rw) * (o.px ?? 0.5), ry - (h - rh) * (o.py ?? 0.5), w, h);
      lc.fillStyle = `rgba(${BG},${0.45 * dim})`; lc.fillRect(rx, ry, rw, rh);
      // a little shade behind the date and the footer
      let g = lc.createLinearGradient(0, ry, 0, H);
      g.addColorStop(0, `rgba(${BG},${fy ? 0 : 0.12 + 0.3 * dim})`); g.addColorStop(0.2, `rgba(${BG},0)`); g.addColorStop(0.8, `rgba(${BG},0)`); g.addColorStop(1, `rgba(${BG},${0.2 + 0.4 * dim})`);
      lc.fillStyle = g; lc.fillRect(rx, ry, rw, rh);
      lc.restore();
      // rub out the left (and top) edge so the blurred card shows through
      lc.globalCompositeOperation = 'destination-out';
      g = lc.createLinearGradient(rx, 0, rx + W * fx, 0);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g; lc.fillRect(rx - 1, ry - 1, W * fx + 1, rh + 1);
      if (fy) {
        g = lc.createLinearGradient(0, ry, 0, ry + H * fy);
        g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        lc.fillStyle = g; lc.fillRect(rx - 1, ry - 1, rw + 1, H * fy + 1);
      }
      ctx.save(); round(ctx, 24, 24, W - 48, H - 48, 44); ctx.clip(); ctx.drawImage(layer, 0, 0); ctx.restore();
    }
  } else paintScene(ctx, W, H, o.scene, moodOf(t.pnl), W * 0.72, H * 0.6, Math.min(W, H) * 0.24);
  ctx.textBaseline = 'middle';

  // a thin frame around the whole card
  const fg = ctx.createLinearGradient(0, 0, W, H);
  fg.addColorStop(0, accent); fg.addColorStop(0.45, 'rgba(255,255,255,.16)'); fg.addColorStop(1, VIOLET);
  ctx.save(); ctx.globalAlpha = 0.75; round(ctx, 24, 24, W - 48, H - 48, 44); ctx.strokeStyle = fg; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();

  const P = o.shape === 'wide' ? 78 : 84;
  const k0 = o.shape === 'portrait' ? 1 : o.shape === 'square' ? 0.92 : 0.88;
  const soft = () => { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; };
  const hard = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; };

  // header: brand on the left, date on the right
  const hy = P + 22 * k0;
  round(ctx, P, hy - 30 * k0, 60 * k0, 60 * k0, 17 * k0); ctx.fillStyle = '#6d54f5'; ctx.fill();
  {
    // the logo's X, drawn on a 48-unit grid inside the tile
    const u = (60 * k0) / 48, lx = P, ly = hy - 30 * k0;
    const stroke = (pts: number[], color: string) => { ctx.beginPath(); ctx.moveTo(lx + pts[0] * u, ly + pts[1] * u); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(lx + pts[i] * u, ly + pts[i + 1] * u); ctx.strokeStyle = color; ctx.stroke(); };
    ctx.save(); ctx.lineWidth = 5.2 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    stroke([14.5, 14.5, 20.5, 20.5], 'rgba(255,255,255,.55)'); stroke([27.5, 27.5, 33.5, 33.5], 'rgba(255,255,255,.55)');
    stroke([14.5, 33.5, 32.5, 15.5], '#fff'); stroke([22, 14.5, 33.5, 14.5, 33.5, 26], '#fff');
    ctx.restore();
  }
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
  const big = !o.hideMoney ? money(t.pnl) : t.bigHidden ? t.bigHidden : t.r != null ? `${signed(t.r)}R` : t.ticks != null ? `${signed(t.ticks)} ticks` : win ? 'WIN' : loss ? 'LOSS' : 'FLAT';
  const ownSecond: [string, string] | null = t.r != null && !o.hideMoney ? ['R MULTIPLE', `${signed(t.r)}R`]
    : t.ticks != null && (!o.hideMoney || t.r != null) ? ['TICKS', signed(t.ticks)] : null;
  const second = t.second !== undefined ? (o.hideMoney ? t.secondHidden ?? null : t.second) : ownSecond;
  const prices = (o.showPrices === false ? [] : t.facts ? (o.hideMoney ? t.factsHidden ?? [] : t.facts) : [t.entry ? ['Entry', t.entry] : null, t.exit ? ['Exit', t.exit] : null, t.held ? ['Held', t.held] : null]).filter(Boolean) as [string, string][];
  const caption = (o.caption || '').trim();
  const colW = o.shape === 'wide' ? W * 0.44 : o.shape === 'square' ? W * 0.54 : W - P * 2;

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
      const sx = P + ctx.measureText(t.symbol).width + 24 * k, sc = t.chip ? (t.chip.up == null ? '#ffffff' : t.chip.up ? UP : DOWN) : sideUp ? UP : DOWN, st = t.chip ? t.chip.text : t.side.toUpperCase();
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
      // the row shrinks when three values are too wide for the column
      ctx.font = `600 ${38 * k}px ${FONT}`;
      const full = prices.reduce((a, [, b]) => a + Math.max(ctx.measureText(b).width, 90 * k), 0) + 60 * k * (prices.length - 1);
      const q = k * Math.min(1, colW / full);
      let x = P;
      prices.forEach(([a, b], i) => {
        ctx.font = `600 ${38 * q}px ${FONT}`;
        const w = Math.max(ctx.measureText(b).width, 90 * q);
        if (paint) {
          if (i) { hard(); ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 30 * q, y0 + y + 4 * k); ctx.lineTo(x - 30 * q, y0 + y + 86 * k); ctx.stroke(); soft(); }
          ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = `400 ${23 * q}px ${FONT}`; ctx.fillText(a, x, y0 + y + 16 * k);
          ctx.fillStyle = '#fff'; ctx.font = `600 ${38 * q}px ${FONT}`; ctx.fillText(b, x, y0 + y + 62 * k);
        }
        x += w + 60 * q;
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

export interface RecapRow { symbol: string; pnl: number; r?: number | null }

/**
 * A whole day or week as one card: the total, wins and losses, win rate, and the best and worst trade.
 * Total R is shown only when every trade has an R, so it never stands for part of the period.
 */
export function recapOf(o: { id: string; what: 'day' | 'week'; title: string; date: Date; rows: RecapRow[] }): ShareTrade {
  const n = o.rows.length, net = o.rows.reduce((a, r) => a + r.pnl, 0);
  const wins = o.rows.filter(r => r.pnl > 0).length, losses = o.rows.filter(r => r.pnl < 0).length;
  const rate = n ? Math.round((wins / n) * 100) : 0;
  const allR = n > 0 && o.rows.every(r => r.r != null);
  const totalR = allR ? `${signed(o.rows.reduce((a, r) => a + (r.r as number), 0))}R` : null;
  const best = o.rows.reduce<RecapRow | null>((a, r) => (r.pnl > 0 && (!a || r.pnl > a.pnl) ? r : a), null);
  const worst = o.rows.reduce<RecapRow | null>((a, r) => (r.pnl < 0 && (!a || r.pnl < a.pnl) ? r : a), null);
  const winRate: [string, string] = ['WIN RATE', `${rate}%`];
  const facts = (hidden: boolean) => [
    best ? ['Best', hidden ? best.symbol : `${best.symbol} ${money(best.pnl)}`] : null,
    worst ? ['Worst', hidden ? worst.symbol : `${worst.symbol} ${money(worst.pnl)}`] : null,
  ].filter(Boolean) as [string, string][];
  return {
    id: o.id, what: o.what, name: o.what === 'day' ? 'Daily recap' : 'Weekly recap', symbol: o.title, side: 'Long', date: o.date, pnl: net,
    size: `${n} trade${n === 1 ? '' : 's'}`,
    chip: { text: `${wins}W · ${losses}L`, up: net > 0 ? true : net < 0 ? false : null },
    second: totalR ? ['TOTAL R', totalR] : winRate, secondHidden: totalR ? winRate : null,
    bigHidden: totalR || `${rate}% won`,
    facts: facts(false), factsHidden: facts(true),
  };
}

/** A day's recap from its `yyyy-MM-dd` key */
export function dayRecap(day: string, rows: RecapRow[]): ShareTrade {
  const date = new Date(`${day}T12:00:00`);
  return recapOf({ id: `day-${day}`, what: 'day', title: date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), date, rows });
}

export const cardBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
