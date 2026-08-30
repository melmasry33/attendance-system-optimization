// Temporary load-test script — NOT part of the app, deleted after use.
// Fires N concurrent punch() requests directly at the running dev server's
// TanStack Start server-function endpoint, using the real test account
// credentials the user supplied, to measure real concurrency behavior
// against the live Supabase project.

import { createClient } from "@supabase/supabase-js";

const BASE_URL = "http://localhost:3000";
const SERVER_FN_PATH =
  "/_serverFn/eyJmaWxlIjoiL3NyYy9saWIvYXR0ZW5kYW5jZS5mdW5jdGlvbnMudHM_dHNzLXNlcnZlcmZuLXNwbGl0IiwiZXhwb3J0IjoicHVuY2hfY3JlYXRlU2VydmVyRm5faGFuZGxlciJ9";

const SUPABASE_URL = "https://grdfxvncybulazxfqszj.supabase.co";
const SERVICE_KEY = process.env.SIRIN_SUPABASE_SERVICE_ROLE_KEY;
if (!SERVICE_KEY) throw new Error("SIRIN_SUPABASE_SERVICE_ROLE_KEY not set");

const USERNAME = "Hatata";
const PASSWORD = "Hatata22";
const N = Number(process.argv[3] ?? 500);
const ACTION = process.argv[2] ?? "in"; // "in" | "out"

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

function buildBody({ lat, lng, accuracy, action, deviceId, fingerprint }) {
  return JSON.stringify({
    t: {
      t: 10,
      i: 0,
      p: {
        k: ["data"],
        v: [
          {
            t: 10,
            i: 1,
            p: {
              k: ["username", "password", "lat", "lng", "accuracy", "action", "deviceId", "fingerprint"],
              v: [
                { t: 1, s: USERNAME },
                { t: 1, s: PASSWORD },
                { t: 0, s: lat },
                { t: 0, s: lng },
                { t: 0, s: accuracy },
                { t: 1, s: action },
                { t: 1, s: deviceId },
                { t: 1, s: fingerprint },
              ],
            },
            o: 0,
          },
        ],
      },
      o: 0,
    },
    f: 127,
    m: [],
  });
}

function parseResult(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: `unparseable response: ${text.slice(0, 200)}` };
  }
  const values = parsed?.p?.v ?? [];
  // shape: [result, error, context] — error is present (non-null tagged
  // object with c:"$TSR/Error") when the server function threw.
  const errorEntry = values[1];
  if (errorEntry && errorEntry.c === "$TSR/Error") {
    const message = errorEntry?.s?.message?.s ?? "unknown error";
    return { ok: false, message };
  }
  return { ok: true, message: "ok" };
}

async function sendPunch(idx) {
  const deviceId = `loadtest-${idx}-${crypto.randomUUID()}`;
  const fingerprint = `loadtest-fp-${idx}-${Math.random().toString(36).slice(2)}`;
  const body = buildBody({
    lat: 30.0444 + (Math.random() - 0.5) * 0.0005,
    lng: 31.2357 + (Math.random() - 0.5) * 0.0005,
    accuracy: 10,
    action: ACTION,
    deviceId,
    fingerprint,
  });
  const start = performance.now();
  try {
    const res = await fetch(BASE_URL + SERVER_FN_PATH, {
      method: "POST",
      headers: {
        accept: "application/x-tss-framed, application/x-ndjson, application/json",
        "content-type": "application/json",
        "x-tsr-serverfn": "true",
        origin: BASE_URL,
        referer: BASE_URL + "/",
      },
      body,
    });
    const text = await res.text();
    const elapsed = performance.now() - start;
    const parsed = parseResult(text);
    return { idx, httpStatus: res.status, elapsed, ...parsed };
  } catch (err) {
    return { idx, httpStatus: 0, elapsed: performance.now() - start, ok: false, message: String(err) };
  }
}

function percentile(sorted, p) {
  const i = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[i];
}

async function main() {
  console.log(`Firing ${N} concurrent "${ACTION}" requests...`);
  const t0 = performance.now();
  const results = await Promise.all(Array.from({ length: N }, (_, i) => sendPunch(i)));
  const totalWallMs = performance.now() - t0;

  const latencies = results.map((r) => r.elapsed).sort((a, b) => a - b);
  const okCount = results.filter((r) => r.ok).length;
  const httpErrors = results.filter((r) => r.httpStatus !== 200);
  const messageCounts = {};
  for (const r of results) {
    if (!r.ok) messageCounts[r.message] = (messageCounts[r.message] ?? 0) + 1;
  }

  console.log("\n=== RESULTS ===");
  console.log(`Total wall time for ${N} concurrent requests: ${totalWallMs.toFixed(0)}ms`);
  console.log(`Throughput: ${(N / (totalWallMs / 1000)).toFixed(1)} req/s`);
  console.log(`HTTP 200 responses: ${N - httpErrors.length}/${N}`);
  console.log(`"ok" (successful punch) responses: ${okCount}`);
  console.log(`Rejected/error responses breakdown:`);
  for (const [msg, count] of Object.entries(messageCounts)) {
    console.log(`  ${count}x — ${msg}`);
  }
  console.log(`\nLatency (ms): min=${latencies[0].toFixed(0)} p50=${percentile(latencies, 50).toFixed(0)} p90=${percentile(latencies, 90).toFixed(0)} p99=${percentile(latencies, 99).toFixed(0)} max=${latencies[latencies.length - 1].toFixed(0)}`);

  // Verify DB state: exactly how many attendance_records rows exist for
  // today for this employee (must be exactly 1, never more, to prove no
  // duplicate-write race).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  const { data: rows } = await supabase
    .from("attendance_records")
    .select("record_id, clock_in, clock_out")
    .eq("employee_id", 23)
    .eq("date", today);
  console.log(`\nDB check: ${rows?.length ?? 0} attendance_records row(s) for today (must be exactly 1, never more).`);
  console.log(JSON.stringify(rows, null, 2));
}

main();
