import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { clearAdmin, loadAdmin, type StoredAdmin } from "@/lib/admin-session";
import { SirinLockup } from "@/components/SirinLogo";

export function AdminShell({ children, active }: { children: (session: StoredAdmin) => ReactNode; active: "records" | "workers" }) {
  const navigate = useNavigate();
  const [session, setSession] = useState<StoredAdmin | null>(null);

  useEffect(() => {
    const s = loadAdmin();
    if (!s) navigate({ to: "/admin", replace: true });
    else setSession(s);
  }, [navigate]);

  if (!session) return <div className="min-h-screen bg-background" />;

  const tab = (to: string, key: string, label: string) => (
    <Link
      to={to}
      className={`rounded-lg px-3 py-2 text-sm font-bold transition-colors ${
        active === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="surface-blueprint min-h-screen">
      <header className="border-b border-gold/20 bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <SirinLockup />
          <nav className="flex gap-1">
            {tab("/admin/records", "records", "سجلات الحضور")}
            {tab("/admin/workers", "workers", "العمال")}
          </nav>
          <div className="ms-auto flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{session.name}</span>
            <button
              onClick={() => {
                clearAdmin();
                navigate({ to: "/admin", replace: true });
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold hover:bg-secondary"
            >
              خروج
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children(session)}</main>
    </div>
  );
}
