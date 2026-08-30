const KEY = "sirin_device_id";

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `d-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function readCookie(name: string): string {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : "";
}

/** Stable per-device identifier, kept in both localStorage and a long-lived cookie. */
export function getDeviceId(): string {
  if (typeof window === "undefined") return "";
  let id = "";
  try {
    id = window.localStorage.getItem(KEY) ?? "";
  } catch {
    /* storage blocked */
  }
  if (!id) id = readCookie(KEY);
  if (!id) id = uuid();
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked */
  }
  document.cookie = `${KEY}=${encodeURIComponent(id)}; path=/; max-age=31536000; SameSite=Lax`;
  return id;
}

/**
 * Coarse hardware/browser signature. Survives clearing localStorage,
 * so it catches the "clear data then use another username" trick.
 */
export function getFingerprint(): string {
  if (typeof window === "undefined") return "";
  const n = window.navigator;
  const parts = [
    n.userAgent,
    n.language,
    (n.languages ?? []).join(","),
    String(n.hardwareConcurrency ?? ""),
    String((n as Navigator & { deviceMemory?: number }).deviceMemory ?? ""),
    `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
    String(window.devicePixelRatio),
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
  ].join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < parts.length; i++) {
    const c = parts.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2654435761) >>> 0;
  }
  return `${h1.toString(16)}${h2.toString(16)}`;
}
