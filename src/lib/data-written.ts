/**
 * Tiny event bus: fired whenever the app successfully wrote business data to the server,
 * so every open screen can refresh its numbers without a manual reload (see hooks/use-auto-refresh).
 */
export const DATA_WRITTEN_EVENT = "erp:data-written";

// Tables whose writes are background chatter (logs, presence, preferences) — they must not trigger refreshes.
const QUIET_TABLE = /(history|log|audit|notification|presence|heartbeat|session|device|preference|connection|token|outbox|warning)/i;
// RPCs that change data. Read-only RPCs (POST) must not trigger refreshes, or screens could refetch in a loop.
const WRITE_RPC = /(create|add|insert|save|update|delete|remove|post|record|submit|apply|adjust|void|restore|convert|transfer|pay|close|reopen|set_|upsert|cancel|approve|wipe|import|sync_)/i;

export function isBusinessWrite(method: string, url: string): boolean {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return false;
  const i = url.indexOf("/rest/v1/");
  if (i < 0) return false;
  const rest = url.slice(i + "/rest/v1/".length).split("?")[0];
  if (rest.startsWith("rpc/")) return WRITE_RPC.test(rest.slice(4));
  return !QUIET_TABLE.test(rest);
}

export function notifyDataWritten() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DATA_WRITTEN_EVENT));
}
