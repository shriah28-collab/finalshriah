import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const db = supabase as any;
const fmt = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function CompanyOpeningEdit({ current }: { current: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"edit" | "pin">("edit");
  const [amount, setAmount] = useState("");
  const [pin, setPin] = useState("");
  const [note, setNote] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPin2, setNewPin2] = useState("");
  const [busy, setBusy] = useState(false);

  const status = useQuery({
    queryKey: ["company_opening_status"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await db.rpc("company_opening_status");
      if (error) throw error;
      return data as { pin_set: boolean; locked_until: string | null };
    },
  });
  const history = useQuery({
    queryKey: ["company_opening_history"],
    enabled: open,
    queryFn: async () => {
      const { data } = await db.from("company_opening_history").select("*").order("changed_at", { ascending: false }).limit(5);
      return (data ?? []) as any[];
    },
  });

  useEffect(() => {
    if (open) { setAmount(String(current)); setPin(""); setNote(""); setNewPin(""); setNewPin2(""); setMode("edit"); }
  }, [open, current]);

  const pinSet = status.data?.pin_set;
  const refreshAll = () => { qc.invalidateQueries(); };

  async function savePin() {
    if (newPin !== newPin2) return toast.error("Passwords do not match");
    setBusy(true);
    const { error } = await db.rpc("set_company_opening_pin", { new_pin: newPin, old_pin: pinSet ? pin : null });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Edit password saved");
    setPin(""); setNewPin(""); setNewPin2(""); setMode("edit");
    qc.invalidateQueries({ queryKey: ["company_opening_status"] });
  }

  async function saveAmount() {
    const n = Number(amount);
    if (!isFinite(n) || n < 0) return toast.error("Enter a valid amount");
    setBusy(true);
    const { error } = await db.rpc("update_company_opening", { new_amount: n, pin, note });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Company Opening Balance updated");
    setOpen(false);
    refreshAll();
  }

  const locked = status.data?.locked_until && new Date(status.data.locked_until) > new Date();

  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        aria-label="Edit Company Opening Balance"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Lock className="h-4 w-4" /> Company Opening Balance</DialogTitle>
          </DialogHeader>
          {status.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : status.error ? (
            <p className="text-sm text-destructive">Only Super Admin can edit this.</p>
          ) : !pinSet || mode === "pin" ? (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {pinSet ? "Change the edit password." : "First, set a hard edit password (min 8 characters, letters + numbers). You will need it every time you edit."}
              </p>
              {pinSet && <Input type="password" placeholder="Current password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" />}
              <Input type="password" placeholder="New password" value={newPin} onChange={(e) => setNewPin(e.target.value)} autoComplete="new-password" />
              <Input type="password" placeholder="Confirm new password" value={newPin2} onChange={(e) => setNewPin2(e.target.value)} autoComplete="new-password" />
              <Button className="w-full" disabled={busy} onClick={savePin}><ShieldCheck className="mr-2 h-4 w-4" />Save password</Button>
              {pinSet && <Button variant="ghost" className="w-full" onClick={() => setMode("edit")}>Back</Button>}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Current: <b>{fmt(current)} SAR</b></p>
              {locked && <p className="text-xs text-destructive">Locked after too many wrong attempts. Try again later.</p>}
              <Input type="text" inputMode="decimal" placeholder="New amount (SAR)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
              <Input type="text" placeholder="Reason / note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
              <Input type="password" placeholder="Edit password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" />
              <Button className="w-full" disabled={busy || !pin || !!locked} onClick={saveAmount}>Update balance</Button>
              <button type="button" className="w-full text-center text-xs text-muted-foreground underline" onClick={() => { setPin(""); setMode("pin"); }}>Change edit password</button>
              {!!history.data?.length && (
                <div className="border-t pt-2">
                  <p className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">Recent changes</p>
                  {history.data.map((h) => (
                    <p key={h.id} className="text-[11.5px] text-muted-foreground">
                      {new Date(h.changed_at).toLocaleDateString()} · {fmt(h.old_amount)} → <b>{fmt(h.new_amount)}</b>{h.note ? ` · ${h.note}` : ""}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
