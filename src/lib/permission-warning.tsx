import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { SD_MESSAGES, type SDKey } from "@/lib/sales-delivery-permissions";
import { handleEntryRuleError } from "@/lib/entry-rules";

/** Throw inside actions to surface the top permission warning for a key. */
export class PermissionError extends Error {
  constructor(public key: SDKey) { super(SD_MESSAGES[key]?.message ?? "Permission required"); }
}

type Warn = { title?: string; message: string };

/** Shows a top-of-screen "Permission Required" warning. Accepts a permission key or a custom message. */
export function showPermissionWarning(input: SDKey | Warn) {
  const w: Warn = typeof input === "string"
    ? SD_MESSAGES[input] ?? { title: "Permission Required", message: "You do not have permission to perform this action." }
    : input;
  toast.warning(w.title ?? "Permission Required", {
    id: `perm-${w.title ?? w.message}`,
    description: w.message,
    icon: <ShieldAlert className="h-5 w-5" />,
    position: "top-center",
    duration: 5000,
    closeButton: true,
  });
}

/** Map a raw database error to a friendly permission message when it is a permission block. */
export function friendlyPermissionError(err: unknown): Warn | null {
  const msg = String((err as any)?.message ?? err ?? "");
  const m = msg.match(/Permission denied:\s*(.+)$/i);
  if (m) { const t = m[1].trim(); return { title: "Permission Required", message: t.charAt(0).toUpperCase() + t.slice(1) + (/[.!]$/.test(t) ? "" : ".") }; }
  if (/discount exceeds the maximum/i.test(msg)) return { title: "Discount Not Allowed", message: msg };
  if (/not enough stock/i.test(msg)) return { title: "Not Enough Stock", message: msg };
  if (/row-level security|permission denied|violates.*policy|42501/i.test(msg))
    return { title: "Permission Required", message: "You do not have permission to perform this action." };
  return null;
}

/** Show a permission warning if the error is a permission block; otherwise a normal error toast. */
export function showActionError(err: unknown, fallback = "Something went wrong") {
  if (err instanceof PermissionError) return showPermissionWarning(err.key);
  if (handleEntryRuleError(err)) return;
  const p = friendlyPermissionError(err);
  if (p) return showPermissionWarning(p);
  toast.error((err as any)?.message ?? fallback);
}
