# 🗺️ pdf-to-json-converter — Future Planning & Technical Roadmap

> Deep analysis of existing flaws, architectural gaps, improvement opportunities,
> and future feature ideas — organized by priority and engineering difficulty.
>
> Author: Manish Gun | Last Updated: 2026

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Priority 1 — Critical Bugs & Correctness Flaws](#priority-1--critical-bugs--correctness-flaws)
3. [Priority 2 — Performance & Scalability Problems](#priority-2--performance--scalability-problems)
4. [Priority 3 — Architectural Weaknesses](#priority-3--architectural-weaknesses)
5. [Priority 4 — Missing Core Features](#priority-4--missing-core-features)
6. [Priority 5 — Developer Experience Gaps](#priority-5--developer-experience-gaps)
7. [Priority 6 — Advanced Future Features](#priority-6--advanced-future-features)
8. [Quick Wins (Low effort, High impact)](#quick-wins-low-effort-high-impact)
9. [Research Areas (No clear solution yet)](#research-areas-no-clear-solution-yet)
10. [Dependency Risks](#dependency-risks)

---

## Executive Summary

The library has a very solid architectural foundation — the dual-pipeline pixel-sampling approach is genuinely novel and correct. However, there are several real correctness bugs, performance ceilings, and missing features that currently limit its usability in production-grade applications. The most critical issues are around **color detection reliability** (false splits from anti-aliasing), **multi-page memory management** (no cleanup between pages), and **the fragile text grouping pipeline** (epsilon-based Y-clustering breaks on mixed-size documents). Below is a thorough breakdown, ordered by the real-world impact on developers using this library today.

---

## Priority 1 — Critical Bugs & Correctness Flaws

These are issues that cause **wrong or broken output** in real-world PDFs right now.

---

### 🔴 BUG-01: Color Quantization Causes False Text Splits

**File:** `src/text-extraction.ts` → `sampleTextColor()`

**The Problem:**

```typescript
// Current code
const quantize = (v: number) => Math.min(255, Math.max(0, Math.round(v / 16) * 16));
```

The color is quantized to 16-step chunks to prevent anti-aliasing noise from splitting same-color text. However, `256 / 16 = 16` possible values means two pixels that are `#f00000` and `#f01000` both correctly quantize to `#f00000`. But consider a PDF with a very dark grey `#121212` (near-black body text) vs pure `#000000` black headers. These quantize to `#100010` and `#000000` respectively — **they are treated as different colors**, causing every line-boundary between headers and body text to split into separate text lines even when they shouldn't.

More dangerously: on certain rendering environments (especially macOS with subpixel antialiasing), the same black glyph on a white background samples slightly differently at different font sizes, leading to body text being randomly split mid-paragraph.

**Evidence in Code:**

```typescript
// In text-grouping.ts — mergeIntoWords()
const sameColor = prev.color === curr.color; // String equality — tiny quantization diff = split
```

**Impact:** High. Every document with near-black text at mixed font sizes or on lightly colored backgrounds is affected.

**Fix:**

Replace string equality with a **Euclidean RGB distance tolerance check**:

```typescript
function colorsSimilar(c1: string, c2: string, tolerance = 32): boolean {
  const parse = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const [r1, g1, b1] = parse(c1);
  const [r2, g2, b2] = parse(c2);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2) <= tolerance;
}
```

Replace all `prev.color === curr.color` checks in `text-grouping.ts` with `colorsSimilar(prev.color, curr.color)`.

**Difficulty:** Easy (2–4 hours)

---

### 🔴 BUG-02: Y-Coordinate System Inversion Bug in Multi-Line Grouping

**File:** `src/text-grouping.ts` → `groupIntoLines()`

**The Problem:**

In `mergeIntoWords()`, the `y` value stored in each `Word` is:

```typescript
const minY = Math.min(...group.map((i) => i.y - i.height * 1.05));
```

This is the **top edge** of the bounding box in bottom-left coordinate space. But in `groupIntoLines()`, words are sorted by `.y` descending:

```typescript
const sorted = _.orderBy(words, ["y"], ["desc"]);
```

Since `.y` is the **top edge**, "descending" means largest Y first — which in bottom-left space means the **highest on the page** (correct). However the epsilon comparison:

```typescript
const yDiff = Math.abs(prev.y - curr.y);
const sameY = yDiff <= epsilon;
```

...is comparing the **top edges** of bounding boxes, not the baselines. If two words on the same line have different font sizes (e.g., a superscript footnote marker next to body text), their top edges can differ by the full height difference of the fonts, easily exceeding `epsilon` and splitting them onto separate lines when they are visually on the same line.

**Impact:** Medium-High. Any document with mixed font sizes within a single visual line (footnote markers, superscripts, inline icons, small-caps labels) will split incorrectly.

**Fix:**

Store **baseline Y** separately from bounding-box top Y in `Word`. Compare baselines instead of top edges:

```typescript
interface Word {
  // ... existing fields
  baselineY: number; // ADD: the actual baseline Y before ascender padding
}
```

In `flushWord()`:

```typescript
const baselineY = group[0].items[0].y; // raw item Y before padding
```

In `groupIntoLines()`:

```typescript
const yDiff = Math.abs(prev.baselineY - curr.baselineY);
```

**Difficulty:** Medium (4–6 hours, requires propagating `baselineY` through the pipeline)

---

### 🔴 BUG-03: pdfjs Document Not Properly Destroyed on Error

**File:** `src/index.ts` → `parsePdfToJson()`

**The Problem:**

```typescript
const pdfDoc = await loadingTask.promise;
// ... processing ...
await pdfDoc.destroy();
```

If **any exception** is thrown during page processing (e.g., a canvas rendering failure on page 3 of a 10-page document), `pdfDoc.destroy()` is never called. This leaks the PDF.js worker memory and internal document state. In server-side applications processing many PDFs, this causes a slow memory leak that eventually crashes the process.

**Impact:** High for server-side / long-running Node.js applications.

**Fix:**

```typescript
let pdfDoc: PDFDocumentProxy | null = null;
try {
  pdfDoc = await loadingTask.promise;
  // ... all processing ...
} finally {
  if (pdfDoc) await pdfDoc.destroy().catch(() => {});
}
```

**Difficulty:** Easy (30 minutes)

---

### 🔴 BUG-04: Canvas globalAlpha Never Reset Between Patches

**File:** `src/background-generator.ts` → `removeTextFromCanvas()`

**The Problem:**

```typescript
ctx.globalAlpha = patchOpacity;
patchUniform(ctx, rx, ry, rw, rh, bgColor);

if (debugOutline) {
  ctx.globalAlpha = 1.0; // Reset for outline
  ctx.strokeStyle = "rgba(255, 0, 0, 0.8)";
  ctx.strokeRect(rx, ry, rw, rh);
}
// ← globalAlpha is left at 1.0 here if debugOutline was true
// Next iteration: globalAlpha is still 1.0, but patchOpacity might be 0.5
```

When `debugOutline: true` AND `patchOpacity < 1.0`, the `globalAlpha` is set back to `1.0` for the debug stroke but **never reset back to `patchOpacity`** before the next loop iteration. The first patch applies at `patchOpacity`, but all subsequent patches apply at `1.0` (fully opaque), making `patchOpacity` a one-time effect only.

**Impact:** Medium. Affects all debugging workflows using `debugOutline: true` with non-default `patchOpacity`.

**Fix:**

```typescript
// At the TOP of each sub-region loop, always set globalAlpha
ctx.globalAlpha = patchOpacity;
patchUniform(ctx, rx, ry, rw, rh, bgColor);

if (debugOutline) {
  ctx.globalAlpha = 1.0;
  ctx.strokeRect(rx, ry, rw, rh);
  ctx.globalAlpha = patchOpacity; // RESTORE after debug stroke
}
```

**Difficulty:** Trivial (15 minutes)

---

### 🔴 BUG-05: pdfjs Module Singleton Breaks Tests & Hot Reload

**File:** `src/pdfjs-loader.ts`

**The Problem:**

```typescript
let _cached: PdfjsLib | null = null;

export async function loadPdfjs(): Promise<PdfjsLib> {
  if (_cached) return _cached;
  // ...
  _cached = ...;
  return _cached;
}
```

The pdfjs module is cached at the **module level** as a process-global singleton. This causes two real problems:

1. **Tests run in sequence share the same pdfjs instance.** If one test configures `workerSrc` to a test value, all subsequent tests in the same Vitest process inherit that configuration, leading to flaky, order-dependent tests.

2. **Next.js hot module replacement (HMR)** can cause the cached reference to point to a stale module version, leading to mysterious errors during development.

**Fix:**

Add a `resetPdfjsCache()` export for test isolation:

```typescript
export function resetPdfjsCache(): void {
  _cached = null;
  _canvasLoadAttempted = false;
  _createCanvas = null;
}
```

Use it in test `beforeEach`:

```typescript
import { resetPdfjsCache } from "../pdfjs-loader.js";
beforeEach(() => resetPdfjsCache());
```

**Difficulty:** Easy (1 hour)

---

### 🔴 BUG-06: Incorrect Background Sampling on Rotated Pages

**File:** `src/background-generator.ts` → `removeTextFromCanvas()`

**The Problem:**

When a PDF page has `rotation: 90` or `rotation: 270`, pdfjs-dist applies the rotation during canvas rendering. The rendered canvas is rotated. However, the text item coordinates are returned in the **unrotated PDF coordinate space**. The library's coordinate conversion in `text-extraction.ts` correctly converts Y from bottom-left to top-left, but **does not account for page rotation** when mapping text coordinates to canvas pixel coordinates.

Result: on 90° or 270° rotated pages, the pixel sampling region (for color detection) and the patch region (for background in-painting) are applied at the wrong position on the canvas.

**Impact:** Medium. Affects scanned documents, landscape PDFs, and mobile-captured documents.

**Fix:**

After rendering the page, detect `viewport.rotation` and apply the appropriate coordinate transform before sampling/patching:

```typescript
function applyRotationTransform(
  x: number,
  y: number,
  w: number,
  h: number,
  rotation: number,
  canvasW: number,
  canvasH: number,
): { x: number; y: number; w: number; h: number } {
  switch (rotation) {
    case 90:
      return { x: y, y: canvasW - x - w, w: h, h: w };
    case 180:
      return { x: canvasW - x - w, y: canvasH - y - h, w, h };
    case 270:
      return { x: canvasH - y - h, y: x, w: h, h: w };
    default:
      return { x, y, w, h };
  }
}
```

**Difficulty:** Medium-Hard (1–2 days, requires testing with rotated PDF fixtures)

---

## Priority 2 — Performance & Scalability Problems

These issues don't produce wrong output but significantly limit how the library can be used in production.

---

### 🟠 PERF-01: No Memory Cleanup Between Pages on Large Documents

**File:** `src/index.ts`

**The Problem:**

For a 50-page PDF processed at `renderScale: 2` on US Letter pages:

- Each page canvas = 1224 × 1584 px × 4 bytes/pixel = **~7.5 MB per page**
- All 50 canvases are created and remain in memory simultaneously (because we `await` each page serially but hold all results in the `pages[]` array before returning)
- Total memory for background images alone: **~375 MB** just in canvas buffers

There is also no explicit `canvas = null` after encoding the background, so the raw pixel buffer stays alive as long as the result object is in scope.

**Fix:**

1. Null out the canvas reference immediately after encoding:

```typescript
const backgroundData = binaryBackground ? await canvasToUint8Array(canvas, format, jpegQuality) : await canvasToDataURL(canvas, format, jpegQuality);

// Release canvas memory immediately
(canvas as any).width = 0;
(canvas as any).height = 0;
```

2. Add a streaming/callback API option so callers can process each page as it's ready instead of waiting for all pages:

```typescript
interface ParseOptions {
  onPage?: (page: ParsedPage, pageNumber: number) => void | Promise<void>;
}
```

**Difficulty:** Medium (4–8 hours)

---

### 🟠 PERF-02: Sequential Page Processing — No Parallelism

**File:** `src/index.ts`

**The Problem:**

```typescript
for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
  // All pages processed one-by-one
  const page = await pdfDoc.getPage(pageNum);
  // ...
}
```

Every page is processed completely before the next begins. On a modern multi-core machine with Node.js, this leaves all but one CPU core idle during processing.

**Fix Options:**

**Option A (Easy):** Configurable concurrency using `Promise.all` with batching:

```typescript
const CONCURRENCY = options.concurrency ?? 2;
const chunks = chunkArray(
  Array.from({ length: pageCount }, (_, i) => i + 1),
  CONCURRENCY,
);
for (const chunk of chunks) {
  const results = await Promise.all(chunk.map((n) => processPage(pdfDoc, n, options)));
  pages.push(...results);
}
```

**Option B (Hard):** True Worker Thread parallelism — spawn one worker per CPU core, each with its own pdfjs + canvas instance, distribute pages across workers.

**Difficulty:** Option A — Medium (1 day). Option B — Hard (3–5 days).

---

### 🟠 PERF-03: `getImageData` Called Once Per Text Item (N+1 Problem)

**File:** `src/text-extraction.ts` → `sampleTextColor()`

**The Problem:**

For a page with 300 text items, `ctx.getImageData()` is called **300 times individually**. Each call has a significant overhead because it copies pixel data from the GPU/canvas buffer into a new JavaScript `Uint8ClampedArray`. This is the single biggest performance bottleneck in the pipeline.

**Fix:**

Call `getImageData()` **once** for the entire page at the start of extraction, and pass the full-page pixel buffer to the sampling function. All per-item pixel reads then become simple array index lookups (O(1), zero GPU overhead):

```typescript
// In text-extraction.ts
export function extractNormalizedItems(
  textContent: PdfJsTextContent,
  pageHeight: number,
  logger: Logger,
  ctx?: CanvasRenderingContext2D,
  scale: number = 1,
  canvasWidth?: number,   // ADD
  canvasHeight?: number,  // ADD
  fullPagePixels?: Uint8ClampedArray  // ADD: pre-fetched full-page image data
): NormalizedItem[] {
```

```typescript
// In index.ts, after rendering:
const fullPageImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
const items = extractNormalizedItems(textContent, pageHeight, logger, ctx, scale, canvas.width, canvas.height, fullPageImageData.data);
```

**Estimated speedup:** 3–8× faster on dense text documents.

**Difficulty:** Medium (4–6 hours)

---

### 🟠 PERF-04: `splitLineIntoSubRegions` Sorts Items on Every Call

**File:** `src/background-generator.ts` → `splitLineIntoSubRegions()`

**The Problem:**

```typescript
const sorted = [...line.items].sort((a, b) => a.x - b.x);
```

This creates a new array and sorts it **every time** a line is patched — once per patch region, for every line on every page. Items should already be sorted left-to-right from the `groupIntoLines()` step.

**Fix:**

Guarantee sort order in `groupIntoLines()` and remove the redundant sort:

```typescript
// In text-grouping.ts, groupIntoLines():
const items: TextItem[] = _.orderBy(sortedGroup, ['x'], ['asc']).map(w => ({...}));
// Items are now guaranteed sorted. Remove sort in splitLineIntoSubRegions.
```

**Difficulty:** Trivial (30 minutes)

---

## Priority 3 — Architectural Weaknesses

These are design-level issues that limit how the library can grow or be integrated.

---

### 🟡 ARCH-01: No Streaming / Progressive Output API

The library is entirely batch-oriented: it returns nothing until all pages are completely processed. For a 100-page document, the user sees nothing for potentially 60+ seconds.

**What's needed:** A streaming API where each completed page is emitted via callback or async iterator:

```typescript
// Proposed API
for await (const page of parsePdfToJsonStream(file, options)) {
  console.log(`Page ${page.pageNumber} ready`);
  renderPage(page);
}
```

This is critical for any user-facing application where loading feedback matters.

**Difficulty:** Medium-Hard (1–2 days)

---

### 🟡 ARCH-02: No Public `TextLine` Coordinate Helper Utilities

The coordinate system (bottom-left PDF points vs. top-left CSS pixels) is a major source of confusion for library consumers. Every user who tries to render an editing overlay has to figure out the Y-flip formula themselves:

```typescript
// Users must figure this out themselves — it's not documented well enough
const cssTop = (page.height - line.y - line.height) * displayScale;
```

**What's needed:** Export a set of coordinate utility functions:

```typescript
export function toCssCoordinates(line: TextLine, page: ParsedPage, displayScale = 1) {
  return {
    left: line.x * displayScale,
    top: (page.height - line.y - line.height) * displayScale,
    width: line.width * displayScale,
    height: line.height * displayScale,
  };
}

export function toCanvasCoordinates(line: TextLine, page: ParsedPage, renderScale: number) {
  return {
    x: line.x * renderScale,
    y: line.y * renderScale, // already in canvas top-left space after extraction
    w: line.width * renderScale,
    h: line.height * renderScale,
  };
}
```

**Difficulty:** Easy (2–3 hours)

---

### 🟡 ARCH-03: Font Family Mapping is a Simple Static Dictionary

**File:** `src/text-grouping.ts` → `extractFontFamily()`

**The Problem:**

```typescript
const mappings: Record<string, string> = {
  TimesNewRoman: "Times New Roman",
  Helvetica: "Helvetica, Arial, sans-serif",
  // ... 8 entries total
};
return mappings[family] || family || "sans-serif";
```

Real-world PDFs use hundreds of font name variants. `"Arial-BoldMT"`, `"ArialMT"`, `"ArialNarrow"`, `"ArialBlack"` are all Arial but would fall through the mapping to `return family` — returning the raw PDF internal name as the CSS `fontFamily`, which is useless for rendering in a browser.

**Fix:**

Replace the static dictionary with a fuzzy matching approach using font name normalization + a larger canonical mapping:

```typescript
const CANONICAL_FONTS: Array<[RegExp, string]> = [
  [/arial/i, "Arial, sans-serif"],
  [/helvetica/i, "Helvetica, Arial, sans-serif"],
  [/times/i, "Times New Roman, serif"],
  [/courier/i, "Courier New, monospace"],
  [/georgia/i, "Georgia, serif"],
  [/verdana/i, "Verdana, sans-serif"],
  [/trebuchet/i, "Trebuchet MS, sans-serif"],
  [/palatino/i, "Palatino, serif"],
  [/garamond/i, "Garamond, serif"],
  [/bookman/i, "Bookman, serif"],
  [/comic.sans/i, "Comic Sans MS, cursive"],
  [/impact/i, "Impact, fantasy"],
  [/lucida/i, "Lucida Sans Unicode, sans-serif"],
  [/tahoma/i, "Tahoma, sans-serif"],
  [/calibri/i, "Calibri, sans-serif"],
  [/cambria/i, "Cambria, Georgia, serif"],
  [/roboto/i, "Roboto, sans-serif"],
  [/open.sans/i, "Open Sans, sans-serif"],
  [/lato/i, "Lato, sans-serif"],
  [/noto/i, "Noto Sans, sans-serif"],
];

function extractFontFamily(fontName: string): string {
  const stripped = fontName.replace(/^[A-Z]{6}\+/, "").replace(/[-,].*$/, "");
  for (const [pattern, css] of CANONICAL_FONTS) {
    if (pattern.test(stripped)) return css;
  }
  return `"${stripped}", sans-serif`; // Quote unknown names for CSS safety
}
```

**Difficulty:** Easy (2–3 hours)

---

### 🟡 ARCH-04: `fontWeight` and `fontStyle` Detection is Purely String-Based

**File:** `src/text-grouping.ts` → `groupIntoLines()`

**The Problem:**

```typescript
const fontLower = dominant.fontName.toLowerCase();
const fontWeight = fontLower.includes("bold") ? "bold" : "normal";
const fontStyle = fontLower.includes("italic") ? "italic" : "normal";
```

This only works if the PDF font name literally contains the word "bold" or "italic". Many PDFs use font names like `"g_d0_f1"` (as seen in the test output JSON) which encode zero information about weight or style. The result: all text in such PDFs is classified as `fontWeight: "normal", fontStyle: "normal"` regardless of its actual visual appearance.

**Fix:**

Cross-reference with the `pdfjs-dist` style object for that font name. pdfjs exposes `ascent`, `descent`, and sometimes font descriptor flags that encode bold/italic:

```typescript
// In text-extraction.ts, extractNormalizedItems():
const style = textContent.styles[item.fontName];
const isBold = style?.fontFamily?.toLowerCase().includes("bold") || item.fontName.toLowerCase().includes("bold");
const isItalic = style?.fontFamily?.toLowerCase().includes("italic") || item.fontName.toLowerCase().includes("italic");
```

Longer term: sample the rendered pixels to detect bold by measuring **stroke width** of a character glyph. Bold glyphs have significantly thicker strokes.

**Difficulty:** Easy short-term fix (1–2 hours). Pixel-based detection is Hard (2–3 days).

---

### 🟡 ARCH-05: No Way to Re-Run Extraction on Existing Canvas

The library always renders the PDF page to canvas AND extracts text. There is no API for:

- Re-extracting text with different options from an already-rendered page
- Passing in a pre-rendered canvas from outside (e.g., the user already rendered it for display)
- Separating the render step from the extraction step

This forces a full re-render (expensive) if a user wants to try different `lineGroupingEpsilon` or `debugOutline` settings.

**Fix:** Split into clearly separated async stages with a mid-pipeline state object:

```typescript
export async function renderPdfPage(input, pageNum, options): Promise<RenderedPageState>;
export async function extractTextFromRenderedPage(state: RenderedPageState, options): Promise<ParsedPage>;
// And the combined convenience function stays:
export async function parsePdfToJson(input, options): Promise<ParsedPdfDocument>;
```

**Difficulty:** Medium (1 day)

---

## Priority 4 — Missing Core Features

Features that users of a PDF parsing library will expect but currently don't exist.

---

### 🟢 FEAT-01: Image / Graphic Extraction

**What's Missing:**

The library only extracts text. PDFs frequently contain:

- Embedded raster images (logos, signatures, photos, charts)
- Vector graphics (borders, lines, shapes)
- Signatures and stamps

For a PDF editor, being able to know **where images are** and what they look like is essential. Currently the JSON output contains zero information about non-text elements.

**What to Build:**

```typescript
interface ParsedPage {
  texts: TextLine[];
  images: ImageElement[]; // ADD
  graphics: GraphicElement[]; // ADD (future)
}

interface ImageElement {
  x: number;
  y: number;
  width: number;
  height: number;
  data?: string; // base64 cropped image data (optional, for extraction mode)
  objectId?: string; // PDF object reference
}
```

pdfjs-dist exposes image objects via `page.getOperatorList()`. For each `OPS.paintImageXObject` operator, extract the image's position from the current transformation matrix and its dimensions.

**Difficulty:** Medium-Hard (2–3 days)

---

### 🟢 FEAT-02: Hyperlink / Annotation Extraction

**What's Missing:**

PDF annotations include clickable hyperlinks, form field annotations, highlights, comments/sticky notes. These are completely absent from the current output.

**What to Build:**

```typescript
const annotations = await page.getAnnotations();
// Returns: [{ subtype: 'Link', rect: [x1,y1,x2,y2], url: '...' }, ...]
```

pdfjs already exposes `page.getAnnotations()` — this is literally a one-day integration:

```typescript
interface ParsedPage {
  texts: TextLine[];
  annotations: AnnotationElement[]; // ADD
}

interface AnnotationElement {
  type: "link" | "highlight" | "note" | "widget" | "stamp" | string;
  x: number;
  y: number;
  width: number;
  height: number;
  url?: string; // for Link annotations
  color?: string; // for Highlight annotations
  contents?: string; // for Note/Comment annotations
}
```

**Difficulty:** Easy (4–8 hours) — pdfjs already does the heavy lifting.

---

### 🟢 FEAT-03: Form Field Detection & Classification

**What's Missing:**

PDFs can contain interactive AcroForm fields (text inputs, checkboxes, radio buttons, dropdowns, signature fields). These are invisible in the current output — a user trying to build a form-filling application has no way to identify them.

**What to Build:**

```typescript
interface FormField {
  type: "text" | "checkbox" | "radio" | "select" | "signature" | "button";
  name: string; // Field name from PDF
  value?: string; // Current/default value
  options?: string[]; // For select/radio fields
  x: number;
  y: number;
  width: number;
  height: number;
  required?: boolean;
  readOnly?: boolean;
  maxLength?: number;
}
```

pdfjs-dist exposes this via `page.getAnnotations({ intent: 'display' })` filtering for `subtype === 'Widget'`.

**Difficulty:** Medium (1–2 days)

---

### 🟢 FEAT-04: Page Thumbnail / Preview Generation

**What's Missing:**

A common use case is generating document previews or thumbnail images from PDFs. This library already renders the full page to canvas — generating a thumbnail is a trivial addition:

```typescript
interface ParseOptions {
  thumbnail?: {
    maxWidth: number;
    maxHeight: number;
    format?: "jpeg" | "png";
    quality?: number;
  };
}

interface ParsedPage {
  // ...existing fields
  thumbnail?: {
    data: string; // base64 data URI of the thumbnail
    width: number;
    height: number;
  };
}
```

**Difficulty:** Easy (2–3 hours)

---

### 🟢 FEAT-05: Multi-Page PDF Splitting / Single Page Targeting

**What's Missing:**

For large documents, users often only need specific pages. Currently, `parsePdfToJson` always processes ALL pages. For a 200-page legal document where you only need page 47, the library wastes time on 199 pages.

```typescript
interface ParseOptions {
  pages?: number | number[] | { from: number; to: number };
  // Examples:
  // pages: 1           — only page 1
  // pages: [1, 3, 7]   — pages 1, 3, and 7
  // pages: { from: 5, to: 10 } — pages 5 through 10
}
```

**Difficulty:** Easy (2–3 hours) — just add a filter condition in the page loop.

---

### 🟢 FEAT-06: Reading Direction Detection (RTL Support)

**What's Missing:**

Arabic, Hebrew, and Urdu PDFs write text right-to-left. The current text grouping pipeline sorts everything left-to-right (`_.orderBy(group, ['x'], ['asc'])`). RTL documents will have their word order completely reversed in the output `text` field.

**What to Build:**

```typescript
interface ParsedPage {
  direction: "ltr" | "rtl" | "mixed"; // ADD
}

// In groupIntoLines():
const isRTL = detectReadingDirection(sortedGroup);
const sortedItems = isRTL
  ? _.orderBy(sortedGroup, ["x"], ["desc"]) // Right to left
  : _.orderBy(sortedGroup, ["x"], ["asc"]); // Left to right
```

Detection can be done by checking if the majority of characters in extracted text fall in Unicode RTL ranges (U+0600–U+06FF for Arabic, U+0590–U+05FF for Hebrew).

**Difficulty:** Medium (1–2 days)

---

### 🟢 FEAT-07: Word-Level Confidence Scores

**What's Missing:**

The library produces a single `confidenceScore` per `TextLine`, but no per-word scores. For applications doing text correction or OCR validation, knowing which specific word within a line was uncertain is valuable.

**Difficulty:** Medium (1 day)

---

## Priority 5 — Developer Experience Gaps

Issues that make the library harder to use, debug, or integrate than it should be.

---

### 🔵 DX-01: No TypeScript Strict Export of `ParseOptions` Defaults

Developers using TypeScript can see the options type but cannot see what the default values are without reading source code. Export a `DEFAULT_PARSE_OPTIONS` constant:

```typescript
export const DEFAULT_PARSE_OPTIONS: Required<ParseOptions> = {
  renderScale: 2,
  maxCanvasDimension: 4096,
  useJpegBackground: false,
  jpegQuality: 0.85,
  binaryBackground: false,
  debug: false,
  verbose: false,
  patchOpacity: 1.0,
  debugOutline: false,
  lineGroupingEpsilon: 0, // 0 = auto-compute
};
```

**Difficulty:** Trivial (15 minutes)

---

### 🔵 DX-02: No Progress Callback

For large multi-page documents, there is no way for the caller to know how far along processing is. No progress bar, no percentage, nothing.

```typescript
interface ParseOptions {
  onProgress?: (progress: { page: number; totalPages: number; stage: "rendering" | "extracting" | "patching" | "encoding"; percent: number }) => void;
}
```

**Difficulty:** Easy (2–3 hours)

---

### 🔵 DX-03: Error Messages are Generic and Unhelpful

When the library fails (canvas not found, corrupted PDF, OOM), the errors thrown are either the raw pdfjs error messages or generic JS errors. Users get:

```
Error: Invalid PDF structure
```

Instead of:

```
pdf-to-json-converter: Failed to load PDF on page 1.
The file may be password-protected, corrupted, or not a valid PDF.
Original error: Invalid PDF structure (pdfjs)
```

**Fix:** Wrap all error throws in a custom `PdfParseError` class with structured fields:

```typescript
export class PdfParseError extends Error {
  constructor(
    message: string,
    public readonly code: "INVALID_PDF" | "PASSWORD_PROTECTED" | "CANVAS_UNAVAILABLE" | "PAGE_RENDER_FAILED" | "UNKNOWN",
    public readonly pageNumber?: number,
    public readonly cause?: Error,
  ) {
    super(message);
    this.name = "PdfParseError";
  }
}
```

**Difficulty:** Easy-Medium (3–5 hours)

---

### 🔵 DX-04: No Password-Protected PDF Handling

pdfjs-dist supports password-protected PDFs via a `password` option in `getDocument()`. The library currently passes no `password` option, so encrypted PDFs throw an opaque pdfjs error instead of prompting for a password.

```typescript
interface ParseOptions {
  password?: string;
}

// In index.ts:
const loadingTask = pdfjsLib.getDocument({
  data,
  password: options.password,
  // ...
});

loadingTask.onPassword = (updatePassword, reason) => {
  if (options.onPasswordRequired) {
    options.onPasswordRequired(updatePassword, reason);
  } else {
    throw new PdfParseError("PDF is password-protected", "PASSWORD_PROTECTED");
  }
};
```

**Difficulty:** Easy (2–3 hours)

---

### 🔵 DX-05: No Cancellation Support

Long-running PDF processing (large files) cannot be cancelled once started. For browser applications where the user might close a modal or navigate away, this means background work continues consuming CPU/memory with no way to stop it.

```typescript
interface ParseOptions {
  signal?: AbortSignal;
}

// Check signal.aborted before each page:
if (options.signal?.aborted) {
  throw new PdfParseError("Parsing was cancelled", "CANCELLED");
}
```

**Difficulty:** Easy-Medium (3–4 hours)

---

## Priority 6 — Advanced Future Features

Longer-term ideas that would significantly expand the library's scope and value.

---

### ⚡ ADV-01: OCR Bridge for Scanned PDFs

**The Gap:** Image-only PDFs (scanned documents, faxes, photos of documents) produce zero text output. This is the single biggest functional gap for real-world document processing.

**Proposed Integration:**

```typescript
interface ParseOptions {
  ocr?: {
    enabled: boolean;
    engine?: "tesseract" | "custom";
    language?: string; // 'eng', 'deu', 'fra', etc. (Tesseract language codes)
    customEngine?: (imageData: ImageData) => Promise<OCRResult[]>;
  };
}
```

When `ocr.enabled` is true and a page returns zero text items, pass the rendered canvas through Tesseract.js (or a user-supplied OCR engine) and merge the OCR output into the `texts[]` array. OCR results should be clearly marked with lower `confidenceScore` values.

**Difficulty:** Hard (3–5 days) — Tesseract.js is complex to bundle and configure.

---

### ⚡ ADV-02: Semantic Block Detection (Beyond Lines)

**The Gap:** The current output groups text into **lines** — horizontal runs of same-style text. A PDF editor needs higher-level structure: paragraphs, headings, tables, headers, footers, captions, page numbers.

**Proposed Output:**

```typescript
interface ParsedPage {
  texts: TextLine[];
  blocks: SemanticBlock[]; // Higher-level structure
}

interface SemanticBlock {
  type: "paragraph" | "heading" | "table" | "list" | "caption" | "page-number" | "header" | "footer";
  lines: TextLine[]; // The lines belonging to this block
  level?: number; // For headings: 1, 2, 3
  x: number;
  y: number;
  width: number;
  height: number;
}
```

This requires geometric clustering of text lines (identify groups of lines with consistent left margins and similar font sizes), plus heuristics like:

- Large font → likely a heading
- Near page top/bottom edge → likely header/footer
- Text following a consistent hanging-indent pattern → likely a list
- Grid-aligned text → likely a table

**Difficulty:** Very Hard (1–3 weeks). This is a research-level problem.

---

### ⚡ ADV-03: PDF Generation (Round-Trip Write-Back)

**The Gap:** The library currently reads PDFs. A natural complement would be writing modified text back into a PDF. After a user edits text in the overlay UI, the app needs to produce a new PDF with the changes applied.

Two approaches:

1. **Canvas-to-PDF rendering**: Flatten the edited canvas (background + new text rendered on top) into a PDF page. Quality is good but produces a rasterized PDF (no selectable text).

2. **PDF content stream modification**: Parse and modify the original PDF content stream, replacing text operators. Preserves selectability and searchability but is extremely complex (requires a full PDF content stream parser/writer).

**Difficulty:** Canvas approach — Hard (1–2 weeks). Stream modification — Very Hard (months).

---

### ⚡ ADV-04: Table Structure Detection

**The Gap:** The current pipeline extracts individual text lines but has no concept of tables. A `TextLine` spanning one cell of a table looks identical to a standalone label.

Detecting tables requires:

1. Identifying groups of text lines in a grid pattern (consistent column boundaries, consistent row Y-values)
2. Optionally detecting visible grid lines from the rendered canvas (horizontal/vertical line detection via Hough Transform or edge detection)
3. Mapping detected cells to a 2D matrix structure

**Output:**

```typescript
interface TableElement {
  x: number;
  y: number;
  width: number;
  height: number;
  rows: number;
  columns: number;
  cells: Array<{
    row: number;
    col: number;
    x: number;
    y: number;
    width: number;
    height: number;
    texts: TextLine[];
  }>;
}
```

**Difficulty:** Very Hard (2–4 weeks).

---

### ⚡ ADV-05: Font Metrics Reconstruction for Accurate Kerning

**The Gap:** The library uses `item.width` from pdfjs for text width. This is usually correct, but for custom-kerned text (common in designed PDFs, marketing materials, book covers), pdfjs may return imprecise widths. The result is overlapping or gapped bounding boxes between consecutive words.

True fix requires either:

1. Loading and using the actual embedded font file from the PDF to measure glyph advances
2. Using the Canvas `measureText()` API with the correct font loaded

**Difficulty:** Very Hard (weeks, requires font subsetting/loading).

---

## Quick Wins (Low effort, High impact)

These are changes that take < 4 hours but meaningfully improve the library:

| #     | What                                                         | Where                     | Time   |
| ----- | ------------------------------------------------------------ | ------------------------- | ------ |
| QW-01 | Fix `globalAlpha` reset bug (BUG-04)                         | `background-generator.ts` | 15 min |
| QW-02 | Add `try/finally` for `pdfDoc.destroy()` (BUG-03)            | `index.ts`                | 30 min |
| QW-03 | Export `DEFAULT_PARSE_OPTIONS`                               | `index.ts` / `types.ts`   | 15 min |
| QW-04 | Add `pages` option to target specific pages                  | `index.ts`                | 2 hrs  |
| QW-05 | Add `onProgress` callback                                    | `index.ts` / `types.ts`   | 2 hrs  |
| QW-06 | Expand font family mapping with regex (ARCH-03)              | `text-grouping.ts`        | 2 hrs  |
| QW-07 | Remove redundant sort in `splitLineIntoSubRegions` (PERF-04) | `background-generator.ts` | 30 min |
| QW-08 | Export `toCssCoordinates()` utility (ARCH-02)                | new `utils.ts`            | 2 hrs  |
| QW-09 | Add `resetPdfjsCache()` for test isolation (BUG-05)          | `pdfjs-loader.ts`         | 1 hr   |
| QW-10 | Add `signal?: AbortSignal` for cancellation                  | `index.ts` / `types.ts`   | 3 hrs  |
| QW-11 | Add annotation extraction using `page.getAnnotations()`      | `index.ts`                | 6 hrs  |
| QW-12 | Color distance tolerance in grouping (BUG-01)                | `text-grouping.ts`        | 3 hrs  |

---

## Research Areas (No clear solution yet)

These are problems where the right approach is genuinely unclear and require prototyping / experimentation:

| Area                     | Problem                                                                                                                              | Why It's Hard                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| **Gradient in-painting** | Background behind text is a gradient — solid fill leaves visible rectangles                                                          | Requires estimating gradient function from edge samples, not just average color |
| **Ligatures**            | Some fonts render "fi", "fl" as single glyphs — pdfjs returns them as single items with combined width                               | No reliable way to detect and split ligatures without the font's glyph table    |
| **Vertical CJK text**    | Vertical Japanese/Chinese text (written top-to-bottom) uses completely different axis conventions                                    | Text clustering algorithms assume horizontal baselines                          |
| **Hyphenated words**     | Words split across lines by hyphens are two separate text items — no heuristic reliably reconnects them                              | Requires language-aware hyphenation dictionary                                  |
| **Embedded SVG/Canvas**  | Some PDFs embed entire vector illustrations as PDF operator streams — distinguishing from text requires full operator stream parsing | Extremely complex; essentially reimplementing a PDF renderer                    |

---

## Dependency Risks

| Dependency        | Risk                                                                                                                           | Mitigation                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pdfjs-dist`      | Major API breaking changes between versions (v3→v4 had many). Locked to `^4.4.168`.                                            | Pin exact version in library. Consider wrapping the entire pdfjs API surface in an adapter layer so upgrades only touch one file.                                               |
| `@napi-rs/canvas` | Prebuilt binaries may not be available for new Node.js versions on release day. ARM/RISC-V support is incomplete.              | Test against Node.js release candidates. Maintain `canvas` as a documented fallback.                                                                                            |
| `lodash`          | Heavy dependency (~70 KB) for operations that could use native Array methods.                                                  | Consider replacing with native `Array.prototype.sort()`, `Math.min/max`, and simple loops. This would remove the only non-dev runtime dependency (other than pdfjs and canvas). |
| `tinycolor2`      | Currently only used for... nothing visible in the current codebase (it's in package.json but not imported in any source file). | **Remove it** — it's dead weight.                                                                                                                                               |

> **Note on `tinycolor2`:** Searching all source files (`src/`), `tinycolor2` is listed in `package.json` dependencies but is **never imported** in any source file. It should be removed immediately. It adds unnecessary install size and is a potential security surface.

---

## Suggested Version Milestones

### v1.1.0 — Stability & Bug Fixes

- Fix BUG-01 (color tolerance), BUG-03 (memory leak), BUG-04 (globalAlpha)
- Fix PERF-04 (redundant sort)
- Remove unused `tinycolor2` dependency
- Export `DEFAULT_PARSE_OPTIONS` and coordinate utilities
- Add `pages` targeting option
- Add `onProgress` callback

### v1.2.0 — Performance

- Implement PERF-03 (single `getImageData` per page)
- Implement PERF-01 (canvas cleanup after encoding)
- Add configurable concurrency (PERF-02, Option A)
- Add `signal` cancellation support

### v1.3.0 — Feature Completeness

- Add annotation / hyperlink extraction (FEAT-02)
- Add form field detection (FEAT-03)
- Add thumbnail generation (FEAT-04)
- Expand font family mapping (ARCH-03)
- Fix fontWeight/fontStyle detection (ARCH-04)

### v2.0.0 — Semantic Understanding

- Add image extraction (FEAT-01)
- Add RTL reading direction support (FEAT-06)
- Add baseline-based Y grouping (BUG-02)
- Add streaming/progressive output API (ARCH-01)
- Introduce split render/extract API (ARCH-05)
- Semantic block detection — paragraphs, headings (ADV-02)

### v3.0.0 — Write Support

- OCR bridge for scanned PDFs (ADV-01)
- Table structure detection (ADV-04)
- PDF write-back (canvas flatten approach) (ADV-03)

---

_This document reflects analysis of the source code as of the current repository state._  
_All difficulty estimates assume a single experienced developer familiar with the codebase._  
_"Easy" = < 1 day. "Medium" = 1–3 days. "Hard" = 1–2 weeks. "Very Hard" = weeks to months._
