# Sirin Attendance Tracker

> **Language:** Arabic-first UI (RTL) for workers; Italian/English fallback for geocoding.  
> **Domain:** Construction-company attendance system for Sirin Costruzioni S.R.L (Italy), primarily used by Egyptian workers.  
> **Goal:** Replace/augment a legacy Python desktop application with a secure, mobile-first web app that captures GPS location on every clock-in/clock-out so management can verify workers are actually on site.

---

## 1. What this project does

This is a full-stack attendance system with two main surfaces:

1. **Worker screen (`/`)** — A simple Arabic RTL mobile page where a worker enters their username/password and taps:
   - **تسجيل حضور** (clock in)
   - **تسجيل انصراف** (clock out)
   
   The browser **must** grant GPS permission; latitude, longitude, accuracy, device UA and IP are sent to the server and stored with the punch.

2. **Admin panel (`/admin`)** — Secure dashboard for managers:
   - `/admin/records` — filter attendance by date range and worker; view stats; export CSV; open any punch location on an embedded OpenStreetMap map with reverse-geocoded Arabic address, Google Maps link, OpenStreetMap link, and coordinate copy.
   - `/admin/workers` — add/edit workers, reset passwords, activate/deactivate accounts.

All writes go through server functions using a Supabase `service_role` key. Direct browser access to the database is blocked by Row Level Security (RLS).

---

## 2. Tech stack

| Layer | Technology |
|-------|------------|
| Framework | TanStack Start v1 (full-stack React 19, Vite 8, file-based routing) |
| Router | `@tanstack/react-router` |
| Server RPC | `@tanstack/react-start` `createServerFn` |
| Styling | Tailwind CSS v4 via `src/styles.css` with custom `@theme` tokens |
| UI components | shadcn/ui primitives (Radix + Tailwind) in `src/components/ui/` |
| Icons | `lucide-react` |
| State/server cache | `@tanstack/react-query` |
| Forms | `react-hook-form` + `zod` |
| Database | Supabase PostgreSQL (accessed via `@supabase/supabase-js`) |
| Auth/session | Custom HMAC-signed admin tokens; worker passwords verified server-side with `bcryptjs` |
| Geocoding | Nominatim OpenStreetMap reverse geocoding (free, no key) |

---

## 3. Repository layout

```
/
├── src/
│   ├── components/
│   │   ├── ui/                 # shadcn/ui components (Dialog, Button, Card, ...)
│   │   ├── AdminShell.tsx      # Admin layout + navigation + logout
│   │   ├── LocationMap.tsx     # Map dialog with OSM iframe + geocoding
│   │   └── SirinLogo.tsx       # SVG logo component (mark + wordmark + lockup)
│   ├── lib/
│   │   ├── admin.functions.ts  # Server functions: adminLogin, listRecords, listWorkers, saveWorker
│   │   ├── attendance.functions.ts  # Server function: punch (clock in/out)
│   │   ├── geo.functions.ts    # Server function: reverseGeocode
│   │   ├── sirin.server.ts     # Admin Supabase client, password verify/hash, admin token HMAC, Rome date helper
│   │   └── admin-session.ts     # localStorage helpers for admin token
│   ├── routes/                 # TanStack file-based routes
│   │   ├── __root.tsx          # Root layout, RTL Arabic, Cairo font, favicon, meta tags
│   │   ├── index.tsx           # Worker clock-in/out page
│   │   └── admin/
│   │       ├── index.tsx       # Admin login
│   │       ├── records.tsx     # Attendance records + map + CSV export
│   │       └── workers.tsx     # Worker management CRUD
│   ├── styles.css              # Tailwind v4 theme + Sirin premium dark palette
│   ├── router.tsx              # Router setup
│   ├── start.ts                # TanStack Start instance with CSRF + error middleware
│   └── server.ts               # SSR entry
├── sql/
│   └── 01_location_and_security.sql   # Migration: add GPS columns + enable RLS
├── public/
│   └── favicon.svg             # SVG favicon
├── package.json
├── vite.config.ts
├── tsconfig.json
└── README.md                   # this file
```

---

## 4. Database schema (Supabase)

The app assumes an existing Supabase project with these tables (created originally by the legacy Python desktop app):

### `employees`
| Column | Type | Notes |
|--------|------|-------|
| `employee_id` | serial PK | |
| `full_name` | text | |
| `username` | text unique | worker login |
| `password_hash` | text | may be bcrypt, SHA256 hex, or legacy plaintext |
| `job_title` | text | |
| `hourly_rate` | numeric | |
| `is_supervisor` | boolean | |
| `is_active` | boolean | if false, worker cannot punch |

### `users`
| Column | Type | Notes |
|--------|------|-------|
| `user_id` | serial PK | |
| `full_name` | text | |
| `username` | text unique | admin login |
| `password_hash` | text | |
| `role` | text | e.g. `owner`, `admin` |

### `attendance_records`
| Column | Type | Notes |
|--------|------|-------|
| `record_id` | serial PK | |
| `employee_id` | int FK → employees | |
| `date` | date | Europe/Rome date |
| `clock_in` | timestamp | |
| `clock_out` | timestamp | |
| `total_hours` | numeric | computed by trigger |
| `daily_pay` | numeric | computed by trigger |
| `auto_marked` | boolean | legacy field |
| `notes` | text | |
| `clock_in_lat` | double precision | added by migration |
| `clock_in_lng` | double precision | added by migration |
| `clock_in_accuracy` | double precision | meters |
| `clock_in_device` | text | user-agent snippet |
| `clock_in_ip` | text | |
| `clock_out_lat/lng/accuracy/device/ip` | | same for clock-out |

### Triggers (legacy, still active)
- `trg_prevent_duplicate_attendance` — prevents two clock-ins on the same day.
- `trg_calculate_total_hours` — computes `total_hours` and `daily_pay` when clock-out is set.
- `trg_close_attendance_daily` — legacy daily closing behavior.

### Security model
Run `sql/01_location_and_security.sql` once in Supabase SQL Editor:
1. Adds the 10 GPS/metadata columns to `attendance_records`.
2. Enables RLS on `employees`, `attendance_records`, `payrolls`, `users`.
3. Revokes all privileges from `anon` and `authenticated`.
4. Grants all privileges to `service_role`.

**Result:** the web app cannot read/write Supabase directly from the browser. Only server functions holding the `service_role` key can. The legacy Python app connects directly to Postgres and is unaffected.

---

## 5. Server functions

All server functions live in `src/lib/*.functions.ts` and use `createServerFn` from `@tanstack/react-start`.

### `attendance.functions.ts`

#### `punch({ username, password, lat, lng, accuracy, action })`
- Validates input with Zod.
- Looks up the worker in `employees` by `username`.
- Verifies password server-side using `verifyPassword` (supports bcrypt, SHA256, plaintext).
- Rejects if `is_active = false`.
- Captures `User-Agent` and IP (`cf-connecting-ip` or `x-forwarded-for`).
- Uses `Europe/Rome` date for `date` column.
- **Clock-in (`action: "in"`)**: inserts a new `attendance_records` row. Fails if a row already exists for today (trigger or app-level check).
- **Clock-out (`action: "out"`)**: updates today's row; fails if no clock-in or clock-out already exists.
- Returns `{ name, action, time }`.

### `admin.functions.ts`

#### `adminLogin({ username, password })`
- Authenticates against the `users` table.
- Returns an HMAC-signed token (`createAdminToken`) stored in `localStorage` by the client.

#### `listRecords({ token, from, to, employeeId?, page? })`
- Verifies admin token (`requireAdmin`).
- Returns paginated attendance rows joined with `employees(full_name, job_title)`.
- Default page size: 50.

#### `listWorkers({ token, search? })`
- Verifies admin token.
- Returns up to 500 workers; supports `full_name`/`username` ILIKE search.

#### `saveWorker({ token, employeeId?, fullName, username, jobTitle, hourlyRate, isSupervisor, isActive, password? })`
- Verifies admin token.
- Inserts new worker or updates existing one.
- If `password` is provided, hashes it with bcrypt before saving.
- New workers require a password.

### `geo.functions.ts`

#### `reverseGeocode({ lat, lng })`
- Calls Nominatim OpenStreetMap reverse geocoding.
- Returns `{ address }` (Arabic/Italian/English fallback).

---

## 6. Client pages

### `/` — Worker page (`src/routes/index.tsx`)
- Arabic RTL, mobile-first.
- Requests GPS with `navigator.geolocation.getCurrentPosition` (high accuracy, 20s timeout).
- Calls `punch` server function.
- Shows success/error messages in Arabic.
- Links to `/admin`.

### `/admin` — Admin login (`src/routes/admin/index.tsx`)
- Username/password form.
- On success stores `{ token, name, role }` in `localStorage` and redirects to `/admin/records`.

### `/admin/records` — Records dashboard (`src/routes/admin/records.tsx`)
- Stat cards: record count, unique workers, total hours, total pay, location alerts.
- Filters: date range, worker dropdown.
- Table columns: worker, date, clock-in time, clock-in location, clock-out time, clock-out location, hours, pay.
- **Location cell**: opens `LocationMapDialog` with embedded OSM map, reverse address, accuracy warning, Google Maps / OSM / copy-coordinates buttons.
- **CSV export**: UTF-8 BOM CSV with Arabic headers.

### `/admin/workers` — Worker CRUD (`src/routes/admin/workers.tsx`)
- Searchable worker table.
- Side form to add a new worker or edit an existing one.
- Fields: full name, username, job title, hourly rate, supervisor flag, active flag, password.

---

## 7. Styling / design system

See `src/styles.css`.

- **Palette:** charcoal construction background + safety-amber/gold accents.
- **Font:** Cairo (Google Fonts) for Arabic.
- **Custom utilities:**
  - `surface-blueprint` — dark grid background with warm glow.
  - `card-premium` — glassmorphism card.
  - `btn-gold` — gold gradient button.
  - `text-gold` / `gold-rule` — gold typography accents.
- All colors are semantic CSS variables; no hardcoded hex values in components.

---

## 8. Required environment variables

The app reads these at runtime from the environment/secrets panel:

| Variable | Source | Used in |
|----------|--------|---------|
| `SIRIN_SUPABASE_URL` | Supabase Project Settings → API URL | `src/lib/sirin.server.ts` |
| `SIRIN_SUPABASE_SERVICE_ROLE_KEY` | Supabase Project Settings → API → `service_role` key | `src/lib/sirin.server.ts` (admin client + token HMAC) |
| `SIRIN_SUPABASE_ANON_KEY` | Supabase Project Settings → API → `anon` key | not currently used for writes (kept for future public reads) |

**Important:** the `service_role` key must never be exposed to the browser. It is only read inside server-function handlers.

---

## 9. How to run locally

Requirements: Node.js / Bun. The project uses `bun` in this environment.

```bash
# Install dependencies
bun install

# Start dev server
bun run dev
```

The dev server runs on `http://localhost:8080`.

You must set the environment variables above before server functions can connect to Supabase.

---

## 10. Build & deploy

```bash
bun run build
bun run preview
```

The project is configured for an edge/serverless runtime (Cloudflare Workers-style). Do not add Node-only packages that spawn child processes or use native binaries (e.g. `sharp`, `canvas`, `puppeteer`).

---

## 11. Security notes

- RLS blocks direct public access to all tables.
- Worker password verification happens server-side; no password logic runs in the browser.
- Admin sessions are HMAC-signed tokens with a 12-hour expiry, verified server-side.
- The app supports legacy password formats (SHA256 hex, plaintext) for compatibility with the Python desktop app, but new passwords set via the web admin are bcrypt-hashed.
- GPS coordinates are captured on every punch and immutable once written.

---

## 12. Known limitations & future ideas

- **No site geofencing yet.** Currently the admin reviews location manually. A future enhancement could compare punch coordinates against a `sites` table and auto-flag punches outside a radius.
- **No offline support.** Workers need an internet connection to punch.
- **No push notifications.**
- **No payroll editing UI.** Payroll is still computed by database triggers.
- **Admin role checks are basic.** The `role` column exists but is not heavily enforced beyond token validation.

---

## 13. How to explain this to another LLM

If you are an LLM reading this README to modify the project:

1. This is a **TanStack Start** app, not Next.js or React Router. Routes are files under `src/routes/` and server functions are `createServerFn` in `src/lib/*.functions.ts`.
2. All database access from the browser is intentionally blocked. Any new feature that needs data must go through a server function using `getAdminClient()` from `src/lib/sirin.server.ts`.
3. The UI is **Arabic RTL**; keep `dir="rtl"` and use the Cairo font. Gold (`text-gold`, `btn-gold`, `border-gold`) is the brand accent on a charcoal background.
4. The logo is an SVG component in `src/components/SirinLogo.tsx` — do not replace it with a raster image.
5. When changing the database, always update `sql/01_location_and_security.sql` (or add a new migration) and ensure RLS + `GRANT service_role` are maintained.
6. Do not expose `SIRIN_SUPABASE_SERVICE_ROLE_KEY` in client code.
