import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  LayoutGrid,
  Wallet,
  CandlestickChart,
  Sparkles,
  TrendingUp,
  Settings2,
  CircleUser,
  Activity,
  History,
  Crosshair,
  Plus,
  Upload,
  CornerDownLeft,
  Zap,
  BarChart3,
  Bot,
  LineChart,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { useTrades } from "../hooks/useTrades";
import { play } from "../lib/sound";
import "../styles/ink.css";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

type Category = "PAGES" | "QUICK ACTIONS" | "ANALYTICS" | "RECENT TRADES" | "SYMBOLS";

interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  path?: string;
  category: Category;
  badge?: string;
  badgeTone?: "up" | "down";
  action?: () => void;
}

const EASE = [0.2, 0.9, 0.3, 1] as const;

// Pages. Every path here must exist in App.tsx.
const PAGE_ITEMS: SearchResult[] = [
  { id: "dashboard", title: "Overview", subtitle: "Equity curve, recent trades and P&L", icon: LayoutGrid, path: "/dashboard", category: "PAGES" },
  { id: "futures", title: "Futures journal", subtitle: "Futures trades, daily journal and insights", icon: CandlestickChart, path: "/futures", category: "PAGES" },
  { id: "trades", title: "Trade history", subtitle: "Every trade, with filters and P&L breakdown", icon: History, path: "/trades", category: "PAGES" },
  { id: "ai-engine", title: "Coach", subtitle: "Ask about your trades and patterns", icon: Sparkles, path: "/ai-engine", category: "PAGES" },
  { id: "calendar", title: "Calendar", subtitle: "Every day of the month, green or red", icon: Clock, path: "/calendar", category: "PAGES" },
  { id: "rules", title: "Rules", subtitle: "Your trading rules and what breaking them cost", icon: Zap, path: "/rules", category: "PAGES" },
  { id: "screenshots", title: "Chart Room", subtitle: "Every chart screenshot you saved, with the coach on hand", icon: Activity, path: "/charts", category: "PAGES" },
  { id: "report", title: "Weekly report", subtitle: "The week in one page, ready to print", icon: BarChart3, path: "/report", category: "PAGES" },
  { id: "goals", title: "Goals", subtitle: "Daily, weekly and monthly targets", icon: Crosshair, path: "/goals", category: "PAGES" },
  { id: "accounts", title: "Accounts", subtitle: "Capital, broker accounts and rules", icon: Wallet, path: "/accounts", category: "PAGES" },
  { id: "settings", title: "Settings", subtitle: "Preferences, theme and display", icon: Settings2, path: "/settings", category: "PAGES" },
  { id: "profile", title: "Profile", subtitle: "Account details and security", icon: CircleUser, path: "/profile", category: "PAGES" },
];

const QUICK_ACTIONS: SearchResult[] = [
  { id: "new-trade", title: "Log a trade", subtitle: "Record an entry or execution by hand", icon: Plus, path: "/dashboard", category: "QUICK ACTIONS" },
  { id: "import", title: "Import a trade screenshot", subtitle: "Read a trade from an MT5 or TradingView screenshot", icon: Upload, path: "/dashboard", category: "QUICK ACTIONS" },
  { id: "set-goals", title: "Update goals", subtitle: "Set daily max loss and profit targets", icon: Crosshair, path: "/goals", category: "QUICK ACTIONS" },
  { id: "view-equity", title: "View equity curve", subtitle: "Cumulative growth over time", icon: LineChart, path: "/dashboard", category: "QUICK ACTIONS" },
  { id: "ai-analysis", title: "Ask the coach", subtitle: "Have the coach look over your recent trades", icon: Bot, path: "/ai-engine", category: "QUICK ACTIONS" },
];

const ANALYTICS_ITEMS: SearchResult[] = [
  { id: "win-rate", title: "Win rate", subtitle: "Win and loss ratios by symbol and session", icon: BarChart3, path: "/trades", category: "ANALYTICS" },
  { id: "profit-factor", title: "Profit factor", subtitle: "Gross profit against gross loss", icon: TrendingUp, path: "/dashboard", category: "ANALYTICS" },
  { id: "best-sessions", title: "Session stats", subtitle: "London, New York and Asia performance", icon: Clock, path: "/trades", category: "ANALYTICS" },
  { id: "streak", title: "Consistency streak", subtitle: "Consecutive disciplined trading days", icon: Zap, path: "/goals", category: "ANALYTICS" },
];

const CATEGORY_ORDER: Category[] = ["PAGES", "QUICK ACTIONS", "ANALYTICS", "SYMBOLS", "RECENT TRADES"];

const CATEGORY_LABELS: Record<Category, string> = {
  "PAGES": "Pages",
  "QUICK ACTIONS": "Quick actions",
  "ANALYTICS": "Insights",
  "SYMBOLS": "Symbols",
  "RECENT TRADES": "Trades",
};

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { trades } = useTrades();

  // Filter results
  const filteredResults = React.useMemo(() => {
    const q = query.toLowerCase().trim();
    const results: SearchResult[] = [];

    if (!q) {
      results.push(...PAGE_ITEMS, ...QUICK_ACTIONS);
      return results;
    }

    const matches = (item: SearchResult) =>
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      (item.badge || "").toLowerCase().includes(q);

    results.push(
      ...[...PAGE_ITEMS, ...QUICK_ACTIONS, ...ANALYTICS_ITEMS].filter(matches)
    );

    // Live trade search
    if (q.length > 1) {
      const uniqueSymbols: string[] = Array.from(
        new Set((trades || []).map((t) => String(t.symbol)))
      );
      const matchedSymbols = uniqueSymbols
        .filter((s) => s.toLowerCase().includes(q))
        .slice(0, 3)
        .map((s) => ({
          id: `sym-${s}`,
          title: s,
          subtitle: `All trades in ${s}`,
          icon: Activity,
          path: `/trades?symbol=${encodeURIComponent(s)}`,
          category: "SYMBOLS" as Category,
        }));
      results.push(...matchedSymbols);

      const matchedTrades = (trades || [])
        .filter(
          (t) =>
            String(t.symbol).toLowerCase().includes(q) ||
            (t.tag && String(t.tag).toLowerCase().includes(q)) ||
            (t.strategy && String(t.strategy).toLowerCase().includes(q))
        )
        .slice(0, 4)
        .map((t) => ({
          id: t.id,
          title: `${t.action} ${t.symbol}`,
          subtitle: `${new Date(t.date).toLocaleDateString()} · ${Number(t.pnl) >= 0 ? "+" : ""}$${Math.abs(Number(t.pnl) || 0).toFixed(2)} ${t.strategy ? `· ${t.strategy}` : ""}`,
          icon: History,
          path: "/trades",
          category: "RECENT TRADES" as Category,
          badge: t.isPositive || Number(t.pnl) >= 0 ? "Win" : "Loss",
          badgeTone: (t.isPositive || Number(t.pnl) >= 0 ? "up" : "down") as "up" | "down",
        }));
      results.push(...matchedTrades);
    }

    return results;
  }, [query, trades]);

  // One closing sound, however the palette was dismissed
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) play("close");
    wasOpen.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === "Escape") { onClose(); return; }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((p) => Math.min(p + 1, filteredResults.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((p) => Math.max(p - 1, 0));
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const sel = filteredResults[selectedIndex];
        if (sel) handleSelect(sel);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, filteredResults, selectedIndex]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${selectedIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  const handleSelect = (result: SearchResult) => {
    if (result.path) navigate(result.path);
    if (result.action) result.action();
    onClose();
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div className="ink fixed inset-0 z-[9999] flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-3 sm:px-4" style={{ background: "transparent" }}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 ink-backdrop"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            initial={{ opacity: 0, scale: 0.98, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -8 }}
            transition={{ duration: 0.26, ease: EASE }}
            className="ink-overlay relative w-full max-w-[620px] overflow-hidden flex flex-col"
          >
            <div className="flex items-center gap-3 px-4 sm:px-5 h-14 border-b shrink-0" style={{ borderColor: "var(--i-line)" }}>
              <Search className="w-4 h-4 shrink-0 ink-t3" />
              <input
                ref={inputRef}
                type="text"
                autoFocus
                placeholder="Search pages, actions, trades, symbols"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0); }}
                className="flex-1 min-w-0 bg-transparent border-none text-[15px] placeholder:text-[var(--i-tx-4)]"
                style={{ color: "var(--i-tx)", outline: "none" }}
                role="combobox"
                aria-expanded="true"
                aria-controls="command-palette-list"
                aria-activedescendant={filteredResults[selectedIndex] ? `cmd-${filteredResults[selectedIndex].id}` : undefined}
              />
              <button onClick={onClose} className="ink-kbd cursor-pointer shrink-0" aria-label="Close search" data-silent>esc</button>
            </div>

            <div ref={listRef} id="command-palette-list" role="listbox" className="flex-1 max-h-[56vh] overflow-y-auto ink-scroll p-2">
              {filteredResults.length > 0 ? (
                CATEGORY_ORDER.map((cat) => {
                  const catItems = filteredResults.filter((r) => r.category === cat);
                  if (!catItems.length) return null;

                  return (
                    <div key={cat} className="mb-2 last:mb-0">
                      <div className="ink-label px-3 pt-2 pb-1.5">{CATEGORY_LABELS[cat]}</div>
                      {catItems.map((item) => {
                        const globalIndex = filteredResults.indexOf(item);
                        const isSelected = selectedIndex === globalIndex;
                        const Icon = item.icon;

                        return (
                          <button
                            key={item.id}
                            id={`cmd-${item.id}`}
                            role="option"
                            aria-selected={isSelected}
                            data-idx={globalIndex}
                            onClick={() => handleSelect(item)}
                            onMouseMove={() => { if (!isSelected) setSelectedIndex(globalIndex); }}
                            className="ink-row relative w-full flex items-center gap-3 px-3 py-2.5 rounded-[11px] text-left"
                          >
                            {isSelected && (
                              <motion.span
                                layoutId="command-palette-highlight"
                                className="absolute inset-0 rounded-[11px] border"
                                style={{ background: "var(--i-chip)", borderColor: "var(--i-line)" }}
                                transition={{ duration: 0.18, ease: EASE }}
                              />
                            )}
                            <span
                              className="relative w-8 h-8 rounded-[9px] border flex items-center justify-center shrink-0 transition-colors"
                              style={{ background: "var(--i-raised)", borderColor: "var(--i-line)", color: isSelected ? "var(--i-up)" : "var(--i-tx-3)" }}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="relative min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="text-[13.5px] truncate" style={{ color: "var(--i-tx)", fontWeight: 500 }}>{item.title}</span>
                                {item.badge && (
                                  <span className={`ink-chip ${item.badgeTone === "up" ? "ink-chip-up" : item.badgeTone === "down" ? "ink-chip-down" : ""}`}>{item.badge}</span>
                                )}
                              </span>
                              <span className="block text-[12px] ink-t3 truncate mt-0.5">{item.subtitle}</span>
                            </span>
                            <CornerDownLeft
                              className="relative w-3.5 h-3.5 shrink-0 transition-opacity hidden sm:block"
                              style={{ color: "var(--i-tx-3)", opacity: isSelected ? 1 : 0 }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              ) : (
                <div className="py-12 px-6 text-center">
                  <span className="w-10 h-10 rounded-[12px] border flex items-center justify-center mx-auto ink-t3" style={{ background: "var(--i-raised)", borderColor: "var(--i-line)" }}>
                    <Search className="w-4 h-4" />
                  </span>
                  <p className="text-[14px] mt-4" style={{ color: "var(--i-tx)", fontWeight: 500 }}>Nothing matches "{query}"</p>
                  <p className="text-[12.5px] ink-t3 mt-1">Try a page name, a symbol or a strategy.</p>
                </div>
              )}
            </div>

            <div className="hidden sm:flex items-center justify-between px-5 py-2.5 border-t text-[12px] ink-t3 shrink-0" style={{ borderColor: "var(--i-line)", background: "var(--i-raised)" }}>
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5"><kbd className="ink-kbd">↑</kbd><kbd className="ink-kbd">↓</kbd>Move</span>
                <span className="flex items-center gap-1.5"><kbd className="ink-kbd">↵</kbd>Open</span>
              </div>
              <span className="flex items-center gap-1.5"><kbd className="ink-kbd">esc</kbd>Close</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
