/**
 * pdfjs-loader.ts
 *
 * Loads the correct pdfjs-dist build for the current runtime:
 *
 *   Node.js  → pdfjs-dist/legacy/build/pdf.mjs
 *              Ships with workerSrc pre-configured to a bundled inline worker.
 *              No GlobalWorkerOptions setup needed.
 *
 *   Browser  → pdfjs-dist (standard build)
 *              Consumer must set workerSrc, or we default to the CDN worker.
 *
 * We avoid import.meta so the module is safe in both ESM and CJS output.
 */

import type * as PdfjsType from "pdfjs-dist";

export type PdfjsLib = typeof PdfjsType;

export const isNodeEnv: boolean =
  typeof window === "undefined" &&
  typeof process !== "undefined" &&
  process.versions != null &&
  process.versions.node != null;

let _cached: PdfjsLib | null = null;

export async function loadPdfjs(): Promise<PdfjsLib> {
  if (_cached) return _cached;

  if (isNodeEnv) {
    // The legacy build bundles the worker inline — no workerSrc needed.
    // We use a string concatenation trick to prevent bundlers (webpack/vite)
    // from statically analyzing and bundling this import.
    const legacyPkg = "pdfjs-dist/legacy/build/pdf" + ".mjs";
    try {
      _cached = (await import(legacyPkg)) as PdfjsLib;
    } catch {
      // Fallback if legacy path not available (unusual install)
      _cached = (await import("pdfjs-dist")) as PdfjsLib;
      // Silence the workerSrc error by pointing to the bundled worker file
      _cached.GlobalWorkerOptions.workerSrc = "";
    }
  } else {
    // Browser: standard build
    _cached = (await import("pdfjs-dist")) as PdfjsLib;
    if (!_cached.GlobalWorkerOptions.workerSrc) {
      _cached.GlobalWorkerOptions.workerSrc =
        `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${_cached.version}/pdf.worker.min.mjs`;
    }
  }

  return _cached;
}
