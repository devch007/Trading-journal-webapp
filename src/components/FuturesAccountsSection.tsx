import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, CheckCircle2, Pencil, Plus, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { useFuturesAccounts } from '../hooks/useFuturesAccounts';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { useFuturesAccountStatus } from '../hooks/useFuturesAccountStatus';
import { accountRisk, type FuturesAccount, type RiskStatus } from '../lib/futuresAccounts';
import { AccountModal } from './futures/AccountUI';
import { Modal, Rise, CountUp, money, tone, grad, EASE } from './futures/ui';
import { play } from '../lib/sound';

const UP = 'var(--i-up)', DOWN = 'var(--i-down)', WARN = 'var(--i-warn)';
const usd = (v: number, digits = 2) => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const RISK: Record<RiskStatus, { label: string; chip: string }> = {
  ok: { label: 'Within limits', chip: 'ink-chip-up' }, warn: { label: 'Close to a limit', chip: '' },
  daily: { label: 'Daily limit hit', chip: 'ink-chip-down' }, breached: { label: 'Drawdown breached', chip: 'ink-chip-down' },
};
const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
const onKey = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(); } };

/** How much of an allowance is left: green with room, amber when close, red when gone */
function RoomBar({ label, left, of, note }: { label: string; left: number; of: number; note: string }) {
  const frac = of > 0 ? Math.max(0, Math.min(1, left / of)) : 0;
  const col = frac <= 0.25 ? DOWN : frac <= 0.5 ? WARN : UP;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-[12px] ink-t3">{label}</span>
        <span className="text-[12px] ink-tnum ink-t2"><span style={{ color: frac <= 0.5 ? col : undefined }}>{left <= 0 ? 'None left' : `${usd(left, 0)} left`}</span> · {note}</span>
      </div>
      <div className="ink-track"><motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${frac * 100}%` }} transition={{ duration: 0.4, ease: EASE }} style={{ background: grad(col, 'right') }} /></div>
    </div>
  );
}

/** Futures accounts on the Accounts page: balances and limits, with pass, fail, restore and delete */
export function FuturesAccountsSection() {
  const navigate = useNavigate();
  const { accounts, select, addAccount, updateAccount, deleteAccount } = useFuturesAccounts();
  const { trades } = useFuturesTrades();
  const { closed, mark } = useFuturesAccountStatus();
  const [modal, setModal] = useState<{ open: boolean; account: FuturesAccount | null }>({ open: false, account: null });
  const [deleting, setDeleting] = useState<FuturesAccount | null>(null);

  const rows = useMemo(() => accounts.map(a => ({ a, risk: accountRisk(a, trades), n: trades.filter(t => t.accountId === a.id).length, closed: closed[a.id] || null })), [accounts, trades, closed]);
  const active = rows.filter(r => !r.closed), history = rows.filter(r => r.closed);
  const passed = history.filter(r => r.closed!.status === 'passed').length;

  const view = (id: string) => { select(id); navigate('/futures'); };
  const close = (id: string, status: 'passed' | 'failed' | null) => { mark(id, status); play('success'); };
  const remove = async (a: FuturesAccount) => {
    try { await deleteAccount(a.id); mark(a.id, null); setDeleting(null); } catch { play('error'); }
  };
  const closedOn = (at: string) => { const d = new Date(at); return isNaN(d.getTime()) ? '–' : format(d, 'dd MMM yyyy').toUpperCase(); };

  return (
    <section className="space-y-4 pt-3">
      <AccountModal isOpen={modal.open} account={modal.account} unassigned={0} onClose={() => setModal(m => ({ ...m, open: false }))}
        onSave={async data => { if (modal.account) await updateAccount(modal.account.id, data); else await addAccount(data); play('success'); }}
        onDelete={async () => { if (modal.account) { await deleteAccount(modal.account.id); mark(modal.account.id, null); } }} />

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete futures account" sub={deleting ? `${deleting.name} will be removed. This cannot be undone.` : undefined} width={420}
        footer={<><button className="ink-btn-ghost" onClick={() => setDeleting(null)}>Cancel</button><button className="ink-btn-danger" onClick={() => deleting && remove(deleting)}>Delete</button></>}>
        <p className="text-[13px] ink-t2">Trades logged on this account stay in your futures journal, under All accounts.</p>
      </Modal>

      <Rise>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[18px]">Futures accounts</h2>
            <p className="text-[12.5px] ink-t3 mt-1 ink-tnum">{accounts.length ? `${active.length} active · ${passed} passed · ${history.length - passed} failed` : 'Prop firm and personal futures accounts'}</p>
          </div>
          <button className="ink-btn-ghost shrink-0" onClick={() => setModal({ open: true, account: null })}><Plus className="w-3.5 h-3.5" />Add futures account</button>
        </div>
      </Rise>

      {accounts.length === 0 ? (
        <Rise i={1}><div className="ink-card p-6 text-center"><p className="text-[13.5px]">No futures accounts yet</p><p className="text-[12.5px] ink-t3 mt-1.5">Add one to track its balance, daily loss limit and drawdown.</p></div></Rise>
      ) : (
        <>
          {active.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              <AnimatePresence mode="popLayout" initial={false}>
                {active.map(({ a, risk, n }, idx) => {
                  const s = RISK[risk.status], dd = a.maxDrawdown || 0, daily = a.dailyLossLimit || 0;
                  return (
                    <motion.div key={a.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35, delay: Math.min(idx, 8) * 0.04, ease: EASE }}>
                      <div role="button" tabIndex={0} aria-label={`Open trades for ${a.name}`} onClick={() => view(a.id)} onKeyDown={onKey(() => view(a.id))} className="ink-card ink-lift p-5 sm:p-6 h-full flex flex-col cursor-pointer">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-[16px] truncate">{a.name}</h3>
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span className="ink-chip">Futures</span>
                              {a.firm && <span className="ink-chip">{a.firm}</span>}
                              <span className="ink-chip">{a.kind === 'prop' ? 'Prop firm' : 'Personal'}</span>
                            </div>
                          </div>
                          {(dd > 0 || daily > 0) && <span className={`ink-chip shrink-0 ${s.chip}`} style={risk.status === 'warn' ? { color: WARN } : undefined}>{s.label}</span>}
                        </div>

                        <div className="mt-5">
                          <p className="ink-label">Balance</p>
                          <div className="flex items-baseline justify-between gap-3 mt-1.5">
                            <span className="text-[28px] ink-num leading-none"><CountUp value={risk.balance} format={v => usd(v)} /></span>
                            <span className={`text-[13px] ink-tnum shrink-0 ${tone(risk.totalPnl)}`}>{money(risk.totalPnl)}</span>
                          </div>
                          <p className="text-[12px] ink-t3 ink-tnum mt-2">Started at {usd(a.size, 0)} · {n} {n === 1 ? 'trade' : 'trades'}</p>
                        </div>

                        {(dd > 0 || daily > 0) && (
                          <div className="mt-5 space-y-3.5">
                            {dd > 0 && risk.room != null && risk.floor != null && <RoomBar label="Drawdown room" left={risk.room} of={dd} note={`out at ${usd(risk.floor, 0)}`} />}
                            {daily > 0 && risk.dailyLeft != null && <RoomBar label="Daily loss today" left={risk.dailyLeft} of={daily} note={`limit ${usd(daily, 0)}`} />}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 mt-auto pt-5">
                          <div className="flex items-center gap-1.5">
                            <button className="ink-btn-ghost ink-btn-sm" onClick={stop(() => close(a.id, 'passed'))} title="Close this account as passed"><CheckCircle2 className="w-3.5 h-3.5 ink-up" />Passed</button>
                            <button className="ink-btn-ghost ink-btn-sm" onClick={stop(() => close(a.id, 'failed'))} title="Close this account as failed"><XCircle className="w-3.5 h-3.5 ink-down" />Failed</button>
                          </div>
                          <div className="flex items-center -mr-1.5">
                            <button className="ink-icon-btn" onClick={stop(() => view(a.id))} title="View trades" aria-label="View trades"><ArrowUpRight className="w-4 h-4" /></button>
                            <button className="ink-icon-btn" onClick={stop(() => setModal({ open: true, account: a }))} title="Edit account and limits" aria-label="Edit account and limits"><Pencil className="w-3.5 h-3.5" /></button>
                            <button className="ink-icon-btn" onClick={stop(() => setDeleting(a))} title="Delete" aria-label={`Delete ${a.name}`}><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}

          {history.length > 0 && (
            <Rise i={2}>
              <div className="ink-card overflow-hidden">
                <div className="p-5 sm:p-6 pb-4 sm:pb-4">
                  <h3 className="text-[14px]">Closed futures accounts</h3>
                  <p className="text-[12px] ink-t3 mt-1">Accounts you marked as passed or failed</p>
                </div>
                <AnimatePresence initial={false}>
                  {history.map(({ a, risk, closed: c }) => (
                    <motion.div key={a.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                      <div role="button" tabIndex={0} aria-label={`Open trades for ${a.name}`} onClick={() => view(a.id)} onKeyDown={onKey(() => view(a.id))}
                        className="ink-row grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_110px_110px_110px_72px] gap-x-4 gap-y-2 items-center px-5 sm:px-6 py-3.5 border-t" style={{ borderColor: 'var(--i-line)' }}>
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className={`ink-chip shrink-0 ${c!.status === 'passed' ? 'ink-chip-up' : 'ink-chip-down'}`}>{c!.status === 'passed' ? 'Passed' : 'Failed'}</span>
                          <span className="min-w-0">
                            <span className="block text-[13px] truncate" style={{ fontWeight: 500 }}>{a.name}</span>
                            <span className="block sm:hidden text-[11.5px] ink-t3 truncate">{[a.firm, closedOn(c!.at)].filter(Boolean).join(' · ')}</span>
                          </span>
                        </div>
                        <span className="hidden sm:block text-[13px] ink-t2 truncate">{a.firm || '–'}</span>
                        <span className="hidden sm:block text-[13px] ink-tnum text-right">{usd(a.size, 0)}</span>
                        <span className={`text-[13px] ink-tnum text-right ${tone(risk.totalPnl)}`}>{money(risk.totalPnl)}</span>
                        <span className="hidden sm:block text-[12px] ink-t3 ink-tnum truncate">{closedOn(c!.at)}</span>
                        <div className="col-span-2 sm:col-span-1 flex items-center justify-end -mr-1.5 -my-1">
                          <button className="ink-icon-btn" onClick={stop(() => close(a.id, null))} title="Restore to active" aria-label="Restore to active"><RotateCcw className="w-3.5 h-3.5" /></button>
                          <button className="ink-icon-btn" onClick={stop(() => setDeleting(a))} title="Delete" aria-label={`Delete ${a.name}`}><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </Rise>
          )}
        </>
      )}
    </section>
  );
}
