import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

type NominatimAddress = {
  city?: string;
  town?: string;
  village?: string;
  suburb?: string;
  neighbourhood?: string;
  county?: string;
  state?: string;
  country?: string;
};

function pickArea(addr: NominatimAddress): string | null {
  const area =
    addr.neighbourhood ||
    addr.suburb ||
    addr.village ||
    addr.town ||
    addr.city ||
    addr.county ||
    addr.state ||
    addr.country;
  return area ? area.trim() : null;
}

// Nominatim (OpenStreetMap) is a free, rate-limited, best-effort service with no
// latency guarantee. Without a timeout, a slow/hanging request blocks the whole
// punch() call for as long as `fetch` is willing to wait. A short abort timeout
// lets the caller degrade gracefully (area: null) instead of stalling.
const GEOCODE_TIMEOUT_MS = 4000;

// Reverse-geocoding results are keyed by rounded coordinates and cached briefly
// in memory. Workers punch in/out from the same handful of physical locations
// (e.g. one job site) repeatedly, so this avoids re-hitting the external service
// for identical lookups under bursts of concurrent punches.
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const areaCache = new Map<string, { area: string | null; expiresAt: number }>();

function cacheKey(lat: number, lng: number): string {
  // ~11m precision (4 decimal places) is plenty for neighbourhood-level area names.
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

function getCached(key: string): string | null | undefined {
  const hit = areaCache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt < Date.now()) {
    areaCache.delete(key);
    return undefined;
  }
  return hit.area;
}

function setCached(key: string, area: string | null): void {
  if (areaCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = areaCache.keys().next().value;
    if (oldestKey !== undefined) areaCache.delete(oldestKey);
  }
  areaCache.set(key, { area, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function fetchNominatim(
  lat: number,
  lng: number,
  userAgent: string,
): Promise<{ address?: NominatimAddress; display_name?: string } | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ar,it,en`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEOCODE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": userAgent },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as { display_name?: string; address?: NominatimAddress };
  } catch {
    // Timed out, aborted, network error, or bad JSON — all treated as "unknown area".
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export const reverseGeocode = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ lat: z.number(), lng: z.number() }).parse(input))
  .handler(async ({ data }) => {
    const json = await fetchNominatim(data.lat, data.lng, "SirinAttendance/1.0 (admin dashboard)");
    return {
      address: json?.display_name ?? null,
      area: json?.address ? pickArea(json.address) : null,
    };
  });

export const resolveArea = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ lat: z.number(), lng: z.number() }).parse(input))
  .handler(async ({ data }) => {
    const key = cacheKey(data.lat, data.lng);
    const cached = getCached(key);
    if (cached !== undefined) return { area: cached };

    const json = await fetchNominatim(data.lat, data.lng, "SirinAttendance/1.0 (punch geocoder)");
    const area = json?.address ? pickArea(json.address) : null;
    setCached(key, area);
    return { area };
  });
