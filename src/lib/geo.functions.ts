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

export const reverseGeocode = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ lat: z.number(), lng: z.number() }).parse(input))
  .handler(async ({ data }) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${data.lat}&lon=${data.lng}&accept-language=ar,it,en`;
      const res = await fetch(url, {
        headers: { "User-Agent": "SirinAttendance/1.0 (admin dashboard)" },
      });
      if (!res.ok) return { address: null as string | null, area: null as string | null };
      const json = (await res.json()) as {
        display_name?: string;
        address?: NominatimAddress;
      };
      return {
        address: json.display_name ?? null,
        area: json.address ? pickArea(json.address) : null,
      };
    } catch {
      return { address: null as string | null, area: null as string | null };
    }
  });

export const resolveArea = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ lat: z.number(), lng: z.number() }).parse(input))
  .handler(async ({ data }) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${data.lat}&lon=${data.lng}&accept-language=ar,it,en`;
      const res = await fetch(url, {
        headers: { "User-Agent": "SirinAttendance/1.0 (punch geocoder)" },
      });
      if (!res.ok) return { area: null as string | null };
      const json = (await res.json()) as { address?: NominatimAddress };
      return { area: json.address ? pickArea(json.address) : null };
    } catch {
      return { area: null as string | null };
    }
  });
