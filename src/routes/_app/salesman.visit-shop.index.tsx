import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera, MapPin, Loader2, RotateCcw, CheckCircle2, AlertTriangle,
  Store, Phone, User, ChevronRight, Navigation2, X,
} from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  getCurrentFix, reverseGeocode, readBattery, readNetwork, uploadVisitPhoto,
  haversineMeters,
} from "@/lib/shop-visit";

const searchSchema = z.object({
  customerId: z.string().uuid().optional(),
  customerName: z.string().optional(),
  shopName: z.string().optional(),
  area: z.string().optional(),
  phone: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  isNew: z.boolean().optional(),
});

export const Route = createFileRoute("/_app/salesman/visit-shop/")({
  validateSearch: (s) => searchSchema.parse(s),
  component: VisitShopPage,
});

const DUPLICATE_WINDOW_MIN = 30;

function StepPill({ n, label, active, done }: { n: number; label: string; active: boolean; done: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <div
        className={
          "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold " +
          (done ? "bg-emerald-500 text-white" : active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")
        }
      >
        {done ? <CheckCircle2 className="h-3 w-3" /> : n}
      </div>
      <span className={"text-[11px] font-medium " + (active || done ? "text-foreground" : "text-muted-foreground")}>{label}</span>
    </div>
  );
}

function VisitShopPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const search = Route.useSearch();
  const fileRef = useRef<HTMLInputElement>(null);

  const selected = search.customerName
    ? {
        id: search.customerId ?? null,
        name: search.customerName,
        shopName: search.shopName ?? null,
        area: search.area ?? null,
        phone: search.phone ?? null,
        lat: search.lat ?? null,
        lng: search.lng ?? null,
        isNew: Boolean(search.isNew),
      }
    : null;

  const [step, setStep] = useState<"capture" | "preview">("capture");
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [fix, setFix] = useState<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [battery, setBattery] = useState<number | null>(null);
  const [network, setNetwork] = useState("unknown");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  const { data: recent = [] } = useQuery({
    queryKey: ["visit-recent", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
      const { data } = await supabase
        .from("shop_visits")
        .select("id, customer_id, customer_name, visited_at")
        .eq("salesman_id", user!.id)
        .gte("visited_at", since);
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!selected) return;
    setGpsLoading(true);
    getCurrentFix()
      .then(async (f) => {
        setFix(f);
        setBattery(await readBattery());
        setNetwork(readNetwork());
        reverseGeocode(f.lat, f.lng).then(setAddress);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setGpsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.name, selected?.id]);

  const distanceToShop = useMemo(() => {
    if (!fix || !selected?.lat || !selected?.lng) return null;
    return haversineMeters([fix.lat, fix.lng], [selected.lat, selected.lng]);
  }, [fix, selected?.lat, selected?.lng]);

  function handleFile(f: File | null) {
    if (!f) return;
    setPhotoBlob(f);
    setPhotoUrl(URL.createObjectURL(f));
    setStep("preview");
  }

  function retake() {
    setPhotoBlob(null);
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    setStep("capture");
    setTimeout(() => fileRef.current?.click(), 100);
  }

  function openPicker() {
    nav({ to: "/salesman/visit-shop/pick", search: {} });
  }

  function clearCustomer() {
    nav({ to: "/salesman/visit-shop", search: {} });
  }

  async function submit() {
    if (!user || !selected || !photoBlob || !fix) {
      toast.error("Missing photo, GPS, or customer");
      return;
    }
    if (selected.id) {
      const dup = recent.find((r: any) => {
        if (r.customer_id !== selected.id) return false;
        const mins = (Date.now() - new Date(r.visited_at).getTime()) / 60000;
        return mins < DUPLICATE_WINDOW_MIN;
      });
      if (dup) {
        const ok = window.confirm(`You already visited ${selected.name} recently. Submit anyway?`);
        if (!ok) return;
      }
    }
    setSaving(true);
    try {
      const path = await uploadVisitPhoto(user.id, photoBlob);
      const suspicious: string[] = [];
      if (fix.accuracy != null && fix.accuracy > 200) suspicious.push("low_gps_accuracy");
      if (network === "offline") suspicious.push("offline_capture");

      const { error } = await supabase.from("shop_visits").insert({
        salesman_id: user.id,
        customer_id: selected.id,
        customer_name: selected.name,
        is_new_shop: selected.isNew,
        photo_url: path,
        lat: fix.lat,
        lng: fix.lng,
        address,
        gps_accuracy: fix.accuracy,
        battery_pct: battery,
        network_status: network,
        device_time: new Date().toISOString(),
        notes: notes.trim() || null,
        status: suspicious.length ? "suspicious" : "verified",
        suspicious_reasons: suspicious.length ? suspicious : null,
      });
      if (error) throw error;
      toast.success("Visit recorded");
      nav({ to: "/salesman" });
    } catch (e: any) {
      toast.error(e.message ?? "Failed to submit");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-3 px-4 py-4">
      {/* Header */}
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Salesman</p>
        <h1 className="text-lg font-semibold leading-tight">New Shop Visit</h1>
      </div>

      {/* Steps */}
      <div className="flex items-center gap-2">
        <StepPill n={1} label="Customer" active={!selected} done={!!selected} />
        <ChevronRight className="h-3 w-3 text-muted-foreground" />
        <StepPill n={2} label="Photo" active={!!selected && step === "capture"} done={step === "preview"} />
        <ChevronRight className="h-3 w-3 text-muted-foreground" />
        <StepPill n={3} label="Submit" active={step === "preview"} done={false} />
      </div>

      {/* Customer field — same pattern as New Sale Entry picker trigger */}
      <div className="space-y-1.5">
        <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          Customer <span className="text-rose-500">*</span>
        </label>

        {selected ? (
          <Card className="p-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-sm font-semibold text-primary">
                {selected.name?.[0]?.toUpperCase() ?? "?"}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <User className="h-3 w-3 text-muted-foreground" />
                  <p className="truncate text-[13.5px] font-semibold">{selected.name}</p>
                  {selected.isNew && (
                    <Badge variant="outline" className="border-amber-500/40 text-[9px] text-amber-600 dark:text-amber-400">
                      New
                    </Badge>
                  )}
                </div>
                {selected.shopName && (
                  <p className="flex items-center gap-1 truncate text-[11.5px] text-muted-foreground">
                    <Store className="h-3 w-3 shrink-0" /> {selected.shopName}
                  </p>
                )}
                {selected.phone && (
                  <p className="flex items-center gap-1 truncate text-[11.5px] text-muted-foreground">
                    <Phone className="h-3 w-3 shrink-0" /> {selected.phone}
                  </p>
                )}
                {selected.area && (
                  <p className="flex items-center gap-1 truncate text-[11.5px] text-muted-foreground">
                    <MapPin className="h-3 w-3 shrink-0" /> {selected.area}
                  </p>
                )}
                {distanceToShop != null && (
                  <p className="flex items-center gap-1 pt-0.5 text-[11px] font-medium">
                    <Navigation2 className="h-3 w-3 text-primary" />
                    <span className={distanceToShop <= 200 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                      Distance {distanceToShop < 1000 ? `${Math.round(distanceToShop)} m` : `${(distanceToShop / 1000).toFixed(2)} km`}
                    </span>
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]" onClick={openPicker} disabled={saving}>
                  Change
                </Button>
                <button
                  type="button"
                  onClick={clearCustomer}
                  className="flex h-6 items-center justify-center rounded-md text-[10px] text-muted-foreground hover:text-foreground"
                >
                  <X className="mr-0.5 h-3 w-3" /> Clear
                </button>
              </div>
            </div>
          </Card>
        ) : (
          <Link
            to="/salesman/visit-shop/pick"
            search={{}}
            className="flex w-full items-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-3 text-left text-sm text-muted-foreground shadow-sm transition-colors hover:bg-muted/40"
          >
            <User className="h-4 w-4" />
            <span className="flex-1">Select a customer…</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        )}

        {!selected && (
          <Link
            to="/salesman/visit-shop/pick"
            search={{ newShop: true } as any}
            className="inline-block text-[11.5px] font-medium text-primary underline-offset-2 hover:underline"
          >
            + New Shop (Customer Not Found)
          </Link>
        )}
      </div>

      {/* Capture / Preview only after customer is chosen */}
      {selected && step === "capture" && (
        <Card className="space-y-3 p-3">
          <div className="rounded-xl border border-dashed border-border/60 bg-muted/30 p-2.5 text-[11.5px]">
            {gpsLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Getting GPS…
              </div>
            ) : fix ? (
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="font-medium">GPS locked</span>
                  {fix.accuracy != null && (
                    <span className="text-muted-foreground">· ±{Math.round(fix.accuracy)}m</span>
                  )}
                </div>
                <p className="truncate text-muted-foreground">{address ?? "Resolving address…"}</p>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-rose-500">
                <AlertTriangle className="h-3.5 w-3.5" /> GPS unavailable — enable location.
              </div>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />

          <Button type="button" size="lg" className="w-full" disabled={!fix} onClick={() => fileRef.current?.click()}>
            <Camera className="mr-2 h-4 w-4" /> Open camera
          </Button>
          <p className="text-center text-[11px] text-muted-foreground">
            Live camera only · gallery upload disabled by policy
          </p>
        </Card>
      )}

      {selected && step === "preview" && photoUrl && (
        <Card className="space-y-3 p-3">
          <div className="overflow-hidden rounded-xl">
            <img src={photoUrl} alt="Shop preview" className="w-full object-cover" />
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11.5px]">
            <div className="rounded-lg bg-muted/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">GPS accuracy</p>
              <p className="font-semibold">{fix?.accuracy ? `±${Math.round(fix.accuracy)}m` : "—"}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Network</p>
              <p className="font-semibold capitalize">{network}</p>
            </div>
            <div className="col-span-2 rounded-lg bg-muted/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Address</p>
              <p className="truncate">{address ?? "—"}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Battery</p>
              <p className="font-semibold">{battery != null ? `${battery}%` : "—"}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Device time</p>
              <p className="font-semibold">{new Date().toLocaleTimeString()}</p>
            </div>
          </div>

          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes (optional)"
            className="min-h-[70px]"
          />

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={retake} disabled={saving}>
              <RotateCcw className="mr-1 h-4 w-4" /> Retake
            </Button>
            <Button type="button" className="flex-1" onClick={submit} disabled={saving}>
              {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
              Submit visit
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
