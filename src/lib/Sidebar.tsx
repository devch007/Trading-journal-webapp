import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { TrendingUp, LayoutGrid, Sparkles, Wallet, Target, Search, PanelLeftClose, PanelLeft, LogOut, Settings, CandlestickChart, Volume2, VolumeX, CalendarDays, ShieldCheck, FileText } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { soundEnabled, setSoundEnabled } from "./sound";

interface SidebarProps { isMobileOpen?: boolean; setIsMobileOpen?: (val: boolean) => void }

const SECTIONS = [
  { title: "Journal", items: [
    { title: "Overview", icon: LayoutGrid, href: "/dashboard", shortcut: "1" },
    { title: "CFD Trades", icon: TrendingUp, href: "/trades", shortcut: "2" },
    { title: "Futures Journal", icon: CandlestickChart, href: "/futures", shortcut: "0" },
    { title: "Calendar", icon: CalendarDays, href: "/calendar", shortcut: "6" },
    { title: "Coach", icon: Sparkles, href: "/ai-engine", shortcut: "3" },
  ] },
  { title: "Plan", items: [
    { title: "Accounts", icon: Wallet, href: "/accounts", shortcut: "4" },
    { title: "Goals", icon: Target, href: "/goals", shortcut: "5" },
    { title: "Rules", icon: ShieldCheck, href: "/rules", shortcut: "7" },
    { title: "Weekly report", icon: FileText, href: "/report", shortcut: "8" },
  ] },
  { title: "System", items: [
    { title: "Settings", icon: Settings, href: "/settings", shortcut: "9" },
  ] },
];

export function Sidebar({ isMobileOpen, setIsMobileOpen }: SidebarProps) {
  const location = useLocation();
  const { user, userProfile, logout } = useAuth();
  const [collapsed, setCollapsed] = useState<boolean>(() => typeof window !== "undefined" && localStorage.getItem("sidebar_collapsed") === "true");
  const [sound, setSound] = useState(soundEnabled);

  useEffect(() => {
    const toggle = () => setCollapsed(prev => { localStorage.setItem("sidebar_collapsed", String(!prev)); return !prev; });
    const onSound = (e: Event) => setSound((e as CustomEvent).detail);
    window.addEventListener("toggleSidebarCollapse", toggle);
    window.addEventListener("tradex-sound", onSound);
    return () => { window.removeEventListener("toggleSidebarCollapse", toggle); window.removeEventListener("tradex-sound", onSound); };
  }, []);

  const toggleCollapse = () => window.dispatchEvent(new CustomEvent("toggleSidebarCollapse"));
  const isActive = (path: string) => (path === "/dashboard" ? location.pathname === "/dashboard" || location.pathname === "/" : location.pathname.startsWith(path));
  const email = userProfile?.email || user?.email || "";
  const name = (userProfile as any)?.displayName || (email ? email.split("@")[0] : "Trader");
  const slim = collapsed && !isMobileOpen;

  return (
    <aside className={`flex flex-col h-full shrink-0 z-50 select-none border-r fixed inset-y-0 left-0 md:static transition-[width,transform] duration-300 ${slim ? "w-[68px]" : "w-[248px]"} ${isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
      style={{ background: "var(--i-panel)", borderColor: "var(--i-line)", transitionTimingFunction: "var(--i-ease)" }}>
      <div className={`h-[72px] flex items-center shrink-0 ${slim ? "justify-center" : "justify-between px-4"}`}>
        <Link to="/dashboard" className="flex items-center gap-2.5 group" aria-label="TradeX home">
          <span className="w-8 h-8 rounded-[10px] flex items-center justify-center text-[14px] transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-105" style={{ background: "var(--i-cta)", color: "var(--i-cta-tx)", fontWeight: 700 }}>X</span>
          {!slim && <span className="text-[18px]" style={{ fontWeight: 600, letterSpacing: "-0.04em", color: "var(--i-tx)" }}>TradeX</span>}
        </Link>
        {!slim && <button onClick={toggleCollapse} title="Collapse sidebar ( [ )" aria-label="Collapse sidebar" className="ink-icon-btn hidden md:inline-flex"><PanelLeftClose className="w-4 h-4" /></button>}
      </div>

      <div className={slim ? "px-3 pb-2" : "px-3 pb-3"}>
        {slim ? (
          <button onClick={toggleCollapse} title="Expand sidebar ( [ )" aria-label="Expand sidebar" className="ink-icon-btn w-full"><PanelLeft className="w-4 h-4" /></button>
        ) : (
          <button onClick={() => window.dispatchEvent(new CustomEvent("openCommandPalette"))} className="w-full h-9 px-3 rounded-[10px] border flex items-center gap-2.5 text-[13px] ink-t3 cursor-pointer transition-colors hover:border-[var(--i-line-2)]" style={{ background: "var(--i-raised)", borderColor: "var(--i-line)" }}>
            <Search className="w-3.5 h-3.5" /><span className="flex-1 text-left">Search</span><span className="ink-kbd">⌘K</span>
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto no-scrollbar px-3 space-y-5 pt-1">
        {SECTIONS.map(section => (
          <div key={section.title}>
            {!slim && <p className="ink-label px-2.5 mb-1.5">{section.title}</p>}
            <div className="space-y-0.5">
              {section.items.map(item => {
                const on = isActive(item.href);
                return (
                  <Link key={item.href} to={item.href} data-on={on} onClick={() => setIsMobileOpen?.(false)} title={slim ? `${item.title} (${item.shortcut})` : undefined} className={`ink-nav group ${slim ? "justify-center !px-0" : ""}`}>
                    {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-[10px] border" style={{ background: "var(--i-chip)", borderColor: "var(--i-line)" }} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                    {on && <motion.span layoutId="nav-dot" className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full" style={{ background: "var(--i-up)", boxShadow: "0 0 10px var(--i-up)" }} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                    <item.icon className="relative w-4 h-4 shrink-0" style={on ? { color: "var(--i-up)" } : undefined} />
                    {!slim && <><span className="relative flex-1 truncate" style={{ fontWeight: on ? 500 : 400 }}>{item.title}</span><span className="relative ink-kbd opacity-0 group-hover:opacity-100 transition-opacity">{item.shortcut}</span></>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t" style={{ borderColor: "var(--i-line)" }}>
        {slim ? (
          <Link to="/profile" title={name} className="flex justify-center"><Avatar name={name} /></Link>
        ) : (
          <div className="flex items-center gap-1 p-1.5 rounded-[12px] border" style={{ background: "var(--i-raised)", borderColor: "var(--i-line)" }}>
            <Link to="/profile" className="flex items-center gap-2.5 min-w-0 flex-1 group">
              <Avatar name={name} />
              <span className="min-w-0"><span className="block text-[12.5px] truncate" style={{ color: "var(--i-tx)", fontWeight: 500 }}>{name}</span><span className="block text-[10.5px] ink-t3 truncate">{email}</span></span>
            </Link>
            <button onClick={() => setSoundEnabled(!sound)} data-silent title={sound ? "Turn sounds off" : "Turn sounds on"} aria-label={sound ? "Turn sounds off" : "Turn sounds on"} className="ink-icon-btn !w-7 !h-7 shrink-0">{sound ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}</button>
            <button onClick={logout} title="Log out" aria-label="Log out" className="ink-icon-btn !w-7 !h-7 shrink-0"><LogOut className="w-3.5 h-3.5" /></button>
          </div>
        )}
      </div>
    </aside>
  );
}

function Avatar({ name }: { name: string }) {
  return <span className="w-8 h-8 rounded-[10px] flex items-center justify-center text-[12px] shrink-0" style={{ background: "linear-gradient(140deg, color-mix(in srgb, var(--i-up) 80%, white), color-mix(in srgb, var(--i-up) 55%, black))", color: "#04130d", fontWeight: 700 }}>{name.charAt(0).toUpperCase()}</span>;
}
