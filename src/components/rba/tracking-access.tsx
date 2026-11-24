import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

type Person = { user_id: string; name: string };
type Track = { user_id: string; tracking_enabled: boolean; last_at: string | null };
const ONLINE_MS = 3 * 60_000;

function ago(t: string | null) {
  if (!t) return "never seen";
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return new Date(t).toLocaleDateString();
}

/** Admin-only: choose whose location is tracked (live map and route history live on the Live Tracking page). */
export function TrackingTab() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const { data: people = [] } = useQuery({
    queryKey: ["track_emps"],
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("emp_track_people");
      return ((data ?? []) as Person[]).map((x) => ({ user_id: x.user_id, name: x.name }));
    },
  });
  const { data: tracks = [] } = useQuery({
    queryKey: ["emp_tracking_all"], refetchInterval: 15_000,
    queryFn: async () => ((await (supabase as any).from("emp_tracking").select("user_id,tracking_enabled,last_at")).data ?? []) as Track[],
  });
  const tmap = useMemo(() => new Map(tracks.map((t) => [t.user_id, t])), [tracks]);
  const list = people.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const tracked = people.filter((p) => tmap.get(p.user_id)?.tracking_enabled).length;

  async function toggle(p: Person, on: boolean) {
    const { error } = await (supabase as any).from("emp_tracking").upsert({ user_id: p.user_id, tracking_enabled: on, updated_at: new Date().toISOString() });
    if (error) return toast.error(error.message);
    toast.success(on ? `Tracking on: ${p.name}` : `Tracking off: ${p.name}`);
    qc.invalidateQueries({ queryKey: ["emp_tracking_all"] });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-xl border bg-card p-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Location tracking</p>
          <p className="text-xs text-muted-foreground">{tracked} of {people.length} people tracked. They must allow location to use the app.</p>
        </div>
        <Link to={"/live-tracking" as any} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"><MapPin className="h-3.5 w-3.5" />Open map</Link>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people" className="h-10 pl-9" />
      </div>
      <div className="space-y-2">
        {list.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">No people found.</p>}
        {list.map((p) => {
          const t = tmap.get(p.user_id); const on = !!t?.tracking_enabled;
          const online = on && !!t?.last_at && Date.now() - new Date(t.last_at).getTime() < ONLINE_MS;
          return (
            <div key={p.user_id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
              <span className={cn("h-3 w-3 shrink-0 rounded-full", online ? "bg-blue-500" : "bg-gray-400")} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.name}{p.user_id === user?.id ? " (You)" : ""}</p>
                <p className="text-xs text-muted-foreground">{!on ? "Tracking off" : online ? "Online now" : `Last seen ${ago(t?.last_at ?? null)}`}</p>
              </div>
              <Switch checked={on} onCheckedChange={(v) => toggle(p, v)} aria-label={`Track ${p.name}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
