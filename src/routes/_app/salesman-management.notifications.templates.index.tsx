import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Plus, Search, Send, Pencil, Copy, Trash2, ShieldCheck, FileText, Filter,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { NotificationTemplate } from "@/lib/notification-templates";

export const Route = createFileRoute("/_app/salesman-management/notifications/templates/")({
  component: TemplatesPage,
});

const CATEGORIES = ["All", "Stock", "Cash", "Target", "Route", "Visit", "General", "Emergency"];

const PRIORITY_TONE: Record<string, string> = {
  low: "bg-slate-500/15 text-slate-600 border-slate-500/30",
  normal: "bg-sky-500/15 text-sky-600 border-sky-500/30",
  high: "bg-orange-500/15 text-orange-600 border-orange-500/30",
  critical: "bg-rose-500/15 text-rose-600 border-rose-500/30",
};

function TemplatesPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("All");
  const [showInactive, setShowInactive] = useState(false);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ["notification-templates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_templates")
        .select("*")
        .order("is_builtin", { ascending: false })
        .order("category", { ascending: true })
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as NotificationTemplate[];
    },
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return templates.filter((t) => {
      if (!showInactive && !t.is_active) return false;
      if (category !== "All" && t.category !== category) return false;
      if (s) {
        const hay = `${t.name} ${t.title} ${t.message}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [templates, q, category, showInactive]);

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("notification_templates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Template deleted");
      qc.invalidateQueries({ queryKey: ["notification-templates"] });
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete"),
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from("notification_templates").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notification-templates"] }),
    onError: (e: any) => toast.error(e.message || "Failed to update"),
  });

  const duplicate = useMutation({
    mutationFn: async (t: NotificationTemplate) => {
      const { data, error } = await supabase.from("notification_templates").insert({
        name: `${t.name} (Copy)`,
        category: t.category,
        notification_type: t.notification_type,
        priority: t.priority,
        title: t.title,
        message: t.message,
        variables: t.variables,
        ack_required: t.ack_required,
        is_active: true,
        is_builtin: false,
      }).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => {
      toast.success("Template duplicated");
      qc.invalidateQueries({ queryKey: ["notification-templates"] });
      navigate({ to: "/salesman-management/notifications/templates/$templateId", params: { templateId: id } });
    },
    onError: (e: any) => toast.error(e.message || "Failed to duplicate"),
  });

  const canManage = access.isAdmin || access.isSuperAdmin;

  if (!access.loading && !canManage) {
    return <div className="p-6 text-sm text-muted-foreground">Admin access required.</div>;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 pb-24">
      <div className="mb-4 flex items-center gap-2">
        <Button asChild size="icon" variant="ghost" className="h-8 w-8">
          <Link to="/salesman-management"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div className="flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Notification Center</p>
          <h1 className="text-lg font-semibold">Notification Templates</h1>
        </div>
        <Button asChild size="sm">
          <Link to="/salesman-management/notifications/templates/$templateId" params={{ templateId: "new" }}>
            <Plus className="mr-1 h-4 w-4" /> New Template
          </Link>
        </Button>
      </div>

      <Card className="mb-3 p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates…" className="h-9 pl-8" />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-9 w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <Switch checked={showInactive} onCheckedChange={setShowInactive} />
            Show inactive
          </label>
        </div>
      </Card>

      {isLoading ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          <FileText className="mx-auto mb-2 h-6 w-6 opacity-50" />
          No templates match your filters.
        </Card>
      ) : (
        <div className="grid gap-2">
          {filtered.map((t) => (
            <Card key={t.id} className={cn("p-3", !t.is_active && "opacity-60")}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{t.name}</span>
                    <Badge variant="outline" className="text-[10px]">{t.category}</Badge>
                    <Badge className={cn("text-[10px] capitalize", PRIORITY_TONE[t.priority])}>{t.priority}</Badge>
                    {t.is_builtin && (
                      <Badge variant="secondary" className="gap-1 text-[10px]">
                        <ShieldCheck className="h-2.5 w-2.5" /> Built-in
                      </Badge>
                    )}
                    {t.ack_required && <Badge variant="outline" className="text-[10px]">Ack</Badge>}
                  </div>
                  <p className="mt-1 truncate text-xs font-medium">{t.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] text-muted-foreground">{t.message}</p>
                  {t.variables.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {t.variables.map((v) => (
                        <span key={v} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{`{{${v}}}`}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  <Button asChild size="sm" variant="default">
                    <Link
                      to="/salesman-management/notifications/compose"
                      search={{ template: t.id }}
                    >
                      <Send className="mr-1 h-3.5 w-3.5" /> Send
                    </Link>
                  </Button>
                  <Button asChild size="icon" variant="ghost" className="h-8 w-8" title="Edit">
                    <Link to="/salesman-management/notifications/templates/$templateId" params={{ templateId: t.id }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button
                    size="icon" variant="ghost" className="h-8 w-8" title="Duplicate"
                    onClick={() => duplicate.mutate(t)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <div className="flex items-center gap-1 px-1">
                    <Switch
                      checked={t.is_active}
                      onCheckedChange={(v) => toggleActive.mutate({ id: t.id, is_active: v })}
                    />
                  </div>
                  {!t.is_builtin && (
                    <Button
                      size="icon" variant="ghost" className="h-8 w-8 text-destructive"
                      title="Delete"
                      onClick={() => {
                        if (confirm(`Delete template "${t.name}"?`)) del.mutate(t.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
