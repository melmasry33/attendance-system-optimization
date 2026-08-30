import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listRecords, listWorkers } from "@/lib/admin.functions";
import { AdminShell } from "@/components/AdminShell";
import type { StoredAdmin } from "@/lib/admin-session";
import { LocationMapDialog, type MapTarget } from "@/components/LocationMap";

export const Route = createFileRoute("/admin/records")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "سجلات الحضور والمواقع | Sirin" },
      { name: "description", content: "مراجعة حضور العمال ومواقعهم الجغرافية لحظة التسجيل." },
      { property: "og:title", content: "سجلات الحضور والمواقع | Sirin" },
      { property: "og:description", content: "مراجعة حضور العمال ومواقعهم الجغرافية." },
    ],
  }),
  component: () => <AdminShell active="records">{(s) => <RecordsView session={s} />}</AdminShell>,
});

const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => `${new Date().toISOString().slice(0, 7)}-01`;

function fmtTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function LocationCell({
  lat,
  lng,
  accuracy,
  area,
  onOpen,
}: {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  area: string | null;
  onOpen: () => void;
}) {
  if (lat == null || lng == null)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-1 text-[11px] text-muted-foreground">
        بدون موقع
      </span>
    );
  const poor = (accuracy ?? 0) > 100;
  return (
    <button
      onClick={onOpen}
      className="group flex flex-col items-start gap-0.5 text-right"
      title="عرض الموقع على الخريطة"
    >
      <span className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-bold text-primary transition group-hover:bg-primary/20">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        عرض الخريطة
      </span>
      {area && <span className="max-w-[140px] truncate text-[11px] text-muted-foreground">{area}</span>}
      <span className={`text-[11px] ${poor ? "text-destructive" : "text-muted-foreground"}`}>
        ±{Math.round(accuracy ?? 0)} م{poor ? " ⚠" : ""}
      </span>
    </button>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs font-bold text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-black text-foreground">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

type Row = {
  record_id: number;
  date: string;
  clock_in: string | null;
  clock_out: string | null;
  total_hours: number | null;
  daily_pay: number | null;
  clock_in_lat: number | null;
  clock_in_lng: number | null;
  clock_in_accuracy: number | null;
  clock_in_area: string | null;
  clock_out_lat: number | null;
  clock_out_lng: number | null;
  clock_out_accuracy: number | null;
  clock_out_area: string | null;
  employees: { employee_id: number; full_name: string; job_title: string | null } | null;
};

function RecordsView({ session }: { session: StoredAdmin }) {
  const fetchRecords = useServerFn(listRecords);
  const fetchWorkers = useServerFn(listWorkers);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [area, setArea] = useState("");
  const [page, setPage] = useState(0);
  const [mapTarget, setMapTarget] = useState<MapTarget | null>(null);

  const workers = useQuery({
    queryKey: ["workers-filter"],
    queryFn: () => fetchWorkers({ data: { token: session.token, search: "" } }),
  });

  const records = useQuery({
    queryKey: ["records", from, to, employeeId, area, page],
    queryFn: () => fetchRecords({ data: { token: session.token, from, to, employeeId, area, page } }),
  });

  const rows = (records.data?.rows ?? []) as unknown as Row[];
  const pages = useMemo(
    () => Math.max(1, Math.ceil((records.data?.count ?? 0) / (records.data?.size ?? 50))),
    [records.data],
  );

  const stats = useMemo(() => {
    const hours = rows.reduce((a, r) => a + Number(r.total_hours ?? 0), 0);
    const pay = rows.reduce((a, r) => a + Number(r.daily_pay ?? 0), 0);
    const missing = rows.filter((r) => r.clock_in_lat == null).length;
    const poor = rows.filter((r) => (r.clock_in_accuracy ?? 0) > 100).length;
    const people = new Set(rows.map((r) => r.employees?.employee_id)).size;
    return { hours, pay, missing, poor, people };
  }, [rows]);

  function exportCsv() {
    const header = ["الاسم", "التاريخ", "حضور", "منطقة الحضور", "انصراف", "منطقة الانصراف", "الساعات", "الأجر"];
    const lines = rows.map((r) => [
      r.employees?.full_name ?? "",
      r.date,
      fmtTime(r.clock_in),
      r.clock_in_area ?? "",
      fmtTime(r.clock_out),
      r.clock_out_area ?? "",
      r.total_hours ?? "",
      r.daily_pay ?? "",
    ]);
    const csv = "\uFEFF" + [header, ...lines].map((l) => l.map((c) => `"${c}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sirin-attendance-${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="عدد السجلات" value={String(records.data?.count ?? 0)} hint={`المعروض: ${rows.length}`} />
        <StatCard label="عدد العمال" value={String(stats.people)} />
        <StatCard label="إجمالي الساعات" value={stats.hours.toFixed(1)} />
        <StatCard label="إجمالي الأجر" value={`€ ${stats.pay.toFixed(2)}`} />
        <StatCard
          label="تنبيهات الموقع"
          value={String(stats.missing + stats.poor)}
          hint={`بدون موقع ${stats.missing} · دقة ضعيفة ${stats.poor}`}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div>
          <label className="block text-xs font-bold text-muted-foreground">من</label>
          <input type="date" value={from} onChange={(e) => { setPage(0); setFrom(e.target.value); }}
            className="mt-1 rounded-lg border border-input bg-secondary px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-bold text-muted-foreground">إلى</label>
          <input type="date" value={to} onChange={(e) => { setPage(0); setTo(e.target.value); }}
            className="mt-1 rounded-lg border border-input bg-secondary px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-bold text-muted-foreground">العامل</label>
          <select value={employeeId ?? ""} onChange={(e) => { setPage(0); setEmployeeId(e.target.value ? Number(e.target.value) : null); }}
            className="mt-1 rounded-lg border border-input bg-secondary px-3 py-2 text-sm">
            <option value="">كل العمال</option>
            {(workers.data ?? []).map((w) => (
              <option key={w.employee_id} value={w.employee_id}>{w.full_name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-muted-foreground">المنطقة</label>
          <input
            type="text"
            value={area}
            onChange={(e) => { setPage(0); setArea(e.target.value); }}
            placeholder="مثال: Roma, Milano"
            className="mt-1 rounded-lg border border-input bg-secondary px-3 py-2 text-sm"
          />
        </div>
        <button onClick={exportCsv} className="ms-auto rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90">
          تصدير CSV
        </button>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-right text-sm">
          <thead className="bg-secondary text-xs text-muted-foreground">
            <tr>
              <th className="p-3">العامل</th>
              <th className="p-3">التاريخ</th>
              <th className="p-3">حضور</th>
              <th className="p-3">موقع الحضور</th>
              <th className="p-3">انصراف</th>
              <th className="p-3">موقع الانصراف</th>
              <th className="p-3">ساعات</th>
              <th className="p-3">الأجر</th>
            </tr>
          </thead>
          <tbody>
            {records.isLoading && (
              <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">جارٍ التحميل…</td></tr>
            )}
            {records.isError && (
              <tr><td colSpan={8} className="p-6 text-center text-destructive">
                {(records.error as Error).message}
              </td></tr>
            )}
            {!records.isLoading && rows.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">لا توجد سجلات في هذه الفترة</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.record_id} className="border-t border-border">
                <td className="p-3 font-bold">{r.employees?.full_name ?? "—"}</td>
                <td className="p-3">{r.date}</td>
                <td className="p-3">{fmtTime(r.clock_in)}</td>
                <td className="p-3"><LocationCell
                    lat={r.clock_in_lat}
                    lng={r.clock_in_lng}
                    accuracy={r.clock_in_accuracy}
                    area={r.clock_in_area}
                    onOpen={() =>
                      setMapTarget({
                        lat: r.clock_in_lat!,
                        lng: r.clock_in_lng!,
                        accuracy: r.clock_in_accuracy,
                        title: `موقع حضور: ${r.employees?.full_name ?? ""}`,
                        subtitle: `${r.date} — الساعة ${fmtTime(r.clock_in)}`,
                      })
                    }
                  /></td>
                <td className="p-3">{fmtTime(r.clock_out)}</td>
                <td className="p-3"><LocationCell
                    lat={r.clock_out_lat}
                    lng={r.clock_out_lng}
                    accuracy={r.clock_out_accuracy}
                    area={r.clock_out_area}
                    onOpen={() =>
                      setMapTarget({
                        lat: r.clock_out_lat!,
                        lng: r.clock_out_lng!,
                        accuracy: r.clock_out_accuracy,
                        title: `موقع انصراف: ${r.employees?.full_name ?? ""}`,
                        subtitle: `${r.date} — الساعة ${fmtTime(r.clock_out)}`,
                      })
                    }
                  /></td>
                <td className="p-3">{r.total_hours ?? "—"}</td>
                <td className="p-3">{r.daily_pay ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-center gap-3">
        <button disabled={page === 0} onClick={() => setPage((p) => p - 1)}
          className="rounded-lg border border-border px-3 py-1.5 text-sm disabled:opacity-40">السابق</button>
        <span className="text-xs text-muted-foreground">صفحة {page + 1} من {pages}</span>
        <button disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}
          className="rounded-lg border border-border px-3 py-1.5 text-sm disabled:opacity-40">التالي</button>
      </div>

      <LocationMapDialog target={mapTarget} onClose={() => setMapTarget(null)} />
    </>
  );
}
