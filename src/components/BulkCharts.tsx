import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ImagePlus, UploadCloud, X } from 'lucide-react';
import { format } from 'date-fns';
import { EASE, Modal, Seg, SideChip, money } from './futures/ui';
import { shrinkImage } from '../lib/imageShrink';
import { dayOptions, fillSlots, orderFiles, type Shot } from '../lib/screenshots';

type Src = 'cfd' | 'futures';

/**
 * Add chart pictures to many trades at once. Drop all the screenshots together
 * and they go to the trades in time order: first picture, earliest trade.
 * `since` (ms) offers "Just imported": the trades added to the journal from that moment on.
 */
export function BulkCharts({ open, onClose, trades, save, market: startMarket, since, cfdUnavailable }: {
  open: boolean; onClose: (saved: number) => void; trades: Shot[];
  save: (src: Src, id: string, picture: string) => Promise<string | null>;
  market?: Src; since?: number; cfdUnavailable?: boolean;
}) {
  const [market, setMarket] = useState<Src>(startMarket || 'futures');
  const [scope, setScope] = useState('');
  const [pics, setPics] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState<{ done: number; of: number } | null>(null);
  const savedCount = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const one = useRef<{ el: HTMLInputElement | null; id: string }>({ el: null, id: '' });

  const inMarket = useMemo(() => trades.filter(t => t.src === market), [trades, market]);
  const fresh = useMemo(() => (since ? inMarket.filter(t => t.addedAt >= since - 5000) : []), [inMarket, since]);
  const days = useMemo(() => dayOptions(inMarket), [inMarket]);

  // Opens on the trades just imported when there are any, otherwise on the latest day
  useEffect(() => {
    if (!open) return;
    const m = startMarket || (trades.some(t => t.src === 'futures') ? 'futures' : 'cfd');
    setMarket(m); setPics({}); setFailed({}); setNote(null); setSaving(null); savedCount.current = 0;
    setScope('');
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const ok = scope === 'new' ? fresh.length > 0 : days.some(d => d.value === scope);
    if (!ok) setScope(fresh.length ? 'new' : days[0]?.value || '');
  }, [open, scope, fresh.length, days]);

  const rows = useMemo(() => (scope === 'new' ? fresh : inMarket.filter(t => format(t.at, 'yyyy-MM-dd') === scope)), [scope, fresh, inMarket]);
  const filled = rows.filter(r => pics[r.id]).length;

  const place = async (files: File[], onto?: string) => {
    const images = orderFiles(files.filter(f => f.type.startsWith('image/')));
    if (!images.length || saving) return;
    setReading(true); setNote(null);
    const targets = onto ? { ids: [onto], left: Math.max(0, images.length - 1) } : fillSlots(rows.map(r => r.id), new Set(Object.keys(pics)), images.length);
    const next: Record<string, string> = {};
    let unread = 0;
    for (let i = 0; i < targets.ids.length; i++) {
      try { next[targets.ids[i]] = await shrinkImage(images[i]); } catch { unread++; }
    }
    setPics(p => ({ ...p, ...next }));
    setFailed(f => { const c = { ...f }; targets.ids.forEach(id => delete c[id]); return c; });
    setReading(false);
    const lines = [
      targets.left > 0 && `${targets.left} ${targets.left === 1 ? 'picture was' : 'pictures were'} left over: every trade here already has one.`,
      unread > 0 && `${unread} ${unread === 1 ? 'picture' : 'pictures'} could not be read.`,
    ].filter(Boolean);
    setNote(lines.length ? lines.join(' ') : null);
  };

  // Paste a screenshot straight from the clipboard: it goes to the next trade without one
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); place(files); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const clear = (id: string) => setPics(p => { const c = { ...p }; delete c[id]; return c; });
  // Dragging one trade's picture onto another swaps them
  const swap = (from: string, to: string) => setPics(p => { const c = { ...p }; const a = c[from], b = c[to]; if (b) c[from] = b; else delete c[from]; if (a) c[to] = a; return c; });

  const run = async () => {
    const todo = rows.filter(r => pics[r.id]);
    if (!todo.length || saving) return;
    setSaving({ done: 0, of: todo.length }); setNote(null);
    const errors: Record<string, string> = {};
    for (let i = 0; i < todo.length; i++) {
      const r = todo[i];
      const error = await save(r.src, r.rawId, pics[r.id]);
      if (error) errors[r.id] = error; else { savedCount.current++; clear(r.id); }
      setSaving({ done: i + 1, of: todo.length });
    }
    setSaving(null); setFailed(errors);
    const bad = Object.keys(errors).length;
    if (bad) setNote(`${bad} ${bad === 1 ? 'chart was' : 'charts were'} not saved: ${Object.values(errors)[0]}`);
    else onClose(savedCount.current);
  };

  const dropHandlers = (id: string | null) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(id ?? 'all'); },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); e.stopPropagation(); setOver(null);
      const from = e.dataTransfer.getData('text/x-tradex-row');
      if (from && id) { if (from !== id) swap(from, id); return; }
      place([...e.dataTransfer.files], id || undefined);
    },
  });

  const busy = !!saving || reading;
  return (
    <Modal open={open} onClose={() => { if (!saving) onClose(savedCount.current); }} width={720} title="Add charts to your trades"
      sub="Drop all your screenshots at once. They go to the trades in time order: first picture, earliest trade."
      footer={<>
        <span className="mr-auto text-[12.5px] ink-t3 tabular-nums">{saving ? `Saving ${Math.min(saving.done + 1, saving.of)} of ${saving.of}…` : rows.length ? `${filled} of ${rows.length} ${rows.length === 1 ? 'trade has' : 'trades have'} a picture` : ''}</span>
        <button className="ink-btn-ghost" onClick={() => onClose(savedCount.current)} disabled={!!saving}>{savedCount.current ? 'Close' : 'Cancel'}</button>
        <button className="ink-btn" onClick={run} disabled={busy || filled === 0}><Check className="w-3.5 h-3.5" /> {saving ? 'Saving…' : filled ? `Save ${filled} ${filled === 1 ? 'chart' : 'charts'}` : 'Save charts'}</button>
      </>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {!startMarket && <Seg<Src> value={market} onChange={m => { if (!busy) { setMarket(m); setPics({}); setFailed({}); setNote(null); setScope(''); } }} options={[['futures', 'Futures'], ['cfd', 'CFD']]} />}
          <select className="ink-input" style={{ width: 'auto', minWidth: 220, height: 36, paddingTop: 0, paddingBottom: 0 }} value={scope} disabled={busy} aria-label="Which trades"
            onChange={e => { setScope(e.target.value); setPics({}); setFailed({}); setNote(null); }}>
            {fresh.length > 0 && <option value="new">Just imported ({fresh.length})</option>}
            {days.map(d => <option key={d.value} value={d.value}>{d.label} ({d.n} without a chart)</option>)}
            {!fresh.length && !days.length && <option value="">No trades</option>}
          </select>
        </div>

        {market === 'cfd' && cfdUnavailable && <div className="ink-note" data-tone="warn"><i />CFD charts cannot be saved yet: run the migration file 20261212_trades_proof.sql in Supabase first.</div>}

        {rows.length === 0 ? (
          <div className="ink-well px-5 py-8 text-center text-[13px] ink-t3">Every {market === 'cfd' ? 'CFD' : 'futures'} trade already has a chart, or there are no trades yet.</div>
        ) : (
          <>
            <div {...dropHandlers(null)} role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
              className="rounded-[14px] border border-dashed px-5 py-6 text-center cursor-pointer transition-colors"
              style={{ borderColor: over === 'all' ? 'var(--i-violet)' : 'var(--i-line-2)', background: over === 'all' ? 'color-mix(in srgb, var(--i-violet) 8%, transparent)' : 'var(--i-raised)' }}>
              <UploadCloud className="w-5 h-5 mx-auto" style={{ color: 'var(--i-violet)' }} />
              <div className="text-[13.5px] mt-2" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{reading ? 'Reading your pictures…' : filled === rows.length ? 'Every trade here has a picture' : rows.length - filled === 1 ? 'Drop a screenshot here, or click to choose' : `Drop up to ${rows.length - filled} screenshots here, or click to choose`}</div>
              <div className="text-[12px] ink-t3 mt-1">You can also paste one with Ctrl+V. Wrong trade? Drag a picture onto another row to swap.</div>
            </div>
              <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => { place([...(e.target.files || [])]); e.target.value = ''; }} />
              <input ref={el => { one.current.el = el; }} type="file" accept="image/*" hidden onChange={e => { place([...(e.target.files || [])], one.current.id); e.target.value = ''; }} />

            {note && <div className="ink-note" data-tone="warn"><i />{note}</div>}

            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {rows.map((r, i) => (
                  <motion.div key={r.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginTop: 0 }} transition={{ duration: 0.3, ease: EASE, delay: Math.min(i, 8) * 0.025 }}
                    {...dropHandlers(r.id)} className="ink-well flex items-center gap-3 pl-3.5 pr-2.5 py-2.5 transition-colors"
                    style={over === r.id ? { borderColor: 'var(--i-violet)' } : failed[r.id] ? { borderColor: 'color-mix(in srgb, var(--i-down) 40%, transparent)' } : undefined}>
                    <span className="w-5 text-[11.5px] ink-t4 tabular-nums shrink-0">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2"><span className="text-[13.5px] truncate" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{r.symbol}</span><SideChip direction={r.long ? 'LONG' : 'SHORT'} /></div>
                      <div className="text-[11.5px] ink-t3 mt-0.5 truncate tabular-nums">{format(r.at, scope === 'new' ? 'd MMM, HH:mm' : 'HH:mm')}{r.size ? ` · ${r.size}` : ''}{r.account ? ` · ${r.account}` : ''}</div>
                    </div>
                    <span className={`text-[13px] tabular-nums shrink-0 ${r.pnl > 0 ? 'ink-up' : r.pnl < 0 ? 'ink-down' : ''}`} style={{ fontWeight: 500 }}>{money(r.pnl)}</span>
                    {pics[r.id] ? (
                      <div className="relative shrink-0 group" draggable onDragStart={e => { e.dataTransfer.setData('text/x-tradex-row', r.id); e.dataTransfer.effectAllowed = 'move'; }} title="Drag onto another trade to swap">
                        <img src={pics[r.id]} alt={`Chart chosen for ${r.symbol}`} className="w-[104px] h-[62px] object-cover rounded-lg border cursor-grab" style={{ borderColor: 'var(--i-line-2)' }} draggable={false} />
                        {!saving && <button onClick={() => clear(r.id)} aria-label={`Take the picture off the ${r.symbol} trade`} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center cursor-pointer" style={{ background: 'var(--i-tx)', color: 'var(--i-bg)' }}><X className="w-3 h-3" /></button>}
                      </div>
                    ) : (
                      <button onClick={() => { one.current.id = r.id; one.current.el?.click(); }} disabled={busy} aria-label={`Choose a picture for the ${r.symbol} trade`}
                        className="w-[104px] h-[62px] shrink-0 rounded-lg border border-dashed flex flex-col items-center justify-center gap-1 text-[11px] ink-t4 cursor-pointer hover:text-[var(--i-tx-2)] transition-colors" style={{ borderColor: 'var(--i-line-2)' }}>
                        <ImagePlus className="w-3.5 h-3.5" />Add
                      </button>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
