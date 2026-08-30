// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// This project runs inside the v0 (Vercel) preview sandbox, not the Lovable
// sandbox the base config defaults to (which pins the dev server to port
// 8080). v0's preview proxy forwards whatever port DEV_PORT specifies
// (falling back to 3000), so the dev server must listen there instead.
const port = Number(process.env["DEV_PORT"] ?? process.env["PORT"] ?? 3000);

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    server: { port, strictPort: true },
  },
});
