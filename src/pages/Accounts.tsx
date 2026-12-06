import React, { useState, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import { MotionConfig, AnimatePresence, motion } from "motion/react";
import { Plus, CheckCircle2, XCircle, Pencil, Trash2, RotateCcw, ArrowUpRight } from "lucide-react";
import { Account } from "../hooks/useAccounts";
import { useTrades } from "../hooks/useTrades";
import { AccountModal } from "../components/AccountModal";
import { useAccountContext } from "../contexts/AccountContext";
import { ThemeToggle } from "../components/ThemeToggle";
import { PageHeader, Modal, Empty, Rise, CountUp, money, tone, grad, EASE } from "../components/futures/ui";
import { play } from "../lib/sound";

const UP = "var(--i-up)";
const DOWN = "var(--i-down)";
const WARN = "var(--i-warn)";

const usd = (v: number, digits = 2) =>
  `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

const tradeTime = (t: { date?: string; createdAt?: string }) => {
  const d = new Date(t.date || "").getTime();
  if (!Number.isNaN(d)) return d;
  const c = new Date(t.createdAt || "").getTime();
  return Number.isNaN(c) ? 0 : c;
};

const STATUS_LABEL: Record<Account["status"], string> = { ACTIVE: "Active", SUCCESS: "Passed", FAILED: "Failed" };

/** Progress toward a loss limit: green while there is room, amber when close, red at the limit */
function LimitBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const ratio = limit > 0 ? Math.max(0, Math.min(1, used / limit)) : 0;
  const col = ratio >= 1 ? DOWN : ratio >= 0.7 ? WARN : UP;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-[12px] ink-t3">{label}</span>
        <span className="text-[12px] ink-tnum ink-t2">
          <span style={{ color: ratio >= 0.7 ? col : undefined }}>{used.toFixed(1)}%</span> of {limit}%
        </span>
      </div>
      <div className="ink-track">
        <motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${ratio * 100}%` }} transition={{ duration: 0.4, ease: EASE }} style={{ background: grad(col, "right") }} />
      </div>
    </div>
  );
}

export function Accounts() {
  const navigate = useNavigate();
  const { accounts, loading, addAccount, updateAccount, deleteAccount, selectedAccountId, setSelectedAccountId } = useAccountContext();
  const { trades } = useTrades();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);

  const handleAddAccount = async (data: any) => {
    try {
      if (editingAccount) {
        await updateAccount(editingAccount.id, data);
      } else {
        await addAccount(data);
      }
      play("success");
    } catch (e) {
      play("error");
      throw e;
    }
  };

  const openNewModal = () => { setEditingAccount(null); setIsModalOpen(true); };

  const openEditModal = (account: Account) => {
    setEditingAccount(account);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteAccount(id);
      setDeleting(null);
    } catch {
      play("error");
    }
  };

  const handleArchive = async (id: string, status: "SUCCESS" | "FAILED") => {
    const dateClosed = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
    try {
      await updateAccount(id, { status, dateClosed });
      play("success");
    } catch {
      play("error");
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await updateAccount(id, { status: "ACTIVE", dateClosed: undefined });
      play("success");
    } catch {
      play("error");
    }
  };

  const handleViewTrades = (id: string) => {
    setSelectedAccountId(id);
    navigate("/trades");
  };

  const processedAccounts = useMemo(() => {
    const today = new Date().toDateString();
    return (accounts || []).map(account => {
      const capital = Number(account.initialCapital) || 0;
      const accountTrades = (trades || [])
        .filter(t => t.accountId === account.id)
        .sort((a, b) => tradeTime(a) - tradeTime(b));
      let equity = capital;
      let maxEquity = capital;
      let todayPnl = 0;
      for (const t of accountTrades) {
        const pnl = Number(t.pnl) || 0;
        equity += pnl;
        if (equity > maxEquity) maxEquity = equity;
        const ts = tradeTime(t);
        if (ts && new Date(ts).toDateString() === today) todayPnl += pnl;
      }
      const totalPnl = equity - capital;
      // Drawdown from the highest balance reached, as a share of that peak
      const currentDrawdown = maxEquity > 0 ? ((maxEquity - equity) / maxEquity) * 100 : 0;
      // Today's loss as a share of starting capital
      const dailyLoss = capital > 0 ? (Math.max(0, -todayPnl) / capital) * 100 : 0;

      return {
        ...account,
        initialCapital: capital,
        currentEquity: equity,
        totalPnl,
        tradeCount: accountTrades.length,
        currentDrawdown,
        dailyLoss,
        dateClosed: account.dateClosed || (account.status !== "ACTIVE" ? new Date(account.createdAt || Date.now()).toLocaleDateString() : undefined),
      };
    });
  }, [accounts, trades]);

  const activeAccounts = processedAccounts.filter(a => a.status === "ACTIVE");
  const accountHistory = processedAccounts.filter(a => a.status !== "ACTIVE");

  const globalStats = useMemo(() => {
    const wins = processedAccounts.filter(a => a.status === "SUCCESS").length;
    const losses = processedAccounts.filter(a => a.status === "FAILED").length;
    const total = wins + losses;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    const totalFunding = processedAccounts.filter(a => a.status === "SUCCESS" || a.status === "ACTIVE").reduce((sum, a) => sum + a.initialCapital, 0);
    const active = processedAccounts.filter(a => a.status === "ACTIVE");
    const balance = active.reduce((s, a) => s + a.currentEquity, 0);
    const pnl = active.reduce((s, a) => s + a.totalPnl, 0);
    return { winRate, wins, losses, total, totalFunding, balance, pnl };
  }, [processedAccounts]);

  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  const onKey = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); }
  };

  const isEmpty = !loading && processedAccounts.length === 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <PageHeader title="Accounts" sub="Balances, limits and results for your trading accounts">
          <button className="ink-btn" onClick={openNewModal}>
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Add account</span>
          </button>
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <AccountModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setEditingAccount(null); }}
          onSubmit={handleAddAccount}
          initialData={editingAccount}
        />

        <Modal
          open={!!deleting}
          onClose={() => setDeleting(null)}
          title="Delete account"
          sub={deleting ? `${deleting.name} will be removed. This cannot be undone.` : undefined}
          width={420}
          footer={
            <>
              <button className="ink-btn-ghost" onClick={() => setDeleting(null)}>Cancel</button>
              <button className="ink-btn-danger" onClick={() => deleting && handleDelete(deleting.id)}>Delete</button>
            </>
          }
        >
          <p className="text-[13px] ink-t2">Trades logged on this account stay in your journal.</p>
        </Modal>

        <main className="ink-page space-y-5">
          {loading && processedAccounts.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[0, 1, 2].map(i => <div key={i} className="ink-card ink-skel h-[250px]" />)}
            </div>
          ) : isEmpty ? (
            <Rise>
              <div className="ink-card">
                <Empty title="No accounts yet" action={<button className="ink-btn" onClick={openNewModal}><Plus className="w-4 h-4" />Add account</button>}>
                  Add a prop challenge, funded or personal account to track its balance and drawdown limits.
                </Empty>
              </div>
            </Rise>
          ) : (
            <>
              {/* Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Rise i={0} className="lg:col-span-1">
                  <div className={`ink-card ink-hero ${globalStats.pnl >= 0 ? "ink-hero-up" : "ink-hero-down"} p-5 sm:p-6 h-full`}>
                    <p className="ink-label">Active balance</p>
                    <p className="text-[36px] sm:text-[40px] ink-num mt-2 leading-none">
                      <CountUp value={globalStats.balance} format={v => usd(v, 0)} />
                    </p>
                    <p className="text-[13px] ink-t3 mt-3">
                      <span className={`ink-tnum ${tone(globalStats.pnl)}`}>{money(globalStats.pnl)}</span> across {activeAccounts.length} active {activeAccounts.length === 1 ? "account" : "accounts"}
                    </p>
                  </div>
                </Rise>
                <Rise i={1}>
                  <div className="ink-card p-5 sm:p-6 h-full flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="ink-label">Pass rate</p>
                        <p className="text-[13px] ink-t3 mt-1.5">Closed accounts that passed</p>
                      </div>
                      <span className="text-[28px] ink-num leading-none">{globalStats.total > 0 ? `${globalStats.winRate.toFixed(0)}%` : "–"}</span>
                    </div>
                    <div>
                      <div className="ink-track">
                        <motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${globalStats.winRate}%` }} transition={{ duration: 0.4, ease: EASE }} style={{ background: grad(UP, "right") }} />
                      </div>
                      <div className="flex justify-between text-[12px] ink-t3 ink-tnum mt-2">
                        <span>{globalStats.wins} passed</span>
                        <span>{globalStats.losses} failed</span>
                      </div>
                    </div>
                  </div>
                </Rise>
                <Rise i={2}>
                  <div className="ink-card p-5 sm:p-6 h-full flex flex-col justify-between gap-4">
                    <div>
                      <p className="ink-label">Total funding</p>
                      <p className="text-[13px] ink-t3 mt-1.5">Starting capital of active and passed accounts</p>
                    </div>
                    <span className="text-[28px] ink-num leading-none"><CountUp value={globalStats.totalFunding} format={v => usd(v, 0)} /></span>
                  </div>
                </Rise>
              </div>

              {/* Active accounts */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <AnimatePresence mode="popLayout" initial={false}>
                  {activeAccounts.map((account, idx) => {
                    const selected = account.id === selectedAccountId;
                    const enabledRules = (account.rules || []).filter(r => r.enabled);
                    return (
                      <motion.div key={account.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35, delay: Math.min(idx, 8) * 0.04, ease: EASE }}>
                        <div
                          role="button"
                          tabIndex={0}
                          aria-label={`Open trades for ${account.name}`}
                          onClick={() => handleViewTrades(account.id)}
                          onKeyDown={onKey(() => handleViewTrades(account.id))}
                          className="ink-card ink-lift p-5 sm:p-6 h-full flex flex-col cursor-pointer"
                          style={selected ? { borderColor: "var(--i-line-2)" } : undefined}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h2 className="text-[16px] truncate">{account.name}</h2>
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                {account.firm && <span className="ink-chip">{account.firm}</span>}
                                {account.type && <span className="ink-chip">{account.type}</span>}
                                {account.badge && <span className="ink-chip ink-mono">{account.badge}</span>}
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <span className="ink-chip ink-chip-up">Active</span>
                              {selected && <span className="text-[11px] ink-t3">Selected</span>}
                            </div>
                          </div>

                          <div className="mt-5">
                            <p className="ink-label">Balance</p>
                            <div className="flex items-baseline justify-between gap-3 mt-1.5">
                              <span className="text-[28px] ink-num leading-none"><CountUp value={account.currentEquity} format={v => usd(v)} /></span>
                              <span className={`text-[13px] ink-tnum shrink-0 ${tone(account.totalPnl)}`}>{money(account.totalPnl)}</span>
                            </div>
                            <p className="text-[12px] ink-t3 ink-tnum mt-2">
                              Started at {usd(account.initialCapital, 0)} · {account.tradeCount} {account.tradeCount === 1 ? "trade" : "trades"}
                            </p>
                          </div>

                          {(account.maxDrawdown > 0 || account.dailyDrawdown > 0) && (
                            <div className="mt-5 space-y-3.5">
                              {account.maxDrawdown > 0 && <LimitBar label="Max drawdown" used={account.currentDrawdown} limit={account.maxDrawdown} />}
                              {account.dailyDrawdown > 0 && <LimitBar label="Daily drawdown" used={account.dailyLoss} limit={account.dailyDrawdown} />}
                            </div>
                          )}

                          {enabledRules.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-4">
                              {enabledRules.map(r => (
                                <span key={r.id} className="ink-chip">
                                  {r.name || "Rule"} <span className="ink-tnum ink-t3">{r.unit === "$" ? `$${r.value}` : r.unit === "%" ? `${r.value}%` : r.value}</span>
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 mt-auto pt-5">
                            <div className="flex items-center gap-1.5">
                              <button className="ink-btn-ghost ink-btn-sm" onClick={stop(() => handleArchive(account.id, "SUCCESS"))} title="Close this account as passed">
                                <CheckCircle2 className="w-3.5 h-3.5 ink-up" />Passed
                              </button>
                              <button className="ink-btn-ghost ink-btn-sm" onClick={stop(() => handleArchive(account.id, "FAILED"))} title="Close this account as failed">
                                <XCircle className="w-3.5 h-3.5 ink-down" />Failed
                              </button>
                            </div>
                            <div className="flex items-center -mr-1.5">
                              <button className="ink-icon-btn" onClick={stop(() => handleViewTrades(account.id))} title="View trades" aria-label="View trades"><ArrowUpRight className="w-4 h-4" /></button>
                              <button className="ink-icon-btn" onClick={stop(() => openEditModal(account))} title="Edit account and rules" aria-label="Edit account and rules"><Pencil className="w-3.5 h-3.5" /></button>
                              <button className="ink-icon-btn" onClick={stop(() => setDeleting(account))} title="Delete" aria-label="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                <Rise i={activeAccounts.length + 3}>
                  <button
                    onClick={openNewModal}
                    className="ink-lift w-full h-full min-h-[180px] rounded-[18px] flex flex-col items-center justify-center gap-3 cursor-pointer p-6"
                    style={{ border: "1px dashed var(--i-line-2)" }}
                  >
                    <span className="ink-well w-10 h-10 flex items-center justify-center"><Plus className="w-4 h-4 ink-t2" /></span>
                    <span className="text-center">
                      <span className="block text-[14px]" style={{ fontWeight: 500 }}>Add account</span>
                      <span className="block text-[12px] ink-t3 mt-1">Prop challenge, funded or personal</span>
                    </span>
                  </button>
                </Rise>
              </div>

              {/* Closed accounts */}
              <Rise i={activeAccounts.length + 4}>
                <section className="ink-card overflow-hidden">
                  <div className="p-5 sm:p-6 pb-4 sm:pb-4">
                    <h3 className="text-[14px]">Closed accounts</h3>
                    <p className="text-[12px] ink-t3 mt-1">Accounts you marked as passed or failed</p>
                  </div>
                  {accountHistory.length === 0 ? (
                    <p className="text-[13px] ink-t3 px-5 sm:px-6 pb-6">Nothing closed yet.</p>
                  ) : (
                    <>
                      <div className="hidden sm:grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_110px_110px_110px_104px] gap-4 px-6 py-2.5 border-t" style={{ borderColor: "var(--i-line)" }}>
                        <span className="ink-label">Account</span>
                        <span className="ink-label">Firm</span>
                        <span className="ink-label text-right">Started at</span>
                        <span className="ink-label text-right">P&amp;L</span>
                        <span className="ink-label">Closed</span>
                        <span />
                      </div>
                      <AnimatePresence initial={false}>
                        {accountHistory.map(h => (
                          <motion.div key={h.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                            <div
                              role="button"
                              tabIndex={0}
                              aria-label={`Open trades for ${h.name}`}
                              onClick={() => handleViewTrades(h.id)}
                              onKeyDown={onKey(() => handleViewTrades(h.id))}
                              className="ink-row grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_110px_110px_110px_104px] gap-x-4 gap-y-2 items-center px-5 sm:px-6 py-3.5 border-t"
                              style={{ borderColor: "var(--i-line)" }}
                            >
                              <div className="min-w-0 flex items-center gap-2.5">
                                <span className={`ink-chip shrink-0 ${h.status === "SUCCESS" ? "ink-chip-up" : "ink-chip-down"}`}>{STATUS_LABEL[h.status]}</span>
                                <span className="min-w-0">
                                  <span className="block text-[13px] truncate" style={{ fontWeight: 500 }}>{h.name}</span>
                                  <span className="block sm:hidden text-[11.5px] ink-t3 truncate">{[h.firm, h.dateClosed].filter(Boolean).join(" · ")}</span>
                                </span>
                              </div>
                              <span className="hidden sm:block text-[13px] ink-t2 truncate">{h.firm || "–"}</span>
                              <span className="hidden sm:block text-[13px] ink-tnum text-right">{usd(h.initialCapital, 0)}</span>
                              <span className={`text-[13px] ink-tnum text-right ${tone(h.totalPnl)}`}>{money(h.totalPnl)}</span>
                              <span className="hidden sm:block text-[12px] ink-t3 ink-tnum truncate">{h.dateClosed || "–"}</span>
                              <div className="col-span-2 sm:col-span-1 flex items-center justify-end -mr-1.5 -my-1">
                                <button className="ink-icon-btn" onClick={stop(() => handleRestore(h.id))} title="Restore to active" aria-label="Restore to active"><RotateCcw className="w-3.5 h-3.5" /></button>
                                <button className="ink-icon-btn" onClick={stop(() => openEditModal(h))} title="Edit account and rules" aria-label="Edit account and rules"><Pencil className="w-3.5 h-3.5" /></button>
                                <button className="ink-icon-btn" onClick={stop(() => setDeleting(h))} title="Delete" aria-label="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </>
                  )}
                </section>
              </Rise>
            </>
          )}

          <p className="text-[12px] ink-t3">
            Futures accounts are managed in the <Link to="/futures" className="underline underline-offset-2 hover:opacity-80" style={{ color: "var(--i-tx-2)" }}>Futures journal</Link>.
          </p>
        </main>
      </div>
    </MotionConfig>
  );
}
