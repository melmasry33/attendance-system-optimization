const KEY = "sirin_admin_session";

export type StoredAdmin = { token: string; name: string; role: string };

export function loadAdmin(): StoredAdmin | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredAdmin) : null;
  } catch {
    return null;
  }
}

export function saveAdmin(session: StoredAdmin) {
  window.localStorage.setItem(KEY, JSON.stringify(session));
}

export function clearAdmin() {
  window.localStorage.removeItem(KEY);
}
