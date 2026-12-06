import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, ImagePlus, Share2, Shuffle, X } from "lucide-react";
import { Modal, Seg, Toggle } from "./futures/ui";
import { play } from "../lib/sound";
import { cardBlob, captionsFor, drawPoster, drawTradeCard, firstCaption, posterLinesFor, type ShareTrade } from "../lib/shareCard";

type Style = "poster" | "card";
const STYLE_KEY = "tradex_share_style", BG_KEY = "tradex_share_bg";

/** Shrink a chosen photo so it can be kept in this browser and drawn quickly */
function shrink(file: File): Promise<string> {
  return new Promise((done, fail) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1440 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      done(c.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error("unreadable")); };
    img.src = url;
  });
}

/** A picture of one trade, ready to post: pick the look and the words, then share, copy or download */
export function ShareTradeModal({ trade, onClose }: { trade: ShareTrade | null; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [style, setStyleState] = useState<Style>(() => (localStorage.getItem(STYLE_KEY) === "card" ? "card" : "poster"));
  const setStyle = (v: Style) => { setStyleState(v); try { localStorage.setItem(STYLE_KEY, v); } catch { /* not kept */ } };
  const [line, setLine] = useState(0);
  const [headline, setHeadline] = useState("");
  const [hideMoney, setHideMoney] = useState(false);
  const [showCaption, setShowCaption] = useState(true);
  const [bgUrl, setBgUrl] = useState<string>(() => { try { return localStorage.getItem(BG_KEY) || ""; } catch { return ""; } });
  const [bg, setBg] = useState<HTMLImageElement | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const lines = useMemo(() => (trade ? captionsFor(trade.pnl) : []), [trade]);
  const posterLines = useMemo(() => (trade ? posterLinesFor(trade.pnl) : []), [trade]);

  useEffect(() => {
    if (!trade) return;
    const first = firstCaption(trade.id, trade.pnl);
    setLine(first); setHeadline(posterLines[first % posterLines.length] || ""); setNote(null);
  }, [trade?.id]);

  // The chosen backdrop, loaded once
  useEffect(() => {
    if (!bgUrl) { setBg(null); return; }
    const img = new Image();
    img.onload = () => setBg(img);
    img.onerror = () => setBg(null);
    img.src = bgUrl;
  }, [bgUrl]);

  useEffect(() => {
    if (!trade || !canvas.current) return;
    let live = true;
    const draw = () => {
      if (!live || !canvas.current) return;
      if (style === "poster") drawPoster(canvas.current, trade, { headline, hideMoney, bg, bgW: bg?.naturalWidth, bgH: bg?.naturalHeight });
      else drawTradeCard(canvas.current, trade, { caption: lines[line % lines.length] || "", hideMoney, showCaption });
    };
    draw();
    // Draw again once the app font is ready, so the picture matches the app
    const fonts = (document as any).fonts;
    if (fonts?.load) Promise.all([fonts.load("600 100px Geist"), fonts.load("400 30px Geist"), fonts.load("italic 800 80px Geist")]).then(draw).catch(() => {});
    return () => { live = false; };
  }, [trade, style, line, headline, hideMoney, showCaption, lines, bg]);

  const fileName = trade ? `tradex-${trade.symbol.toLowerCase()}-${trade.date.toISOString().slice(0, 10)}.png` : "trade.png";
  const blob = async () => (canvas.current ? cardBlob(canvas.current) : null);
  const say = (text: string, ok = true) => { setNote({ text, ok }); play(ok ? "success" : "error"); };

  const choose = async (f?: File | null) => {
    if (!f) return;
    try {
      const url = await shrink(f);
      setBgUrl(url);
      try { localStorage.setItem(BG_KEY, url); } catch { /* too large to keep: used for this session only */ }
    } catch { say("That file is not a picture this browser can read.", false); }
  };
  const clearBg = () => { setBgUrl(""); try { localStorage.removeItem(BG_KEY); } catch { /* nothing kept */ } };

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
      await (navigator as any).share({ files: [f], title: `${trade?.symbol} trade` });
    } catch (e: any) { if (e?.name !== "AbortError") say("Sharing did not go through. Use Download instead.", false); }
  };

  const nextPoster = () => { const i = (posterLines.indexOf(headline) + 1) % posterLines.length; setHeadline(posterLines[i]); play("tap"); };

  return (
    <Modal open={!!trade} onClose={onClose} title="Share this trade" sub="A picture you can post or send. Nothing leaves your device until you share it." width={580}
      footer={<>
        <button className="ink-btn-ghost" onClick={copy}><Copy className="w-3.5 h-3.5" /> Copy</button>
        <button className={canShare ? "ink-btn-ghost" : "ink-btn"} onClick={download}><Download className="w-3.5 h-3.5" /> Download</button>
        {canShare && <button className="ink-btn" onClick={share}><Share2 className="w-3.5 h-3.5" /> Share</button>}
      </>}>
      <div className="flex justify-center mb-4"><Seg<Style> value={style} onChange={setStyle} options={[["poster", "Poster"], ["card", "Card"]] as const} /></div>
      <div className="flex justify-center">
        <canvas ref={canvas} className="block rounded-[18px]" style={{ width: style === "poster" ? "min(100%, 400px)" : "min(100%, 320px)", aspectRatio: style === "poster" ? "1 / 1" : "1080 / 1350", boxShadow: "0 24px 60px rgb(0 0 0 / .45), 0 0 0 1px var(--i-line)" }} aria-label="Preview of the picture" />
      </div>

      <div className="mt-5 space-y-3.5">
        {style === "poster" ? (<>
          <div>
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <span className="text-[13px]" style={{ fontWeight: 500 }}>Headline</span>
              <button className="ink-btn-ghost ink-btn-sm" onClick={nextPoster}><Shuffle className="w-3 h-3" /> Another</button>
            </div>
            <input className="ink-input" value={headline} maxLength={48} onChange={e => setHeadline(e.target.value)} placeholder="Another Disciplined Trade" aria-label="Headline on the picture" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px]" style={{ fontWeight: 500 }}>Background</div>
              <div className="text-[12px] ink-t3">{bgUrl ? "Your photo. Kept in this browser for next time." : "The coach, raising a glass. Or use a photo of your own."}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {bgUrl && <button className="ink-btn-ghost ink-btn-sm" onClick={clearBg}><X className="w-3 h-3" /> Remove</button>}
              <button className="ink-btn-ghost ink-btn-sm" onClick={() => pick.current?.click()}><ImagePlus className="w-3 h-3" /> {bgUrl ? "Change" : "Your photo"}</button>
              <input ref={pick} type="file" accept="image/*" className="hidden" onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>
        </>) : (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px]" style={{ fontWeight: 500 }}>Coach line</div>
              <div className="text-[12px] ink-t3 truncate">{showCaption ? lines[line % lines.length] : "Hidden"}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {showCaption && <button className="ink-btn-ghost ink-btn-sm" onClick={() => { setLine(l => (l + 1) % lines.length); play("tap"); }}><Shuffle className="w-3 h-3" /> Another</button>}
              <Toggle on={showCaption} onChange={setShowCaption} label="Show the coach line" />
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px]" style={{ fontWeight: 500 }}>Hide the dollar amount</div>
            <div className="text-[12px] ink-t3">Shows R or ticks instead, so your size stays private.</div>
          </div>
          <Toggle on={hideMoney} onChange={setHideMoney} label="Hide the dollar amount" />
        </div>
      </div>
      {note && <div className="ink-well px-3.5 py-2.5 text-[12.5px] mt-4 flex items-center gap-2" role="status" style={note.ok ? undefined : { color: "var(--i-down)" }}>{note.ok && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--i-up)" }} />}{note.text}</div>}
    </Modal>
  );
}
