// Cashiers of one shop — managed from Shop Management (the single place for shops and their cashiers).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Cashier = { id: string; name: string; shop_id: string };
const db = supabase as any;

export function ShopCashiers({ shopId, shopName }: { shopId: string; shopName: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Cashier | "new" | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: cashiers = [], isLoading } = useQuery<Cashier[]>({
    queryKey: ["cashiers", "shop", shopId],
    queryFn: async () => ((await db.from("cashiers").select("id,name,shop_id").eq("shop_id", shopId).eq("is_deleted", false).order("name")).data ?? []) as Cashier[],
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["cashiers"] });

  const open = (c: Cashier | "new") => { setEditing(c); setName(c === "new" ? "" : c.name); };
  const save = async () => {
    const nm = name.trim();
    if (!nm || !user) return toast.error("Enter the cashier's name");
    if (cashiers.some((c) => c.id !== (editing !== "new" && editing ? editing.id : "") && c.name.toLowerCase() === nm.toLowerCase())) return toast.error("This shop already has a cashier with this name");
    setBusy(true);
    const { error } = editing && editing !== "new"
      ? await db.from("cashiers").update({ name: nm }).eq("id", editing.id)
      : await db.from("cashiers").insert({ name: nm, shop_id: shopId, created_by: user.id });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(editing === "new" ? "Cashier added" : "Cashier updated");
    setEditing(null); refresh();
  };
  const remove = async (c: Cashier) => {
    if (!(await confirm({ title: `Remove cashier "${c.name}"?`, description: "Their past entries stay intact. You can restore the cashier from the Recycle Bin.", confirmText: "Move to Bin", icon: "recycle", tone: "warning" }))) return;
    const { softDelete } = await import("@/lib/soft-delete");
    const { error } = await softDelete("cashiers", c.id);
    if (error) return toast.error(error.message);
    toast.success("Moved to Recycle Bin"); refresh();
  };

  return (
    <section className="rounded-xl border border-border/60 bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><UserRound className="h-3.5 w-3.5" />Cashiers ({cashiers.length})</h3>
        <Button size="sm" variant="outline" className="h-8" onClick={() => open("new")}><Plus className="mr-1 h-3.5 w-3.5" />Add cashier</Button>
      </div>
      {isLoading ? <p className="py-3 text-center text-xs text-muted-foreground">Loading…</p>
        : !cashiers.length ? <p className="rounded-lg bg-muted/40 py-4 text-center text-xs text-muted-foreground">No cashiers yet for {shopName}.</p>
        : <ul className="divide-y divide-border/50">
          {cashiers.map((c) => (
            <li key={c.id} className="flex items-center gap-2 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">{c.name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${c.name}`} onClick={() => open(c)}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" aria-label={`Remove ${c.name}`} onClick={() => remove(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </li>
          ))}
        </ul>}
      <Dialog open={!!editing} onOpenChange={(o) => !o && !busy && setEditing(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{editing === "new" ? "New cashier" : "Edit cashier"} · {shopName}</DialogTitle></DialogHeader>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Cashier name" onKeyDown={(e) => e.key === "Enter" && save()} />
          <DialogFooter><Button className="w-full" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
