/**
 * pdf-to-json-converter
 *
 * LIMITATIONS (by design):
 * - Optimized for simple, single-column PDFs (invoices, bills, forms)
 * - Will not perfectly reconstruct multi-column, heavily styled, or scanned PDFs
 * - Background removal is approximate; complex backgrounds may have artifacts
 * - Font reconstruction is best-effort; custom/embedded fonts may not match exactly
 */

import type {
  ParseOptions,
  ParsedPdfDocument,
  ParsedPage,
} from "./types.js";
import { Logger } from "./logger.js";
import { normalizeInput } from "./normalize-input.js";
import { extractNormalizedItems } from "./text-extraction.js";
import type { PdfJsTextContent } from "./text-extraction.js";
import { mergeIntoWords, groupIntoLines } from "./text-grouping.js";
import { renderPageToCanvas } from "./page-renderer.js";
import { removeTextFromCanvas } from "./background-generator.js";
import { canvasToDataURL, canvasToUint8Array } from "./canvas-factory.js";
import { loadPdfjs, isNodeEnv } from "./pdfjs-loader.js";

// ─── Browser worker configuration ─────────────────────────────────────────────

/**
 * Configure the pdf.js worker URL for browser environments.
 * Not needed in Node.js — the legacy build handles it automatically.
 * Call before parsePdfToJson() if you want a custom worker path.
 */
export async function configurePdfWorkerSrc(src: string): Promise<void> {
  const pdfjs = await loadPdfjs();
  pdfjs.GlobalWorkerOptions.workerSrc = src;
}

// ─── Main entry point ─────────────────────────────────────────────────────────

/**
 * Convert a PDF into a structured JSON representation.
 *
 * @param input  - PDF as Blob, Buffer, ArrayBuffer, or Uint8Array
 * @param options - Optional parse configuration
 * @returns ParsedPdfDocument with per-page background images and text lines
 */
async function parsePdfToJson(
  input: Blob | Buffer | ArrayBuffer | Uint8Array,
  options: ParseOptions = {}
): Promise<ParsedPdfDocument> {
  const {
    renderScale = 2,
    maxCanvasDimension = 4096,
    useJpegBackground = false,
    jpegQuality = 0.85,
    binaryBackground = false,
    debug = false,
    verbose = false,
    patchOpacity = 1.0,
    debugOutline = false,
    lineGroupingEpsilon,
  } = options;

  const logger = new Logger(verbose);

  // Load the correct pdfjs build for this environment
  const pdfjsLib = await loadPdfjs();

  logger.log("Normalizing input...");
  const data = await normalizeInput(input);

  logger.log("Loading PDF document...");
  const loadingTask = pdfjsLib.getDocument({
    data,
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
    // Suppress font glyph path warnings for standard Type1 fonts
    verbosity: 0,
    // Disable the web worker thread entirely in Node.js
    ...(isNodeEnv ? { disableWorker: true } : {}),
  } as Parameters<typeof pdfjsLib.getDocument>[0]);

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  logger.log(`PDF loaded: ${pageCount} page(s)`);

  const pages: ParsedPage[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    logger.group(`Page ${pageNum}/${pageCount}`);

    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const pageWidth = viewport.width;
    const pageHeight = viewport.height;
    const rotation = (viewport.rotation as number) ?? 0;

    logger.log(
      `  Dimensions: ${pageWidth.toFixed(0)}x${pageHeight.toFixed(0)} pts, rotation=${rotation}`
    );

    logger.log("  Rendering page to canvas...");
    const { canvas, ctx, scale } = await renderPageToCanvas(
      page,
      renderScale,
      maxCanvasDimension,
      logger
    );

    // ── Step 1: Extract text items ─────────────────────────────────────────
    logger.log("  Extracting text...");
    // Request full graphics state evaluation for colors. 
    // Types might not officially reflect includeColor, but pdfjs 4.x supports it inside the evaluator
    // @ts-ignore
    const textContent = (await page.getTextContent({ includeColor: true })) as PdfJsTextContent;
    const normalizedItems = extractNormalizedItems(textContent, pageHeight, logger, ctx as any, scale);
    logger.log(`  Extracted ${normalizedItems.length} text items`);

    // ── Step 2–4: Merge chars → words → lines ─────────────────────────────
    logger.log("  Merging into words...");
    const words = mergeIntoWords(normalizedItems, logger);

    logger.log("  Grouping into lines...");
    const textLines = groupIntoLines(words, lineGroupingEpsilon, logger);
    logger.log(`  Final: ${textLines.length} text lines`);

    // ── Background: render → patch text regions ───────────────────────────
    logger.log("  Removing text regions from canvas...");
    const patchRegions = removeTextFromCanvas(
      ctx,
      textLines,
      pageWidth,
      pageHeight,
      scale,
      patchOpacity,
      debugOutline,
      debug,
      logger
    );

    const uniform = patchRegions.filter((r) => r.type === "uniform").length;
    const semi = patchRegions.filter((r) => r.type === "semi-uniform").length;
    const complex = patchRegions.filter((r) => r.type === "complex").length;
    logger.log(
      `  Patched ${patchRegions.length} regions (uniform=${uniform} semi=${semi} complex=${complex})`
    );

    // ── Encode background image ───────────────────────────────────────────
    const format = useJpegBackground ? "jpeg" : "png";
    const backgroundData: string | Uint8Array = binaryBackground
      ? await canvasToUint8Array(canvas, format, jpegQuality)
      : await canvasToDataURL(canvas, format, jpegQuality);

    pages.push({
      width: pageWidth,
      height: pageHeight,
      rotation,
      background: { type: "image", data: backgroundData, format },
      texts: textLines,
    });

    logger.groupEnd();
    page.cleanup();
  }

  await pdfDoc.destroy();
  logger.log("Done.");

  return { meta: { pageCount }, pages };
}

// Named export (CJS: const { parsePdfToJson } = require('pdf-to-json-converter'))
export { parsePdfToJson };

// Default export (ESM: import parsePdfToJson from 'pdf-to-json-converter')
export default parsePdfToJson;

// Re-export all public types
export type {
  ParseOptions,
  ParsedPdfDocument,
  ParsedPage,
  TextLine,
  TextItem,
} from "./types.js";
