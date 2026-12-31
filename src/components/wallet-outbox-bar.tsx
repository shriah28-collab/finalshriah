import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { SARAmount } from "@/components/sar-amount";
import {
  discardOutbox, flushOutbox, getOutbox, retryOutbox, setOnSent, setOutboxOwner, subscribeOutbox,
} from "@/lib/wallet-outbox";
import { friendlyPermissionError, showActionError } from "@/lib/permission-warning";

const errorText = (e: unknown): string =>
  friendlyPermissionError(e)?.message ?? (e as { message?: string } | null)?.message ?? "Wallet entry not saved";

/** Sends waiting wallet entries and shows them until the server has them. */
export function WalletOutboxBar() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const items = useSyncExternalStore(subscribeOutbox, getOutbox, getOutbox);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOnSent(({ sent, failed }) => {
      if (sent.length) {
        for (const key of ["employee-expenses", "employee-wallet", "employee-wallet-card", "employees"]) {
          void qc.invalidateQueries({ queryKey: [key] });
        }
        // Without internet the offline queue took it and shows its own message.
        if (navigator.onLine !== false) toast.success("Wallet entry saved");
      }
      for (const i of failed) showActionError(i.error, "Wallet entry not saved");
    });
    setOutboxOwner(user?.id ?? null);
    const run = () => { if (document.visibilityState === "visible") void flushOutbox(); };
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", run);
    const timer = window.setInterval(run, 15_000);
    return () => {
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", run);
      window.clearInterval(timer);
      setOnSent(null);
      setOutboxOwner(null);
    };
  }, [user?.id, qc]);

  if (!items.length) return null;
  const failed = items.filter((i) => i.status === "failed").length;
  const expanded = open || failed > 0;

  return (
    <div className="fixed inset-x-3 bottom-[calc(8.5rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-md rounded-2xl border border-border/60 bg-background p-2 shadow-lg md:bottom-4">
      <button type="button" className="flex min-h-8 w-full items-center gap-2 px-1 text-xs font-medium" onClick={() => setOpen((v) => !v)} aria-expanded={expanded}>
        {failed
          ? <><AlertTriangle className="h-4 w-4 text-destructive" /><span className="text-destructive">Wallet entry not saved</span></>
          : <><Loader2 className="h-4 w-4 animate-spin text-primary" /><span>Pending</span></>}
        <span className="ms-auto tabular-nums text-muted-foreground">{items.length}</span>
      </button>
      {expanded && (
        <ul className="max-h-48 overflow-y-auto">
          {items.map((i) => (
            <li key={i.id} className="border-t border-border/50 px-1 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  {i.payload.kind === "deposit" ? "Deposit" : String(i.payload.category ?? "Expense")} · {i.payload.txn_date}
                </span>
                <SARAmount value={i.payload.amount} size="sm" />
              </div>
              {i.status === "failed" && (
                <div className="mt-1 flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-destructive">{errorText(i.error)}</p>
                  <Button size="sm" variant="outline" onClick={() => void retryOutbox(i.id)}>Retry</Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Discard this entry?")) void discardOutbox(i.id); }}>Discard</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
