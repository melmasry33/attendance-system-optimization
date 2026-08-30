import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { listWorkers, saveWorker, releaseWorkerDevices } from "@/lib/admin.functions";
import { AdminShell } from "@/components/AdminShell";
import type { StoredAdmin } from "@/lib/admin-session";

export const Route = createFileRoute("/admin/workers")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "إدارة العمال | Sirin" },
      { name: "description", content: "إضافة وتعديل عمال شركة Sirin وإعادة ضبط كلمات المرور." },
      { property: "og:title", content: "إدارة العمال | Sirin" },
      { property: "og:description", content: "إدارة بيانات عمال شركة Sirin للمقاولات." },
    ],
  }),
  component: () => <AdminShell active="workers">{(s) => <WorkersView session={s} />}</AdminShell>,
});

type Worker = {
  employee_id: number;
  full_name: string;
  username: string;
  job_title: string | null;
  hourly_rate: number;
  is_supervisor: boolean;
  is_active: boolean;
};

const emptyForm = {
  employeeId: null as number | null,
  fullName: "",
  username: "",
  jobTitle: "عامل",
  hourlyRate: 0,
  isSupervisor: false,
  isActive: true,
  password: "",
};

function WorkersView({ session }: { session: StoredAdmin }) {
  const fetchWorkers = useServerFn(listWorkers);
  const save = useServerFn(saveWorker);
  const release = useServerFn(releaseWorkerDevices);
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const workers = useQuery({
    queryKey: ["workers", search],
    queryFn: () => fetchWorkers({ data: { token: session.token, search } }),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await save({ data: { token: session.token, ...form } });
      setMessage({ ok: true, text: "تم الحفظ بنجاح" });
      setForm(emptyForm);
      await qc.invalidateQueries({ queryKey: ["workers"] });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "تعذّر الحفظ" });
    } finally {
      setBusy(false);
    }
  }
  async function releaseDevices(employeeId: number, name: string) {
    if (!window.confirm(`تحرير أجهزة ${name}؟ سيتمكن من التسجيل من هاتف جديد.`)) return;
    try {
      const res = await release({ data: { token: session.token, employeeId } });
      setMessage({ ok: true, text: `تم تحرير ${res.released} جهاز لـ ${name}` });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "تعذّر التحرير" });
    }
  }


  const field = "mt-1 w-full rounded-lg border border-input bg-secondary px-3 py-2 text-sm outline-none focus:border-primary";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالاسم أو اسم المستخدم"
          className="w-full rounded-lg border border-input bg-card px-4 py-2.5 text-sm outline-none focus:border-primary"
        />
        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-right text-sm">
            <thead className="bg-secondary text-xs text-muted-foreground">
              <tr>
                <th className="p-3">الاسم</th>
                <th className="p-3">المستخدم</th>
                <th className="p-3">الوظيفة</th>
                <th className="p-3">أجر الساعة</th>
                <th className="p-3">الحالة</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {((workers.data ?? []) as Worker[]).map((w) => (
                <tr key={w.employee_id} className="border-t border-border">
                  <td className="p-3 font-bold">{w.full_name}</td>
                  <td className="p-3 text-muted-foreground">{w.username}</td>
                  <td className="p-3">{w.job_title ?? "—"}</td>
                  <td className="p-3">{w.hourly_rate}</td>
                  <td className="p-3">
                    <span className={w.is_active ? "text-success" : "text-destructive"}>
                      {w.is_active ? "نشط" : "موقوف"}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() =>
                          setForm({
                            employeeId: w.employee_id,
                            fullName: w.full_name,
                            username: w.username,
                            jobTitle: w.job_title ?? "",
                            hourlyRate: Number(w.hourly_rate),
                            isSupervisor: w.is_supervisor,
                            isActive: w.is_active,
                            password: "",
                          })
                        }
                        className="rounded-lg border border-border px-3 py-1 text-xs font-bold hover:bg-secondary"
                      >
                        تعديل
                      </button>
                      <button
                        onClick={() => releaseDevices(w.employee_id, w.full_name)}
                        title="حذف ارتباط هذا العامل بأي هاتف حتى يستطيع التسجيل من جهاز جديد"
                        className="rounded-lg border border-border px-3 py-1 text-xs font-bold hover:bg-secondary"
                      >
                        تحرير الجهاز
                      </button>
                    </div>
                  </td>

                </tr>
              ))}
              {workers.isLoading && (
                <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">جارٍ التحميل…</td></tr>
              )}
              {workers.isError && (
                <tr><td colSpan={6} className="p-6 text-center text-destructive">{(workers.error as Error).message}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={submit} className="h-fit rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-bold">{form.employeeId ? "تعديل عامل" : "إضافة عامل"}</h2>

        <label className="mt-4 block text-xs font-bold text-muted-foreground">الاسم الكامل</label>
        <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={field} />

        <label className="mt-3 block text-xs font-bold text-muted-foreground">اسم المستخدم</label>
        <input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={field} />

        <label className="mt-3 block text-xs font-bold text-muted-foreground">الوظيفة</label>
        <input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} className={field} />

        <label className="mt-3 block text-xs font-bold text-muted-foreground">أجر الساعة</label>
        <input type="number" step="0.01" value={form.hourlyRate}
          onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })} className={field} />

        <label className="mt-3 block text-xs font-bold text-muted-foreground">
          {form.employeeId ? "كلمة مرور جديدة (اتركها فارغة لعدم التغيير)" : "كلمة المرور"}
        </label>
        <input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={field} />

        <div className="mt-4 flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.isSupervisor} onChange={(e) => setForm({ ...form, isSupervisor: e.target.checked })} />
            رئيس عمال
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            نشط
          </label>
        </div>

        {message && (
          <p className={`mt-4 rounded-lg px-3 py-2 text-sm font-semibold ${message.ok ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}>
            {message.text}
          </p>
        )}

        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={busy}
            className="flex-1 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {busy ? "جارٍ الحفظ…" : "حفظ"}
          </button>
          {form.employeeId && (
            <button type="button" onClick={() => setForm(emptyForm)}
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-bold hover:bg-secondary">
              إلغاء
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
