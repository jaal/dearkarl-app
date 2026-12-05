import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Second build, for scripts/prerender.mjs only: bundles src/entry-server.tsx
// for Node so the marketing pages can be rendered to static HTML. Nothing from
// this build is deployed. The Cloudflare plugin is left out on purpose: this
// bundle runs once on the build machine, not in a Worker.
export default defineConfig({
  plugins: [react()],
  build: {
    ssr: "src/entry-server.tsx",
    outDir: "dist-ssr",
    emptyOutDir: true,
    sourcemap: false,
  },
});
