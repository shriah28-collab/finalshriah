import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { SD_MESSAGES, type SDKey } from "@/lib/sales-delivery-permissions";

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
  if (/row-level security|permission denied|policy|not allowed|42501|P0001/i.test(msg)) {
    const clean = /not allowed|permission/i.test(msg) && !/row-level|policy|42501/i.test(msg)
      ? msg.replace(/^.*?:\s*/, "")
      : "You do not have permission to perform this action.";
    return { title: "Permission Required", message: clean };
  }
  return null;
}

/** Show a permission warning if the error is a permission block; otherwise a normal error toast. */
export function showActionError(err: unknown, fallback = "Something went wrong") {
  if (err instanceof PermissionError) return showPermissionWarning(err.key);
  const p = friendlyPermissionError(err);
  if (p) return showPermissionWarning(p);
  toast.error((err as any)?.message ?? fallback);
}
