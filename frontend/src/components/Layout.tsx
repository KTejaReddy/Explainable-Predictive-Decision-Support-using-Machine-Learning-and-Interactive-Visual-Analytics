import React, { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  Bot,
  Boxes,
  ChartScatter,
  Cpu,
  Database,
  Eye,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plug,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ROLE_COLORS, ROLE_LABELS, navFor } from "../lib/permissions";
import { cx, timeAgo } from "../lib/utils";

const ICONS: Record<string, React.ReactNode> = {
  "layout-dashboard": <LayoutDashboard className="h-[17px] w-[17px]" />,
  database: <Database className="h-[17px] w-[17px]" />,
  wand: <Wand2 className="h-[17px] w-[17px]" />,
  cpu: <Cpu className="h-[17px] w-[17px]" />,
  boxes: <Boxes className="h-[17px] w-[17px]" />,
  sparkles: <Sparkles className="h-[17px] w-[17px]" />,
  eye: <Eye className="h-[17px] w-[17px]" />,
  sliders: <Sliders className="h-[17px] w-[17px]" />,
  "chart-scatter": <ChartScatter className="h-[17px] w-[17px]" />,
  "file-text": <FileText className="h-[17px] w-[17px]" />,
  bot: <Bot className="h-[17px] w-[17px]" />,
  plug: <Plug className="h-[17px] w-[17px]" />,
  shield: <Shield className="h-[17px] w-[17px]" />,
  settings: <Settings className="h-[17px] w-[17px]" />,
};

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, permissions, logout } = useAuth();
  const navigate = useNavigate();
  const items = navFor(permissions);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-sky2 shadow-lg shadow-accent/30">
          <Activity className="h-5 w-5 text-white" />
        </div>
        <div>
          <p className="text-sm font-extrabold tracking-tight text-white">DecisionIntel</p>
          <p className="text-[10px] font-medium uppercase tracking-widest text-slate-500">AI Platform</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {items.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={onNavigate}
            className={({ isActive }) =>
              cx(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all",
                isActive
                  ? "bg-accent/15 text-white shadow-inner"
                  : "text-slate-400 hover:bg-base-800 hover:text-slate-200"
              )
            }
          >
            {({ isActive }) => (
              <>
                <span className={cx("transition-colors", isActive ? "text-accent-400" : "text-slate-500 group-hover:text-slate-300")}>
                  {ICONS[item.icon]}
                </span>
                {item.label}
                {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-base-700/70 p-3">
        {user && (
          <div className="flex items-center gap-3 rounded-lg bg-base-900/70 p-3">
            <div className={cx("flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold", ROLE_COLORS[user.role] || "bg-base-700 text-white")}>
              {user.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{user.full_name || user.username}</p>
              <p className="truncate text-[11px] text-slate-500">{ROLE_LABELS[user.role]}</p>
            </div>
            <button
              onClick={() => {
                logout();
                navigate("/login");
              }}
              title="Sign out"
              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-base-700 hover:text-coral"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data, refetch } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get<any[]>("/notifications"),
  });
  const { data: unread } = useQuery({ queryKey: ["unread"], queryFn: () => api.get<{ count: number }>("/notifications/unread-count"), refetchInterval: 30000 });

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const markAll = async () => {
    await api.post("/notifications/read-all");
    refetch();
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="relative rounded-lg p-2 text-slate-400 transition-colors hover:bg-base-800 hover:text-white">
        <Bell className="h-[18px] w-[18px]" />
        {unread && unread.count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-white">
            {unread.count > 99 ? "99+" : unread.count}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-base-600 bg-base-850 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-base-700 px-4 py-3">
              <p className="text-sm font-bold text-white">Notifications</p>
              <button onClick={markAll} className="text-[11px] font-semibold text-accent-400 hover:text-accent-400/80">
                Mark all read
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {(data || []).length === 0 && <p className="px-4 py-8 text-center text-xs text-slate-500">No notifications yet</p>}
              {(data || []).map((n) => (
                <div key={n.id} className={cx("border-b border-base-700/50 px-4 py-3 transition-colors hover:bg-base-800", !n.read && "bg-accent/[0.04]")}>
                  <div className="flex items-start gap-2">
                    <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", n.read ? "bg-base-600" : "bg-accent")} />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-slate-200">{n.title}</p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</p>}
                      <p className="mt-1 text-[10px] text-slate-600">{timeAgo(n.created_at)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setMobileOpen(false), [location.pathname]);

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="hidden w-60 shrink-0 border-r border-base-700/60 bg-base-900/60 lg:block">
        <SidebarContent />
      </aside>
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className="fixed inset-y-0 left-0 z-50 w-60 border-r border-base-700 bg-base-900 shadow-2xl lg:hidden"
          >
            <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-4 text-slate-500 hover:text-white">
              <X className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setMobileOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-base-700/60 bg-base-900/70 px-4 backdrop-blur">
          <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-400 hover:bg-base-800 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <div className="relative hidden md:block">
            <input placeholder="Search the platform… (Ctrl K)" className="input w-64 py-1.5 pl-8 text-xs" />
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600">⌕</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-mint/25 bg-mint/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-mint sm:flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint" /> Online
            </span>
            <NotificationsBell />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
