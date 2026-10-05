import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft, ImageOff, Download, Loader2, X, ZoomIn, ZoomOut, Trash2, CalendarDays,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useUserAccess } from "@/hooks/use-user-access";
import { useActiveSalesmen, salesmanLabel } from "@/hooks/use-active-salesmen";
import {
  fetchPhotoPage, signPaths, downloadPhoto, deletePhoto, fetchPermission,
  type GalleryPhotoRow,
} from "@/lib/salesman-gallery";

export const Route = createFileRoute("/_app/salesman-management/gallery/$salesmanId")({
  component: SalesmanGalleryPage,
});

const PAGE_SIZE = 40;

function SalesmanGalleryPage() {
  const { salesmanId } = Route.useParams();
  const navigate = useNavigate();
  const access = useUserAccess();
  const { data: salesmen = [] } = useActiveSalesmen();
  const salesman = salesmen.find((s) => s.id === salesmanId);

  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  const [rows, setRows] = useState<GalleryPhotoRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<GalleryPhotoRow | null>(null);
  const sentinel = useRef<HTMLDivElement | null>(null);

  const { data: perm } = useQuery({
    queryKey: ["admin-gallery-permission", salesmanId],
    queryFn: () => fetchPermission(salesmanId),
  });

  const filters = useMemo(() => ({ from: from || null, to: to || null }), [from, to]);

  const loadPage = useCallback(
    async (p: number, reset = false) => {
      setLoading(true);
      try {
        const res = await fetchPhotoPage(salesmanId, p, PAGE_SIZE, filters);
        const paths = res.rows.map((r) => r.thumb_path ?? r.storage_path);
        const signed = await signPaths(paths);
        setUrls((prev) => ({ ...prev, ...signed }));
        setRows((prev) => (reset ? res.rows : [...prev, ...res.rows]));
        setHasMore(res.hasMore);
        setPage(p);
      } catch (e: any) {
        toast.error(e?.message ?? "Could not load gallery");
      } finally {
        setLoading(false);
      }
    },
    [salesmanId, filters],
  );

  useEffect(() => {
    setRows([]);
    setHasMore(true);
    loadPage(0, true);
  }, [loadPage]);

  // Lazy loading on scroll.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && hasMore && !loading) loadPage(page + 1);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, page, loadPage]);

  if (!access.loading && !access.isAdmin && !access.isManager) {
    return (
      <div className="mx-auto max-w-md p-8 text-center text-sm text-muted-foreground">
        Only admins can view salesman galleries.
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-4 sm:px-5">
      <div className="mb-4 flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate({ to: "/salesman-management" })}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-tight">
            {salesman ? salesmanLabel(salesman) : "Salesman"} · Gallery
          </h1>
          <p className="text-[12px] text-muted-foreground">
            {perm?.total_photos ?? rows.length} synced photos · newest first
          </p>
        </div>
      </div>

      <Card className="mb-3 flex flex-wrap items-end gap-3 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5" /> Search by date
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">From</Label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-[150px]" />
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">To</Label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-[150px]" />
        </div>
        {(from || to) && (
          <Button variant="ghost" size="sm" onClick={() => { setFrom(""); setTo(""); }}>
            Clear
          </Button>
        )}
      </Card>

      {!rows.length && !loading ? (
        <Card className="flex flex-col items-center justify-center gap-3 border-dashed p-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <ImageOff className="h-7 w-7" strokeWidth={1.75} />
          </div>
          <p className="text-sm font-medium">No synced photos found.</p>
          <p className="text-[12px] text-muted-foreground">
            Photos appear here once the salesman grants gallery permission and syncs.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6">
          {rows.map((r) => {
            const src = urls[r.thumb_path ?? r.storage_path];
            return (
              <button
                key={r.id}
                onClick={() => setActive(r)}
                className="group relative aspect-square overflow-hidden rounded-lg bg-muted ring-1 ring-border"
              >
                {src ? (
                  <img
                    src={src}
                    alt={r.file_name ?? "Gallery photo"}
                    loading="lazy"
                    className="h-full w-full object-cover transition group-hover:scale-105"
                  />
                ) : (
                  <div className="h-full w-full animate-pulse bg-muted" />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div ref={sentinel} className="h-10" />
      {loading && (
        <p className="flex items-center justify-center gap-2 py-3 text-[12px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
        </p>
      )}

      <PhotoViewer
        row={active}
        onClose={() => setActive(null)}
        onDeleted={(id) => {
          setRows((prev) => prev.filter((r) => r.id !== id));
          setActive(null);
        }}
        canDelete={access.isAdmin}
      />
    </div>
  );
}

function PhotoViewer({
  row, onClose, onDeleted, canDelete,
}: {
  row: GalleryPhotoRow | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
  canDelete: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    setZoom(1);
    setUrl(null);
    if (!row) return;
    let cancelled = false;
    signPaths([row.storage_path]).then((m) => {
      if (!cancelled) setUrl(m[row.storage_path] ?? null);
    });
    return () => { cancelled = true; };
  }, [row]);

  if (!row) return null;

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl overflow-hidden p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium">{row.file_name ?? "Photo"}</p>
            <p className="text-[11px] text-muted-foreground">
              {row.taken_at ? new Date(row.taken_at).toLocaleString() : "Unknown date"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.max(1, z - 0.5))}>
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.min(4, z + 0.5))}>
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={async () => {
                setWorking(true);
                try {
                  await downloadPhoto(row.storage_path, row.file_name ?? "photo.jpg");
                } catch {
                  toast.error("Download failed");
                } finally {
                  setWorking(false);
                }
              }}
              disabled={working}
            >
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            </Button>
            {canDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive"
                onClick={async () => {
                  try {
                    await deletePhoto(row);
                    toast.success("Photo deleted");
                    onDeleted(row.id);
                  } catch {
                    toast.error("Delete failed");
                  }
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="max-h-[75vh] overflow-auto bg-black/90">
          {url ? (
            <img
              src={url}
              alt={row.file_name ?? "Gallery photo"}
              style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
              className="mx-auto block transition-transform"
            />
          ) : (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
