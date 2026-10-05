import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Save, Info } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import {
  extractVariables, renderTemplate, KNOWN_VARIABLES,
  type NotificationTemplate,
} from "@/lib/notification-templates";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman-management/notifications/templates/$templateId")({
  component: TemplateEditorPage,
});

const CATEGORIES = ["Stock", "Cash", "Target", "Route", "Visit", "General", "Emergency"];
const TYPES = [
  "announcement", "notice", "target", "stock", "cash",
  "route", "visit", "message", "congrats", "emergency",
];
const PRIORITIES = ["low", "normal", "high", "critical"] as const;

const PREVIEW_VALUES: Record<string, string> = {
  salesman_name: "Ahmed",
  employee_id: "EMP-045",
  warehouse_due: "1,250.00",
  cash_deposit: "750.00",
  stock_transfer_no: "ST-20260101-0001",
  transfer_value: "2,500.00",
  stock_return_value: "500.00",
  target: "15,000.00",
  achievement: "68",
  today_date: new Date().toLocaleDateString(),
  company_name: "Company",
  branch_name: "Main Branch",
  admin_name: "Admin",
  custom_message: "Please attend the meeting.",
};

function TemplateEditorPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { templateId } = Route.useParams();
  const isNew = templateId === "new";

  const [name, setName] = useState("");
  const [category, setCategory] = useState("General");
  const [notificationType, setNotificationType] = useState("announcement");
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("normal");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [ackRequired, setAckRequired] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [isBuiltin, setIsBuiltin] = useState(false);

  const { data: existing } = useQuery({
    queryKey: ["notification-template", templateId],
    queryFn: async () => {
      if (isNew) return null;
      const { data, error } = await supabase
        .from("notification_templates").select("*").eq("id", templateId).maybeSingle();
      if (error) throw error;
      return data as NotificationTemplate | null;
    },
  });

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setCategory(existing.category);
    setNotificationType(existing.notification_type);
    setPriority(existing.priority);
    setTitle(existing.title);
    setMessage(existing.message);
    setAckRequired(existing.ack_required);
    setIsActive(existing.is_active);
    setIsBuiltin(existing.is_builtin);
  }, [existing]);

  const detectedVars = useMemo(
    () => [...new Set([...extractVariables(title), ...extractVariables(message)])],
    [title, message],
  );

  const preview = useMemo(() => ({
    title: renderTemplate(title, PREVIEW_VALUES),
    message: renderTemplate(message, PREVIEW_VALUES),
  }), [title, message]);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Name required");
      if (!title.trim()) throw new Error("Title required");
      const payload = {
        name: name.trim(),
        category,
        notification_type: notificationType,
        priority,
        title: title.trim(),
        message: message.trim(),
        variables: detectedVars,
        ack_required: ackRequired,
        is_active: isActive,
      };
      if (isNew) {
        const { data, error } = await supabase
          .from("notification_templates")
          .insert({ ...payload, is_builtin: false })
          .select("id").single();
        if (error) throw error;
        return data.id as string;
      } else {
        const { error } = await supabase
          .from("notification_templates").update(payload).eq("id", templateId);
        if (error) throw error;
        return templateId;
      }
    },
    onSuccess: (id) => {
      toast.success(isNew ? "Template created" : "Template updated");
      qc.invalidateQueries({ queryKey: ["notification-templates"] });
      qc.invalidateQueries({ queryKey: ["notification-template", id] });
      navigate({ to: "/salesman-management/notifications/templates" });
    },
    onError: (e: any) => toast.error(e.message || "Failed to save"),
  });

  const insertVar = (v: string) => setMessage((m) => `${m}${m.endsWith(" ") || m.length === 0 ? "" : " "}{{${v}}}`);

  if (!access.loading && !(access.isAdmin || access.isSuperAdmin)) {
    return <div className="p-6 text-sm text-muted-foreground">Admin access required.</div>;
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 pb-24">
      <div className="mb-4 flex items-center gap-2">
        <Button asChild size="icon" variant="ghost" className="h-8 w-8">
          <Link to="/salesman-management/notifications/templates"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div className="flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Notification Templates</p>
          <h1 className="text-lg font-semibold">
            {isNew ? "New Template" : isBuiltin ? "Edit Built-in Template" : "Edit Template"}
          </h1>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          <Save className="mr-1 h-4 w-4" /> {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>

      <div className="space-y-3">
        <Card className="p-3 space-y-3">
          <div>
            <Label className="text-xs">Template Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Stock Transfer Assigned" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Type</Label>
              <Select value={notificationType} onValueChange={setNotificationType}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as any)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </Card>

        <Card className="p-3 space-y-3">
          <div>
            <Label className="text-xs">Title *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Stock Transfer {{stock_transfer_no}}" />
          </div>
          <div>
            <Label className="text-xs">Message</Label>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={6} placeholder="Body — supports {{variables}}" />
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              <Info className="h-3 w-3" /> Insert variable
            </div>
            <div className="flex flex-wrap gap-1">
              {KNOWN_VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => insertVar(v)}
                  className="rounded-md border border-border/60 bg-muted/30 px-2 py-0.5 font-mono text-[10.5px] hover:bg-primary/10 hover:text-primary"
                >{`{{${v}}}`}</button>
              ))}
            </div>
          </div>

          {detectedVars.length > 0 && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-2 text-[11px]">
              Detected: {detectedVars.map((v) => (
                <Badge key={v} variant="secondary" className="ml-1 font-mono text-[10px]">{`{{${v}}}`}</Badge>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-3">
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">Preview (sample values)</div>
          <div className="rounded-md border border-border/60 bg-background p-3">
            <div className="mb-1 text-sm font-semibold">{preview.title || <em className="text-muted-foreground">Title…</em>}</div>
            <div className="whitespace-pre-wrap text-xs text-muted-foreground">
              {preview.message || <em>Message…</em>}
            </div>
          </div>
        </Card>

        <Card className="p-3 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Require Acknowledgement</div>
              <div className="text-[11px] text-muted-foreground">Salesman must tap "I Have Read This".</div>
            </div>
            <Switch checked={ackRequired} onCheckedChange={setAckRequired} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Active</div>
              <div className="text-[11px] text-muted-foreground">Inactive templates are hidden from Send list.</div>
            </div>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>
          {isBuiltin && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-700 dark:text-amber-400">
              This is a built-in template. Edits are allowed but it cannot be deleted.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
