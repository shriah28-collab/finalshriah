import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell, CheckCheck, Trash2, Inbox, Circle, AlertCircle, Info, Search, Paperclip,
  Megaphone, AlertTriangle, Target, Package, HandCoins, MapPin, Store as StoreIcon,
  FileText, Sparkles, Siren, Eye, CheckCircle2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/notifications")({
  component: SalesmanNotificationsPage,
});

type Notif = {
  id: string; user_id: string; title: string; message: string | null;
  type: string; priority: string; is_read: boolean; read_at: string | null;
  ack_required: boolean; ack_at: string | null;
  attachment_url: string | null; attachment_type: string | null; attachment_name: string | null;
  scheduled_at: string | null; delivered_at: string | null; status: string;
  created_at: string; created_by: string | null;
};

const TYPE_META: Record<string, { label: string; icon: any }> = {
  announcement: { label: "Announcement", icon: Megaphone },
  notice:       { label: "Notice",       icon: AlertTriangle },
  target:       { label: "Target",       icon: Target },
  stock:        { label: "Stock",        icon: Package },
  cash:         { label: "Cash",         icon: HandCoins },
  route:        { label: "Route",        icon: MapPin },
  visit:        { label: "Visit",        icon: StoreIcon },
  message:      { label: "Message",      icon: FileText },
  congrats:     { label: "Congrats",     icon: Sparkles },
  emergency:    { label: "Emergency",    icon: Siren },
  info:         { label: "Info",         icon: Bell },
};

const PRIORITY_TONE: Record<string, string> = {
  low:      "bg-slate-500/15 text-slate-600 border-slate-500/30",
  normal:   "bg-sky-500/15 text-sky-600 border-sky-500/30",
  high:     "bg-orange-500/15 text-orange-600 border-orange-500/30",
  critical: "bg-rose-500/15 text-rose-600 border-rose-500/30",
};

const PRIORITY_ICON: Record<string, any> = {
  low: Info, normal: Info, high: AlertCircle, critical: Siren,
};

type FilterKey = "all" | "unread" | "read" | "critical" | "today" | "week" | "month";

function inRange(iso: string, key: FilterKey): boolean {
  if (key !== "today" && key !== "week" && key !== "month") return true;
  const d = new Date(iso);
  const now = new Date();
  if (key === "today") return d.toDateString() === now.toDateString();
  const days = key === "week" ? 7 : 30;
  return (now.getTime() - d.getTime()) / 86400000 <= days;
}

function SalesmanNotificationsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Notif | null>(null);

  const { data: notifs = [], refetch, isRefetching } = useQuery({
    queryKey: ["salesman-notifications", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Notif[]> => {
      const nowIso = new Date().toISOString();
      const { data } = await supabase
        .from("salesman_notifications")
        .select("*")
        .eq("user_id", user!.id)
        // hide notifications scheduled for the future
        .or(`scheduled_at.is.null,scheduled_at.lte.${nowIso}`)
        .order("created_at", { ascending: false })
        .limit(300);
      const rows = (data ?? []) as Notif[];
      // Mark delivered on first fetch for any not-yet-delivered rows
      const undelivered = rows.filter((r) => !r.delivered_at).map((r) => r.id);
      if (undelivered.length > 0) {
        supabase.from("salesman_notifications")
          .update({ delivered_at: nowIso })
          .in("id", undelivered)
          .is("delivered_at", null)
          .then(() => {}, () => {});
      }
      return rows;
    },
  });

  // Pull-to-refresh (touch)
  const [pullY, setPullY] = useState(0);
  useEffect(() => {
    let startY = 0; let active = false;
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0) return;
      startY = e.touches[0].clientY; active = true;
    };
    const onMove = (e: TouchEvent) => {
      if (!active) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 0) setPullY(Math.min(dy, 90));
    };
    const onEnd = async () => {
      if (!active) return;
      active = false;
      if (pullY > 60) { await refetch(); }
      setPullY(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [pullY, refetch]);

  // Realtime: refresh + toast for new arrivals
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`salesman-notifs-${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "salesman_notifications", filter: `user_id=eq.${user.id}` },
        (payload) => {
          const n: any = payload.new;
          if (n?.scheduled_at && new Date(n.scheduled_at).getTime() > Date.now()) return;
          toast(n?.title ?? "Notification", { description: n?.message ?? undefined });
          qc.invalidateQueries({ queryKey: ["salesman-notifications", user.id] });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "salesman_notifications", filter: `user_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-notifications", user.id] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, qc]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return notifs.filter((n) => {
      if (filter === "unread" && n.is_read) return false;
      if (filter === "read" && !n.is_read) return false;
      if (filter === "critical" && n.priority !== "critical") return false;
      if ((filter === "today" || filter === "week" || filter === "month") && !inRange(n.created_at, filter)) return false;
      if (priorityFilter !== "all" && n.priority !== priorityFilter) return false;
      if (needle) {
        const hay = `${n.title ?? ""} ${n.message ?? ""} ${n.type ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [notifs, filter, priorityFilter, q]);

  const unreadCount = notifs.filter((n) => !n.is_read).length;
  const criticalUnread = notifs.filter((n) => !n.is_read && n.priority === "critical").length;

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("salesman_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["salesman-notifications"] }),
  });

  const acknowledge = useMutation({
    mutationFn: async (id: string) => {
      const now = new Date().toISOString();
      const { error } = await supabase.from("salesman_notifications")
        .update({
          is_read: true, read_at: now, ack_at: now,
          device_info: {
            ua: typeof navigator !== "undefined" ? navigator.userAgent : null,
            platform: typeof navigator !== "undefined" ? navigator.platform : null,
            time: now,
          },
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Acknowledged");
      qc.invalidateQueries({ queryKey: ["salesman-notifications"] });
      setSelected(null);
    },
  });

  const markAll = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("salesman_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("user_id", user!.id).eq("is_read", false);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("All marked as read");
      qc.invalidateQueries({ queryKey: ["salesman-notifications"] });
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("salesman_notifications").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deleted");
      qc.invalidateQueries({ queryKey: ["salesman-notifications"] });
    },
  });

  const openDetails = (n: Notif) => {
    setSelected(n);
    if (!n.is_read && !n.ack_required) markRead.mutate(n.id);
    else if (!n.is_read && n.ack_required) markRead.mutate(n.id);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-4">
      {(pullY > 0 || isRefetching) && (
        <div className="pointer-events-none flex justify-center py-1 text-[11px] text-muted-foreground">
          {isRefetching ? "Refreshing…" : pullY > 60 ? "Release to refresh" : "Pull to refresh"}
        </div>
      )}
      {/* Hero */}
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-primary/10 via-background to-background p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-primary">Inbox</p>
              <p className="text-sm font-semibold">
                {unreadCount} unread
                {criticalUnread > 0 && <span className="ml-2 text-rose-600">· {criticalUnread} critical</span>}
              </p>
            </div>
          </div>
          {unreadCount > 0 && (
            <Button size="sm" variant="outline" onClick={() => markAll.mutate()}>
              <CheckCheck className="mr-1.5 h-3.5 w-3.5" /> Read All
            </Button>
          )}
        </div>
      </Card>

      {/* Filters */}
      <Tabs value={filter} onValueChange={(v) => setFilter(v as FilterKey)}>
        <TabsList className="grid grid-cols-4">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="unread">Unread</TabsTrigger>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="critical">Critical</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notifications…" className="h-9 pl-8 text-sm" />
        </div>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="h-9 w-32 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="normal">Normal</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* List */}
      <div className="space-y-2">
        {filtered.length === 0 && (
          <Card className="flex flex-col items-center gap-2 border-dashed border-border/60 p-8 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-semibold">You're all caught up</p>
            <p className="text-xs text-muted-foreground">No notifications match your filters.</p>
          </Card>
        )}
        {filtered.map((n) => {
          const meta = TYPE_META[n.type] ?? TYPE_META.info;
          const Icon = meta.icon;
          const tone = PRIORITY_TONE[n.priority] ?? PRIORITY_TONE.normal;
          const PIcon = PRIORITY_ICON[n.priority] ?? Info;
          return (
            <Card
              key={n.id}
              className={cn(
                "cursor-pointer border-border/60 p-3 transition hover:bg-muted/40",
                !n.is_read && "border-primary/40 bg-primary/[0.04]",
                n.priority === "critical" && !n.is_read && "border-rose-500/60 bg-rose-500/[0.06]",
              )}
              onClick={() => openDetails(n)}
            >
              <div className="flex items-start gap-3">
                <div className={cn("mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg", tone)}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.is_read && <Circle className="h-2 w-2 fill-primary text-primary" />}
                    <p className={cn("truncate text-sm", !n.is_read ? "font-semibold" : "font-medium")}>{n.title}</p>
                    <Badge variant="outline" className={cn("h-4 px-1.5 text-[9px] uppercase", tone)}>
                      <PIcon className="mr-0.5 h-2.5 w-2.5" />{n.priority}
                    </Badge>
                    <Badge variant="outline" className="h-4 px-1.5 text-[9px]">{meta.label}</Badge>
                    {n.ack_required && !n.ack_at && (
                      <Badge className="h-4 bg-amber-600 px-1.5 text-[9px] text-white">Ack needed</Badge>
                    )}
                    {n.attachment_url && <Paperclip className="h-3 w-3 text-muted-foreground" />}
                  </div>
                  {n.message && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.message}</p>}
                  <div className="mt-1 text-[10px] text-muted-foreground">
                    {new Date(n.created_at).toLocaleString()}
                  </div>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0"
                  onClick={(e) => { e.stopPropagation(); del.mutate(n.id); }}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Detail sheet */}
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="text-left">{selected.title}</SheetTitle>
              </SheetHeader>
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Badge className={PRIORITY_TONE[selected.priority] ?? PRIORITY_TONE.normal}>
                    {selected.priority}
                  </Badge>
                  <Badge variant="outline">{(TYPE_META[selected.type] ?? TYPE_META.info).label}</Badge>
                  <Badge variant={selected.is_read ? "secondary" : "default"}>
                    {selected.is_read ? "Read" : "Unread"}
                  </Badge>
                  {selected.ack_required && (
                    <Badge className={selected.ack_at ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"}>
                      {selected.ack_at ? "Acknowledged" : "Ack required"}
                    </Badge>
                  )}
                </div>
                {selected.message && (
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{selected.message}</p>
                )}
                {selected.attachment_url && (
                  <a
                    href={selected.attachment_url}
                    target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 p-2 text-xs hover:bg-muted/50"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span className="flex-1 truncate">{selected.attachment_name ?? "Attachment"}</span>
                    <Eye className="h-3.5 w-3.5" />
                  </a>
                )}
                <p className="text-xs text-muted-foreground">
                  Sent {new Date(selected.created_at).toLocaleString()}
                </p>
                {selected.ack_required && !selected.ack_at && (
                  <Button
                    className="w-full"
                    onClick={() => acknowledge.mutate(selected.id)}
                    disabled={acknowledge.isPending}
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    I Have Read This
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
