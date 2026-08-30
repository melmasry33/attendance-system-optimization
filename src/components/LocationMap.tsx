import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { reverseGeocode } from "@/lib/geo.functions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type MapTarget = {
  lat: number;
  lng: number;
  accuracy: number | null;
  title: string;
  subtitle: string;
};

/** Opens a link reliably even when the app runs inside a sandboxed preview iframe. */
function openExternal(url: string) {
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (win) return;
  // Popup blocked (sandboxed iframe): fall back to a synthetic top-level link click.
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
}


export function LocationMapDialog({
  target,
  onClose,
}: {
  target: MapTarget | null;
  onClose: () => void;
}) {
  const geocode = useServerFn(reverseGeocode);
  const addr = useQuery({
    queryKey: ["geocode", target?.lat, target?.lng],
    enabled: !!target,
    staleTime: 1000 * 60 * 60,
    queryFn: () => geocode({ data: { lat: target!.lat, lng: target!.lng } }),
  });

  const d = 0.004;
  const bbox = target
    ? `${target.lng - d},${target.lat - d},${target.lng + d},${target.lat + d}`
    : "";

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle className="text-right">{target?.title}</DialogTitle>
          <p className="text-xs text-muted-foreground">{target?.subtitle}</p>
        </DialogHeader>

        {target && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-border">
              <iframe
                title="خريطة الموقع"
                className="h-[320px] w-full"
                loading="lazy"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${target.lat},${target.lng}`}
              />
            </div>

            <div className="rounded-xl border border-border bg-secondary/50 p-3 text-sm">
              <div className="font-bold text-foreground">العنوان التقريبي</div>
              <div className="mt-1 text-muted-foreground">
                {addr.isLoading ? "جارٍ تحديد العنوان…" : (addr.data?.address ?? "تعذّر تحديد العنوان")}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>الإحداثيات: {target.lat.toFixed(6)}, {target.lng.toFixed(6)}</span>
                <span className={(target.accuracy ?? 0) > 100 ? "text-destructive font-bold" : ""}>
                  دقة القياس: ±{Math.round(target.accuracy ?? 0)} متر
                  {(target.accuracy ?? 0) > 100 ? " ⚠ غير دقيق" : ""}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
                onClick={() => openExternal(`https://www.google.com/maps/search/?api=1&query=${target.lat},${target.lng}`)}
              >
                فتح في خرائط Google
              </button>
              <button
                type="button"
                className="rounded-lg border border-border px-4 py-2 text-sm font-bold hover:bg-secondary"
                onClick={() =>
                  openExternal(
                    `https://www.openstreetmap.org/?mlat=${target.lat}&mlon=${target.lng}#map=17/${target.lat}/${target.lng}`,
                  )
                }
              >
                فتح في OpenStreetMap
              </button>
              <button
                type="button"
                className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-secondary"
                onClick={() => navigator.clipboard?.writeText(`${target.lat},${target.lng}`)}
              >
                نسخ الإحداثيات
              </button>
            </div>

          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
