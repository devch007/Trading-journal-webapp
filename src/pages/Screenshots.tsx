import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ImageOff, ImagePlus, Sparkles, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import '../styles/ink.css';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { useFuturesAccounts } from '../hooks/useFuturesAccounts';
import { useAccountContext } from '../contexts/AccountContext';
import { useAuth } from '../contexts/AuthContext';
import { loadProof, useProofIndex } from '../hooks/useScreenshots';
import { EASE, Empty, Modal, PageHeader, Seg, SideChip, money } from '../components/futures/ui';
import { ShotViewer } from '../components/ShotViewer';
import { BulkCharts } from '../components/BulkCharts';
import { accountOptions, buildShots, filterShots, monthOptions, withoutChart, type Market, type Outcome, type Shot } from '../lib/screenshots';

const PAGE = 12;
const signedMoney = (v: number) => money(v);

/** One chart in the grid. The picture is fetched when the card first comes near the screen. */
function ShotCard({ shot, i, onOpen, onAsk, onRemove }: { shot: Shot; i: number; onOpen: () => void; onAsk: () => void; onRemove: () => void }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const start = () => loadProof(shot.src, shot.rawId).then(p => { if (live) setSrc(p); });
    const node = el.current;
    if (!node || typeof IntersectionObserver === 'undefined') { start(); return () => { live = false; }; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '300px' });
    io.observe(node);
    return () => { live = false; io.disconnect(); };
  }, [shot.id]);

  return (
    <motion.div ref={el} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE, delay: Math.min(i % PAGE, 8) * 0.04 }} className="ink-card ink-lift overflow-hidden group flex flex-col">
      <button onClick={onOpen} aria-label={`Open the chart for ${shot.symbol}, ${format(shot.at, 'd MMM yyyy')}`} className="relative block w-full aspect-[16/10] overflow-hidden cursor-zoom-in" style={{ background: 'var(--i-raised)' }}>
        {src === undefined ? <div className="ink-skel absolute inset-0" style={{ borderRadius: 0 }} />
          : src ? <motion.img src={src} alt="" loading="lazy" initial={{ opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }} className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.035]" />
          : <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-[12px] ink-t4"><ImageOff className="w-4 h-4" />Picture not available</div>}
        <span className="absolute top-2.5 left-2.5 text-[10.5px] px-2 py-1 rounded-md" style={{ background: 'rgb(0 0 0 / .6)', color: '#fff', backdropFilter: 'blur(6px)', fontWeight: 500 }}>{shot.src === 'cfd' ? 'CFD' : 'Futures'}</span>
        <span className="absolute top-2.5 right-2.5 text-[12px] px-2 py-1 rounded-md tabular-nums" style={{ background: 'rgb(0 0 0 / .66)', color: shot.pnl > 0 ? '#34e2a0' : shot.pnl < 0 ? '#ff7a70' : '#fff', backdropFilter: 'blur(6px)', fontWeight: 600 }}>{signedMoney(shot.pnl)}</span>
      </button>
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="text-[14px] truncate" style={{ color: 'var(--i-tx)', fontWeight: 500 }}>{shot.symbol}</span><SideChip direction={shot.long ? 'LONG' : 'SHORT'} /></div>
          <div className="text-[11.5px] ink-t3 mt-1 truncate">{format(shot.at, 'd MMM yyyy')} · {shot.account || 'No account'}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button className="ink-icon-btn" onClick={onRemove} aria-label={`Remove the chart from the ${shot.symbol} trade`} title="Remove chart"><Trash2 className="w-3.5 h-3.5" /></button>
          <button className="ink-btn-ghost ink-btn-sm" onClick={onAsk}><Sparkles className="w-3 h-3" style={{ color: 'var(--i-violet)' }} /> Ask coach</button>
        </div>
      </div>
    </motion.div>
  );
}

/** Chart Room: every chart picture saved with a trade, in one place */
export function Screenshots() {
  const { user, userProfile } = useAuth() as any;
  const { trades: cfd, loading: cfdLoading } = useTrades();
  const { trades: fut, dailyJournals, loading: futLoading } = useFuturesTrades();
  const { accounts: cfdAccounts } = useAccountContext();
  const { accounts: futAccounts } = useFuturesAccounts();
  const index = useProofIndex();
  const name = (userProfile?.displayName || userProfile?.fullName || user?.email?.split('@')[0] || 'trader').split(' ')[0];
  const data = useMemo(() => ({ cfd, fut, journals: dailyJournals, cfdAccounts, futAccounts, name }), [cfd, fut, dailyJournals, cfdAccounts, futAccounts, name]);

  const [market, setMarket] = useState<Market>('all');
  const [account, setAccount] = useState('all');
  const [outcome, setOutcome] = useState<Outcome>('all');
  const [month, setMonth] = useState('all');
  const [removing, setRemoving] = useState<Shot | null>(null);
  const [removeState, setRemoveState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [more, setMore] = useState(PAGE);
  const [open, setOpen] = useState<{ i: number; ask: boolean } | null>(null);

  const all = useMemo(() => buildShots(data, index), [data, index.cfd, index.fut]);
  const missing = useMemo(() => withoutChart(data, index), [data, index.cfd, index.fut]);
  // The add window, opened from the button here or straight after an import (/charts?add=futures&since=...)
  const [adding, setAdding] = useState<{ market?: 'cfd' | 'futures'; since?: number } | null>(null);
  const [added, setAdded] = useState(0);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const m = params.get('add');
    if (!m || index.loading) return;
    setAdding({ market: m === 'cfd' || m === 'futures' ? m : undefined, since: Number(params.get('since')) || undefined });
    setParams({}, { replace: true });
  }, [params, index.loading]);
  const accounts = useMemo(() => accountOptions(all, market), [all, market]);
  // An account picked under one market does not carry over to the other
  useEffect(() => { if (account !== 'all' && !accounts.some(a => a.value === account)) setAccount('all'); }, [accounts, account]);
  const months = useMemo(() => monthOptions(all, market), [all, market]);
  useEffect(() => { if (month !== 'all' && !months.some(m => m.value === month)) setMonth('all'); }, [months, month]);
  const shown = useMemo(() => filterShots(all, { market, account, outcome, month }), [all, market, account, outcome, month]);
  useEffect(() => { setMore(PAGE); }, [market, account, outcome, month]);
  // After a chart is removed the open window moves to the next one, or closes when none are left
  useEffect(() => { if (open && open.i >= shown.length) setOpen(shown.length ? { i: shown.length - 1, ask: false } : null); }, [shown.length, open]);

  const askRemove = (s: Shot) => { setRemoveState({ busy: false, error: null }); setRemoving(s); };
  const confirmRemove = async () => {
    if (!removing || removeState.busy) return;
    setRemoveState({ busy: true, error: null });
    const error = await index.remove(removing.src, removing.rawId);
    setRemoveState({ busy: false, error });
    if (!error) setRemoving(null);
  };

  const net = shown.reduce((s, t) => s + t.pnl, 0);
  const wins = shown.filter(t => t.pnl > 0).length;
  const count = (m: Market) => (m === 'all' ? all.length : all.filter(s => s.src === m).length);
  const loading = index.loading || cfdLoading || futLoading;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Chart Room" sub="Every chart you saved with a trade">
          <button className="ink-btn" onClick={() => setAdding({})} disabled={index.loading}><ImagePlus className="w-3.5 h-3.5" /><span className="hidden sm:inline">Add charts</span><span className="sm:hidden">Add</span></button>
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <main className="ink-page space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Seg<Market> value={market} onChange={setMarket} options={[['all', `All ${count('all') || ''}`.trim()], ['cfd', `CFD ${count('cfd') || ''}`.trim()], ['futures', `Futures ${count('futures') || ''}`.trim()]]} />
            <select className="ink-input" style={{ width: 'auto', minWidth: 170, maxWidth: 260, height: 36, paddingTop: 0, paddingBottom: 0 }} value={account} onChange={e => setAccount(e.target.value)} aria-label="Account">
              <option value="all">All accounts</option>
              {accounts.map(a => <option key={a.value} value={a.value}>{a.label} ({a.n})</option>)}
            </select>
            <select className="ink-input" style={{ width: 'auto', minWidth: 150, maxWidth: 220, height: 36, paddingTop: 0, paddingBottom: 0 }} value={month} onChange={e => setMonth(e.target.value)} aria-label="Month">
              <option value="all">All months</option>
              {months.map(m => <option key={m.value} value={m.value}>{m.label} ({m.n})</option>)}
            </select>
            <Seg<Outcome> value={outcome} onChange={setOutcome} options={[['all', 'All'], ['win', 'Wins'], ['loss', 'Losses']]} />
            {shown.length > 0 && (
              <div className="ml-auto text-[12.5px] ink-t3 tabular-nums">
                {shown.length} {shown.length === 1 ? 'chart' : 'charts'} · {wins} won · <span className={net > 0 ? 'ink-up' : net < 0 ? 'ink-down' : ''} style={{ fontWeight: 500 }}>{signedMoney(net)}</span>
              </div>
            )}
          </div>

          {added > 0 && <div className="ink-note" data-tone="good" role="status"><i />{added} {added === 1 ? 'chart' : 'charts'} added to your trades.</div>}
          {index.cfdUnavailable && <div className="ink-note" data-tone="warn"><i />CFD charts cannot be saved yet: this database is missing the chart column. Run the migration file 20261212_trades_proof.sql in Supabase, then add charts to your CFD trades.</div>}
          {index.error && <div className="ink-note" data-tone="warn"><i />Some charts could not be listed: {index.error}</div>}

          {loading && all.length === 0 ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{[0, 1, 2, 3, 4, 5].map(k => <div key={k} className="ink-card overflow-hidden"><div className="ink-skel aspect-[16/10]" style={{ borderRadius: 0 }} /><div className="p-4"><div className="ink-skel h-3.5 w-24" /><div className="ink-skel h-3 w-36 mt-2" /></div></div>)}</div>
          ) : all.length === 0 ? (
            <div className="ink-card"><Empty title="No charts yet" action={<button className="ink-btn" onClick={() => setAdding({})}><ImagePlus className="w-3.5 h-3.5" /> Add charts</button>}>Add your screenshots to several trades at once, or open one trade and add its chart. Every chart you save shows up here, with the trade's result next to it.</Empty></div>
          ) : shown.length === 0 ? (
            <div className="ink-card"><Empty title="Nothing matches these filters" action={<button className="ink-btn-ghost" onClick={() => { setMarket('all'); setAccount('all'); setOutcome('all'); setMonth('all'); }}>Clear filters</button>}>Try another market, account, month or result.</Empty></div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {shown.slice(0, more).map((s, i) => <ShotCard key={s.id} shot={s} i={i} onOpen={() => setOpen({ i, ask: false })} onAsk={() => setOpen({ i, ask: true })} onRemove={() => askRemove(s)} />)}
              </div>
              {shown.length > more && <div className="flex justify-center pt-1"><button className="ink-btn-ghost" onClick={() => setMore(m => m + PAGE)}>Show {Math.min(PAGE, shown.length - more)} more</button></div>}
            </>
          )}
        </main>

        {open && <ShotViewer shots={shown} index={open.i} ask={open.ask} data={data} onIndex={i => setOpen({ i, ask: false })} onClose={() => setOpen(null)} onRemove={askRemove} paused={!!removing} />}

        <BulkCharts open={!!adding} trades={missing} save={index.save} market={adding?.market} since={adding?.since} cfdUnavailable={index.cfdUnavailable}
          onClose={n => { setAdding(null); if (n > 0) setAdded(n); }} />

        <Modal open={!!removing} onClose={() => { if (!removeState.busy) setRemoving(null); }} title="Remove this chart?" width={420}
          sub={removing ? `${removing.symbol} · ${format(removing.at, 'd MMM yyyy')} · ${money(removing.pnl)}` : undefined}
          footer={<><button className="ink-btn-ghost" onClick={() => setRemoving(null)} disabled={removeState.busy}>Keep it</button><button className="ink-btn" style={{ background: 'var(--i-down)', color: '#fff' }} onClick={confirmRemove} disabled={removeState.busy}><Trash2 className="w-3.5 h-3.5" /> {removeState.busy ? 'Removing…' : 'Remove chart'}</button></>}>
          <p className="text-[13px] ink-t2 leading-relaxed">Only the picture is deleted. The trade and its numbers stay in your journal. This cannot be undone.</p>
          {removeState.error && <div className="ink-note mt-3" data-tone="warn"><i />The chart was not removed: {removeState.error}</div>}
        </Modal>
      </div>
    </MotionConfig>
  );
}
