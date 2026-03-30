import { defineConfig } from "tsup";

export default defineConfig([
  // ── Build 1: Node.js / Universal ─────────────────────────────────────────
  // Used via the "import" and "require" conditions (Node.js, SSR, edge).
  // Full implementation including the optional @napi-rs/canvas / canvas paths.
  {
    entry: { index: "src/index.ts" },
    format: ["cjs", "esm"],
    dts: true,
    outDir: "dist",
    platform: "node",
    target: "es2020",
    clean: true,
    treeshake: true,
    sourcemap: false,
    // Keep @napi-rs/canvas and canvas as external (optional peer deps)
    external: ["@napi-rs/canvas", "canvas"],
  },

  // ── Build 2: Browser ─────────────────────────────────────────────────────
  // Used via the "browser" condition (Next.js client, Webpack, Vite, Parcel).
  //
  // KEY: esbuild with platform:"browser" replaces typeof window with "object".
  // This means:
  //   isNodeEnv = "object" === "undefined" && ... → false
  // Then dead-code elimination removes all branches guarded by isNodeEnv,
  // including every `await import("@napi-rs/canvas")` call — so the native
  // binary dependencies are never referenced at all in the browser bundle.
  {
    entry: { browser: "src/index.ts" },
    format: ["esm"],
    dts: false, // types are shared from the Node build
    outDir: "dist",
    platform: "browser",
    target: "es2020",
    treeshake: true,
    sourcemap: false,
    // Safety net: even if dead code elimination misses something, these
    // packages will be treated as absent rather than causing bundle errors.
    external: ["@napi-rs/canvas", "canvas"],
  },
]);
