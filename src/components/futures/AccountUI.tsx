import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, ChevronDown, Plus, Pencil, Check, Wallet } from "lucide-react";
import { accountRisk, hasLimits, type FuturesAccount, type AccountKind, type DrawdownMode, type RiskStatus } from "../../lib/futuresAccounts";
import type { AccountInput } from "../../hooks/useFuturesAccounts";
import { EASE, money, tone, Seg, Field, CountUp, grad, glow } from "./ui";

type T = { accountId?: string | null; date: string; pnl: number };

const short = (n: number) => (n >= 1000 ? `$${+(n / 1000).toFixed(n % 1000 ? 1 : 0)}K` : `$${n}`);
const STATUS: Record<RiskStatus, { label: string; color: string; chip: string }> = {
  ok: { label: "Within limits", color: "var(--i-up)", chip: "ink-chip-up" },
  warn: { label: "Close to a limit", color: "var(--i-warn)", chip: "" },
  daily: { label: "Daily limit hit", color: "var(--i-down)", chip: "ink-chip-down" },
  breached: { label: "Drawdown breached", color: "var(--i-down)", chip: "ink-chip-down" },
};
const describe = (a: FuturesAccount) => [a.kind === "prop" ? a.firm || "Prop" : "Personal", a.size ? short(a.size) : null].filter(Boolean).join(" · ");

/* ───────────────────────── Header switcher ───────────────────────── */

export function AccountSwitcher({ accounts, selected, trades, onSelect, onAdd, onEdit }: {
  accounts: FuturesAccount[]; selected: FuturesAccount | null; trades: T[];
  onSelect: (id: string | null) => void; onAdd: () => void; onEdit: (a: FuturesAccount) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);

  if (accounts.length === 0) {
    return <button className="ink-btn-ghost" onClick={onAdd}><Wallet className="w-3.5 h-3.5" /><span className="hidden sm:inline">Add account</span></button>;
  }
  const status = selected && hasLimits(selected) ? accountRisk(selected, trades).status : null;
  return (
    <div className="relative" ref={box}>
      <button className="ink-btn-ghost sm:max-w-[220px]" aria-label="Account" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {status ? <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: STATUS[status].color }} /> : <Wallet className="w-3.5 h-3.5 shrink-0" />}
        <span className="truncate hidden sm:inline">{selected ? selected.name : "All accounts"}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2, ease: EASE }} className="shrink-0 inline-flex"><ChevronDown className="w-3.5 h-3.5 ink-t3" /></motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="listbox" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.18, ease: EASE }}
            className="ink-overlay absolute left-0 top-full mt-2 w-[280px] p-1.5 z-50" style={{ borderRadius: 14, transformOrigin: "top left" }}>
            <Row on={!selected} onClick={() => { onSelect(null); setOpen(false); }} title="All accounts" sub={`${accounts.length} account${accounts.length === 1 ? "" : "s"}`} />
            {accounts.map(a => {
              const r = accountRisk(a, trades);
              return <Row key={a.id} on={selected?.id === a.id} onClick={() => { onSelect(a.id); setOpen(false); }} title={a.name} sub={describe(a)}
                dot={hasLimits(a) ? STATUS[r.status].color : undefined} right={<span className={`text-[12px] ink-tnum ${tone(r.totalPnl)}`}>{money(r.totalPnl, 0)}</span>}
                onEdit={() => { setOpen(false); onEdit(a); }} />;
            })}
            <div className="h-px my-1.5 mx-2" style={{ background: "var(--i-line)" }} />
            <button className="ink-row w-full flex items-center gap-2 px-2.5 py-2 rounded-[9px] text-[13px] ink-t2 cursor-pointer" onClick={() => { setOpen(false); onAdd(); }}><Plus className="w-3.5 h-3.5" /> Add account</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Row({ on, onClick, title, sub, right, dot, onEdit }: { on: boolean; onClick: () => void; title: string; sub: string; right?: React.ReactNode; dot?: string; onEdit?: () => void; key?: React.Key }) {
  return (
    <div className="group flex items-center rounded-[9px]" style={on ? { background: "var(--i-chip)" } : undefined}>
      <button role="option" aria-selected={on} onClick={onClick} className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 text-left cursor-pointer">
        <span className="w-4 shrink-0 inline-flex justify-center">{on ? <Check className="w-3.5 h-3.5" /> : dot ? <span className="w-1.5 h-1.5 rounded-full" style={{ background: dot }} /> : null}</span>
        <span className="flex-1 min-w-0"><span className="block text-[13px] truncate">{title}</span><span className="block text-[11px] ink-t3 truncate">{sub}</span></span>
        {right}
      </button>
      {onEdit && <button className="ink-icon-btn mr-1 opacity-60 hover:opacity-100" onClick={onEdit} aria-label={`Edit ${title}`}><Pencil className="w-3.5 h-3.5" /></button>}
    </div>
  );
}

/* ───────────────────────── Risk card ───────────────────────── */

function Meter({ label, frac, color, main, sub, i }: { label: string; frac: number; color: string; main: React.ReactNode; sub: string; i: number }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3"><span className="ink-label">{label}</span><span className="text-[11px] ink-t3 ink-tnum truncate">{sub}</span></div>
      <div className="text-[19px] ink-num mt-1.5">{main}</div>
      <div className="ink-track mt-2.5"><motion.div className="h-full rounded-full" style={{ background: grad(color, "right"), boxShadow: glow(color, 10) }} initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(1, frac)) * 100}%` }} transition={{ duration: 0.7, delay: 0.1 + i * 0.08, ease: EASE }} /></div>
    </div>
  );
}

/** How much of the daily loss and drawdown allowance is left on `day` */
export function AccountRiskCard({ account, trades, day, isToday, onEdit }: { account: FuturesAccount; trades: T[]; day: Date; isToday: boolean; onEdit: () => void; key?: React.Key }) {
  const r = accountRisk(account, trades, day);
  const s = STATUS[r.status];
  const limit = account.dailyLossLimit || 0, dd = account.maxDrawdown || 0;
  const fill = (left: number, of: number) => (left / of <= 0.25 ? "var(--i-down)" : left / of <= 0.5 ? "var(--i-warn)" : "var(--i-up)");
  return (
    <div className="ink-card p-5 sm:p-6">
      <div className="grid gap-x-10 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-start">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="ink-label truncate">{account.name}</span>
            <span className={`ink-chip ${s.chip}`} style={r.status === "warn" ? { color: "var(--i-warn)" } : undefined}>{s.label}</span>
          </div>
          <div className="text-[26px] ink-num leading-none mt-2.5"><CountUp value={r.balance} format={v => `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} /></div>
          <div className="flex items-center gap-2 mt-2 text-[12px] ink-t3">
            <span className={`ink-tnum ${tone(r.totalPnl)}`}>{money(r.totalPnl)}</span><span>·</span><span className="truncate">{describe(account)}</span>
            <button className="underline underline-offset-2 decoration-dotted cursor-pointer hover:opacity-80 shrink-0" onClick={onEdit}>Edit rules</button>
          </div>
        </div>
        {limit > 0 && r.dailyLeft != null && (
          <Meter i={0} label={isToday ? "Daily loss left" : "Daily loss left that day"} frac={r.dailyLeft / limit} color={fill(r.dailyLeft, limit)}
            main={<span className={r.dailyLeft <= 0 ? "ink-down" : ""}>{r.dailyLeft <= 0 ? "Limit hit" : `$${Math.round(r.dailyLeft).toLocaleString()}`}</span>}
            sub={`$${Math.round(r.dailyUsed).toLocaleString()} of $${limit.toLocaleString()} used`} />
        )}
        {dd > 0 && r.room != null && r.floor != null && (
          <Meter i={1} label="Drawdown room" frac={r.room / dd} color={fill(r.room, dd)}
            main={<span className={r.room <= 0 ? "ink-down" : ""}>{r.room <= 0 ? "Breached" : `$${Math.round(r.room).toLocaleString()}`}</span>}
            sub={`Out at $${r.floor.toLocaleString()} · ${account.drawdownMode === "static" ? "static" : "trailing"}`} />
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Add / edit ───────────────────────── */

const FIRMS = ["Tradeify", "Apex", "Topstep", "MyFundedFutures", "Take Profit Trader"];
const SIZES = [25000, 50000, 100000, 150000];
const KINDS = [["prop", "Prop firm"], ["personal", "Personal"]] as const;
const MODES = [["trailing", "Trailing"], ["static", "Static"]] as const;
const num = (v: string) => { const n = parseFloat(v.replace(/[, $]/g, "")); return isFinite(n) && n > 0 ? n : 0; };

export function AccountModal({ isOpen, account, unassigned, onClose, onSave, onDelete }: {
  isOpen: boolean; account: FuturesAccount | null; /** Trades not in any account yet */ unassigned: number;
  onClose: () => void; onSave: (data: AccountInput, claimUnassigned: boolean) => Promise<void>; onDelete: () => Promise<void>;
}) {
  const [kind, setKind] = useState<AccountKind>("prop");
  const [name, setName] = useState("");
  const [firm, setFirm] = useState("");
  const [size, setSize] = useState("");
  const [daily, setDaily] = useState("");
  const [dd, setDd] = useState("");
  const [mode, setMode] = useState<DrawdownMode>("trailing");
  const [claim, setClaim] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setKind(account?.kind || "prop"); setName(account?.name || ""); setFirm(account?.firm || "");
    setSize(account?.size ? String(account.size) : ""); setDaily(account?.dailyLossLimit ? String(account.dailyLossLimit) : "");
    setDd(account?.maxDrawdown ? String(account.maxDrawdown) : ""); setMode(account?.drawdownMode || "trailing");
    setClaim(true); setBusy(false); setFailed(false); setConfirmDel(false);
  }, [isOpen, account]);

  const sizeN = num(size), ddN = num(dd), dailyN = num(daily);
  const autoName = [kind === "prop" ? firm.trim() : "Personal", sizeN ? short(sizeN).slice(1) : ""].filter(Boolean).join(" ");
  const finalName = name.trim() || autoName;
  const canSave = Boolean(finalName) && sizeN > 0 && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!canSave) return;
    setBusy(true); setFailed(false);
    try {
      await onSave({ name: finalName, firm: kind === "prop" ? firm.trim() || null : null, kind, size: sizeN, dailyLossLimit: dailyN || null, maxDrawdown: ddN || null, drawdownMode: mode }, claim && unassigned > 0);
      onClose();
    } catch { setFailed(true); setBusy(false); }
  };
  const remove = async () => {
    if (!confirmDel) { setConfirmDel(true); return; }
    setBusy(true); setFailed(false);
    try { await onDelete(); onClose(); } catch { setFailed(true); setBusy(false); }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div key="account-modal" className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4 ink-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.form onSubmit={submit} initial={{ opacity: 0, y: 16, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.99 }} transition={{ duration: 0.32, ease: EASE }}
            className="ink-overlay w-full sm:max-w-[480px] max-h-[94vh] flex flex-col overflow-hidden rounded-b-none sm:rounded-b-[20px]">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 shrink-0">
              <div><span className="ink-label">Account</span><h2 className="text-[20px] mt-1">{account ? "Edit account" : "Add an account"}</h2></div>
              <button type="button" className="ink-icon-btn" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto ink-scroll px-6 pb-5 space-y-4">
              <Seg className="w-full [&>button]:flex-1" value={kind} onChange={v => setKind(v)} options={KINDS} />

              {kind === "prop" && (
                <Field label="Firm">
                  <input className="ink-input" value={firm} onChange={e => setFirm(e.target.value)} placeholder="Tradeify" />
                  <div className="flex flex-wrap gap-1.5 mt-2">{FIRMS.map(f => <button type="button" key={f} className={`ink-chip cursor-pointer ${firm === f ? "ink-chip-on" : ""}`} onClick={() => setFirm(f)}>{f}</button>)}</div>
                </Field>
              )}

              <Field label="Starting balance">
                <input className="ink-input ink-tnum" inputMode="decimal" value={size} onChange={e => setSize(e.target.value)} placeholder="50000" />
                <div className="flex flex-wrap gap-1.5 mt-2">{SIZES.map(s => <button type="button" key={s} className={`ink-chip cursor-pointer ${sizeN === s ? "ink-chip-on" : ""}`} onClick={() => setSize(String(s))}>{short(s)}</button>)}</div>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Daily loss limit" hint="$ · optional"><input className="ink-input ink-tnum" inputMode="decimal" value={daily} onChange={e => setDaily(e.target.value)} placeholder="1250" /></Field>
                <Field label="Max drawdown" hint="$ · optional"><input className="ink-input ink-tnum" inputMode="decimal" value={dd} onChange={e => setDd(e.target.value)} placeholder="2000" /></Field>
              </div>

              <AnimatePresence initial={false}>
                {ddN > 0 && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden">
                    <Field label="Drawdown type">
                      <Seg className="w-full [&>button]:flex-1" value={mode} onChange={v => setMode(v)} options={MODES} />
                    </Field>
                    <p className="text-[12px] ink-t3 mt-2 leading-relaxed">
                      {mode === "trailing"
                        ? <>The level follows your best end-of-day balance and stops at your starting balance.{sizeN > 0 && <> You start out at <span className="ink-tnum" style={{ color: "var(--i-tx)" }}>${(sizeN - ddN).toLocaleString()}</span>.</>}</>
                        : <>The level never moves.{sizeN > 0 && <> You are out at <span className="ink-tnum" style={{ color: "var(--i-tx)" }}>${(sizeN - ddN).toLocaleString()}</span>.</>}</>}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              <Field label="Name" hint="optional"><input className="ink-input" value={name} onChange={e => setName(e.target.value)} placeholder={autoName || "Tradeify 50K"} /></Field>

              {unassigned > 0 && (
                <button type="button" onClick={() => setClaim(c => !c)} className="ink-well w-full flex items-center gap-3 px-3 py-2.5 text-left cursor-pointer">
                  <span className="w-4 h-4 rounded-[5px] shrink-0 inline-flex items-center justify-center" style={{ background: claim ? "var(--i-cta)" : "transparent", border: claim ? "none" : "1px solid var(--i-line-2)", color: "var(--i-cta-tx)" }}>{claim && <Check className="w-3 h-3" />}</span>
                  <span className="text-[13px] ink-t2">Put my {unassigned} trade{unassigned === 1 ? "" : "s"} without an account into this one</span>
                </button>
              )}
              {failed && <p className="text-[12px] ink-down">Couldn't save. Check your connection and try again.</p>}
            </div>

            <div className="flex items-center justify-between gap-2 px-6 py-4 border-t shrink-0" style={{ borderColor: "var(--i-line)" }}>
              {account ? <button type="button" className="ink-btn-ghost" style={{ color: "var(--i-down)" }} onClick={remove} disabled={busy}>{confirmDel ? "Delete account? Trades are kept" : "Delete"}</button> : <span />}
              <div className="flex items-center gap-2">
                <button type="button" className="ink-btn-ghost" onClick={onClose}>Cancel</button>
                <button type="submit" className="ink-btn" disabled={!canSave}>{busy ? "Saving…" : account ? "Save" : "Add account"}</button>
              </div>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
