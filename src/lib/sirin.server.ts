import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import bcrypt from "bcryptjs";

export const SUPABASE_URL = "https://grdfxvncybulazxfqszj.supabase.co";

// Reused across requests instead of creating a brand-new Supabase client (and its
// own connection/socket pool) on every server-function call. The Node process
// that runs these server functions is long-lived, so a module-level singleton is
// safe and avoids repeated client setup overhead under concurrent load.
let cachedAdminClient: SupabaseClient | null = null;

export function getAdminClient(): SupabaseClient {
  if (cachedAdminClient) return cachedAdminClient;

  const key = process.env["SIRIN_SUPABASE_SERVICE_ROLE_KEY"];
  if (!key) {
    throw new Error(
      "لم يتم ضبط مفتاح الخدمة (SIRIN_SUPABASE_SERVICE_ROLE_KEY). أضفه من إعدادات المشروع.",
    );
  }
  cachedAdminClient = createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdminClient;
}

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Verifies a password against whatever format the desktop app stored:
 * bcrypt, sha256 hex, or legacy plaintext.
 */
export async function verifyPassword(plain: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const s = stored.trim();
  if (s.startsWith("$2")) {
    try {
      return await bcrypt.compare(plain, s);
    } catch {
      return false;
    }
  }
  if (/^[a-f0-9]{64}$/i.test(s)) return (await sha256Hex(plain)) === s.toLowerCase();
  return plain === s;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

function tokenSecret(): string {
  const key = process.env["SIRIN_SUPABASE_SERVICE_ROLE_KEY"];
  if (!key) throw new Error("مفتاح الخدمة غير مضبوط");
  return key;
}

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(tokenSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

export async function createAdminToken(userId: number, name: string, role: string) {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const payload = btoa(
    encodeURIComponent(JSON.stringify({ userId, name, role, exp })),
  );
  return `${payload}.${await sign(payload)}`;
}

export type AdminSession = { userId: number; name: string; role: string; exp: number };

export async function requireAdmin(token: string): Promise<AdminSession> {
  const [payload, sig] = (token ?? "").split(".");
  if (!payload || !sig) throw new Error("جلسة غير صالحة، سجّل الدخول مرة أخرى");
  if ((await sign(payload)) !== sig) throw new Error("جلسة غير صالحة، سجّل الدخول مرة أخرى");
  const session = JSON.parse(decodeURIComponent(atob(payload))) as AdminSession;
  if (session.exp < Date.now()) throw new Error("انتهت الجلسة، سجّل الدخول مرة أخرى");
  return session;
}

export function romeDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}
