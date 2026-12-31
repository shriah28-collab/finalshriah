import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { useLocationTracking } from "@/hooks/use-location-tracking";
import { LocationPermissionGate } from "@/components/location-permission-gate";
import { NativePushRegistrar } from "@/components/native-push-registrar";
import { BrandLogo } from "@/components/brand-logo";
import { AppSplash } from "@/components/app-splash";
import { KeyboardAssist } from "@/components/keyboard-assist";
import { RulesRuntime } from "@/components/rules-runtime";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Link, Outlet, useNavigate, useRouter, useRouterState, createFileRoute, Navigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard, Store, FileBarChart, Settings, Wallet,
  Menu, X, ChevronRight, ChevronLeft, Sparkles, Users, ShieldCheck, LogOut, HardDriveDownload,
  Package, ClipboardCheck, ShoppingCart, ClipboardList, AlertTriangle, ArrowDownCircle, ArrowUpCircle, BookOpen, Workflow, Bell, Home,
  Globe, CalendarCheck, CalendarRange, TrendingUp, Building2, Lock, PanelLeftClose, PanelLeftOpen, Undo2, Receipt, Truck, FolderLock, ShoppingBasket,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { WorkingDateProvider } from "@/hooks/use-working-date";
import { WorkingDatePill } from "@/components/working-date-pill";
import { OfflineManager } from "@/components/offline-manager";
import { WalletOutboxBar } from "@/components/wallet-outbox-bar";

import { useUserAccess } from "@/hooks/use-user-access";
import { pageKeyFromPath, type PageKey } from "@/lib/page-access";
import { Card } from "@/components/ui/card";
import { OrderNotificationsProvider } from "@/hooks/use-order-notifications";
import { NotificationBell } from "@/components/notification-bell";
import { GlobalRefreshButton } from "@/components/global-refresh-button";
import { useGlobalPreferences } from '@/components/global-preferences-provider';

const ICON_TONES = [
  "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/20 text-amber-600 dark:text-amber-400",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  "bg-teal-500/15 text-teal-600 dark:text-teal-400",
  "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
  "bg-pink-500/15 text-pink-600 dark:text-pink-400",
  "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
];
/** Stable colour per menu item (same item always gets the same colour). */
function iconTone(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return ICON_TONES[h % ICON_TONES.length];
}

// Lazy-load heavy chrome — neither blocks first paint, both ship their own chunk.
const GlobalSearch = lazy(() => import("@/components/global-search").then(m => ({ default: m.GlobalSearch })));
const GlobalAiButton = lazy(() => import("@/components/global-ai-button").then(m => ({ default: m.GlobalAiButton })));

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

const BOTTOM_NAV = [
  { to: "/summary", labelKey: "nav.home", icon: Home },
  { to: "/shop", labelKey: "nav.shop", icon: Store },
  { to: "/store-admin", labelKey: "nav.wholesale", icon: Globe },
  { to: "/reports", labelKey: "nav.reports", icon: FileBarChart },
] as const;

type NavItem = {
  to: string;
  label: string;
  icon: any;
  pageKey?: PageKey;
  adminOnly?: boolean;
  search?: Record<string, string>;
};

type NavGroup = { title: string; items: NavItem[]; collapsible?: boolean };

// Minimal sidebar — only the essential workspaces. All other features remain
// accessible from inside their related pages (Shop and WholeSale).
const NAV_GROUPS: NavGroup[] = [
  {
    title: "",
    items: [
      { to: "/ai-insights",        label: "ShRiAh AI",               icon: Sparkles,      pageKey: "ai-insights" },
      { to: "/purchase-tax",       label: "Purchase Tax Management", icon: Receipt,       pageKey: "purchase-tax" },
      { to: "/price-compare",      label: "Price Compare",           icon: TrendingUp,    pageKey: "price-compare" },
      { to: "/company-vault",      label: "Company Vault",           icon: FolderLock,    pageKey: "company-vault" },
      { to: "/company-transactions", label: "Company Transactions",  icon: Building2,     pageKey: "company-transactions" },
      { to: "/ahsan-account", label: "Ahsan Account", icon: Wallet, pageKey: "ahsan-account", adminOnly: true },
      { to: "/approvals",          label: "Review",                  icon: ClipboardCheck, adminOnly: true },
      { to: "/employees",          label: "Employees",               icon: Users,         pageKey: "employees" },
      { to: "/daily-closing",      label: "Daily Closing",           icon: CalendarCheck, pageKey: "daily-closing" },
      { to: "/daily-report",       label: "Daily Report",            icon: ClipboardList, pageKey: "daily-report" },
      { to: "/my-expenses",        label: "My Wallet",               icon: Wallet,        pageKey: "my-expenses" },
    ],
  },
  {
    title: "Workspace",
    collapsible: true,
    items: [
      { to: "/monthly-snapshot",   label: "Monthly Snapshot",        icon: CalendarRange, pageKey: "reports" },
      { to: "/profit-summary",     label: "Profit Summary",          icon: TrendingUp,    pageKey: "reports" },
      { to: "/monthly-closing",    label: "Monthly Closing",         icon: Lock,          pageKey: "reports" },
    ],
  },
  {
    title: "",
    items: [
      { to: "/settings",           label: "Settings",                icon: Settings },
    ],
  },
];


function AppLayout() {
  const { user, loading, signOut } = useAuth();
  const nav = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  useAutoRefresh(!!user);
  useLocationTracking(user?.id);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerOpenRef = useRef(false);
  drawerOpenRef.current = drawerOpen;
  const [searchOpen, setSearchOpen] = useState(false);
  const preferences = useGlobalPreferences();
  const sidebarCollapsed = preferences.user.appearance.sidebarCollapsed;
  const toggleSidebar = useCallback(() => {
    void preferences.updateUser({ ...preferences.user, appearance: { ...preferences.user.appearance, sidebarCollapsed: !sidebarCollapsed } }).catch(() => toast.error('Sidebar preference could not be saved'));
  }, [preferences, sidebarCollapsed]);
  const t = useT();
  const access = useUserAccess();

  // "Last activity" for Login & Security: mark this user active when they use the app (at most once a minute).
  useEffect(() => {
    if (!user) return;
    let last = 0;
    const ping = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      void (supabase as any).rpc("touch_last_active").then(() => {}, () => {});
    };
    ping();
    const ev = ["pointerdown", "keydown", "visibilitychange"] as const;
    ev.forEach((e) => document.addEventListener(e, ping, { passive: true }));
    return () => ev.forEach((e) => document.removeEventListener(e, ping));
  }, [user?.id]);

  // Swipe right from the left edge (phones) opens the sidebar drawer; swipe left closes it.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let start: { x: number; y: number; t: number; close?: boolean } | null = null;
    const EDGE = 56;
    const isRtl = () => document.documentElement.dir === "rtl";
    // A popup owns its own touches, and a chip / tab / table row that scrolls sideways keeps its swipe.
    const busy = (el: Element | null) => {
      if (document.querySelector('[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"],[data-vaul-drawer][data-state="open"],[data-fullscreen-viewer]')) return true;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.scrollWidth <= n.clientWidth + 2) continue;
        const ox = getComputedStyle(n).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
      }
      return false;
    };
    const onStart = (e: TouchEvent) => {
      const p = e.touches[0];
      start = null;
      if (e.touches.length !== 1 || !p || window.innerWidth >= 768) return;
      if (drawerOpenRef.current) { start = { x: p.clientX, y: p.clientY, t: Date.now(), close: true }; return; }
      const fromEdge = isRtl() ? window.innerWidth - p.clientX : p.clientX;
      if (fromEdge <= EDGE && !busy(e.target as Element | null)) start = { x: p.clientX, y: p.clientY, t: Date.now() };
    };
    const onEnd = (e: TouchEvent) => {
      const s0 = start; start = null;
      const p = e.changedTouches[0];
      if (!s0 || !p) return;
      // Distance moved away from the edge the drawer sits on (Arabic: the right edge).
      const inward = (p.clientX - s0.x) * (isRtl() ? -1 : 1);
      if (Math.abs(p.clientY - s0.y) > 45 || Date.now() - s0.t > 800) return;
      if (s0.close) { if (inward <= -60) setDrawerOpen(false); return; }
      if (inward >= 60) setDrawerOpen(true);
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    return () => { document.removeEventListener("touchstart", onStart); document.removeEventListener("touchend", onEnd); };
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      setDrawerOpen(false);
      await signOut();
      qc.clear();
      router.invalidate();
      toast.success("Signed out");
      nav({ to: "/login" });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not sign out");
    }
  }, [signOut, qc, router, nav]);

  // Global "Ask AI" open event — keep a single lightweight listener at the
  // layout level so the heavy GlobalSearch module stays unloaded until needed.
  useEffect(() => {
    const open = () => setSearchOpen(true);
    window.addEventListener("lovable:open-ai-copilot", open);
    return () => window.removeEventListener("lovable:open-ai-copilot", open);
  }, []);

  // Phone Back button / edge swipe: keep a home entry under the first page so Back goes home
  // instead of closing the app.
  useEffect(() => {
    const home = access.primaryRoute;
    if (typeof window === "undefined" || !home) return;
    const st = window.history.state as { __base?: number } | null;
    if (st?.__base) return;
    const here = window.location.pathname + window.location.search + window.location.hash;
    if (window.location.pathname === home) return;
    try { window.history.replaceState({ __base: 1 }, "", home); window.history.pushState(st, "", here); } catch { /* ignore */ }
  }, [access.primaryRoute]);

  // Called by the Android app's Back button / swipe. "handled" = we navigated, otherwise the app may close.
  useEffect(() => {
    const w = window as any;
    w.__erpBack = () => {
      const st = window.history.state as { __overlayId?: number } | null;
      if (st && typeof st.__overlayId === "number") { window.history.back(); return "handled"; }
      if (window.location.pathname === access.primaryRoute) return "exit";
      if (window.history.length > 1) { window.history.back(); return "handled"; }
      void nav({ to: access.primaryRoute as any }); return "handled";
    };
    return () => { delete w.__erpBack; };
  }, [access.primaryRoute, nav]);

  // Phone keyboard: hide the floating bottom menu while a text box has focus.
  useEffect(() => {
    const isText = (el: EventTarget | null) => {
      const e = el as HTMLElement | null;
      if (!e || !e.tagName) return false;
      if (e.tagName === "TEXTAREA" || e.isContentEditable) return true;
      if (e.tagName !== "INPUT") return false;
      return !["checkbox", "radio", "button", "submit", "file", "range", "color", "reset", "image"].includes((e as HTMLInputElement).type);
    };
    const on = (e: FocusEvent) => { if (isText(e.target)) document.documentElement.classList.add("kbd-open"); };
    const off = () => { setTimeout(() => { if (!isText(document.activeElement)) document.documentElement.classList.remove("kbd-open"); }, 60); };
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => { document.removeEventListener("focusin", on); document.removeEventListener("focusout", off); document.documentElement.classList.remove("kbd-open"); };
  }, []);

  const [wsOpen, setWsOpen] = useState(false);

  // Memoize derived nav groups so they don't recompute on every keystroke /
  // unrelated state change. Recomputes only when role/page access changes.
  const { BOTTOM, GROUPS, DESKTOP_GROUPS } = useMemo(() => {
    const hasAccess = (key?: PageKey) => !key || access.hasPage(key);
    const B = BOTTOM_NAV.filter((it) => hasAccess(pageKeyFromPath(it.to) ?? undefined));
    const G = NAV_GROUPS
      .map((g) => ({ ...g, items: g.items.filter((it) => (!it.adminOnly || access.isAdmin) && hasAccess(it.pageKey)) }))
      .filter((g) => g.items.length > 0);
    // Phones have Home / Shop / Wholesale / Reports in the bottom bar; desktop has no bottom bar,
    // so the desktop sidebar gets them as its first group.
    const mainItems = ([
      { to: "/summary",     label: "Home",      icon: Home,         pageKey: pageKeyFromPath("/summary") ?? undefined },
      { to: "/shop",        label: "Shop",      icon: Store,        pageKey: pageKeyFromPath("/shop") ?? undefined },
      { to: "/store-admin", label: "Wholesale", icon: Globe,        pageKey: pageKeyFromPath("/store-admin") ?? undefined },
      { to: "/reports",     label: "Reports",   icon: FileBarChart, pageKey: "reports" },
    ] satisfies NavItem[]).filter((it) => hasAccess(it.pageKey));
    const D = mainItems.length ? [{ title: "Main", items: mainItems } as NavGroup, ...G] : G;
    return { BOTTOM: B, GROUPS: G, DESKTOP_GROUPS: D };
  }, [access.hasPage, access.isAdmin]);

  if (loading) return <AppSplash />;
  if (!user) return <Navigate to="/login" />;
  if (access.loading) return <AppSplash />;

  const currentKey = pageKeyFromPath(pathname);
  // Every signed-in user gets Settings (personal language / appearance / offline); admin-only sections are filtered inside the page.
  const routeAllowed = !currentKey || currentKey === "settings" || access.hasPage(currentKey);
  const canAi = access.hasPage("ai-insights");

  if (!routeAllowed && access.rbaActive) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-display text-lg font-semibold">You don't have permission to access this page.</p>
        <a href={access.primaryRoute} className="text-sm font-medium text-primary underline">Go to my home page</a>
      </div>
    );
  }
  if (!routeAllowed) return <Navigate to={access.primaryRoute as any} replace />;

  const isItemActive = (item: NavItem) => {
    if (!pathname.startsWith(item.to)) return false;
    // Disambiguate when multiple sidebar items share a route via ?tab=
    try {
      const sp = new URLSearchParams(window.location.search);
      const currentTab = sp.get("tab");
      if (item.search?.tab) return currentTab === item.search.tab;
      // Item has no tab: only active when URL also has no tab
      return !currentTab;
    } catch {
      return !item.search?.tab;
    }
  };

  const renderDrawerItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isItemActive(item);
    return (
      <Link
        key={`${item.to}-${item.label}`}
        to={item.to}
        search={item.search as any}
        onClick={() => setDrawerOpen(false)}
        className={cn(
          "group flex h-[var(--row,52px)] items-center gap-3 rounded-2xl px-3 transition-colors",
          active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted/60"
        )}
      >
        <span className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors",
          iconTone(item.to + item.label),
          active && "ring-2 ring-primary/30"
        )}>
          <Icon className="h-5 w-5" strokeWidth={2} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium leading-tight">{item.label}</span>
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/40 rtl:rotate-180" />
      </Link>
    );
  };

  const renderDesktopItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isItemActive(item);
    return (
      <Link
        key={`${item.to}-${item.label}`}
        to={item.to}
        search={item.search as any}
        title={sidebarCollapsed ? item.label : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-xl py-2 text-[13.5px] font-medium transition-all",
          sidebarCollapsed ? "justify-center px-2" : "px-3",
          active
            ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-[var(--shadow-soft)]"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <Icon className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />
        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  const SideDrawerContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-3">
          <BrandLogo variant="full" className="h-16 w-auto" fallback={<>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-glow text-primary-foreground shadow-[var(--shadow-glow)]">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <p className="max-w-48 break-words font-display text-base font-semibold leading-tight">{preferences.general.displayName}</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{t("app.tagline")}</p>
          </div></>} />
        </div>
      </div>

      <div
        className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-2 [-webkit-overflow-scrolling:touch]"
        style={{ ["--row" as any]: `clamp(32px, calc((100dvh - 275px) / ${GROUPS.reduce((n, g) => n + (g.collapsible ? 1 + (wsOpen || g.items.some(isItemActive) ? g.items.length : 0) : g.items.length), 0) + 0.6}), 54px)` }}
      >
        {GROUPS.map((group, gi) => {
          const open = !group.collapsible || wsOpen || group.items.some(isItemActive);
          return (
            <div key={group.title + gi} className={cn(gi > 0 && "mt-2")}>
              {group.collapsible && (
                <button
                  type="button"
                  onClick={() => setWsOpen((v) => !v)}
                  aria-expanded={open}
                  className="flex h-[var(--row,52px)] w-full items-center gap-2 rounded-2xl px-3 text-left text-[15px] font-semibold text-foreground hover:bg-muted/60"
                >
                  <span className="min-w-0 flex-1 truncate">{group.title}</span>
                  <ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-90")} />
                </button>
              )}
              {open && <div className={cn("space-y-1", group.collapsible && "mt-0.5 border-l border-border/60 pl-2 ml-3")}>{group.items.map(renderDrawerItem)}</div>}
            </div>
          );
        })}
      </div>

      <div className="border-t border-border/50 px-5 py-4 space-y-3">
        <div>
          <p className="truncate text-[11px] text-muted-foreground">{t("app.signedInAs")}</p>
          <p className="truncate text-[13px] font-medium">{user.email}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-center gap-2"
          onClick={handleSignOut}
        >
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <WorkingDateProvider>
    <OrderNotificationsProvider>
    <div className="min-h-screen bg-background text-foreground">
      <LocationPermissionGate />
      <NativePushRegistrar />
      <PullToRefresh />
      <KeyboardAssist />
      <RulesRuntime />
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 start-0 z-30 hidden flex-col border-e border-sidebar-border bg-sidebar p-4 transition-[width] duration-200 md:flex",
          sidebarCollapsed ? "w-[72px]" : "w-64"
        )}
      >
        <Link
          to={access.primaryRoute as any}
          className={cn(
            "mb-4 flex items-center gap-3 transition-opacity hover:opacity-90",
            sidebarCollapsed ? "justify-center px-0" : "px-2"
          )}
        >
          <BrandLogo variant="emblem" className="h-11 w-auto shrink-0" fallback={
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-glow text-primary-foreground shadow-[var(--shadow-glow)]">
            <Wallet className="h-5 w-5" />
          </div>} />
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="break-words font-display text-base font-bold leading-tight">{preferences.general.displayName}</p>
              <p className="truncate text-[11px] uppercase tracking-wider text-muted-foreground">{t("app.tagline")}</p>
            </div>
          )}
        </Link>

        <button
          type="button"
          onClick={toggleSidebar}
          className="mb-3 flex h-8 w-full items-center justify-center gap-2 rounded-xl border border-border/60 bg-background/40 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand" : "Collapse"}
        >
          {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : (<><PanelLeftClose className="h-4 w-4" /><span>Collapse</span></>)}
        </button>

        <nav className="flex-1 space-y-4 overflow-y-auto pr-1">
          {DESKTOP_GROUPS.map((group, gi) => {
            const open = !group.collapsible || wsOpen || group.items.some(isItemActive);
            return (
              <div key={group.title + gi}>
                {group.collapsible && !sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => setWsOpen((v) => !v)}
                    aria-expanded={open}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold text-foreground hover:bg-muted/60"
                  >
                    <span className="min-w-0 flex-1 truncate">{group.title}</span>
                    <ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-90")} />
                  </button>
                )}
                {(open || sidebarCollapsed) && <div className={cn("space-y-0.5", group.collapsible && !sidebarCollapsed && "mt-0.5 ml-3 border-l border-border/60 pl-2")}>{group.items.map(renderDesktopItem)}</div>}
              </div>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="flex items-center gap-2 px-2 pt-3">
            <p className="flex-1 truncate text-xs text-muted-foreground">{user.email}</p>
            <button
              onClick={handleSignOut}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
        {sidebarCollapsed && (
          <button
            onClick={handleSignOut}
            className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </aside>

      {/* Desktop sticky header */}
      <header
        className={cn(
          "fixed top-0 end-0 z-20 hidden h-14 items-center gap-3 border-b border-border/60 bg-background/85 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/70 md:flex",
          sidebarCollapsed ? "start-[72px]" : "start-64"
        )}
      >
        {canAi && (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 max-w-md flex-1 items-center gap-2 rounded-full border border-border/60 bg-muted/40 px-4 text-[13px] text-muted-foreground transition-colors hover:bg-muted/60"
            aria-label="Search anything"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-primary" />
            <span className="flex-1 truncate text-left">Search anything…</span>
            <kbd className="rounded bg-background/80 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">⌘K</kbd>
          </button>
        )}
        <div className="ms-auto flex items-center gap-2">
          <WorkingDatePill />
          <GlobalRefreshButton />
          <NotificationBell />
        </div>
      </header>


      {/* Mobile top bar — sticky; hamburger + compact Magic Search */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-border/60 bg-background shadow-[0_1px_8px_-2px_rgba(0,0,0,0.06)] md:hidden">
        <div className="grid min-h-[var(--mobile-topbar-height)] grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
          <div className="flex items-center gap-1.5">
            <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
              <SheetTrigger asChild>
                <button
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 text-foreground transition-colors hover:bg-muted active:scale-95"
                  aria-label={t("app.menu")}
                >
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[86vw] max-w-[360px] border-e [&>button.absolute]:hidden border-border/60 bg-background p-0 rtl:left-auto rtl:right-0 rtl:border-l rtl:border-r-0"
              >
                {SideDrawerContent}
              </SheetContent>
            </Sheet>
            <WorkingDatePill compact />
          </div>

          <Link to={access.primaryRoute as any} className="flex items-center justify-center active:scale-[0.98] transition-transform" aria-label={t("app.name")}>
            <BrandLogo variant="emblem" className="h-10 w-auto" fallback={
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary-glow text-primary-foreground shadow-[var(--shadow-glow)]">
              <Wallet className="h-4 w-4" />
            </div>} />
          </Link>

          <div className="flex items-center justify-end gap-0.5">
            {canAi && (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors hover:bg-primary/15 active:scale-95"
                aria-label="Search anything"
              >
                <Sparkles className="h-[18px] w-[18px]" />
              </button>
            )}
            <NotificationBell />
          </div>
        </div>
      </header>

      <Suspense fallback={null}>
        {searchOpen && <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />}
        {canAi && <GlobalAiButton />}
      </Suspense>

      {/* Main content */}
      <main
        className={cn(
          "mobile-scroll-page pb-bottom-nav md:pt-14",
          "pt-[calc(var(--mobile-topbar-height)+0.5rem)]",
          sidebarCollapsed ? "md:ms-[72px]" : "md:ms-64"
        )}
      >
        <div className={cn(
          "mx-auto flex max-w-7xl min-w-0 flex-col overflow-visible md:max-w-none md:gap-6 md:p-6 xl:p-8",
          "gap-4 p-4",
        )}>
          <Outlet />
        </div>
      </main>

      <OfflineManager />
      <WalletOutboxBar />

      {/* Bottom nav — mobile (glassmorphism). */}
      <nav data-bottom-nav className="fixed inset-x-0 bottom-0 z-20 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pointer-events-none md:hidden">
        <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between rounded-2xl border border-border/60 bg-background px-2 py-1.5 shadow-sm">
          {(BOTTOM.length ? BOTTOM : []).map((item) => {
            const active = pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                search={(item as any).search}
                className={cn(
                  "relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-xl",
                    active && "bg-primary/15 scale-110"
                  )}
                >
                  <Icon className="h-[19px] w-[19px]" />
                </span>
                <span className={cn("transition-opacity", active ? "opacity-100" : "opacity-70")}>{t(item.labelKey)}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
    </OrderNotificationsProvider>
    </WorkingDateProvider>
  );
}

