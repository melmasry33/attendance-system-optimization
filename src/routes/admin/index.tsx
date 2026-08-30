import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { adminLogin } from "@/lib/admin.functions";
import { loadAdmin, saveAdmin } from "@/lib/admin-session";
import { SirinLogo } from "@/components/SirinLogo";

export const Route = createFileRoute("/admin/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "دخول الإدارة | Sirin" },
      { name: "description", content: "لوحة إدارة حضور عمال شركة Sirin للمقاولات." },
      { property: "og:title", content: "دخول الإدارة | Sirin" },
      { property: "og:description", content: "مراجعة سجلات الحضور ومواقع العمال." },
    ],
  }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const login = useServerFn(adminLogin);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loadAdmin()) navigate({ to: "/admin/records", replace: true });
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await login({ data: { username: username.trim(), password } });
      saveAdmin(result);
      navigate({ to: "/admin/records", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر تسجيل الدخول");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="surface-blueprint flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="card-premium w-full max-w-sm rounded-2xl p-7">
        <SirinLogo />
        <h1 className="mt-6 text-center text-xl font-bold text-foreground">دخول الإدارة</h1>

        <label htmlFor="u" className="mt-6 block text-xs font-bold tracking-widest text-muted-foreground">اسم المستخدم</label>
        <input id="u" value={username} onChange={(e) => setUsername(e.target.value)}
          className="mt-2 w-full rounded-xl border border-input bg-secondary/70 px-4 py-3 outline-none transition-colors focus:border-gold" />

        <label htmlFor="p" className="mt-4 block text-xs font-bold tracking-widest text-muted-foreground">كلمة المرور</label>
        <input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          className="mt-2 w-full rounded-xl border border-input bg-secondary/70 px-4 py-3 outline-none transition-colors focus:border-gold" />

        {error && <p className="mt-4 rounded-lg bg-destructive/15 px-3 py-2 text-sm font-semibold text-destructive">{error}</p>}

        <button type="submit" disabled={busy}
          className="btn-gold mt-6 w-full rounded-xl px-4 py-3 font-black disabled:opacity-50">
          {busy ? "جارٍ الدخول…" : "دخول"}
        </button>
      </form>
    </div>
  );
}
