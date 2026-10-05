import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Inbox, Eye } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type Notif = {
  id: string;
  user_id: string;
  title: string;
  message: string | null;
  priority: string;
  is_read: boolean;
  created_at: string;
  scheduled_at: string | null;
};

function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export function SalesmanNotificationBell({ className }: { className?: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: notifs = [], refetch } = useQuery({
    queryKey: ["salesman-notifications", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Notif[]> => {
      const nowIso = new Date().toISOString();
      const { data } = await supabase
        .from("salesman_notifications")
        .select("id,user_id,title,message,priority,is_read,created_at,scheduled_at,delivered_at")
        .eq("user_id", user!.id)
        .or(`scheduled_at.is.null,scheduled_at.lte.${nowIso}`)
        .order("created_at", { ascending: false })
        .limit(50);
      const rows = (data ?? []) as any[];
      const undelivered = rows.filter((r) => !r.delivered_at).map((r) => r.id);
      if (undelivered.length > 0) {
        supabase.from("salesman_notifications")
          .update({ delivered_at: nowIso })
          .in("id", undelivered)
          .is("delivered_at", null)
          .then(() => {}, () => {});
      }
      return rows as Notif[];
    },
  });

  useEffect(() => {
    if (!user) return;
    // Unique channel name per mount avoids collision with a cached
    // still-subscribed channel of the same topic (which would cause
    // "cannot add 'postgres_changes' callbacks after subscribe()").
    const topic = `sm-bell-${user.id}-${Math.random().toString(36).slice(2, 10)}`;
    const ch = supabase.channel(topic);
    // Register ALL .on() callbacks BEFORE calling .subscribe().
    ch.on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "salesman_notifications", filter: `user_id=eq.${user.id}` },
      (payload) => {
        const n: any = payload.new;
        if (n?.scheduled_at && new Date(n.scheduled_at).getTime() > Date.now()) return;
        toast(n?.title ?? "New notification", { description: n?.message ?? undefined });
        qc.invalidateQueries({ queryKey: ["salesman-notifications", user.id] });
      },
    );
    ch.on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "salesman_notifications", filter: `user_id=eq.${user.id}` },
      () => qc.invalidateQueries({ queryKey: ["salesman-notifications", user.id] }),
    );
    ch.on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "salesman_notifications", filter: `user_id=eq.${user.id}` },
      () => qc.invalidateQueries({ queryKey: ["salesman-notifications", user.id] }),
    );
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Resync when returning online / tab focus
  useEffect(() => {
    const onOnline = () => refetch();
    const onFocus = () => refetch();
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
    };
  }, [refetch]);

  const unread = useMemo(() => notifs.filter((n) => !n.is_read).length, [notifs]);

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      await supabase
        .from("salesman_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("id", id);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["salesman-notifications", user?.id] }),
  });

  const markAll = useMutation({
    mutationFn: async () => {
      if (!user) return;
      await supabase
        .from("salesman_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("is_read", false);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["salesman-notifications", user?.id] }),
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Notifications"
          className={cn(
            "relative inline-flex h-9 w-9 items-center justify-center rounded-xl text-foreground hover:bg-muted active:scale-95 transition-transform",
            className,
          )}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center px-1">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[92vw] max-w-[380px] p-0">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-border/60">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                {unread} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <button
                onClick={() => markAll.mutate()}
                title="Mark all read"
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all
              </button>
            )}
          </div>
        </div>

        <div className="max-h-[60vh] overflow-y-auto overscroll-contain">
          {notifs.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Inbox className="mx-auto h-8 w-8 text-muted-foreground/40" />
              <p className="mt-2 text-[12px] text-muted-foreground">No notifications yet</p>
            </div>
          ) : (
            <ul className="divide-y divide-border/50">
              {notifs.slice(0, 15).map((n) => (
                <li
                  key={n.id}
                  className={cn(
                    "px-3 py-2.5 transition-colors",
                    !n.is_read && "bg-primary/[0.04]",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div
                      className={cn(
                        "mt-1.5 h-2 w-2 rounded-full shrink-0",
                        !n.is_read
                          ? n.priority === "critical"
                            ? "bg-destructive"
                            : "bg-primary"
                          : "bg-transparent",
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-[13px] font-semibold truncate">{n.title || "Notification"}</p>
                        <span className="text-[10px] text-muted-foreground shrink-0">{timeAgo(n.created_at)}</span>
                      </div>
                      {n.message && (
                        <p className="mt-0.5 text-[12px] text-muted-foreground line-clamp-2">{n.message}</p>
                      )}
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <Link
                          to="/salesman/notifications"
                          onClick={() => { if (!n.is_read) markRead.mutate(n.id); setOpen(false); }}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground hover:opacity-90"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Link>
                        {!n.is_read && (
                          <button
                            onClick={() => markRead.mutate(n.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted"
                          >
                            <CheckCheck className="h-3 w-3" /> Read
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-border/60 p-2">
          <Link
            to="/salesman/notifications"
            onClick={() => setOpen(false)}
            className="block w-full rounded-lg py-2 text-center text-[12px] font-medium text-primary hover:bg-muted"
          >
            View all
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
