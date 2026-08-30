import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { punch } from "@/lib/attendance.functions";
import { getDeviceId, getFingerprint } from "@/lib/device-id";
import { SirinLogo } from "@/components/SirinLogo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "تسجيل الحضور | Sirin للمقاولات" },
      {
        name: "description",
        content:
          "سجّل حضورك وانصرافك من موقع العمل. يتم تسجيل موقعك الجغرافي مع كل عملية لمراجعة الإدارة.",
      },
      { property: "og:title", content: "تسجيل الحضور | Sirin للمقاولات" },
      {
        property: "og:description",
        content: "نظام حضور وانصراف عمال Sirin مع تحديد الموقع الجغرافي.",
      },
    ],
  }),
  component: WorkerPage,
});

type Feedback = { type: "success" | "error" | "info"; message: string };

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("جهازك لا يدعم تحديد الموقع"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (err) => {
      const messages: Record<number, string> = {
        1: "يجب السماح بالوصول إلى الموقع لتسجيل الحضور. افتح إعدادات المتصفح وفعّل الموقع.",
        2: "تعذّر تحديد موقعك. تأكد من تشغيل GPS وحاول مرة أخرى.",
        3: "انتهت مهلة تحديد الموقع. اخرج إلى مكان مفتوح وحاول مرة أخرى.",
      };
      reject(new Error(messages[err.code] ?? "تعذّر تحديد الموقع"));
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

function WorkerPage() {
  const punchFn = useServerFn(punch);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"in" | "out" | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // `busy` alone isn't enough to block a fast double-tap: React state updates
  // are async, so a second tap can fire before the re-render that disables the
  // buttons commits. This ref flips synchronously on the very first call and
  // guards every re-entrant call after it, including the in-flight one this
  // request replaces if the user somehow retries.
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  async function handle(action: "in" | "out") {
    if (inFlightRef.current) return;
    if (!username.trim() || !password.trim()) {
      setFeedback({ type: "error", message: "أدخل اسم المستخدم وكلمة المرور" });
      return;
    }
    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(action);
    setFeedback({ type: "info", message: "جارٍ تحديد موقعك…" });
    try {
      const pos = await getPosition();
      const result = await punchFn({
        data: {
          username: username.trim(),
          password,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          action,
          deviceId: getDeviceId(),
          fingerprint: getFingerprint(),
        },
        signal: controller.signal,
      });
      const time = new Intl.DateTimeFormat("ar-EG", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(result.time));
      setFeedback({
        type: "success",
        message:
          action === "in"
            ? `أهلاً ${result.name} — تم تسجيل حضورك الساعة ${time} مع موقعك.`
            : `إلى اللقاء ${result.name} — تم تسجيل انصرافك الساعة ${time} مع موقعك.`,
      });
      setPassword("");
    } catch (error) {
      if (controller.signal.aborted) return;
      setFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "حدث خطأ غير متوقع",
      });
    } finally {
      if (abortRef.current === controller) {
        inFlightRef.current = false;
        setBusy(null);
      }
    }
  }

  return (
    <div className="surface-blueprint min-h-screen px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <header className="text-center">
          <SirinLogo />
          <h2 className="mt-6 text-xl font-bold text-foreground">تسجيل الحضور والانصراف</h2>
        </header>

        <main className="card-premium mt-7 rounded-2xl p-6">
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-gold/15 bg-secondary/60 p-3 text-xs leading-relaxed text-muted-foreground">
            <svg viewBox="0 0 24 24" aria-hidden className="mt-0.5 h-4 w-4 shrink-0 fill-none stroke-gold stroke-2">
              <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            <p>
              يتم تسجيل موقعك الجغرافي تلقائياً مع كل عملية حضور أو انصراف، وتراجعه الإدارة.
              التسجيل بدون السماح بالموقع غير ممكن.
            </p>
          </div>

          <label htmlFor="username" className="block text-xs font-bold tracking-widest text-muted-foreground">
            اسم المستخدم
          </label>
          <input
            id="username"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ادخل اسم المستخدم"
            className="mt-2 w-full rounded-xl border border-input bg-secondary/70 px-4 py-3 text-lg text-foreground outline-none transition-colors focus:border-gold"
          />

          <label htmlFor="password" className="mt-5 block text-xs font-bold tracking-widest text-muted-foreground">
            كلمة المرور
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="ادخل كلمة المرور"
            className="mt-2 w-full rounded-xl border border-input bg-secondary/70 px-4 py-3 text-lg text-foreground outline-none transition-colors focus:border-gold"
          />

          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              onClick={() => handle("in")}
              disabled={busy !== null}
              className="btn-gold rounded-xl px-4 py-4 text-lg font-black disabled:opacity-50"
            >
              {busy === "in" ? "جارٍ التسجيل…" : "تسجيل حضور"}
            </button>
            <button
              onClick={() => handle("out")}
              disabled={busy !== null}
              className="rounded-xl border border-gold/50 px-4 py-4 text-lg font-black text-gold transition-colors hover:bg-gold/10 disabled:opacity-50"
            >
              {busy === "out" ? "جارٍ التسجيل…" : "تسجيل انصراف"}
            </button>
          </div>

          {feedback && (
            <div
              role="status"
              className={`mt-5 rounded-lg px-4 py-3 text-sm font-semibold ${
                feedback.type === "success"
                  ? "bg-success/15 text-success"
                  : feedback.type === "error"
                    ? "bg-destructive/15 text-destructive"
                    : "bg-secondary text-muted-foreground"
              }`}
            >
              {feedback.message}
            </div>
          )}
        </main>

        <footer className="mt-8 text-center">
          <p className="text-[11px] italic tracking-wide text-muted-foreground">
            Se puoi sognarlo, possiamo costruirlo!
          </p>
          <div className="gold-rule mx-auto my-4 w-24" />
          <Link to="/admin" className="text-xs font-semibold text-muted-foreground hover:text-gold">
            دخول الإدارة
          </Link>
        </footer>
      </div>
    </div>
  );
}
