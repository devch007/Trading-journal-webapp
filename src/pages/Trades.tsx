import React, { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Plus, UploadCloud, Download, Trash2, Tag, X, Layers, Search, Check, KeyRound, MessageCircle, CalendarDays, Share2 } from "lucide-react";
import { format } from "date-fns";
import "../styles/ink.css";
import { ThemeToggle } from "../components/ThemeToggle";
import { useTrades, lacksColumn, type Trade } from "../hooks/useTrades";
import { useAccountContext } from "../contexts/AccountContext";
import { TradeModal } from "../components/TradeModal";
import { ImportTradesModal } from "../components/ImportTradesModal";
import { getTradeDate, normalizeImportedDateTime, parseDurationToMinutes, formatMinutesToDuration } from "../lib/timeUtils";
import { analyzeTradeScreenshot, getAiApiKey, setAiApiKey, getGeminiApiKey, setGeminiApiKey } from "../lib/aiVision";
import { play } from "../lib/sound";
import { tradesToCsv, parseTradesCsv, parseCsvDate, splitDuplicates, tradeKey, rowKey, type CsvTradeRow, type CsvIssue } from "../lib/cfdCsv";
import { EASE, money, tone, grad, Rise, CountUp, Seg, Field, Modal, PageHeader, DayHeader, SymbolBadge, EmptyArt } from "../components/futures/ui";
import { ShareTradeModal } from "../components/ShareTradeModal";
import { dayRecap, type ShareTrade } from "../lib/shareCard";

type Range = "7D" | "30D" | "90D" | "ALL";
type Side = "ALL" | "BUY" | "SELL";
type Row = { t: Trade; d: Date; pnl: number };

const RANGES = [["7D", "7D"], ["30D", "30D"], ["90D", "90D"], ["ALL", "All"]] as const;
const SIDES = [["ALL", "All"], ["BUY", "Buy"], ["SELL", "Sell"]] as const;
const COLS = "grid-cols-[18px_60px_1.3fr_1.4fr_80px_1.6fr_150px_62px]";

const tagsOf = (t: Trade): string[] => (Array.isArray(t.tags) ? t.tags : t.tag ? [t.tag] : []);
const isBuy = (t: Trade) => t.action?.toUpperCase() === "BUY";
const timeOf = (d: Date) => (d.getHours() || d.getMinutes() || d.getSeconds() ? format(d, "HH:mm") : "—");

/** The question the coach is sent about one trade */
function coachQuestion(t: Trade, d: Date, pnl: number) {
  const day = format(d, d.getFullYear() === new Date().getFullYear() ? "MMM d" : "MMM d, yyyy");
  const time = timeOf(d) === "—" ? "" : ` at ${timeOf(d)}`;
  const amount = `${pnl < 0 ? "-" : pnl > 0 ? "+" : ""}$${Math.abs(pnl).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `Review my ${t.symbol} ${isBuy(t) ? "buy" : "sell"} on ${day}${time} (${amount}). What did I do right and wrong?`;
}

const isCsvFile = (f: File) => /\.(csv|tsv|txt)$/i.test(f.name) || /csv|ms-excel|text\/plain|tab-separated/i.test(f.type);

/** Broker exports are UTF-8 or, from MetaTrader, UTF-16 */
async function readCsvText(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const enc = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(enc).decode(bytes);
}

const issueLines = (errors: CsvIssue[], max = 5) => [
  ...errors.slice(0, max).map(e => `Line ${e.line}: ${e.reason}`),
  ...(errors.length > max ? [`And ${errors.length - max} more line${errors.length - max === 1 ? "" : "s"}.`] : []),
];
const nTrades = (n: number) => `${n} trade${n === 1 ? "" : "s"}`;

/** A parsed CSV row in the shape the review dialog edits */
const toReviewRow = (r: CsvTradeRow) => ({
  symbol: r.symbol, type: r.side, volume: r.lots ?? "", entry_price: r.entry, exit_price: r.exit, profit: r.profit, commission: r.fees,
  session: r.session || "Else", strategy: r.strategy, close_reason: "Unknown",
  date_time: format(new Date(r.date), r.hasTime ? "yyyy.MM.dd HH:mm:ss" : "yyyy.MM.dd"), meta: r,
});

type CsvReview = { file: string; skipped: number; errors: CsvIssue[]; warnings: string[] };
type ImportNote = { bad: boolean; title: string; lines: string[]; /** Set after an import that saved trades: when it started, to offer adding their charts */ chartsSince?: number };

export function Trades() {
  const { trades: allTrades, loading, loadError, addTrade, deleteTrades, updateTrades, fetchTradeProof } = useTrades();
  const { selectedAccountId, selectedAccount, accounts, setSelectedAccountId } = useAccountContext();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [isTradeModalOpen, setIsTradeModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<any>(null);

  // Selection and the actions that run on it
  const [selectedTradeIds, setSelectedTradeIds] = useState<string[]>([]);
  const [isTagging, setIsTagging] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [isCommissioning, setIsCommissioning] = useState(false);
  const [bulkCommission, setBulkCommission] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulkError, setBulkError] = useState(false);

  // Filters
  const [q, setQ] = useState("");
  // The symbol and the single day live in the address (?symbol=EURUSD&date=2026-12-04), so links can set them
  const urlSymbol = (params.get("symbol") || "").trim();
  const urlDate = params.get("date") || "";
  const filterDate = /^\d{4}-\d{2}-\d{2}$/.test(urlDate) && !isNaN(new Date(urlDate + "T12:00:00").getTime()) ? urlDate : null;
  const patchParams = (patch: Record<string, string | null>) => setParams(prev => {
    const next = new URLSearchParams(prev);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    return next;
  }, { replace: true });
  const setFilterSymbol = (s: string) => patchParams({ symbol: s === "ALL" ? null : s });
  const [filterAction, setFilterAction] = useState<Side>("ALL");
  const [filterStrategy, setFilterStrategy] = useState("ALL");
  const [filterRange, setFilterRange] = useState<Range>("ALL");
  const [shownDays, setShownDays] = useState(10);

  // Import from a screenshot or a CSV file
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [extractedData, setExtractedData] = useState<{ trades: any[] } | null>(null);
  const [csvReview, setCsvReview] = useState<CsvReview | null>(null);
  const [importNote, setImportNote] = useState<ImportNote | null>(null);
  // Days of the trades just imported, so the list opens far enough to show them
  const [revealDays, setRevealDays] = useState<string[]>([]);
  const [isAiConfigOpen, setIsAiConfigOpen] = useState(false);
  const [tempAiKey, setTempAiKey] = useState(getAiApiKey());
  const [tempGeminiKey, setTempGeminiKey] = useState(getGeminiApiKey());

  // The global "N" shortcut asks for a new trade
  useEffect(() => {
    const handleOpenModal = () => { setEditingTrade(null); setIsTradeModalOpen(true); };
    window.addEventListener("openNewTradeModal", handleOpenModal);
    return () => window.removeEventListener("openNewTradeModal", handleOpenModal);
  }, []);

  /* ───────── data ───────── */

  // Everything in the chosen account and period, newest first
  const scoped = useMemo<Row[]>(() => {
    let rows = allTrades.map(t => ({ t, d: getTradeDate(t.date), pnl: Number(t.pnl) || 0 }));
    if (selectedAccountId) rows = rows.filter(r => r.t.accountId === selectedAccountId);
    if (filterRange !== "ALL") {
      const days = filterRange === "7D" ? 7 : filterRange === "30D" ? 30 : 90;
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      rows = rows.filter(r => r.d >= cutoff);
    }
    return rows.sort((a, b) => b.d.getTime() - a.d.getTime());
  }, [allTrades, selectedAccountId, filterRange]);

  const uniqueSymbols = useMemo(() => Array.from(new Set(scoped.map(r => r.t.symbol))).sort(), [scoped]);
  const uniqueStrategies = useMemo(() => Array.from(new Set(scoped.map(r => r.t.strategy).filter(Boolean) as string[])).sort(), [scoped]);
  const filterSymbol = urlSymbol ? uniqueSymbols.find(s => s.toUpperCase() === urlSymbol.toUpperCase()) ?? urlSymbol : "ALL";
  // A symbol that is not in this account or period is dropped, once the trades have loaded
  useEffect(() => { if (!loading && allTrades.length > 0 && filterSymbol !== "ALL" && !uniqueSymbols.includes(filterSymbol)) setFilterSymbol("ALL"); }, [uniqueSymbols, filterSymbol, loading, allTrades.length]);
  useEffect(() => { if (filterStrategy !== "ALL" && !uniqueStrategies.includes(filterStrategy)) setFilterStrategy("ALL"); }, [uniqueStrategies, filterStrategy]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return scoped.filter(({ t, d }) =>
      (filterSymbol === "ALL" || t.symbol === filterSymbol)
      && (!filterDate || format(d, "yyyy-MM-dd") === filterDate)
      && (filterAction === "ALL" || t.action?.toUpperCase() === filterAction)
      && (filterStrategy === "ALL" || t.strategy === filterStrategy)
      && (!s || [t.symbol, t.strategy, t.session, t.notes, ...tagsOf(t)].some(x => x && String(x).toLowerCase().includes(s))));
  }, [scoped, q, filterSymbol, filterDate, filterAction, filterStrategy]);

  // Drop picks that are no longer on screen
  useEffect(() => {
    setSelectedTradeIds(prev => { const ok = new Set(list.map(r => r.t.id)); const n = prev.filter(i => ok.has(i)); return n.length === prev.length ? prev : n; });
  }, [list]);

  const stats = useMemo(() => {
    const total = list.length;
    const won = list.filter(r => r.pnl > 0);
    const lost = list.filter(r => r.pnl < 0);
    const grossWin = won.reduce((s, r) => s + r.pnl, 0);
    const grossLoss = Math.abs(lost.reduce((s, r) => s + r.pnl, 0));
    const totalPnl = list.reduce((s, r) => s + r.pnl, 0);
    const timed = list.filter(r => r.t.duration && r.t.duration !== "—");
    const avgDuration = timed.length > 0
      ? formatMinutesToDuration(timed.reduce((s, r) => s + parseDurationToMinutes(r.t.duration || ""), 0) / timed.length)
      : "—";
    return {
      total, wins: won.length, losses: lost.length, totalPnl, avgDuration, timed: timed.length,
      winRate: total > 0 ? (won.length / total) * 100 : 0,
      profitFactor: grossLoss > 0 ? (grossWin / grossLoss).toFixed(2) : won.length ? "∞" : "—",
      avgWin: won.length ? grossWin / won.length : 0,
      avgLoss: lost.length ? grossLoss / lost.length : 0,
    };
  }, [list]);

  const maxAbs = useMemo(() => Math.max(1, ...list.map(r => Math.abs(r.pnl))), [list]);
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    list.forEach(r => { const k = format(r.d, "yyyy-MM-dd"); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); });
    return Array.from(m.entries());
  }, [list]);

  useEffect(() => {
    if (!revealDays.length) return;
    let last = -1;
    groups.forEach(([k], i) => { if (revealDays.includes(k)) last = i; });
    if (last + 1 > shownDays) setShownDays(last + 1);
  }, [groups, revealDays, shownDays]);

  /** After an import: drop every filter that could hide the new trades, and say where they went */
  const showImported = (dates: Date[]): string[] => {
    if (!dates.length) return [];
    clearFilters();
    setFilterRange("ALL");
    setRevealDays(Array.from(new Set(dates.map(d => format(d, "yyyy-MM-dd")))));
    const ts = dates.map(d => d.getTime());
    const from = new Date(Math.min(...ts)), to = new Date(Math.max(...ts));
    const day = (d: Date) => format(d, "MMM d, yyyy");
    return [`Saved to ${selectedAccount?.name ? `"${selectedAccount.name}"` : "this account"}, dated ${day(from)}${day(from) === day(to) ? "" : ` to ${day(to)}`}. Filters were cleared so they show below.`];
  };

  /* ───────── log and edit ───────── */

  const handleTradeSubmit = async (tradeData: any) => {
    if (editingTrade) {
      // Update existing trade — only send safe, updatable fields
      const { id } = tradeData;
      const cleanUpdates: Record<string, any> = {};
      const allowedFields = ['accountId', 'date', 'symbol', 'action', 'size', 'entry', 'exit', 'pnl', 'result', 'isPositive', 'session', 'confidence', 'duration', 'tags', 'tag', 'strategy', 'commission', 'proof'];
      for (const key of allowedFields) {
        if (tradeData[key] !== undefined) cleanUpdates[key] = tradeData[key];
      }
      await updateTrades([id], cleanUpdates);
      setEditingTrade(null);
    } else {
      await addTrade({
        accountId: tradeData.accountId,
        date: tradeData.date,
        symbol: tradeData.symbol,
        action: tradeData.action,
        size: tradeData.size,
        result: tradeData.result,
        isPositive: tradeData.isPositive,
        pnl: tradeData.pnl,
        entry: tradeData.entry || "",
        exit: tradeData.exit || "",
        duration: tradeData.duration || "",
        tag: tradeData.tag || "",
        tags: tradeData.tags || [],
        session: tradeData.session || "Else",
        confidence: tradeData.confidence || "High",
        strategy: tradeData.strategy || "",
        ...(tradeData.commission != null ? { commission: tradeData.commission } : {}),
        ...(tradeData.proof ? { proof: tradeData.proof } : {}),
      });
    }
    // An older database has no column for the picture: the trade is saved, the picture is not, and that is said
    if (tradeData.proof && lacksColumn('proof')) {
      setImportNote({ bad: true, title: "The trade was saved, but its chart picture was not", lines: ["Your database has no place for chart pictures yet. Run supabase/migrations/20261212_trades_proof.sql in the Supabase SQL editor, then add the picture again."] });
    }
  };

  const handleOpenNewTrade = () => { setEditingTrade(null); setIsTradeModalOpen(true); };
  const handleOpenEditTrade = (trade: Trade) => { setEditingTrade(trade); setIsTradeModalOpen(true); };

  /* ───────── selection ───────── */

  const resetBar = () => { setConfirming(false); setBulkError(false); setIsTagging(false); setIsCommissioning(false); };
  const clearSelection = () => { setSelectedTradeIds([]); resetBar(); setNewTag(""); setBulkCommission(""); };
  const pick = (ids: string[]) => {
    setConfirming(false); setBulkError(false);
    setSelectedTradeIds(prev => {
      const n = new Set(prev);
      const add = !ids.every(i => n.has(i));
      ids.forEach(i => (add ? n.add(i) : n.delete(i)));
      return Array.from(n);
    });
  };
  const picked = useMemo(() => new Set(selectedTradeIds), [selectedTradeIds]);

  // Runs one action on the selection and reports how it went
  const run = async (work: () => Promise<void>, quiet = false) => {
    setBusy(true); setBulkError(false);
    try { await work(); if (!quiet) play('success'); clearSelection(); }
    catch { setBulkError(true); play('error'); }
    finally { setBusy(false); }
  };

  const handleBulkDelete = () => run(async () => { await deleteTrades(selectedTradeIds); }, true);

  const handleBulkClub = () => {
    if (selectedTradeIds.length < 2) return;
    const selectedTrades = allTrades.filter(t => selectedTradeIds.includes(t.id));
    if (selectedTrades.length === 0) return;

    return run(async () => {
      // The oldest trade is kept (its id and date); the rest fold into it
      const sortedTrades = [...selectedTrades].sort((a, b) => getTradeDate(a.date).getTime() - getTradeDate(b.date).getTime());
      const baseTrade = sortedTrades[0];
      const tradeIdsToDelete = sortedTrades.slice(1).map(t => t.id);

      let totalPnl = 0;
      let totalSize = 0;
      let weightedEntrySum = 0;
      let weightedExitSum = 0;

      selectedTrades.forEach(t => {
        totalPnl += t.pnl || 0;
        const sizeVal = parseFloat((t.size || "0").replace(/[^\d.]/g, '')) || 0;
        totalSize += sizeVal;
        weightedEntrySum += (parseFloat(t.entry || "0") || 0) * sizeVal;
        weightedExitSum += (parseFloat(t.exit || "0") || 0) * sizeVal;
      });

      const avgEntry = totalSize > 0 ? (weightedEntrySum / totalSize).toFixed(5) : "";
      const avgExit = totalSize > 0 ? (weightedExitSum / totalSize).toFixed(5) : "";

      await updateTrades([baseTrade.id], {
        pnl: parseFloat(totalPnl.toFixed(2)),
        size: `${totalSize.toFixed(2)} Lot`,
        entry: avgEntry,
        exit: avgExit,
        isPositive: totalPnl >= 0,
        result: totalPnl >= 0 ? 'WIN' : 'LOSS',
      });
      if (tradeIdsToDelete.length > 0) await deleteTrades(tradeIdsToDelete);
    });
  };

  const handleBulkTag = () => {
    if (!newTag.trim()) return;
    const tagToAdd = newTag.trim().toUpperCase();
    return run(async () => {
      for (const id of selectedTradeIds) {
        const trade = allTrades.find(t => t.id === id);
        if (!trade) continue;
        const currentTags = tagsOf(trade);
        if (!currentTags.includes(tagToAdd)) {
          const updatedTags = [...currentTags, tagToAdd];
          await updateTrades([id], { tags: updatedTags, tag: updatedTags[0] });
        }
      }
    });
  };

  const handleBulkCommission = () => {
    if (!bulkCommission.trim()) return;
    const commValue = parseFloat(bulkCommission) || 0;
    return run(async () => {
      for (const id of selectedTradeIds) {
        const trade = allTrades.find(t => t.id === id);
        if (!trade) continue;
        // A fee is a cost, so its absolute value comes off the P&L
        const newPnl = (Number(trade.pnl) || 0) - Math.abs(commValue);
        const isPositive = newPnl >= 0;
        await updateTrades([id], {
          pnl: parseFloat(newPnl.toFixed(2)),
          result: `${isPositive ? '+' : '-'}$${Math.abs(newPnl).toFixed(2)}`,
          isPositive,
        });
      }
    });
  };

  /* ───────── import from a screenshot or a CSV file ───────── */

  const handleImportClick = () => { setExtractionError(null); setImportNote(null); fileInputRef.current?.click(); };

  // A CSV is read here, then goes through the same review dialog as a screenshot before anything is saved
  const handleCsvFile = async (file: File) => {
    try {
      const { rows, errors, warnings } = parseTradesCsv(await readCsvText(file));
      const { fresh, duplicates } = splitDuplicates(rows, allTrades.filter(t => t.accountId === selectedAccountId));
      if (fresh.length === 0) {
        const none = rows.length === 0;
        setImportNote({
          bad: none,
          title: none ? "No trades could be read from that file" : "Nothing new in that file",
          lines: [
            ...(none ? [] : [`${duplicates.length === 1 ? "The 1 trade in it is" : `All ${duplicates.length} trades in it are`} already in your journal, so nothing was imported.`]),
            ...(errors.length && !none ? [`${errors.length} line${errors.length === 1 ? "" : "s"} could not be read.`] : []),
            ...issueLines(errors),
          ],
        });
        if (none) play('error');
        return;
      }
      setCsvReview({ file: file.name, skipped: duplicates.length, errors, warnings });
      setExtractedData({ trades: fresh.map(toReviewRow) });
      setIsImportModalOpen(true);
    } catch (error: any) {
      setImportNote({ bad: true, title: "That file could not be read", lines: [error?.message || "Try exporting it again as a CSV file."] });
      play('error');
    }
  };

  const handleSaveCsvTrades = async (reviewed: any[]) => {
    const began = Date.now();
    const review = csvReview;
    const have = new Set(allTrades.filter(t => t.accountId === selectedAccountId).map(tradeKey));
    let saved = 0, skipped = review?.skipped || 0;
    const savedDates: Date[] = [];
    const tail = () => [
      ...(skipped > 0 ? [`${nTrades(skipped)} already in your journal ${skipped === 1 ? "was" : "were"} skipped.`] : []),
      ...(review?.errors.length ? [`${review.errors.length} line${review.errors.length === 1 ? "" : "s"} could not be read and ${review.errors.length === 1 ? "was" : "were"} left out.`, ...issueLines(review.errors)] : []),
    ];
    try {
      for (const t of reviewed) {
        const src = t.meta as CsvTradeRow | undefined;
        // What the file said, as checked in the dialog. Fees are never filled in from the account's rate here.
        const fees = parseFloat(t.commission) || 0;
        const pnl = Math.round(((parseFloat(t.profit) || 0) - fees) * 100) / 100;
        const when = parseCsvDate(t.date_time, "DMY")?.date ?? (src ? new Date(src.date) : new Date());
        const symbol = String(t.symbol || "").trim().toUpperCase();
        const side: "BUY" | "SELL" = t.type === "SELL" ? "SELL" : "BUY";
        if (have.has(rowKey({ symbol, side, date: when.toISOString(), pnl }))) { skipped++; continue; }

        const reason = t.close_reason && t.close_reason !== "Unknown" ? t.close_reason : "";
        const tags = [...(src?.tags || []), ...(reason && !(src?.tags || []).includes(reason) ? [reason] : [])];
        const commission = fees > 0 ? fees : src?.commission ?? undefined;
        await addTrade({
          accountId: selectedAccountId || '',
          date: when.toISOString(),
          symbol,
          action: side,
          size: `${t.volume} Lot`,
          entry: t.entry_price ? String(t.entry_price) : "",
          exit: t.exit_price ? String(t.exit_price) : "",
          result: pnl >= 0 ? `+$${pnl.toFixed(2)}` : `-$${Math.abs(pnl).toFixed(2)}`,
          isPositive: pnl >= 0,
          pnl,
          session: t.session || "Else",
          confidence: src?.confidence || "Medium",
          duration: src?.duration || "",
          tag: tags[0] || "",
          tags,
          strategy: t.strategy || "",
          ...(commission != null ? { commission } : {}),
          ...(src?.notes ? { notes: src.notes } : {}),
          ...(src?.emotions.length ? { emotions: src.emotions } : {}),
          ...(src?.rating != null ? { rating: src.rating } : {}),
          ...(src?.checklist.length ? { checklist: src.checklist } : {}),
          ...(src?.tradeType ? { tradeType: src.tradeType } : {}),
          ...(src?.sentiment ? { sentiment: src.sentiment } : {}),
        });
        saved++;
        savedDates.push(when);
      }
      setImportNote({ bad: false, title: saved > 0 ? `${nTrades(saved)} imported${review ? ` from ${review.file}` : ""}` : "Nothing was imported", lines: [...showImported(savedDates), ...tail()], ...(saved > 0 ? { chartsSince: began } : {}) });
      if (saved > 0) play('success');
    } catch (error: any) {
      showImported(savedDates);
      setImportNote({ bad: true, title: "Some trades were not saved", lines: [`${nTrades(saved)} saved before it stopped.${error?.message ? ` ${error.message}` : ""} Import the file again to add the rest; the saved ones will be skipped.`, ...tail()] });
      play('error');
    }
  };

  const handleExport = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + tradesToCsv(list.map(r => r.t))], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tradex-cfd-trades${filterSymbol !== "ALL" ? `-${filterSymbol.replace(/[^A-Za-z0-9]+/g, "")}` : ""}${filterDate ? `-on-${filterDate}` : ""}-${format(new Date(), "yyyy-MM-dd")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const [sharing, setSharing] = useState<ShareTrade | null>(null);
  const shareOf = (row: { t: any; d: Date; pnl: number }): ShareTrade => ({
    id: String(row.t.id), symbol: row.t.symbol || '—', side: isBuy(row.t) ? 'Buy' : 'Sell', size: row.t.size ? (/[a-z]/i.test(String(row.t.size)) ? String(row.t.size) : `${row.t.size} lot${Number(row.t.size) === 1 ? '' : 's'}`) : undefined, date: row.d, pnl: row.pnl,
    entry: row.t.entry ? String(row.t.entry) : undefined, exit: row.t.exit ? String(row.t.exit) : undefined,
    held: row.t.duration && row.t.duration !== '—' ? String(row.t.duration) : undefined, setup: row.t.strategy || undefined,
  });

  const askCoach = (r: Row) => navigate("/ai-engine?ask=" + encodeURIComponent(coachQuestion(r.t, r.d, r.pnl)));

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!selectedAccountId) {
      setExtractionError("Add a trading account first, so the trades have somewhere to go.");
      play('error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (isCsvFile(file)) {
      await handleCsvFile(file);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setCsvReview(null);

    setIsExtracting(true);
    setExtractionError(null);

    try {
      const result = await analyzeTradeScreenshot(file);

      if (result.error === "MISSING_API_KEY") {
        setIsAiConfigOpen(true);
        setExtractionError("Reading a screenshot needs a Groq or Gemini key. Add one to continue.");
        return;
      }

      if (result.trades && result.trades.length > 0) {
        setExtractedData({ trades: result.trades });
        setIsImportModalOpen(true);
        setExtractionError(null);
      } else {
        setExtractionError(result.error || "No trades found in that image. Check your key or try another screenshot.");
        play('error');
      }
    } catch (error: any) {
      setExtractionError(error.message || "That screenshot could not be read.");
      play('error');
    } finally {
      setIsExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveImportedTrades = async (extractedTrades: any[]) => {
    const began = Date.now();
    const savedDates: Date[] = [];
    let undated = 0;
    try {
      for (const t of extractedTrades) {
        const grossPnl = parseFloat(t.profit) || 0;
        let comm = parseFloat(t.commission) || 0;

        // No fee on the row: use the account's rate per lot
        if (comm === 0) {
          const sym = String(t.symbol || '').toUpperCase();
          const isMetal = sym.includes('XAU') || sym.includes('XAG') || sym.includes('GOLD') || sym.includes('SILVER');
          const rate = isMetal ? (selectedAccount?.commissionMetals ?? 5) : (selectedAccount?.commissionForex ?? 5);
          comm = (parseFloat(t.volume) || 0) * rate;
        }

        const pnl = grossPnl - Math.abs(comm);
        const isoDate = normalizeImportedDateTime(t.date_time);
        if (!isoDate) undated++;
        const dateStr = isoDate || new Date().toISOString();
        const reason = t.close_reason && t.close_reason !== 'Unknown' ? t.close_reason : "";

        await addTrade({
          accountId: selectedAccountId || '',
          date: dateStr,
          symbol: t.symbol,
          action: t.type,
          size: `${t.volume} Lot`,
          entry: t.entry_price?.toString() || "",
          exit: t.exit_price?.toString() || "",
          result: pnl >= 0 ? `+$${pnl.toFixed(2)}` : `-$${Math.abs(pnl).toFixed(2)}`,
          isPositive: pnl >= 0,
          pnl,
          session: "Else",
          confidence: t.confidence || "Medium",
          duration: "",
          tag: reason,
          tags: reason ? [reason] : [],
          strategy: t.strategy || "",
        });
        savedDates.push(new Date(dateStr));
      }
      setImportNote({
        bad: false,
        title: savedDates.length > 0 ? `${nTrades(savedDates.length)} imported from the screenshot` : "Nothing was imported",
        ...(savedDates.length > 0 ? { chartsSince: began } : {}),
        lines: [...showImported(savedDates), ...(undated > 0 ? [`${nTrades(undated)} had no readable date, so ${undated === 1 ? "it was" : "they were"} saved under today. Open ${undated === 1 ? "it" : "them"} to set the right day.`] : [])],
      });
      if (savedDates.length > 0) play('success');
    } catch (error: any) {
      showImported(savedDates);
      setExtractionError(`${nTrades(savedDates.length)} saved before it stopped. ${error?.message ? `Reason: ${error.message}` : "Try the import again."}`);
      play('error');
    }
  };

  const handleSaveAiKeys = () => {
    setAiApiKey(tempAiKey);
    setGeminiApiKey(tempGeminiKey);
    setIsAiConfigOpen(false);
    setExtractionError(null);
    play('success');
  };

  /* ───────── view ───────── */

  const net = stats.totalPnl;
  const summary: { label: string; value: React.ReactNode; sub?: string; cls?: string }[] = [
    { label: 'Net P&L', value: <CountUp value={net} format={v => money(v)} />, sub: `${stats.total} trade${stats.total === 1 ? '' : 's'}`, cls: tone(net) },
    { label: 'Win rate', value: `${stats.winRate.toFixed(1)}%`, sub: `${stats.wins} won · ${stats.losses} lost` },
    { label: 'Profit factor', value: stats.profitFactor, sub: 'won ÷ lost' },
    { label: 'Avg win / loss', value: <><span className="ink-up">{money(stats.avgWin, 0)}</span><span className="ink-t4"> / </span><span className="ink-down">{stats.avgLoss ? money(-stats.avgLoss, 0) : '$0'}</span></>, sub: stats.avgLoss > 0 ? `${(stats.avgWin / stats.avgLoss).toFixed(2)}× payoff` : undefined },
    { label: 'Avg time in trade', value: stats.avgDuration, sub: stats.timed ? `from ${stats.timed} timed trade${stats.timed === 1 ? '' : 's'}` : 'no durations logged' },
  ];
  const filtersOn = !!q || filterSymbol !== "ALL" || !!filterDate || filterAction !== "ALL" || filterStrategy !== "ALL";
  const clearFilters = () => { setQ(""); patchParams({ symbol: null, date: null }); setFilterAction("ALL"); setFilterStrategy("ALL"); };
  const dayLabel = filterDate ? format(new Date(filterDate + "T12:00:00"), "EEE, MMM d, yyyy") : "";
  const onlyPicked = selectedTradeIds.length === 1 ? list.find(r => r.t.id === selectedTradeIds[0]) : undefined;
  const allIds = list.map(r => r.t.id);
  const count = selectedTradeIds.length;
  const plural = count === 1 ? '' : 's';

  return (
    <MotionConfig reducedMotion="user">
      <div className="ink flex flex-col min-h-full -mb-16 pb-16">
        <ShareTradeModal trade={sharing} onClose={() => setSharing(null)} />
        <PageHeader title="CFD trades" sub={selectedAccount ? `${selectedAccount.firm} — ${selectedAccount.name}` : undefined}>
          <button className="ink-btn-ghost" onClick={handleImportClick} disabled={isExtracting} title="Import trades from a CSV file or a screenshot of your broker history">
            <UploadCloud className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isExtracting ? 'Reading…' : 'Import'}</span>
          </button>
          <button className="ink-btn" onClick={handleOpenNewTrade}>
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Log trade</span>
          </button>
          <div className="hidden md:block"><ThemeToggle /></div>
        </PageHeader>

        <input type="file" accept=".csv,text/csv,image/png,image/jpeg,image/jpg" className="hidden" ref={fileInputRef} onChange={handleFileChange} />

        <main className="ink-page space-y-5">
          <Rise className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <h2 className="text-[30px] sm:text-[40px] leading-[1.22]"><span className="ink-grad">Every trade,</span><br /><span className="ink-t3">day by day.</span></h2>
            <div className="flex items-center gap-2 flex-wrap">
              {accounts.length > 1 && (
                <select className="ink-input !w-auto !py-1.5 !text-[12px] max-w-[200px]" value={selectedAccountId || ''} onChange={e => setSelectedAccountId(e.target.value)} aria-label="Account">
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.firm} — {a.name}</option>)}
                </select>
              )}
              <AnimatePresence initial={false}>
                {filterDate && (
                  <motion.button key="day" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.2, ease: EASE }}
                    className="ink-chip ink-chip-on cursor-pointer" style={{ padding: '6px 10px 6px 12px', fontSize: 12, borderRadius: 99 }} onClick={() => patchParams({ date: null })} title="Show every day again" aria-label={`Showing ${dayLabel} only. Remove this filter`}>
                    <CalendarDays className="w-3 h-3" /> {dayLabel} only <X className="w-3 h-3" />
                  </motion.button>
                )}
              </AnimatePresence>
              <Seg value={filterAction} onChange={v => setFilterAction(v)} options={SIDES} />
              <Seg value={filterRange} onChange={v => setFilterRange(v)} options={RANGES} />
            </div>
          </Rise>

          {/* Import status */}
          <AnimatePresence initial={false}>
            {isExtracting && (
              <motion.div key="reading" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: EASE }} className="overflow-hidden">
                <div className="ink-card px-5 py-4 flex items-center gap-3">
                  <span className="ink-skel w-9 h-9 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px]">Reading your screenshot</div>
                    <div className="text-[12px] ink-t3 mt-0.5">This can take a few seconds. You will get to check every trade before it is saved.</div>
                  </div>
                </div>
              </motion.div>
            )}
            {extractionError && !isExtracting && (
              <motion.div key="error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: EASE }} className="overflow-hidden">
                <div className="ink-card px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3" style={{ borderColor: 'color-mix(in srgb, var(--i-down) 30%, transparent)' }}>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] ink-down">Import did not finish</div>
                    <div className="text-[12.5px] ink-t2 mt-0.5 break-words">
                      {extractionError.includes('decommissioned')
                        ? 'The model your Groq key used has been retired. Add a Gemini key or an updated Groq key to import again.'
                        : extractionError}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button className="ink-btn-ghost ink-btn-sm" onClick={() => setExtractionError(null)}>Dismiss</button>
                    <button className="ink-btn ink-btn-sm" onClick={() => setIsAiConfigOpen(true)}><KeyRound className="w-3 h-3" /> Set up keys</button>
                  </div>
                </div>
              </motion.div>
            )}
            {loadError && (
              <motion.div key="load" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: EASE }} className="overflow-hidden">
                <div className="ink-card px-5 py-4" role="alert" style={{ borderColor: 'color-mix(in srgb, var(--i-down) 30%, transparent)' }}>
                  <div className="text-[13px] ink-down">Your trades could not be loaded, so this list may be out of date</div>
                  <div className="text-[12.5px] ink-t2 mt-0.5 break-words">Saved trades are safe. Refresh the page to try again. Reason: {loadError}</div>
                </div>
              </motion.div>
            )}
            {importNote && (
              <motion.div key="note" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.28, ease: EASE }} className="overflow-hidden">
                <div className="ink-card px-5 py-4 flex flex-col sm:flex-row sm:items-start gap-3" style={importNote.bad ? { borderColor: 'color-mix(in srgb, var(--i-down) 30%, transparent)' } : undefined} role="status">
                  <div className="min-w-0 flex-1">
                    <div className={`text-[13px] ${importNote.bad ? 'ink-down' : ''}`}>{importNote.title}</div>
                    {importNote.lines.map((x, i) => <div key={i} className="text-[12.5px] ink-t2 mt-0.5 break-words">{x}</div>)}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 self-start">
                    {importNote.chartsSince && !lacksColumn('proof') && <button className="ink-btn ink-btn-sm" onClick={() => navigate(`/charts?add=cfd&since=${importNote.chartsSince}`)}>Add their charts</button>}
                    <button className="ink-btn-ghost ink-btn-sm" onClick={() => setImportNote(null)}>Dismiss</button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Summary */}
          {scoped.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
              {summary.map((x, i) => (
                <Rise key={x.label} i={1 + i * 0.5} className={`ink-card px-4 py-3.5 min-w-0 ${i === 0 ? `ink-hero col-span-2 md:col-span-1 ${net >= 0 ? 'ink-hero-up' : 'ink-hero-down'} overflow-hidden` : ''}`}>
                  <div className="ink-label">{x.label}</div>
                  <div className={`${i === 0 ? 'text-[26px]' : 'text-[15px] sm:text-[19px]'} ink-num leading-tight mt-1.5 truncate ${x.cls || ''}`}>{x.value}</div>
                  {x.sub && <div className="text-[11px] ink-t3 ink-tnum mt-1 truncate">{x.sub}</div>}
                </Rise>
              ))}
            </div>
          )}

          {/* Filters */}
          {scoped.length > 0 && (
            <Rise i={3} className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label className="relative shrink-0">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ink-t3" />
                <input className="ink-input" style={{ paddingLeft: 32, borderRadius: 99 }} placeholder="Search symbol, strategy or tag" value={q} onChange={e => setQ(e.target.value)} aria-label="Search trades" />
              </label>
              {uniqueSymbols.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {["ALL", ...uniqueSymbols].map(s => (
                    <button key={s} className={`ink-chip ${filterSymbol === s ? 'ink-chip-on' : ''}`} style={{ padding: '6px 12px', fontSize: 12, borderRadius: 99 }} onClick={() => setFilterSymbol(s)}>{s === "ALL" ? "All symbols" : s}</button>
                  ))}
                </div>
              )}
              {uniqueStrategies.length > 0 && (
                <select className="ink-input !w-auto !py-1.5 !text-[12px] shrink-0 max-w-[190px]" style={{ borderRadius: 99 }} value={filterStrategy} onChange={e => setFilterStrategy(e.target.value)} aria-label="Strategy">
                  <option value="ALL">All strategies</option>
                  {uniqueStrategies.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
              <span className="flex-1" />
              {list.length > 0 && (
                <button className="ink-btn-ghost ink-btn-sm shrink-0 self-start sm:self-auto" onClick={handleExport} title={`Download the ${nTrades(list.length)} shown here as a CSV file`}>
                  <Download className="w-3 h-3" /> Export CSV
                </button>
              )}
              {list.length > 0 && (
                <span className="text-[12px] ink-t3 inline-flex items-center gap-2 cursor-pointer shrink-0" onClick={() => pick(allIds)}>
                  <Tick on={allIds.every(i => picked.has(i))} onClick={() => pick(allIds)} label="Select all" /> Select all
                </span>
              )}
            </Rise>
          )}

          {/* Trades, day by day */}
          {loading ? (
            <div className="ink-card p-5 space-y-2.5">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="ink-skel h-11" />)}</div>
          ) : list.length === 0 ? (
            <Rise i={2} className="ink-card">
              {scoped.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <EmptyArt />
                  <h3 className="text-[17px]">{filterRange === "ALL" ? 'No trades here yet' : 'No trades in this period'}</h3>
                  <p className="text-[13px] ink-t3 mt-1.5 max-w-sm mx-auto">Log a trade by hand, or import a CSV file or a screenshot of your broker history and check the trades it finds.</p>
                  <div className="flex items-center justify-center gap-2 mt-5 flex-wrap">
                    <button className="ink-btn" onClick={handleOpenNewTrade}><Plus className="w-3.5 h-3.5" /> Log trade</button>
                    <button className="ink-btn-ghost" onClick={handleImportClick} disabled={isExtracting}><UploadCloud className="w-3.5 h-3.5" /> Import CSV or screenshot</button>
                    {filterRange !== "ALL" && <button className="ink-btn-ghost" onClick={() => setFilterRange("ALL")}>Show all time</button>}
                  </div>
                </div>
              ) : (
                <div className="py-12 px-6 text-center">
                  <EmptyArt />
                  <h3 className="text-[17px]">{filterDate ? `No trades on ${dayLabel}` : 'Nothing matches'}</h3>
                  <p className="text-[13px] ink-t3 mt-1.5">{filterDate ? 'Clear the filters to see every day.' : 'Try a different search or filter.'}</p>
                  {filtersOn && <button className="ink-btn-ghost mt-4" onClick={clearFilters}>Clear filters</button>}
                </div>
              )}
            </Rise>
          ) : (
            <div className="space-y-4">
              {groups.slice(0, shownDays).map(([k, rows], gi) => {
                const dayNet = rows.reduce((s, r) => s + r.pnl, 0);
                const w = rows.filter(r => r.pnl > 0).length;
                const l = rows.filter(r => r.pnl < 0).length;
                const c = dayNet >= 0 ? 'var(--i-up)' : 'var(--i-down)';
                const ids = rows.map(r => r.t.id);
                return (
                  <Rise key={k} i={Math.min(gi, 6) * 0.6 + 4} className="ink-card overflow-hidden">
                    <DayHeader day={k} pnls={rows.map(r => r.pnl)} maxAbs={maxAbs} action={<button type="button" className="ink-icon-btn ink-share-ic shrink-0" onClick={() => setSharing(dayRecap(k, rows.map(r => ({ symbol: r.t.symbol || '—', pnl: r.pnl }))))} title="Make a picture of this day to share" aria-label="Share this day"><Share2 className="w-3.5 h-3.5" /></button>} lead={<Tick on={ids.every(i => picked.has(i))} onClick={() => pick(ids)} label="Select day" />} />
                    {gi === 0 && <div className={`hidden md:grid ${COLS} gap-3 px-6 pt-3 pb-2 ink-label`}>
                      <span /><span>Time</span><span>Symbol</span><span>Entry → Exit</span><span>Session</span><span>Strategy & tags</span><span className="text-right">Net P&L</span><span />
                    </div>}
                    {rows.map(row => {
                      const { t, d, pnl } = row;
                      const tc = pnl > 0 ? 'var(--i-up)' : pnl < 0 ? 'var(--i-down)' : 'var(--i-tx-4)';
                      const tags = tagsOf(t);
                      const frac = Math.abs(pnl) / maxAbs;
                      const on = picked.has(t.id);
                      const side = <span className={`ink-chip ${isBuy(t) ? 'ink-chip-up' : 'ink-chip-down'}`}>{isBuy(t) ? 'Buy' : 'Sell'}</span>;
                      return (
                        <div key={t.id} onClick={() => handleOpenEditTrade(t)} className="ink-row relative border-t first:border-t-0 md:first:border-t" style={{ borderColor: 'var(--i-line)', background: on ? 'rgb(var(--i-hi) / .05)' : undefined }}>
                          <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full" style={{ background: grad(tc, 'bottom') }} />
                          {/* desktop */}
                          <div className={`hidden md:grid ${COLS} gap-3 px-6 py-3 items-center text-[13px]`}>
                            <Tick on={on} onClick={() => pick([t.id])} label="Select trade" />
                            <span>
                              <span className="block ink-tnum ink-t2">{timeOf(d)}</span>
                              {t.duration && t.duration !== "—" && <span className="block text-[11px] ink-t4 ink-tnum truncate">{t.duration}</span>}
                            </span>
                            <span className="flex items-center gap-2 min-w-0">
                              <SymbolBadge symbol={t.symbol} color={tc} /><span className="truncate" style={{ fontWeight: 600 }}>{t.symbol}</span>{side}
                              <span className="text-[12px] ink-t3 ink-tnum truncate">{t.size || '1.0 Lot'}</span>
                            </span>
                            <span className="ink-tnum ink-t2 truncate">{t.entry || '—'} <span style={{ color: tc }}>→</span> {t.exit || '—'}</span>
                            <span className="ink-t3 truncate">{!t.session || t.session === 'Else' ? '—' : t.session}</span>
                            <span className="flex items-center gap-1 min-w-0 overflow-hidden">
                              {!t.strategy && tags.length === 0 && <span className="ink-t4">—</span>}
                              {t.strategy && <span className="ink-chip truncate" style={{ color: 'var(--i-tx)' }}>{t.strategy}</span>}
                              {tags.slice(0, 2).map(x => <span key={x} className="ink-chip truncate">{x}</span>)}
                              {tags.length > 2 && <span className="text-[11px] ink-t4 shrink-0">+{tags.length - 2}</span>}
                            </span>
                            <span className="text-right">
                              <span className={`block ink-num text-[14px] ${tone(pnl)}`}>{money(pnl)}</span>
                              <span className="block h-[3px] rounded-full mt-1.5 ml-auto" style={{ width: `${Math.max(4, frac * 100)}%`, background: grad(tc, 'left') }} />
                            </span>
                            <span className="flex items-center justify-end -mr-1.5">
                              <button type="button" className="ink-icon-btn" onClick={e => { e.stopPropagation(); askCoach(row); }} title="Ask coach about this trade" aria-label={`Ask coach about this ${t.symbol} trade`}><MessageCircle className="w-3.5 h-3.5" /></button>
                              <button type="button" className="ink-icon-btn ink-share-ic" onClick={e => { e.stopPropagation(); setSharing(shareOf(row)); }} title="Make a picture of this trade to share" aria-label={`Share this ${t.symbol} trade`}><Share2 className="w-3.5 h-3.5" /></button>
                            </span>
                          </div>
                          {/* mobile */}
                          <div className="md:hidden flex items-center gap-3 px-4 py-3">
                            <Tick on={on} onClick={() => pick([t.id])} label="Select trade" />
                            <span className="text-[12px] ink-tnum ink-t3 w-10 shrink-0">{timeOf(d)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 text-[13px]" style={{ fontWeight: 600 }}><span className="truncate">{t.symbol}</span> {side}</span>
                              <span className="block text-[11px] ink-t3 ink-tnum truncate mt-0.5">{t.entry || '—'} → {t.exit || '—'}{t.strategy ? ` · ${t.strategy}` : tags[0] ? ` · ${tags[0]}` : ''}</span>
                            </span>
                            <span className="text-right shrink-0">
                              <span className={`block text-[14px] ink-num ${tone(pnl)}`}>{money(pnl)}</span>
                              <span className="block text-[11px] ink-t3 ink-tnum">{t.size || '1.0 Lot'}</span>
                            </span>
                            <button type="button" className="ink-icon-btn -mr-2 shrink-0" onClick={e => { e.stopPropagation(); askCoach(row); }} title="Ask coach about this trade" aria-label={`Ask coach about this ${t.symbol} trade`}><MessageCircle className="w-3.5 h-3.5" /></button>
                            <button type="button" className="ink-icon-btn ink-share-ic -mr-2 shrink-0" onClick={e => { e.stopPropagation(); setSharing(shareOf(row)); }} title="Make a picture of this trade to share" aria-label={`Share this ${t.symbol} trade`}><Share2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>
                      );
                    })}
                  </Rise>
                );
              })}
              {groups.length > shownDays && (
                <button className="ink-card w-full py-3.5 text-[13px] ink-t2 ink-row" onClick={() => setShownDays(n => n + 10)}>
                  Show earlier days <span className="ink-t4">· {groups.length - shownDays} more</span>
                </button>
              )}
            </div>
          )}
        </main>

        {/* Selection bar */}
        <AnimatePresence>
          {count > 0 && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.28, ease: EASE }} className="fixed bottom-6 left-0 right-0 z-50 flex justify-center px-3 pointer-events-none">
              <div className="ink-overlay pointer-events-auto flex items-center gap-2 pl-4 pr-2 py-2 max-w-full" style={{ borderRadius: 14 }}>
                {isTagging ? (
                  <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); handleBulkTag(); }}>
                    <input className="ink-input !py-1.5 !text-[12px] !w-36" value={newTag} onChange={e => setNewTag(e.target.value)} placeholder="Tag name" aria-label="Tag to add" autoFocus />
                    <button type="submit" className="ink-btn ink-btn-sm" disabled={busy || !newTag.trim()}>{busy ? 'Adding…' : `Tag ${count}`}</button>
                    <button type="button" className="ink-icon-btn" onClick={() => setIsTagging(false)} aria-label="Cancel"><X className="w-4 h-4" /></button>
                  </form>
                ) : isCommissioning ? (
                  <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); handleBulkCommission(); }}>
                    <input className="ink-input ink-tnum !py-1.5 !text-[12px] !w-32" type="number" step="0.01" value={bulkCommission} onChange={e => setBulkCommission(e.target.value)} placeholder="Fee per trade" aria-label="Fee to take off each trade" autoFocus />
                    <button type="submit" className="ink-btn ink-btn-sm" disabled={busy || !bulkCommission.trim()} title="Takes this amount off the P&L of each selected trade">{busy ? 'Saving…' : 'Subtract'}</button>
                    <button type="button" className="ink-icon-btn" onClick={() => setIsCommissioning(false)} aria-label="Cancel"><X className="w-4 h-4" /></button>
                  </form>
                ) : confirming ? (
                  <>
                    <span className="text-[13px]">Delete {count} trade{plural} for good?</span>
                    <button className="ink-btn-ghost ink-btn-sm" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
                    <button className="ink-btn-danger ink-btn-sm" onClick={handleBulkDelete} disabled={busy}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
                  </>
                ) : (
                  <>
                    <span className="text-[13px] whitespace-nowrap mr-1">{bulkError ? <span className="ink-down">That didn't work.</span> : <><span className="ink-num">{count}</span> selected</>}</span>
                    {onlyPicked && <button className="ink-btn-ghost ink-btn-sm" onClick={() => askCoach(onlyPicked)} disabled={busy} title="Ask coach about this trade"><MessageCircle className="w-3 h-3" /><span className="hidden sm:inline">Ask coach</span></button>}
                    <button className="ink-btn-ghost ink-btn-sm" onClick={() => { resetBar(); setIsTagging(true); }} disabled={busy} title="Add a tag"><Tag className="w-3 h-3" /><span className="hidden sm:inline">Tag</span></button>
                    <button className="ink-btn-ghost ink-btn-sm" onClick={() => { resetBar(); setIsCommissioning(true); }} disabled={busy} title="Take a fee off each trade"><span className="ink-tnum">$</span><span className="hidden sm:inline">Fee</span></button>
                    {count > 1 && <button className="ink-btn-ghost ink-btn-sm" onClick={handleBulkClub} disabled={busy} title="Combine the selected trades into one"><Layers className="w-3 h-3" /><span className="hidden sm:inline">{busy ? 'Merging…' : 'Merge'}</span></button>}
                    <button className="ink-btn-ghost ink-btn-sm" style={{ color: 'var(--i-down)', borderColor: 'color-mix(in srgb, var(--i-down) 45%, transparent)' }} onClick={() => setConfirming(true)} disabled={busy} title="Delete"><Trash2 className="w-3 h-3" /><span className="hidden sm:inline">Delete</span></button>
                    <button className="ink-icon-btn" onClick={clearSelection} aria-label="Clear selection"><X className="w-4 h-4" /></button>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <TradeModal
          isOpen={isTradeModalOpen}
          onClose={() => { setIsTradeModalOpen(false); setEditingTrade(null); }}
          onSubmit={handleTradeSubmit}
          trade={editingTrade}
          fetchProof={fetchTradeProof}
        />

        <ImportTradesModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onSave={csvReview ? handleSaveCsvTrades : handleSaveImportedTrades}
          initialData={extractedData}
          source={csvReview ? 'csv' : 'screenshot'}
          notice={csvReview && (csvReview.skipped > 0 || csvReview.errors.length > 0 || csvReview.warnings.length > 0) ? (
            <div className="space-y-1">
              {csvReview.skipped > 0 && <div>{nTrades(csvReview.skipped)} in {csvReview.file} {csvReview.skipped === 1 ? 'is' : 'are'} already in your journal and {csvReview.skipped === 1 ? 'was' : 'were'} skipped.</div>}
              {csvReview.warnings.map(w => <div key={w} style={{ color: 'var(--i-warn)' }}>{w}</div>)}
              {csvReview.errors.length > 0 && <div>{csvReview.errors.length} line{csvReview.errors.length === 1 ? '' : 's'} could not be read and will not be imported.</div>}
              {issueLines(csvReview.errors).map(x => <div key={x} className="ink-t3 ink-tnum">{x}</div>)}
            </div>
          ) : undefined}
        />

        {/* Keys for reading screenshots */}
        <Modal
          open={isAiConfigOpen}
          onClose={() => setIsAiConfigOpen(false)}
          title="Keys for screenshot import"
          sub="A screenshot is read by Groq or Gemini using your own key. One key is enough. Keys stay in this browser."
          footer={
            <>
              <button className="ink-btn-ghost" onClick={() => setIsAiConfigOpen(false)}>Cancel</button>
              <button className="ink-btn" onClick={handleSaveAiKeys}>Save keys</button>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Groq key" hint={<a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="underline">Get a free key</a>}>
              <input className="ink-input ink-mono" type="password" autoComplete="off" placeholder="gsk_..." value={tempAiKey} onChange={e => setTempAiKey(e.target.value)} />
            </Field>
            <Field label="Gemini key" hint={<a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="underline">Get a free key</a>}>
              <input className="ink-input ink-mono" type="password" autoComplete="off" placeholder="AIza..." value={tempGeminiKey} onChange={e => setTempGeminiKey(e.target.value)} />
            </Field>
          </div>
        </Modal>
      </div>
    </MotionConfig>
  );
}

function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={e => { e.stopPropagation(); onClick(); }} className="w-[18px] h-[18px] shrink-0 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors"
      style={{ background: on ? 'var(--i-cta)' : 'transparent', border: `1px solid ${on ? 'transparent' : 'var(--i-line-2)'}`, color: 'var(--i-cta-tx)' }}>
      {on && <Check className="w-3 h-3" strokeWidth={3} />}
    </button>
  );
}
