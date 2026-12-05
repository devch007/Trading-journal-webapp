import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Check, Search, Plus, Loader2 } from "lucide-react";
import { format } from "date-fns";
import type { FuturesTrade } from "../../types/database";
import { FEELING_NAMES, type TagKind } from "../../lib/futuresInsights";
import { TRADE_MISTAKES, EMOTION_OPTIONS } from "../../constants/futuresContracts";
import { EASE, money, tone, Seg, SideChip } from "./ui";

export type TagField = "tags" | "mistakes" | "emotions";
export interface TagRef { kind: TagKind; name: string }
export type OnTag = (ids: string[], field: TagField, value: string, add: boolean) => Promise<void>;

const HIDDEN = ["IMPORTED", "OCR"];
export const fieldOf = (k: TagKind): TagField => (k === "Tag" ? "tags" : k === "Mistake" ? "mistakes" : "emotions");
const feelingLabel = (e: string) => (FEELING_NAMES[e] ? `${e} ${FEELING_NAMES[e]}` : e);
/** The value stored on the trade for a tag shown on the page (feelings are stored as the emoji alone) */
export const rawOf = (r: TagRef) => (r.kind === "Feeling" ? Object.keys(FEELING_NAMES).find(e => feelingLabel(e) === r.name) ?? r.name : r.name);
const list = (t: FuturesTrade, f: TagField) => ((t[f] as string[] | undefined) || []);
export const hasTag = (t: FuturesTrade, r: TagRef) => list(t, fieldOf(r.kind)).includes(rawOf(r));
const byNewest = (a: FuturesTrade, b: FuturesTrade) => new Date(b.date).getTime() - new Date(a.date).getTime();

function Shell({ onClose, wide, children }: { onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [onClose]);
  return (
    <motion.div className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center sm:p-4 ink-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div initial={{ opacity: 0, y: 16, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.99 }} transition={{ duration: 0.32, ease: EASE }}
        className={`ink-overlay w-full ${wide ? "sm:max-w-[720px]" : "sm:max-w-[640px]"} max-h-[92vh] flex flex-col overflow-hidden rounded-b-none sm:rounded-b-[20px]`}>
        {children}
      </motion.div>
    </motion.div>
  );
}

/* ───────────────────────── One tag: its numbers and its trades ───────────────────────── */

export function TagDetail({ tag, trades, onClose, onOpen, onTag, onAddTrades }: {
  tag: TagRef; trades: FuturesTrade[]; onClose: () => void; onOpen: (t: FuturesTrade) => void; onTag: OnTag; onAddTrades: () => void;
}) {
  const rows = useMemo(() => trades.filter(t => hasTag(t, tag)).sort(byNewest), [trades, tag]);
  const [removing, setRemoving] = useState<string | null>(null);
  const net = rows.reduce((s, t) => s + t.pnl, 0);
  const wins = rows.filter(t => t.pnl > 0).length;
  const remove = async (id: string) => { setRemoving(id); try { await onTag([id], fieldOf(tag.kind), rawOf(tag), false); } catch { /* row stays */ } finally { setRemoving(null); } };
  const stats: [string, string, string?][] = [
    ["Trades", String(rows.length)],
    ["Win rate", rows.length ? `${Math.round((wins / rows.length) * 100)}%` : "—"],
    ["Per trade", rows.length ? money(net / rows.length, 0) : "—", rows.length ? tone(net) : ""],
    ["Net", money(net), tone(net)],
  ];
  return (
    <Shell onClose={onClose}>
      <div className="flex items-start justify-between px-6 pt-5 pb-4 shrink-0">
        <div className="min-w-0"><span className="ink-label">{tag.kind}</span><h2 className="text-[22px] mt-1 truncate">{tag.name}</h2></div>
        <button className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-4 gap-2 px-6 shrink-0">
        {stats.map(([l, v, c]) => <div key={l} className="ink-well px-3 py-2.5 min-w-0"><div className="text-[11px] ink-t3">{l}</div><div className={`text-[15px] ink-num mt-0.5 truncate ${c || ""}`}>{v}</div></div>)}
      </div>
      <div className="flex-1 overflow-y-auto ink-scroll px-6 py-4">
        {rows.length === 0 && <p className="text-[13px] ink-t3 py-10 text-center">No trades carry this tag in the selected period.</p>}
        <AnimatePresence initial={false}>
          {rows.map(t => (
            <motion.div key={t.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: removing === t.id ? 0.4 : 1 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }}
              className="group ink-row flex items-center gap-3 px-3 -mx-3 rounded-[10px] cursor-pointer" onClick={() => onOpen(t)}>
              <div className="flex-1 min-w-0 flex items-center gap-3 py-3">
                <span className="text-[12px] ink-t3 ink-tnum w-[92px] shrink-0">{format(new Date(t.date), "MMM d · HH:mm")}</span>
                <span className="text-[13px] w-[52px] shrink-0" style={{ fontWeight: 600 }}>{t.symbol}</span>
                <SideChip direction={t.direction} />
                <span className="text-[12px] ink-t3 ink-tnum hidden sm:inline">×{t.contracts}</span>
                <span className="flex-1" />
                <span className={`text-[13px] ink-num ${tone(t.pnl)}`}>{money(t.pnl)}</span>
              </div>
              <button className="ink-icon-btn opacity-50 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity" title="Remove this tag from the trade" aria-label="Remove tag from trade" disabled={removing != null} onClick={e => { e.stopPropagation(); remove(t.id); }}><X className="w-3.5 h-3.5" /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="flex items-center justify-between gap-2 px-6 py-4 border-t shrink-0" style={{ borderColor: "var(--i-line)" }}>
        <span className="text-[12px] ink-t3">Click a trade to open it.</span>
        <button className="ink-btn" onClick={onAddTrades}><Plus className="w-3.5 h-3.5" /> Add trades to this tag</button>
      </div>
    </Shell>
  );
}

/* ───────────────────────── Put a tag on trades ───────────────────────── */

const KINDS = [["Tag", "Tag"], ["Mistake", "Mistake"], ["Feeling", "Feeling"]] as const;

export function TagTradesModal({ trades, preset, onClose, onTag }: { trades: FuturesTrade[]; preset?: TagRef | null; onClose: () => void; onTag: OnTag }) {
  const [kind, setKind] = useState<TagKind>(preset?.kind || "Tag");
  const [value, setValue] = useState(preset ? rawOf(preset) : "");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = fieldOf(kind);
  const val = value.trim();

  const options = useMemo(() => {
    if (kind === "Feeling") return [...EMOTION_OPTIONS] as string[];
    const n = new Map<string, number>();
    trades.forEach(t => list(t, field).forEach(x => { if (x && !HIDDEN.includes(x.toUpperCase())) n.set(x, (n.get(x) || 0) + 1); }));
    const used = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    return kind === "Mistake" ? [...new Set([...used, ...TRADE_MISTAKES])] : used.slice(0, 14);
  }, [trades, kind, field]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...trades].sort(byNewest).filter(t => !s || t.symbol.toLowerCase().includes(s) || format(new Date(t.date), "MMM d EEE").toLowerCase().includes(s) || (t.setup || "").toLowerCase().includes(s));
  }, [trades, q]);
  const has = (t: FuturesTrade) => Boolean(val) && list(t, field).includes(val);
  const free = rows.filter(t => !has(t));
  const chosen = [...picked].filter(id => { const t = trades.find(x => x.id === id); return t && !has(t); });
  const allOn = free.length > 0 && free.every(t => picked.has(t.id));
  const toggle = (id: string) => setPicked(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const apply = async () => {
    if (!val || !chosen.length) return;
    setBusy(true); setFailed(false);
    try { await onTag(chosen, field, val, true); onClose(); } catch { setFailed(true); setBusy(false); }
  };

  const Box = ({ on, muted }: { on: boolean; muted?: boolean }) => (
    <span className="w-4 h-4 rounded-[5px] shrink-0 inline-flex items-center justify-center transition-colors" style={{ background: on ? (muted ? "var(--i-chip)" : "var(--i-cta)") : "transparent", border: `1px solid ${on && !muted ? "transparent" : "var(--i-line-2)"}`, color: muted ? "var(--i-tx-3)" : "var(--i-cta-tx)" }}>{on && <Check className="w-3 h-3" strokeWidth={3} />}</span>
  );

  return (
    <Shell onClose={onClose} wide>
      <div className="flex items-start justify-between px-6 pt-5 pb-4 shrink-0">
        <div><span className="ink-label">Tags</span><h2 className="text-[20px] mt-1">Tag your trades</h2></div>
        <button className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
      </div>

      <div className="px-6 pb-4 shrink-0 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <Seg value={kind} onChange={v => { setKind(v); setValue(""); }} options={KINDS} />
          {kind !== "Feeling" && <input className="ink-input flex-1" autoFocus={!preset} value={value} onChange={e => setValue(e.target.value)} placeholder={kind === "Tag" ? "Tag name, e.g. A+ setup" : "Mistake, e.g. Chased Price"} aria-label="Tag name" />}
        </div>
        {options.length > 0 && (
          <div className="flex flex-wrap gap-1.5 max-h-[84px] overflow-y-auto ink-scroll">
            {options.map(o => <button type="button" key={o} className={`ink-chip cursor-pointer ${val === o ? "ink-chip-on" : ""}`} onClick={() => setValue(val === o ? "" : o)}>{kind === "Feeling" ? feelingLabel(o) : o}</button>)}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-6 py-2.5 border-y shrink-0" style={{ borderColor: "var(--i-line)", background: "var(--i-raised)" }}>
        <button type="button" className="cursor-pointer inline-flex" aria-label="Select all" onClick={() => setPicked(allOn ? new Set() : new Set(free.map(t => t.id)))}><Box on={allOn} /></button>
        <span className="text-[12px] ink-t3 flex-1">{val ? "Pick the trades this goes on" : "Choose a tag first, then pick trades"}</span>
        <label className="relative"><Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ink-t3" /><input className="ink-input" style={{ paddingLeft: 30, width: 170, paddingTop: 6, paddingBottom: 6, fontSize: 12 }} placeholder="Symbol or date" value={q} onChange={e => setQ(e.target.value)} /></label>
      </div>

      <div className="flex-1 overflow-y-auto ink-scroll px-3 py-1.5 min-h-[180px]">
        {rows.length === 0 && <p className="text-[13px] ink-t3 py-10 text-center">No trades match.</p>}
        {rows.map(t => {
          const already = has(t); const on = already || picked.has(t.id);
          const chips = [...list(t, "tags").filter(x => !HIDDEN.includes(x.toUpperCase())), ...list(t, "mistakes"), ...list(t, "emotions").map(feelingLabel)];
          return (
            <button type="button" key={t.id} disabled={already} onClick={() => toggle(t.id)} className="ink-row w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-left cursor-pointer disabled:cursor-default" style={{ opacity: already ? 0.55 : 1 }}>
              <Box on={on} muted={already} />
              <span className="text-[12px] ink-t3 ink-tnum w-[92px] shrink-0">{format(new Date(t.date), "MMM d · HH:mm")}</span>
              <span className="text-[13px] w-[48px] shrink-0" style={{ fontWeight: 600 }}>{t.symbol}</span>
              <SideChip direction={t.direction} />
              <span className="flex-1 min-w-0 hidden sm:flex items-center gap-1 overflow-hidden">{chips.slice(0, 3).map(c => <span key={c} className="ink-chip truncate">{c}</span>)}{chips.length > 3 && <span className="text-[11px] ink-t4">+{chips.length - 3}</span>}</span>
              <span className="flex-1 sm:hidden" />
              <span className={`text-[13px] ink-num shrink-0 ${tone(t.pnl)}`}>{money(t.pnl)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 px-6 py-4 border-t shrink-0" style={{ borderColor: "var(--i-line)" }}>
        <span className="text-[12px] ink-t3">{failed ? <span className="ink-down">Couldn't save. Try again.</span> : <><span className="ink-tnum" style={{ color: "var(--i-tx)", fontWeight: 500 }}>{chosen.length}</span> selected</>}</span>
        <div className="flex items-center gap-2">
          <button className="ink-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="ink-btn" disabled={!val || chosen.length === 0 || busy} onClick={apply}>{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{val ? `Tag ${chosen.length} trade${chosen.length === 1 ? "" : "s"}` : "Tag trades"}</button>
        </div>
      </div>
    </Shell>
  );
}
