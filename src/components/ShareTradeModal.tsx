import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Share2, Shuffle } from "lucide-react";
import { Modal, Toggle } from "./futures/ui";
import { play } from "../lib/sound";
import { cardBlob, captionsFor, drawTradeCard, firstCaption, type ShareTrade } from "../lib/shareCard";

/** A picture of one trade, ready to post: pick the line, hide the money if you like, then share, copy or download */
export function ShareTradeModal({ trade, onClose }: { trade: ShareTrade | null; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [line, setLine] = useState(0);
  const [hideMoney, setHideMoney] = useState(false);
  const [showCaption, setShowCaption] = useState(true);
  const [note, setNote] = useState("");
  const lines = useMemo(() => (trade ? captionsFor(trade.pnl) : []), [trade]);

  useEffect(() => { if (trade) { setLine(firstCaption(trade.id, trade.pnl)); setNote(""); } }, [trade?.id]);

  useEffect(() => {
    if (!trade || !canvas.current) return;
    let live = true;
    const draw = () => { if (live && canvas.current) drawTradeCard(canvas.current, trade, { caption: lines[line % lines.length] || "", hideMoney, showCaption }); };
    draw();
    // Draw again once the app font is ready, so the picture matches the app
    const fonts = (document as any).fonts;
    if (fonts?.load) Promise.all([fonts.load('600 100px Geist'), fonts.load('400 30px Geist')]).then(draw).catch(() => {});
    return () => { live = false; };
  }, [trade, line, hideMoney, showCaption, lines]);

  const fileName = trade ? `tradex-${trade.symbol.toLowerCase()}-${trade.date.toISOString().slice(0, 10)}.png` : "trade.png";
  const blob = async () => (canvas.current ? cardBlob(canvas.current) : null);
  const say = (t: string, ok = true) => { setNote(t); play(ok ? "success" : "error"); };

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

  const file = async () => { const b = await blob(); return b ? new File([b], fileName, { type: "image/png" }) : null; };
  const canShare = typeof navigator !== "undefined" && !!(navigator as any).canShare && !!(navigator as any).share;
  const share = async () => {
    try {
      const f = await file();
      if (!f || !(navigator as any).canShare?.({ files: [f] })) return download();
      await (navigator as any).share({ files: [f], title: `${trade?.symbol} trade`, text: showCaption ? lines[line % lines.length] : undefined });
    } catch (e: any) { if (e?.name !== "AbortError") say("Sharing did not go through. Use Download instead.", false); }
  };

  return (
    <Modal open={!!trade} onClose={onClose} title="Share this trade" sub="A picture you can post or send. Nothing leaves your device until you share it." width={560}
      footer={<>
        <button className="ink-btn-ghost" onClick={copy}><Copy className="w-3.5 h-3.5" /> Copy</button>
        <button className={canShare ? "ink-btn-ghost" : "ink-btn"} onClick={download}><Download className="w-3.5 h-3.5" /> Download</button>
        {canShare && <button className="ink-btn" onClick={share}><Share2 className="w-3.5 h-3.5" /> Share</button>}
      </>}>
      <div className="flex justify-center">
        <canvas ref={canvas} className="block rounded-[18px]" style={{ width: "min(100%, 336px)", aspectRatio: "1080 / 1350", boxShadow: "0 24px 60px rgb(0 0 0 / .45), 0 0 0 1px var(--i-line)" }} aria-label="Preview of the picture" />
      </div>

      <div className="mt-5 space-y-3">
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
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px]" style={{ fontWeight: 500 }}>Hide the dollar amount</div>
            <div className="text-[12px] ink-t3">Shows R or ticks instead, so your size stays private.</div>
          </div>
          <Toggle on={hideMoney} onChange={setHideMoney} label="Hide the dollar amount" />
        </div>
      </div>
      {note && <div className="ink-well px-3.5 py-2.5 text-[12.5px] mt-4 flex items-center gap-2" role="status"><Check className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--i-up)" }} />{note}</div>}
    </Modal>
  );
}
