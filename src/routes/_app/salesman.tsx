import { createFileRoute, Link, Outlet, useRouterState, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  Home, ShoppingBag, Users, Boxes, Wallet, Package, HandCoins, Target, TrendingUp, Truck, Receipt,
  Landmark, Bell, Images, MoreHorizontal, X, Camera, BarChart3, PiggyBank, Settings as SettingsIcon, LogOut, Menu, ChevronRight, Briefcase,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSalesmanTracker } from "@/hooks/use-salesman-tracker";
import { SalesmanLocationGate } from "@/components/salesman/location-gate";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/_app/salesman")({
  component: SalesmanLayout,
});

type NavItem = { to: string; label: string; icon: any; action?: undefined } | { action: "logout"; label: string; icon: any; to?: undefined };

const PAGES: NavItem[] = [
  { to: "/salesman",                      label: "Home",                icon: Home },
  { to: "/salesman/sales",                label: "Sale",                icon: ShoppingBag },
  { to: "/salesman/customers",            label: "Customers",           icon: Users },
  { to: "/salesman/products",             label: "Products",            icon: Package },
  { to: "/salesman/personal-products",    label: "Personal Products",   icon: Briefcase },
  { to: "/salesman/stock",                label: "Stock",               icon: Boxes },
  { to: "/salesman/visit-shop",           label: "Visit Shop",          icon: Camera },
  { to: "/salesman/shop-visit-v2",        label: "Shop Visit V2",       icon: Camera },

  { to: "/salesman/collections",          label: "Collections",         icon: HandCoins },
  { to: "/salesman/warehouse-settlement", label: "Warehouse Settlement", icon: Landmark },
  { to: "/salesman/cash-deposit",         label: "Cash Deposit",        icon: PiggyBank },
  { to: "/salesman/pending-transfers",    label: "Pending Transfers",   icon: Truck },
  { to: "/salesman/expenses",             label: "Expenses",            icon: Receipt },
  { to: "/salesman/target",               label: "Target",              icon: Target },
  { to: "/salesman/performance",          label: "Performance",         icon: TrendingUp },
  { to: "/salesman/price-compare",        label: "Price Compare",       icon: BarChart3 },
  { to: "/salesman/wallet",               label: "My Wallet",           icon: Wallet },
  { to: "/salesman/gallery-permission",   label: "Gallery Permission",  icon: Images },
  { to: "/salesman/notifications",        label: "Notifications",       icon: Bell },
  { to: "/salesman/profile",              label: "Settings",            icon: SettingsIcon },
  { action: "logout",                     label: "Logout",              icon: LogOut },
];

const BOTTOM = [
  { to: "/salesman",           label: "Home",      icon: Home },
  { to: "/salesman/sales",     label: "Sales",     icon: ShoppingBag },
  { to: "/salesman/customers", label: "Customers", icon: Users },
  { to: "/salesman/stock",     label: "Stock",     icon: Boxes },
] as const;

const SIDEBAR_ITEMS = [
  { to: "/salesman",                    label: "Home",              icon: Home },
  { to: "/salesman/personal-products",  label: "Personal Products", icon: Briefcase },
  { to: "/salesman/price-compare",      label: "Price Compare",     icon: BarChart3 },
  { to: "/salesman/wallet",             label: "My Wallet",         icon: Wallet },
] as const;


function SalesmanLayout() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { signOut } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  useSalesmanTracker();

  const isActive = (to: string) =>
    to === "/salesman" ? pathname === "/salesman" : pathname === to || pathname.startsWith(`${to}/`);

  const handleLogout = async () => {
    try { await signOut(); } finally {
      qc.clear();
      nav({ to: "/login" });
    }
  };



  return (
    <SalesmanLocationGate>
    <div className="min-h-[100dvh] bg-gradient-to-b from-background via-background to-primary/[0.03] pb-24">
      {/* Header */}
      <div className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-xl">
        <div className="flex items-stretch gap-1">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground self-center ml-2"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          {/* Top scroll nav — all pages */}
          <div className="min-w-0 flex-1 -mx-1 overflow-x-auto px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="inline-flex gap-1.5">
            {PAGES.map((p) => {
              if (p.action === "logout") {
                return (
                  <button
                    key="logout"
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-[12px] font-medium text-destructive hover:bg-destructive/10 transition-all"
                  >
                    <p.icon className="h-3.5 w-3.5" />
                    {p.label}
                  </button>
                );
              }
              const active = isActive(p.to);
              return (
                <Link
                  key={p.label}
                  to={p.to}
                  className={cn(
                    "flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12px] font-medium transition-all",
                    active
                      ? "border-primary/40 bg-primary/15 text-primary shadow-sm"
                      : "border-border/50 bg-card/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <p.icon className="h-3.5 w-3.5" />
                  {p.label}
                </Link>
              );
            })}

          </div>
          </div>
        </div>
      </div>

      {/* Page content */}
      <Outlet />

      {/* Bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-stretch justify-around px-2 py-1.5">
          {BOTTOM.map((b) => {
            const active = isActive(b.to);
            return (
              <Link
                key={b.to}
                to={b.to}
                className={cn(
                  "flex flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10.5px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <b.icon className={cn("h-[19px] w-[19px]", active && "drop-shadow-[0_0_6px_hsl(var(--primary)/0.4)]")} strokeWidth={active ? 2.2 : 1.75} />
                <span>{b.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10.5px] font-medium transition-colors",
              moreOpen ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <MoreHorizontal className="h-[19px] w-[19px]" strokeWidth={1.75} />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* More sheet */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl border-border/60 p-0">
          <SheetHeader className="flex-row items-center justify-between px-5 pb-2 pt-5">
            <SheetTitle className="text-base">More</SheetTitle>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-muted/70"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </SheetHeader>
          <div className="grid grid-cols-3 gap-2.5 px-5 pb-8 pt-3">
            {PAGES.filter((p) => p.action === "logout" || !BOTTOM.some((b) => b.to === p.to)).map((p) => {
              if (p.action === "logout") {
                return (
                  <button
                    key="logout"
                    type="button"
                    onClick={() => { setMoreOpen(false); handleLogout(); }}
                    className="flex flex-col items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-3.5 text-center text-destructive transition-all hover:bg-destructive/10"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-destructive/15 text-destructive">
                      <p.icon className="h-5 w-5" strokeWidth={1.8} />
                    </span>
                    <span className="text-[11.5px] font-medium leading-tight">{p.label}</span>
                  </button>
                );
              }
              const active = isActive(p.to);
              return (
                <Link
                  key={p.label}
                  to={p.to}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-2xl border p-3.5 text-center transition-all",
                    active
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/50 bg-card hover:border-primary/30 hover:bg-muted/40",
                  )}
                >
                  <span className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-xl",
                    active ? "bg-primary/20 text-primary" : "bg-muted text-foreground",
                  )}>
                    <p.icon className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <span className="text-[11.5px] font-medium leading-tight">{p.label}</span>
                </Link>
              );
            })}
          </div>

        </SheetContent>
      </Sheet>

      {/* Left sidebar drawer */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="w-72 border-border/60 p-0">
          <SheetHeader className="px-5 pt-5 pb-3 text-left">
            <SheetTitle className="text-base">Menu</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-1 px-3 pb-6">
            {SIDEBAR_ITEMS.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
                    active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted/60",
                  )}
                >
                  <span className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-xl transition-colors",
                    active ? "bg-primary/15 text-primary" : "bg-muted/50 text-muted-foreground group-hover:text-foreground",
                  )}>
                    <item.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium leading-tight">{item.label}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground/40 rtl:rotate-180" />
                </Link>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </div>
    </SalesmanLocationGate>
  );
}
