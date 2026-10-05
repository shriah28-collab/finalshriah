import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserCircle2, Mail, Phone, Shield, Building2, MapPin, LogOut, KeyRound,
  Camera, Info, Clock, Calendar, RefreshCw, ShoppingBag, HandCoins, Users, Package, Wallet, CheckCircle2, XCircle,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/profile")({
  component: SalesmanProfilePage,
});

const APP_VERSION = "1.0.0";
const APP_BUILD = "2026.07.17";

function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "Never Synced";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  const yesterday = d.toDateString() === y.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `Today ${time}`;
  if (yesterday) return `Yesterday ${time}`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) + " " + time;
}

function SalesmanProfilePage() {
  const { user, signOut } = useAuth();
  const access = useUserAccess();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const { data: profile } = useQuery({
    queryKey: ["salesman-profile-full", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, username, email, mobile, avatar_url, is_disabled, created_at")
        .eq("id", user!.id)
        .maybeSingle();
      return data as any;
    },
  });

  const { data: stats } = useQuery({
    queryKey: ["salesman-profile-stats", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const [sales, coll, custs, stock] = await Promise.all([
        supabase.from("shop_sales").select("total").eq("created_by", user!.id),
        supabase.from("pos_payments").select("amount").eq("created_by", user!.id).eq("kind", "payment_in"),
        supabase.from("salesman_customer_assignments").select("id", { count: "exact", head: true }).eq("salesman_id", user!.id),
        supabase.from("salesman_stock").select("quantity, product:shop_products(price)").eq("salesman_id", user!.id),
      ]);
      const stockRows = (stock.data ?? []) as any[];
      return {
        totalSales: (sales.data ?? []).reduce((a: number, r: any) => a + Number(r.total || 0), 0),
        totalColl: (coll.data ?? []).reduce((a: number, r: any) => a + Number(r.amount || 0), 0),
        totalCustomers: custs.count ?? 0,
        totalProducts: stockRows.length,
        stockValue: stockRows.reduce((a, r) => a + Number(r.quantity || 0) * Number(r.product?.price || 0), 0),
      };
    },
  });

  const name = profile?.full_name || profile?.username || user?.email?.split("@")[0] || "Salesman";
  const initials = useMemo(
    () => name.split(" ").map((p: string) => p[0]).slice(0, 2).join("").toUpperCase() || "S",
    [name],
  );

  const uploadAvatar = async (file: File) => {
    if (!user) return;
    try {
      setUploading(true);
      const ext = file.name.split(".").pop() || "jpg";
      const path = `avatars/${user.id}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("shop-product-images").upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: { publicUrl } } = supabase.storage.from("shop-product-images").getPublicUrl(path);
      const { error: dbErr } = await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("id", user.id);
      if (dbErr) throw dbErr;
      toast.success("Profile photo updated");
      qc.invalidateQueries({ queryKey: ["salesman-profile-full"] });
      qc.invalidateQueries({ queryKey: ["salesman-profile"] });
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const lastLogin = user?.last_sign_in_at ?? null;
  const created = profile?.created_at ?? user?.created_at ?? null;
  const lastSync = null; // no sync system yet — show "Never Synced"

  const roleLabel = access.isSuperAdmin ? "Super Admin"
    : access.isAdmin ? "Admin"
    : access.isSalesman ? "Salesman"
    : (access.roles[0] || "User");

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-8">
      {/* Header */}
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-primary/15 via-background to-background p-5">
        <div className="flex items-start gap-4">
          <div className="relative">
            <Avatar className="h-20 w-20 border-4 border-background shadow-md">
              <AvatarImage src={profile?.avatar_url ?? undefined} alt={name} />
              <AvatarFallback className="bg-gradient-to-br from-primary to-primary/60 text-lg font-bold text-primary-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-md transition hover:scale-105 disabled:opacity-60"
              aria-label="Change photo"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAvatar(f); e.target.value = ""; }}
            />
          </div>
          <div className="flex-1 min-w-0">
            <p className="truncate text-lg font-bold">{name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Shield className="h-3 w-3" /> {roleLabel}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge className={cn("gap-1", profile?.is_disabled ? "bg-rose-600 text-white" : "bg-emerald-600 text-white")}>
                {profile?.is_disabled ? <XCircle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                {profile?.is_disabled ? "Disabled" : "Active"}
              </Badge>
              {profile?.username && <Badge variant="outline">ID: {profile.username}</Badge>}
            </div>
          </div>
        </div>
      </Card>

      {/* Personal Info */}
      <Card className="border-border/60 p-4">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Personal Information</p>
        <div className="mt-3 space-y-2">
          <InfoRow icon={UserCircle2} label="Employee ID" value={profile?.username || "—"} />
          <InfoRow icon={Phone} label="Mobile" value={profile?.mobile || "—"} />
          <InfoRow icon={Mail} label="Email" value={profile?.email || user?.email || "—"} />
          <InfoRow icon={MapPin} label="Assigned Area" value="Not assigned" muted />
          <InfoRow icon={Building2} label="Assigned Warehouse" value="Not assigned" muted />
          <InfoRow icon={Shield} label="Role" value={roleLabel} />
        </div>
      </Card>

      {/* Statistics */}
      <Card className="border-border/60 p-4">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Statistics</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <StatBox icon={ShoppingBag} label="Total Sales" value={SAR_WHOLE(stats?.totalSales ?? 0)} color="emerald" />
          <StatBox icon={HandCoins} label="Total Collections" value={SAR_WHOLE(stats?.totalColl ?? 0)} color="sky" />
          <StatBox icon={Users} label="Customers" value={String(stats?.totalCustomers ?? 0)} color="violet" />
          <StatBox icon={Package} label="Assigned Products" value={String(stats?.totalProducts ?? 0)} color="amber" />
          <StatBox icon={Wallet} label="Stock Value" value={SAR_WHOLE(stats?.stockValue ?? 0)} color="primary" span={2} />
        </div>
      </Card>

      {/* Account Settings */}
      <Card className="border-border/60 p-4">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Account Settings</p>
        <div className="mt-3 space-y-2">
          <Button variant="outline" className="h-11 w-full justify-start gap-2" onClick={() => fileRef.current?.click()}>
            <Camera className="h-4 w-4" /> Change Profile Photo
          </Button>
          <Button variant="outline" className="h-11 w-full justify-start gap-2" onClick={() => setPwOpen(true)}>
            <KeyRound className="h-4 w-4" /> Change Password
          </Button>
        </div>
      </Card>

      {/* Activity */}
      <Card className="border-border/60 p-4">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Activity</p>
        <div className="mt-3 space-y-2">
          <InfoRow icon={Clock} label="Last Login" value={formatRelative(lastLogin)} />
          <InfoRow icon={Calendar} label="Account Created" value={created ? new Date(created).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "—"} />
          <InfoRow icon={RefreshCw} label="Last Sync" value={formatRelative(lastSync)} />
        </div>
      </Card>

      {/* App Info */}
      <Card className="border-border/60 p-4">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Application</p>
        <div className="mt-3 space-y-2">
          <InfoRow icon={Info} label="Version" value={APP_VERSION} />
          <InfoRow icon={Info} label="Build" value={APP_BUILD} muted />
        </div>
      </Card>

      {/* Logout */}
      <Button variant="destructive" className="h-11 w-full gap-2" onClick={() => setLogoutOpen(true)}>
        <LogOut className="h-4 w-4" /> Logout
      </Button>

      {/* Password dialog */}
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />

      {/* Logout confirm */}
      <Dialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Logout?</DialogTitle>
            <DialogDescription>You will be signed out from this device.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLogoutOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={async () => { setLogoutOpen(false); await signOut(); }}>
              <LogOut className="mr-1.5 h-4 w-4" /> Logout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InfoRow({ icon: Icon, label, value, muted }: { icon: any; label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/50 bg-card/40 p-2.5">
      <Icon className="h-4 w-4 text-muted-foreground" />
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className={cn("truncate text-sm font-medium", muted && "text-muted-foreground")}>{value}</p>
      </div>
    </div>
  );
}

function StatBox({ icon: Icon, label, value, color, span }: { icon: any; label: string; value: string; color: string; span?: number }) {
  const colorMap: Record<string, string> = {
    emerald: "from-emerald-500/15 to-emerald-500/5 text-emerald-600",
    sky: "from-sky-500/15 to-sky-500/5 text-sky-600",
    violet: "from-violet-500/15 to-violet-500/5 text-violet-600",
    amber: "from-amber-500/15 to-amber-500/5 text-amber-600",
    primary: "from-primary/15 to-primary/5 text-primary",
  };
  return (
    <div className={cn(
      "rounded-lg border border-border/50 bg-gradient-to-br p-3",
      colorMap[color],
      span === 2 && "col-span-2",
    )}>
      <div className="flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" />
        <p className="text-[10px] font-semibold uppercase tracking-wider">{label}</p>
      </div>
      <p className="mt-1 text-lg font-bold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");

  const submit = useMutation({
    mutationFn: async () => {
      if (pw.length < 6) throw new Error("Password must be at least 6 characters");
      if (pw !== confirm) throw new Error("Passwords do not match");
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Password updated");
      setPw(""); setConfirm("");
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message || "Failed to update password"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" /> Change Password
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>New Password</Label>
            <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" />
          </div>
          <div>
            <Label>Confirm Password</Label>
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter new password" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending}>Update Password</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
