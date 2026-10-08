import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, KeyRound, Power, ShieldCheck, UserRound, Unlink, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/hooks/use-confirm";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  getEmployeeLogin, resetEmployeePassword, setEmployeeStatus, setEmployeeLoginDisabled, linkEmployeeLogin, changeEmployeeUsername,
} from "@/lib/employee-login.functions";

export function PasswordInput({ value, onChange, placeholder, autoComplete = "new-password" }: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} className="pe-10" maxLength={128} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
        className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function validatePasswordPair(pw: string, confirm: string): string | null {
  if (pw.length < 6) return "Password must be at least 6 characters";
  if (pw !== confirm) return "Passwords do not match";
  return null;
}

export function useEmployeeLogin(userId: string | null | undefined) {
  const fn = useServerFn(getEmployeeLogin);
  return useQuery({
    queryKey: ["employee-login", userId],
    enabled: !!userId,
    queryFn: () => { if (!userId) throw new Error("No login linked"); return fn({ data: { user_id: userId } }); },
  });
}

/** Existing login account card: username, status, last login, and admin actions. */
export function EmployeeLoginCard({ employeeId, userId, compact }: { employeeId: string; userId: string; compact?: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useEmployeeLogin(userId);
  const disableFn = useServerFn(setEmployeeLoginDisabled);
  const unlinkFn = useServerFn(linkEmployeeLogin);
  const [resetOpen, setResetOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["employee-login", userId] }); qc.invalidateQueries({ queryKey: ["employees"] }); qc.invalidateQueries({ queryKey: ["employee"] }); };

  const toggle = useMutation({
    mutationFn: (disabled: boolean) => disableFn({ data: { employee_id: employeeId, disabled } }),
    onSuccess: (_r, d) => { toast.success(d ? "Login disabled" : "Login enabled"); refresh(); },
    onError: (e: any) => toast.error(e.message || "Failed"),
  });
  const unlink = useMutation({
    mutationFn: () => unlinkFn({ data: { employee_id: employeeId, user_id: null } }),
    onSuccess: () => { toast.success("Login unlinked"); refresh(); },
    onError: (e: any) => toast.error(e.message || "Failed"),
  });

  if (isError) return null;
  if (isLoading) return <div className="rounded-xl border border-border/60 p-3 text-xs text-muted-foreground">Loading login account…</div>;
  if (!data?.exists) return <div className="rounded-xl border border-border/60 p-3 text-xs text-muted-foreground">Linked login account not found.</div>;
  const ident = data.username || data.email || "—";

  return (
    <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/20 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium"><UserRound className="h-3.5 w-3.5 text-muted-foreground" /><span className="truncate">{ident}</span></div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            Last login: {data.last_sign_in_at ? new Date(data.last_sign_in_at).toLocaleString() : "Never"}
          </div>
        </div>
        <Badge variant={data.disabled ? "destructive" : "secondary"} className="shrink-0">{data.disabled ? "Disabled" : "Active"}</Badge>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" variant="outline" onClick={() => setResetOpen(true)}><KeyRound className="h-3.5 w-3.5" /> Reset Password</Button>
        <Button type="button" size="sm" variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate(!data.disabled)}>
          <Power className="h-3.5 w-3.5" /> {data.disabled ? "Enable Login" : "Disable Login"}
        </Button>
        {!compact && <Button type="button" size="sm" variant="ghost" onClick={() => setRenameOpen(true)}><Pencil className="h-3.5 w-3.5" /> Username</Button>}
        {!compact && (
          <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" disabled={unlink.isPending}
            onClick={() => { if (confirm("Unlink this login from the employee? The login account itself is kept.")) unlink.mutate(); }}>
            <Unlink className="h-3.5 w-3.5" /> Unlink
          </Button>
        )}
      </div>
      {resetOpen && <ResetPasswordDialog employeeId={employeeId} onClose={() => setResetOpen(false)} />}
      {renameOpen && <RenameDialog employeeId={employeeId} current={data.username ?? ""} onClose={() => setRenameOpen(false)} onSaved={refresh} />}
    </div>
  );
}

function ResetPasswordDialog({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [cf, setCf] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const fn = useServerFn(resetEmployeePassword);
  const m = useMutation({
    mutationFn: () => fn({ data: { employee_id: employeeId, password: pw } }),
    onSuccess: () => { toast.success("Password updated"); onClose(); },
    onError: (e: any) => setErr(e.message || "Failed to update password"),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Reset Password</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>New Password</Label><PasswordInput value={pw} onChange={(v) => { setPw(v); setErr(null); }} /></div>
          <div className="space-y-1.5"><Label>Confirm New Password</Label><PasswordInput value={cf} onChange={(v) => { setCf(v); setErr(null); }} /></div>
          {err && <p className="text-xs text-destructive">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={m.isPending} onClick={() => { const v = validatePasswordPair(pw, cf); if (v) return setErr(v); m.mutate(); }}>
            {m.isPending ? "Saving…" : "Save New Password"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({ employeeId, current, onClose, onSaved }: { employeeId: string; current: string; onClose: () => void; onSaved: () => void }) {
  const [u, setU] = useState(current);
  const [err, setErr] = useState<string | null>(null);
  const fn = useServerFn(changeEmployeeUsername);
  const m = useMutation({
    mutationFn: () => fn({ data: { employee_id: employeeId, username: u.trim().toLowerCase() } }),
    onSuccess: () => { toast.success("Username changed"); onSaved(); onClose(); },
    onError: (e: any) => setErr(e.message || "Failed"),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Change Username</DialogTitle></DialogHeader>
        <div className="space-y-1.5">
          <Label>Login Username</Label>
          <Input value={u} onChange={(e) => { setU(e.target.value.replace(/\s/g, "")); setErr(null); }} maxLength={60} />
          {err && <p className="text-xs text-destructive">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={m.isPending || !u.trim()} onClick={() => m.mutate()}>{m.isPending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Active Employee toggle with confirmation. Inactive = archived + login blocked; nothing deleted. */
export function useEmployeeStatusToggle() {
  const qc = useQueryClient();
  const fn = useServerFn(setEmployeeStatus);
  const confirmStatus = useConfirm();
  return async (emp: { id: string; name: string }, active: boolean) => {
    const msg = active
      ? `Activate ${emp.name}? They can sign in again with their existing account.`
      : `Make ${emp.name} inactive?\n\nThis employee will no longer be able to log in, but all Employee data, Wallet history and assigned Roles will be preserved.`;
    if (!(await confirmStatus({ title: active ? "Activate employee?" : "Make employee inactive?", description: msg, confirmText: active ? "Activate" : "Make Inactive", tone: active ? "safe" : "warning" }))) return false;
    try {
      await fn({ data: { employee_id: emp.id, active } });
      toast.success(active ? "Employee activated" : "Employee made inactive");
      ["employees", "employee", "employee-login", "rba-admin"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      return true;
    } catch (e: any) { toast.error(e.message || "Failed"); return false; }
  };
}

export function EmployeeStatusControl({ employee }: { employee: { id: string; name: string; status?: string | null } }) {
  const toggle = useEmployeeStatusToggle();
  const active = (employee.status ?? "active") !== "inactive";
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-card p-3">
      <div>
        <p className="text-sm font-medium">Active Employee</p>
        <p className="text-[11px] text-muted-foreground">{active ? "Can sign in (if login is enabled)." : "Archived — login blocked. All data kept."}</p>
      </div>
      <Switch checked={active} onCheckedChange={(v) => void toggle(employee, v)} />
    </div>
  );
}
