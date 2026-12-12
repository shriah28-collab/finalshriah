import { useEffect, useState } from "react";
import { prepareUpload } from "@/lib/compress-upload";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { EmployeeRoleAccess } from "@/components/rba/employee-role-access";
import { Switch } from "@/components/ui/switch";
import { useServerFn } from "@tanstack/react-start";
import { PendingRolePicker, type PendingRole } from "@/components/rba/pending-role-picker";
import { EmployeeLoginCard, PasswordInput } from "@/components/employee-login-account";
import {
  listUnlinkedLogins, checkLoginUsername, createEmployeeLogin, linkEmployeeLogin, setEmployeeStatus,
} from "@/lib/employee-login.functions";

export type EmployeeRow = {
  id: string;
  name: string;
  shop_id: string | null;
  shop_name: string | null;
  mobile: string | null;
  iqama: string | null;
  notes: string | null;
  attachment_url: string | null;
  created_at?: string | null;
  monthly_salary?: number | null;
  status?: string | null;
  user_id?: string | null;
};


export function EmployeeFormDialog({
  open, onOpenChange, employee,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  employee?: EmployeeRow | null;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const editing = !!employee;

  const [name, setName] = useState("");
  const [shopId, setShopId] = useState<string>("");
  const [mobile, setMobile] = useState("");
  const [iqama, setIqama] = useState("");
  const [notes, setNotes] = useState("");
  const [monthlySalary, setMonthlySalary] = useState<string>("");
  const [userId, setUserId] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [keepUrl, setKeepUrl] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(employee?.name ?? "");
      setShopId(employee?.shop_id ?? "");
      setMobile(employee?.mobile ?? "");
      setIqama(employee?.iqama ?? "");
      setNotes(employee?.notes ?? "");
      setMonthlySalary(
        employee?.monthly_salary != null ? String(employee.monthly_salary) : ""
      );
      setUserId(employee?.user_id ?? "");
      setFile(null);
      setKeepUrl(employee?.attachment_url ?? null);
    }
  }, [open, employee]);


  const { data: shops = [] } = useQuery({
    queryKey: ["shops-active"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shops")
        .select("id, name")
        .eq("is_deleted", false)
        .neq("status", "archived")
        .order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });

  const listUnlinked = useServerFn(listUnlinkedLogins);
  const checkFn = useServerFn(checkLoginUsername);
  const createLoginFn = useServerFn(createEmployeeLogin);
  const linkFn = useServerFn(linkEmployeeLogin);
  const statusFn = useServerFn(setEmployeeStatus);

  const existingUserId = employee?.user_id ?? null;
  const [allowLogin, setAllowLogin] = useState(false);
  const [loginMode, setLoginMode] = useState<"create" | "link">("create");
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [active, setActive] = useState(true);
  const [pendingRoles, setPendingRoles] = useState<PendingRole[]>([]);
  const [usernameState, setUsernameState] = useState<"idle" | "checking" | "ok" | "taken">("idle");
  const [loginErr, setLoginErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAllowLogin(!!employee?.user_id);
      setLoginMode("create"); setUsername(""); setPw(""); setPendingRoles([]); setActive((employee?.status ?? "active") !== "inactive");
      setUsernameState("idle"); setLoginErr(null);
    }
  }, [open, employee]);

  const { data: profiles = [] } = useQuery({
    queryKey: ["unlinked-logins"],
    enabled: open && allowLogin && !existingUserId && loginMode === "link",
    queryFn: async () => (await listUnlinked()).users,
  });

  const normUser = username.trim().toLowerCase();
  const checkUsername = async () => {
    if (normUser.length < 2) return false;
    setUsernameState("checking");
    try {
      const r = await checkFn({ data: { username: normUser } });
      setUsernameState(r.available ? "ok" : "taken");
      return r.available;
    } catch (e: any) { setUsernameState("idle"); setLoginErr(e.message); return false; }
  };

  const wantsCreate = allowLogin && !existingUserId && loginMode === "create";
  const wantsLink = allowLogin && !existingUserId && loginMode === "link";

  const save = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not signed in");
      if (!name.trim()) throw new Error("Name is required");
      if (wantsCreate) {
        if (!/^[a-z0-9._-]{2,60}$/.test(normUser)) throw new Error("Username: 2–60 letters, numbers, dot, dash or underscore");
        if (pw.length < 6) throw new Error("Password must be at least 6 characters");
        if (!(await checkUsername())) throw new Error("This username is already taken");
      }
      if (wantsLink && !userId) throw new Error("Select a login user to link");
      let url = keepUrl;
      if (file) {
        const upFile = await prepareUpload(file);
        const ext = upFile.name.split(".").pop();
        const path = `${user.id}/employees/${Date.now()}.${ext}`;
        const up = await supabase.storage.from("attachments").upload(path, upFile);
        if (up.error) throw up.error;
        url = supabase.storage.from("attachments").getPublicUrl(path).data.publicUrl;
      }
      const shop = shops.find((s) => s.id === shopId);
      const payload = {
        name: name.trim(),
        shop_id: shopId || null,
        shop_name: shop?.name ?? null,
        mobile: mobile.trim() || null,
        iqama: iqama.trim() || null,
        notes: notes.trim() || null,
        monthly_salary: Number(monthlySalary) || 0,
        attachment_url: url,
      };

      let empId = employee?.id ?? "";
      if (editing && employee) {
        const { error } = await (supabase as any).from("employees").update(payload).eq("id", employee.id);
        if (error) throw error;
      } else {
        const { data, error } = await (supabase as any).from("employees").insert({ ...payload, created_by: user.id }).select("id").single();
        if (error) throw error;
        empId = data.id;
      }
      if (wantsCreate) {
        try { await createLoginFn({ data: { employee_id: empId, username: normUser, password: pw, roles: pendingRoles } }); }
        catch (e: any) {
          // Roll back a just-created employee so nothing is left half-made.
          if (!editing) {
            const { error: rbErr } = await (supabase as any).from("employees").delete().eq("id", empId);
            if (rbErr) throw new Error(`Login could not be created (${e.message}), and the new employee could not be removed — delete it from Employees.`);
            throw new Error(`Nothing was saved — login could not be created: ${e.message}`);
          }
          throw new Error(`Employee details saved, but login was not created: ${e.message}`);
        }
      } else if (wantsLink) {
        await linkFn({ data: { employee_id: empId, user_id: userId } });
      }
      const wasActive = (employee?.status ?? "active") !== "inactive";
      if (active !== wasActive) await statusFn({ data: { employee_id: empId, active } });
    },
    onSuccess: () => {
      toast.success(editing ? "Employee updated" : "Employee added");
      qc.invalidateQueries({ queryKey: ["employees"] });
      qc.invalidateQueries({ queryKey: ["employee"] });
      qc.invalidateQueries({ queryKey: ["employee-login"] });
      onOpenChange(false);
    },
    onError: (e: any) => { setLoginErr(null); toast.error(e.message || "Failed to save"); qc.invalidateQueries({ queryKey: ["employees"] }); },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit employee" : "Add employee"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Morshed" maxLength={120} />
          </div>

          <div className="space-y-1.5">
            <Label>Shop</Label>
            <Select value={shopId || "none"} onValueChange={(v) => setShopId(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Select shop" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— None —</SelectItem>
                {shops.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Mobile</Label>
              <Input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="05XXXXXXXX" maxLength={20} />
            </div>
            <div className="space-y-1.5">
              <Label>Iqama</Label>
              <Input value={iqama} onChange={(e) => setIqama(e.target.value)} placeholder="ID number" maxLength={30} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Monthly Salary (SAR)</Label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={monthlySalary}
              onChange={(e) => setMonthlySalary(e.target.value)}
              placeholder="e.g. 1500"
            />
            <p className="text-[10px] text-muted-foreground">
              Used in Profit Summary salary calculation. Does not affect the employee ledger.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 p-3">
            <div>
              <Label className="text-sm">Active Employee</Label>
              <p className="text-[10px] text-muted-foreground">{active ? "Active — can sign in if login is enabled." : "Inactive — archived, login blocked. Nothing is deleted."}</p>
            </div>
            <Switch checked={active} onCheckedChange={setActive} />
          </div>

          <div className="space-y-2.5 rounded-xl border border-border/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label className="text-sm">Employee Login Account</Label>
                <p className="text-[10px] text-muted-foreground">
                  {existingUserId ? "This employee can sign in to the app." : "Allow App Login to create the employee's sign-in."}
                </p>
              </div>
              {!existingUserId && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">Allow App Login</span>
                  <Switch checked={allowLogin} onCheckedChange={setAllowLogin} />
                </div>
              )}
            </div>

            {existingUserId && employee ? (
              <EmployeeLoginCard employeeId={employee.id} userId={existingUserId} />
            ) : allowLogin ? (
              <div className="space-y-2.5">
                <div className="flex gap-1 rounded-lg bg-muted/50 p-1 text-xs">
                  {(["create", "link"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setLoginMode(m)}
                      className={`flex-1 rounded-md px-2 py-1.5 ${loginMode === m ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}>
                      {m === "create" ? "Create New Login" : "Link Existing Login User"}
                    </button>
                  ))}
                </div>
                {loginMode === "create" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label>Login Username</Label>
                      <Input value={username} placeholder="e.g. wsuperv" maxLength={60} autoComplete="off"
                        onChange={(e) => { setUsername(e.target.value.replace(/\s/g, "")); setUsernameState("idle"); }}
                        onBlur={() => { if (normUser.length >= 2) void checkUsername(); }} />
                      <p className={`text-[10px] ${usernameState === "taken" ? "text-destructive" : usernameState === "ok" ? "text-primary" : "text-muted-foreground"}`}>
                        {usernameState === "taken" ? "This username is already taken."
                          : usernameState === "ok" ? "Username is available."
                          : usernameState === "checking" ? "Checking availability…"
                          : "This username will be used by the employee to sign in."}
                      </p>
                    </div>
                    <div className="space-y-1.5"><Label>Password</Label><PasswordInput value={pw} onChange={setPw} /></div>
                    {pw && pw.length < 6 && <p className="text-[10px] text-destructive">Password must be at least 6 characters</p>}
                  </>
                ) : (
                  <Select value={userId || "none"} onValueChange={(v) => setUserId(v === "none" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="Select login user" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">— Select login user —</SelectItem>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name || p.username || p.email || p.id.slice(0, 8)}{p.username ? ` · ${p.username}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {loginErr && <p className="text-[10px] text-destructive">{loginErr}</p>}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">Status: No Login Account</p>
            )}
          </div>

          {wantsCreate
            ? <PendingRolePicker value={pendingRoles} onChange={setPendingRoles} name={name} />
            : <EmployeeRoleAccess userId={existingUserId || (wantsLink ? userId || null : null)} />}




          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} />
          </div>

          <div className="space-y-1.5">
            <Label>Attachment (image or PDF)</Label>
            {keepUrl && !file && (
              <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-xs">
                <span className="truncate">Existing attachment</span>
                <button onClick={() => setKeepUrl(null)} className="text-muted-foreground hover:text-destructive">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border/70 px-3 py-2 text-xs text-muted-foreground hover:border-primary/50">
              <Paperclip className="h-3.5 w-3.5" />
              {file ? file.name : "Choose file"}
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving…" : editing ? "Save changes" : "Add employee"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
