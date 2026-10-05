import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Send, Megaphone, Users, Paperclip, X, CalendarClock, Search,
  AlertTriangle, Info, Bell, Package, HandCoins, MapPin, Store, FileText, Sparkles, Siren, Target,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { salesmanLabel } from "@/hooks/use-active-salesmen";

type RecipientProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  username: string | null;
  avatar_url: string | null;
  employee_id: string | null;
  mobile: string | null;
  assigned_area: string | null;
  is_disabled: boolean | null;
};
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  extractVariables, renderTemplate, resolveVariablesForSalesman,
  type NotificationTemplate,
} from "@/lib/notification-templates";

export const Route = createFileRoute("/_app/salesman-management/notifications/compose")({
  component: ComposePage,
  validateSearch: (s: Record<string, unknown>): { to?: string; template?: string } => ({
    to: typeof s.to === "string" ? (s.to as string) : undefined,
    template: typeof s.template === "string" ? (s.template as string) : undefined,
  }),
});

const TYPES = [
  { value: "announcement",  label: "Announcement",         icon: Megaphone },
  { value: "notice",        label: "Important Notice",     icon: AlertTriangle },
  { value: "target",        label: "Target Update",        icon: Target },
  { value: "stock",         label: "Stock Update",         icon: Package },
  { value: "cash",          label: "Cash Deposit Reminder", icon: HandCoins },
  { value: "route",         label: "Route Reminder",       icon: MapPin },
  { value: "visit",         label: "Visit Shop Reminder",  icon: Store },
  { value: "message",       label: "General Message",      icon: FileText },
  { value: "congrats",      label: "Congratulations",      icon: Sparkles },
  { value: "emergency",     label: "Emergency",            icon: Siren },
];

const PRIORITIES = [
  { value: "low",      label: "Low",      tone: "bg-slate-500/15 text-slate-600 border-slate-500/30" },
  { value: "normal",   label: "Normal",   tone: "bg-sky-500/15 text-sky-600 border-sky-500/30" },
  { value: "high",     label: "High",     tone: "bg-orange-500/15 text-orange-600 border-orange-500/30" },
  { value: "critical", label: "Critical", tone: "bg-rose-500/15 text-rose-600 border-rose-500/30" },
];

function ComposePage() {
  const { user } = useAuth();
  const access = useUserAccess();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const search = Route.useSearch();

  const { data: salesmen = [] } = useQuery({
    queryKey: ["notif-compose-recipients"],
    staleTime: 30_000,
    queryFn: async (): Promise<RecipientProfile[]> => {
      const { data: roles, error: rErr } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "salesman");
      if (rErr) throw rErr;
      const ids = Array.from(new Set((roles ?? []).map((r: any) => r.user_id).filter(Boolean)));
      if (ids.length === 0) return [];
      const { data: profs, error: pErr } = await supabase
        .from("profiles")
        .select("id, full_name, email, username, avatar_url, employee_id, mobile, assigned_area, is_disabled")
        .in("id", ids);
      if (pErr) throw pErr;
      const rows = ((profs ?? []) as RecipientProfile[]).filter((p) => !p.is_disabled);
      rows.sort((a, b) => salesmanLabel(a as any).localeCompare(salesmanLabel(b as any)));
      return rows;
    },
  });

  const [audience, setAudience] = useState<"all" | "some">(search.to ? "some" : "all");
  const [selectedIds, setSelectedIds] = useState<string[]>(search.to ? [search.to] : []);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState("announcement");
  const [priority, setPriority] = useState("normal");
  const [ackRequired, setAckRequired] = useState(false);
  const [scheduleOn, setScheduleOn] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [customMessage, setCustomMessage] = useState("");

  // Prefill from template ?template=<id>
  useEffect(() => {
    if (!search.template) return;
    (async () => {
      const { data } = await supabase
        .from("notification_templates")
        .select("*").eq("id", search.template!).maybeSingle();
      const t = data as NotificationTemplate | null;
      if (!t) return;
      setTitle(t.title);
      setMessage(t.message);
      setType(t.notification_type);
      setPriority(t.priority);
      setAckRequired(!!t.ack_required);
    })();
  }, [search.template]);

  const templateVars = useMemo(
    () => [...new Set([...extractVariables(title), ...extractVariables(message)])],
    [title, message],
  );
  const needsCustomMessage = templateVars.includes("custom_message");

  const filteredSalesmen = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return salesmen;
    return salesmen.filter((s) => {
      const hay = [
        salesmanLabel(s as any),
        s.employee_id ?? "",
        s.mobile ?? "",
        s.assigned_area ?? "",
        s.email ?? "",
        s.username ?? "",
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [salesmen, recipientSearch]);

  const targets = audience === "all" ? salesmen.map((s) => s.id) : selectedIds;
  const canSend = title.trim() && targets.length > 0 && (!scheduleOn || (scheduleDate && scheduleTime));

  if (!access.loading && !(access.isAdmin || access.isSuperAdmin)) {
    return <div className="p-6 text-sm text-muted-foreground">Admin access required.</div>;
  }

  const send = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Title required");
      if (!targets.length) throw new Error("Select at least one recipient");

      let attachment_url: string | null = null;
      let attachment_type: string | null = null;
      let attachment_name: string | null = null;

      if (file) {
        setUploading(true);
        const ext = file.name.split(".").pop() ?? "bin";
        const path = `${user!.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("notification-attachments").upload(path, file, { contentType: file.type });
        setUploading(false);
        if (upErr) throw upErr;
        const { data } = supabase.storage.from("notification-attachments").getPublicUrl(path);
        attachment_url = data.publicUrl;
        attachment_type = file.type;
        attachment_name = file.name;
      }

      const scheduled_at = scheduleOn && scheduleDate && scheduleTime
        ? new Date(`${scheduleDate}T${scheduleTime}`).toISOString()
        : null;

      const batch_id = crypto.randomUUID();
      const adminName =
        (user?.user_metadata as any)?.full_name || user?.email || "";
      const hasVars = templateVars.length > 0;
      const rows = await Promise.all(
        targets.map(async (id) => {
          let renderedTitle = title.trim();
          let renderedMessage = (message || "").trim();
          if (hasVars) {
            const values = await resolveVariablesForSalesman(id, {
              adminName,
              customMessage: customMessage.trim(),
            });
            renderedTitle = renderTemplate(renderedTitle, values);
            renderedMessage = renderTemplate(renderedMessage, values);
          }
          return {
            user_id: id,
            title: renderedTitle,
            message: renderedMessage || null,
            type, priority,
            ack_required: ackRequired,
            scheduled_at,
            status: scheduled_at ? "scheduled" : "sent",
            attachment_url, attachment_type, attachment_name,
            batch_id,
            created_by: user?.id,
          };
        }),
      );
      const { data: inserted, error } = await supabase
        .from("salesman_notifications").insert(rows).select("id");
      if (error) throw error;
      // Fire-and-forget push (only fresh, not-scheduled rows are actually sent by the endpoint)
      if (!scheduled_at && inserted && inserted.length > 0) {
        try {
          await fetch("/api/public/send-salesman-push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notificationIds: inserted.map((r: any) => r.id) }),
          });
        } catch { /* non-blocking */ }
      }
      return { count: rows.length, scheduled: !!scheduled_at };
    },
    onSuccess: (res) => {
      toast.success(
        res.scheduled
          ? `Scheduled for ${res.count} salesman${res.count > 1 ? "en" : ""}`
          : `Sent to ${res.count} salesman${res.count > 1 ? "en" : ""}`,
      );
      qc.invalidateQueries({ queryKey: ["salesman-notifications"] });
      qc.invalidateQueries({ queryKey: ["notif-admin-feed"] });
      navigate({ to: "/salesman-management" });
    },
    onError: (e: any) => toast.error(e.message || "Failed to send"),
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 pb-32">
      <div className="mb-4 flex items-center gap-2">
        <Button asChild size="icon" variant="ghost" className="h-8 w-8">
          <Link to="/salesman-management"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Notification Center</p>
          <h1 className="text-lg font-semibold">Send Notification</h1>
        </div>
      </div>

      <div className="space-y-3">
        {/* Recipients */}
        <Card className="p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-primary" /> Recipients
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAudience("all")}
              className={cn(
                "rounded-lg border px-3 py-2 text-left text-xs transition",
                audience === "all"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/60 hover:bg-muted/40",
              )}
            >
              <div className="font-semibold">All Salesmen</div>
              <div className="text-[10.5px] opacity-70">
                {salesmen.length} Active Account{salesmen.length === 1 ? "" : "s"}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setAudience("some")}
              className={cn(
                "rounded-lg border px-3 py-2 text-left text-xs transition",
                audience === "some"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/60 hover:bg-muted/40",
              )}
            >
              <div className="font-semibold">Selected Salesmen</div>
              <div className="text-[10.5px] opacity-70">{selectedIds.length} chosen</div>
            </button>
          </div>

          {audience === "some" && (
            <div className="mt-3 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Search by name, employee ID, mobile, area…"
                  className="h-9 pl-8 text-sm"
                />
              </div>
              <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-border/50 p-1.5">
                {salesmen.length === 0 ? (
                  <p className="p-3 text-center text-xs text-muted-foreground">No Active Salesmen Found</p>
                ) : filteredSalesmen.length === 0 ? (
                  <p className="p-3 text-center text-xs text-muted-foreground">No salesmen match.</p>
                ) : null}
                {filteredSalesmen.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  const name = salesmanLabel(s as any);
                  const initials = name.split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
                  return (
                    <label
                      key={s.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm transition",
                        checked ? "bg-primary/10" : "hover:bg-muted/60",
                      )}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setSelectedIds((prev) => v ? [...prev, s.id] : prev.filter((x) => x !== s.id))
                        }
                      />
                      {s.avatar_url ? (
                        <img src={s.avatar_url} alt={name} className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">
                          {initials || "S"}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold">{name}</span>
                          {s.employee_id && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                              {s.employee_id}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
                          {s.mobile && <span>📱 {s.mobile}</span>}
                          {s.assigned_area && <span>📍 {s.assigned_area}</span>}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-600"
                      >
                        Active
                      </Badge>
                    </label>
                  );
                })}
              </div>
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedIds.map((id) => {
                    const s = salesmen.find((x) => x.id === id);
                    return (
                      <Badge key={id} variant="secondary" className="gap-1 pr-1">
                        {salesmanLabel(s)}
                        <button
                          type="button"
                          onClick={() => setSelectedIds((p) => p.filter((x) => x !== id))}
                          className="rounded-full p-0.5 hover:bg-background/40"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Type */}
        <Card className="p-3">
          <div className="mb-2 text-sm font-semibold">Notification Type</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {TYPES.map((t) => {
              const active = t.value === type;
              const Icon = t.icon;
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setType(t.value)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px] transition",
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border/60 hover:bg-muted/40",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Priority */}
        <Card className="p-3">
          <div className="mb-2 text-sm font-semibold">Priority</div>
          <div className="grid grid-cols-4 gap-1.5">
            {PRIORITIES.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPriority(p.value)}
                className={cn(
                  "rounded-lg border px-2 py-2 text-center text-[12px] font-semibold transition",
                  p.value === priority ? p.tone : "border-border/60 text-muted-foreground hover:bg-muted/40",
                )}
              >{p.label}</button>
            ))}
          </div>
        </Card>

        {/* Message */}
        <Card className="p-3 space-y-3">
          <div>
            <Label className="text-xs">Title *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Short, clear title" maxLength={120} />
          </div>
          <div>
            <Label className="text-xs">Message</Label>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} placeholder="Write the message details…" />
          </div>

          {templateVars.length > 0 && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5">
              <div className="mb-1 text-[11px] font-semibold text-primary">
                Dynamic variables will be resolved per recipient:
              </div>
              <div className="flex flex-wrap gap-1">
                {templateVars.map((v) => (
                  <Badge key={v} variant="secondary" className="font-mono text-[10.5px]">{`{{${v}}}`}</Badge>
                ))}
              </div>
            </div>
          )}
          {needsCustomMessage && (
            <div>
              <Label className="text-xs">Custom message (fills <code className="text-[10.5px]">{`{{custom_message}}`}</code>)</Label>
              <Textarea value={customMessage} onChange={(e) => setCustomMessage(e.target.value)} rows={3} placeholder="Type the announcement text…" />
            </div>
          )}

          {/* Attachment */}
          <div>
            <Label className="text-xs">Attachment (Image or PDF)</Label>
            {file ? (
              <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 p-2 text-xs">
                <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="flex-1 truncate">{file.name}</span>
                <span className="text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</span>
                <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setFile(null)}>
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border/60 px-3 py-3 text-xs text-muted-foreground hover:bg-muted/30">
                <Paperclip className="h-3.5 w-3.5" />
                <span>Attach file</span>
                <input
                  type="file"
                  className="hidden"
                  accept="image/*,application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
          </div>
        </Card>

        {/* Options */}
        <Card className="p-3 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Require Acknowledgement</div>
              <div className="text-[11px] text-muted-foreground">Salesman must tap "I Have Read This".</div>
            </div>
            <Switch checked={ackRequired} onCheckedChange={setAckRequired} />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" />
              <div>
                <div className="text-sm font-semibold">Schedule Later</div>
                <div className="text-[11px] text-muted-foreground">Send at a specific date & time.</div>
              </div>
            </div>
            <Switch checked={scheduleOn} onCheckedChange={setScheduleOn} />
          </div>
          {scheduleOn && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Time</Label>
                <Input type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} />
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Sticky send bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{targets.length}</span> recipient{targets.length !== 1 ? "s" : ""}
            {scheduleOn && scheduleDate && scheduleTime && (
              <> · Scheduled {new Date(`${scheduleDate}T${scheduleTime}`).toLocaleString()}</>
            )}
          </div>
          <Button onClick={() => send.mutate()} disabled={!canSend || send.isPending || uploading}>
            <Send className="mr-1.5 h-4 w-4" />
            {send.isPending || uploading ? "Sending…" : scheduleOn ? "Schedule" : "Send Now"}
          </Button>
        </div>
      </div>
    </div>
  );
}
