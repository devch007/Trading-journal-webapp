import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Plus, Share2, Shuffle, X } from "lucide-react";
import { Modal, Seg, Toggle } from "./futures/ui";
import { play } from "../lib/sound";
import { useAuth } from "../contexts/AuthContext";
import { pullDoc, pushDoc } from "../lib/cloudDocs";
import { ACCENTS, PRESETS, SCENES, SHAPES, cardBlob, captionsFor, drawCard, drawThumb, type SceneId, type Shape, type ShareTrade } from "../lib/shareCard";
import { BG_DOC, MAX_BGS, cleanBgs, loadBgs, saveBgs, shrinkImage, type SavedBg } from "../lib/shareBackgrounds";

/** How the trader last set the card up, remembered in this browser */
interface Prefs {
  shape: Shape;
  /** `scene:<id>` for a drawn backdrop, `preset:<id>` for a picture that comes with the app, `photo:<id>` for one of the trader's own */
  bg: string;
  accent: string;
  dim: number;
  hideMoney: boolean;
  showPrices: boolean;
  showDate: boolean;
  name: string | null;
  /** Zoom and position, per photo */
  pos: Record<string, { zoom: number; px: number; py: number }>;
}
const PREFS_KEY = "tradex_share_prefs";
const START: Prefs = { shape: "portrait", bg: "preset:pointing", accent: "auto", dim: 0.5, hideMoney: false, showPrices: true, showDate: true, name: null, pos: {} };
const readPrefs = (): Prefs => {
  try {
    const p: Prefs = { ...START, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
    // a backdrop that no longer exists falls back to the first picture
    const gone = (p.bg.startsWith("scene:") && !SCENES.some(s => `scene:${s.id}` === p.bg)) || (p.bg.startsWith("preset:") && !PRESETS.some(x => `preset:${x.id}` === p.bg));
    return gone ? { ...p, bg: START.bg } : p;
  } catch { return START; }
};
const clamp = (v: number) => Math.min(1, Math.max(0, v));
let pulled = false;

function SceneThumb({ id, pnl }: { id: SceneId; pnl: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) drawThumb(ref.current, id, pnl); }, [id, pnl]);
  return <canvas ref={ref} className="w-full h-full block" />;
}

/** A picture of one trade, ready to post: pick the backdrop, the shape and what it shows, then share, copy or download */
export function ShareTradeModal({ trade, onClose }: { trade: ShareTrade | null; onClose: () => void }) {
  const { user, userProfile } = useAuth() as any;
  const canvas = useRef<HTMLCanvasElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const set = (patch: Partial<Prefs>) => setPrefsState(p => { const n = { ...p, ...patch }; try { localStorage.setItem(PREFS_KEY, JSON.stringify(n)); } catch { /* not remembered */ } return n; });
  const [caption, setCaption] = useState("");
  const [bgs, setBgs] = useState<SavedBg[]>([]);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const lines = useMemo(() => (trade ? captionsFor(trade.pnl) : []), [trade]);
  const open = !!trade;

  const profileName = useMemo(() => {
    try { const n = JSON.parse(localStorage.getItem("user_profile_data") || "{}").fullName; if (n) return String(n); } catch { /* no saved profile */ }
    return String(userProfile?.displayName || "");
  }, [userProfile, open]);
  const name = prefs.name ?? profileName;

  useEffect(() => { if (trade) { setCaption(""); setNote(null); } }, [trade?.id]);

  // The trader's own pictures: this browser first, then the account copy once per visit
  useEffect(() => {
    if (!open) return;
    let live = true;
    loadBgs().then(async local => {
      if (!live) return;
      setBgs(local);
      if (!user?.id || pulled) return;
      const r = await pullDoc(user.id, BG_DOC);
      if (!live || !r) return;
      pulled = true;
      if (r.found) { const mine = cleanBgs(r.data); setBgs(mine); saveBgs(mine); }
      else if (local.length) pushDoc(user.id, BG_DOC, { items: local });
    });
    return () => { live = false; };
  }, [open, user?.id]);

  const keep = (list: SavedBg[]) => { setBgs(list); saveBgs(list); if (user?.id) pushDoc(user.id, BG_DOC, { items: list }); };

  const ownId = prefs.bg.startsWith("photo:") ? prefs.bg.slice(6) : "";
  const preset = PRESETS.find(x => `preset:${x.id}` === prefs.bg);
  const own = bgs.find(b => b.id === ownId);
  // one picture at most: the trader's own or one that comes with the app
  const photo = own ? { id: own.id, url: own.url } : preset ? { id: `preset:${preset.id}`, url: preset.src } : undefined;
  const photoId = photo?.id || "";
  const scene = (SCENES.find(s => `scene:${s.id}` === prefs.bg)?.id || "plain") as SceneId;
  const pos = prefs.pos[photoId] || { zoom: 1, px: 0.5, py: 0.25 };
  const setPos = (patch: Partial<typeof pos>) => set({ pos: { ...prefs.pos, [photoId]: { ...pos, ...patch } } });

  useEffect(() => {
    if (!photo) { setImg(null); return; }
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setImg(null);
    i.src = photo.url;
  }, [photo?.url]);

  useEffect(() => {
    if (!trade || !canvas.current) return;
    let live = true;
    const draw = () => {
      if (!live || !canvas.current) return;
      const mine = photo && img ? img : null;
      drawCard(canvas.current, trade, {
        shape: prefs.shape, scene, photo: mine, photoW: mine?.naturalWidth, photoH: mine?.naturalHeight, zoom: pos.zoom, px: pos.px, py: pos.py,
        dim: prefs.dim, accent: prefs.accent, hideMoney: prefs.hideMoney, showPrices: prefs.showPrices, showDate: prefs.showDate, caption, name,
      });
    };
    draw();
    // Draw again once the app font is ready, so the picture matches the app
    const fonts = (document as any).fonts;
    if (fonts?.load) Promise.all([fonts.load("700 100px Geist"), fonts.load("600 30px Geist"), fonts.load("400 30px Geist")]).then(draw).catch(() => {});
    return () => { live = false; };
  }, [trade, prefs, caption, name, img, photo?.id]);

  const say = (text: string, ok = true) => { setNote({ text, ok }); play(ok ? "success" : "error"); };

  const add = async (given: FileList | File[] | null) => {
    const files = Array.from(given || []).filter(f => f.type.startsWith("image/"));
    if (!files.length) return;
    let list = bgs, last = "";
    for (const f of files) {
      if (list.length >= MAX_BGS) { say(`You can keep ${MAX_BGS} pictures. Remove one to add another.`, false); break; }
      try { const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; list = [...list, { id, url: await shrinkImage(f) }]; last = id; }
      catch { say("That file is not a picture this browser can read.", false); }
    }
    if (last) { keep(list); set({ bg: `photo:${last}` }); play("tap"); }
  };
  const remove = (id: string) => {
    keep(bgs.filter(b => b.id !== id));
    const { [id]: _gone, ...rest } = prefs.pos;
    set({ pos: rest, ...(ownId === id ? { bg: START.bg } : {}) });
  };

  // Pictures can also be pasted, or dropped anywhere on the window
  const addRef = useRef(add);
  addRef.current = add;
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!open) return;
    const paste = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files || []); if (f.some(x => x.type.startsWith("image/"))) { e.preventDefault(); addRef.current(f); } };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [open]);

  // Drag the preview to move your picture
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const down = (e: React.PointerEvent) => { if (!photo) return; drag.current = { x: e.clientX, y: e.clientY, px: pos.px, py: pos.py }; (e.target as Element).setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    const d = drag.current, c = canvas.current;
    if (!d || !c) return;
    const r = c.getBoundingClientRect();
    setPos({ px: clamp(d.px - ((e.clientX - d.x) / r.width) * 1.5), py: clamp(d.py - ((e.clientY - d.y) / r.height) * 1.5) });
  };

  const fileName = trade ? `tradex-${trade.symbol.toLowerCase().replace(/[^a-z0-9]+/g, "")}-${trade.date.toISOString().slice(0, 10)}.png` : "trade.png";
  const blob = async () => (canvas.current ? cardBlob(canvas.current) : null);
  const download = async () => {
    const b = await blob();
    if (!b) return say("The picture could not be made.", false);
    const url = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = url; a.download = fileName; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    say("Saved to your downloads.");
  };
  const copy = async () => {
    try {
      const b = await blob();
      if (!b || !(window as any).ClipboardItem) throw new Error("no clipboard");
      await navigator.clipboard.write([new (window as any).ClipboardItem({ "image/png": b })]);
      say("Copied. Paste it anywhere.");
    } catch { say("This browser cannot copy pictures. Use Download instead.", false); }
  };
  const canShare = typeof navigator !== "undefined" && !!(navigator as any).canShare && !!(navigator as any).share;
  const share = async () => {
    try {
      const b = await blob();
      const f = b ? new File([b], fileName, { type: "image/png" }) : null;
      if (!f || !(navigator as any).canShare?.({ files: [f] })) return download();
      await (navigator as any).share({ files: [f], title: trade?.what ? `${trade.name}: ${trade.symbol}` : `${trade?.symbol} trade` });
    } catch (e: any) { if (e?.name !== "AbortError") say("Sharing did not go through. Use Download instead.", false); }
  };
  const suggest = () => { setCaption(lines[(lines.indexOf(caption) + 1) % lines.length] || ""); play("tap"); };

  const { w, h } = SHAPES[prefs.shape];
  const Row = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0"><div className="text-[13px]" style={{ fontWeight: 500 }}>{title}</div>{hint && <div className="text-[11.5px] ink-t3">{hint}</div>}</div>
      <div className="shrink-0 flex items-center">{children}</div>
    </div>
  );
  const tile = (on: boolean): React.CSSProperties => ({ width: 58, height: 58, borderRadius: 14, overflow: "hidden", flexShrink: 0, position: "relative", outline: on ? "2px solid var(--i-up)" : "1px solid var(--i-line)", outlineOffset: on ? 2 : 0, boxShadow: on ? "0 0 18px color-mix(in srgb, var(--i-up) 35%, transparent)" : undefined, opacity: on ? 1 : 0.78, transition: "opacity .2s, outline-color .2s" });

  return (
    <Modal open={open} onClose={onClose} title={`Share this ${trade?.what || "trade"}`} sub="A picture you can post or send. Nothing leaves your device until you share it." width={900}
      footer={<>
        <button className="ink-btn-ghost" onClick={copy}><Copy className="w-3.5 h-3.5" /> Copy</button>
        <button className={canShare ? "ink-btn-ghost" : "ink-btn"} onClick={download}><Download className="w-3.5 h-3.5" /> Download</button>
        {canShare && <button className="ink-btn" onClick={share}><Share2 className="w-3.5 h-3.5" /> Share</button>}
      </>}>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_292px] rounded-[20px] transition-shadow" style={over ? { boxShadow: "0 0 0 2px var(--i-violet)" } : undefined}
        onDragOver={e => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files); } }}>
        <div className="min-w-0">
          <div className="flex items-center justify-center rounded-[20px] p-3 md:min-h-[456px]" style={{ background: "var(--i-well, rgb(0 0 0 / .25))" }}>
            <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
              className="block rounded-[14px]" aria-label="Preview of the picture"
              style={{ width: `min(100%, ${Math.round((430 * w) / h)}px)`, aspectRatio: `${w} / ${h}`, boxShadow: "0 24px 60px rgb(0 0 0 / .45), 0 0 0 1px var(--i-line)", cursor: photo ? "grab" : "default", touchAction: photo ? "none" : "auto" }} />
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-4 px-1 py-2" role="listbox" aria-label="Background">
            {SCENES.map(s => (
              <button key={s.id} type="button" role="option" aria-selected={prefs.bg === `scene:${s.id}`} title={s.name} aria-label={`Background: ${s.name}`} style={tile(prefs.bg === `scene:${s.id}`)} onClick={() => { set({ bg: `scene:${s.id}` }); play("tap"); }}>
                <SceneThumb id={s.id} pnl={trade?.pnl ?? 1} />
              </button>
            ))}
            {PRESETS.map(x => (
              <button key={x.id} type="button" role="option" aria-selected={prefs.bg === `preset:${x.id}`} title={x.name} aria-label={`Background: ${x.name}`} style={tile(prefs.bg === `preset:${x.id}`)} onClick={() => { set({ bg: `preset:${x.id}` }); play("tap"); }}>
                <img src={x.src} alt="" loading="lazy" className="w-full h-full object-cover" draggable={false} />
              </button>
            ))}
            {bgs.map((b, i) => (
              <div key={b.id} className="group" style={tile(ownId === b.id)}>
                <button type="button" role="option" aria-selected={ownId === b.id} aria-label={`Your picture ${i + 1}`} className="w-full h-full block" onClick={() => { set({ bg: `photo:${b.id}` }); play("tap"); }}>
                  <img src={b.url} alt="" className="w-full h-full object-cover" draggable={false} />
                </button>
                <button type="button" aria-label={`Remove your picture ${i + 1}`} title="Remove this picture" onClick={() => remove(b.id)}
                  className="absolute top-0.5 right-0.5 w-[18px] h-[18px] rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity" style={{ background: "rgb(0 0 0 / .75)", color: "#fff" }}><X className="w-3 h-3" /></button>
              </div>
            ))}
            <button type="button" title="Add your own pictures" aria-label="Add your own pictures" onClick={() => pick.current?.click()} className="flex flex-col items-center justify-center gap-0.5 ink-t3 hover:text-[var(--i-tx)] transition-colors" style={{ ...tile(false), opacity: 1, outline: "1px dashed var(--i-line-2, var(--i-line))" }}>
              <Plus className="w-4 h-4" /><span style={{ fontSize: 9.5 }}>Add</span>
            </button>
            <input ref={pick} type="file" accept="image/*" multiple className="hidden" onChange={e => { add(e.target.files); e.target.value = ""; }} />
          </div>
          <p className="text-[11.5px] ink-t3 px-1">{photo ? "Drag the preview to move the picture." : `Add up to ${MAX_BGS} pictures of your own: press Add, drop them here, or paste. They are saved to your account.`}</p>
        </div>

        <div className="space-y-4 min-w-0">
          <div>
            <div className="ink-label mb-2">Shape</div>
            <Seg<Shape> value={prefs.shape} onChange={v => set({ shape: v })} options={[["portrait", "Portrait"], ["square", "Square"], ["wide", "Wide"]] as const} />
          </div>
          <div>
            <div className="ink-label mb-2">Colour</div>
            <div className="flex items-center gap-2.5">
              {ACCENTS.map(a => {
                const on = prefs.accent === a.id;
                return <button key={a.id} type="button" title={a.name} aria-label={`Colour: ${a.name}`} aria-pressed={on} onClick={() => set({ accent: a.id })} className="w-7 h-7 rounded-full transition-transform hover:scale-110"
                  style={{ background: a.id === "auto" ? "linear-gradient(135deg, #3df0b0 50%, #ff6b6b 50%)" : a.id, outline: on ? "2px solid var(--i-tx)" : "1px solid var(--i-line)", outlineOffset: on ? 2 : 0 }} />;
              })}
            </div>
          </div>
          <div>
            <div className="ink-label mb-2">Picture</div>
            {photo && <label className="flex items-center gap-3 text-[12.5px] ink-t2 mb-2"><span className="w-[58px] shrink-0">Zoom</span><input type="range" min={1} max={3} step={0.02} value={pos.zoom} onChange={e => setPos({ zoom: Number(e.target.value) })} className="flex-1 min-w-0" style={{ accentColor: "var(--i-violet)" }} /></label>}
            <label className="flex items-center gap-3 text-[12.5px] ink-t2"><span className="w-[58px] shrink-0">Darken</span><input type="range" min={0} max={1} step={0.02} value={prefs.dim} onChange={e => set({ dim: Number(e.target.value) })} className="flex-1 min-w-0" style={{ accentColor: "var(--i-violet)" }} /></label>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2"><span className="ink-label">Line under the numbers</span><button className="ink-btn-ghost ink-btn-sm" onClick={suggest}><Shuffle className="w-3 h-3" /> Suggest</button></div>
            <input className="ink-input" value={caption} maxLength={70} onChange={e => setCaption(e.target.value)} placeholder="None" aria-label="Line under the numbers" />
          </div>
          <div>
            <div className="ink-label mb-2">Name on the card</div>
            <input className="ink-input" value={name} maxLength={28} onChange={e => set({ name: e.target.value })} placeholder="None" aria-label="Name on the card" />
          </div>
          <div className="space-y-3 pt-1">
            <Row title="Hide the dollar amount" hint="Shows R or ticks instead."><Toggle on={prefs.hideMoney} onChange={v => set({ hideMoney: v })} label="Hide the dollar amount" /></Row>
            <Row title={trade?.facts ? "Best and worst" : "Entry and exit"}><Toggle on={prefs.showPrices} onChange={v => set({ showPrices: v })} label="Show entry and exit" /></Row>
            <Row title="Date"><Toggle on={prefs.showDate} onChange={v => set({ showDate: v })} label="Show the date" /></Row>
          </div>
        </div>
      </div>
      {note && <div className="ink-well px-3.5 py-2.5 text-[12.5px] mt-4 flex items-center gap-2" role="status" style={note.ok ? undefined : { color: "var(--i-down)" }}>{note.ok && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--i-up)" }} />}{note.text}</div>}
    </Modal>
  );
}
