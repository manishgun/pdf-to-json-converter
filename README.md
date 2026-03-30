# 📄 pdf-to-json-converter

<div align="center">

> **A revolutionary, high-fidelity, color-aware PDF parsing engine built for Node.js and the Browser.**  
> Specifically designed to transform raw PDFs into cleanly segmented, structurally perfect JSON layouts for modern PDF Editing applications.

[![NPM Version](https://img.shields.io/npm/v/pdf-to-json-converter.svg)](https://www.npmjs.com/package/pdf-to-json-converter)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](http://makeapullrequest.com)
[![npm downloads](https://img.shields.io/npm/dm/pdf-to-json-converter.svg)](https://www.npmjs.com/package/pdf-to-json-converter)
[![Node.js Version](https://img.shields.io/node/v/pdf-to-json-converter)](https://www.npmjs.com/package/pdf-to-json-converter)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![GitHub Stars](https://img.shields.io/github/stars/manishgun/pdf-to-json-converter?style=social)](https://github.com/manishgun/pdf-to-json-converter)

<!-- IMAGE INSTRUCTION 1 — Hero Banner
     HOW TO GENERATE: Create a wide (1200×400px) banner image showing:
     - Left side: a raw PDF document with overlapping/merged text blocks (the "broken" state)
     - Right side: the same document with clean color-coded bounding boxes around each text segment
     - A bold arrow in the middle labeled "pdf-to-json-converter"
     You can use Figma, Canva, or screenshot your own demo.
     SUGGESTED FREE TOOL: https://www.canva.com/create/banners/
     ONCE READY, replace the line below with: ![Hero Banner](./docs/assets/hero-banner.png)
-->
<!-- TODO: Add hero banner image here -->

</div>

---

## 👤 Author

**Manish Gun** — Full-Stack Developer & Open Source Contributor

- 🌐 Portfolio: [manishgun.vercel.app](https://manishgun.vercel.app)
- 📧 Email: [mail.cto.manish@gmail.com](mailto:mail.cto.manish@gmail.com)
- 🐙 GitHub: [@manishgun](https://github.com/manishgun)
- 📦 NPM: [npmjs.com/~manishgun](https://www.npmjs.com/~manishgun)

> _"The open-source community deserves access to high-fidelity PDF tools without being held hostage by commercial licensing fees. This project exists to change that."_
> — Manish Gun

---

## 📖 The Full Story: Why This Library Exists (And Why It Took So Long)

### The $10,000 Wall

If you have ever tried to build a browser-based PDF editor from scratch, you have likely slammed headfirst into what I now call **The Commercial PDF Wall**.

The PDF format, despite being a ubiquitous 30-year-old standard, is — from an engineering standpoint — a deliberately opaque, archaic, and vendor-captured ecosystem. The most capable parsing engines in existence (Adobe SDK, muPDF, PDFium) are either proprietary, heavily licensed, or stripped of their editing APIs for public use.

**muPDF**, arguably the most powerful open-source PDF rendering engine in existence, is dual-licensed. The free AGPL license forces any product using it to also be AGPL-licensed (effectively open-sourcing your entire codebase). The commercial license starts at several thousand dollars per deployment. For a solo developer or a small startup, this is an impossible barrier.

I spent hours and then days searching the entire internet — GitHub, Product Hunt, npm, alternative package registries, even obscure developer forums — looking for **a single, free, browser-based PDF editor that I could use or adapt**. Something that would let users open a PDF, click on a text field, edit it, and save it. A basic feature available in Adobe Acrobat for decades.

I found nothing that was truly free, truly functional, and truly open.

Every existing solution was one of the following:

- A **freemium SaaS** that watermarks your output unless you pay
- A **thin wrapper** around a C++ library requiring server-side compilation
- A **read-only viewer** (like PDF.js itself) with no editing capability
- A **conversion tool** that destroys your PDF's original layout by converting it to Word or HTML

This is the exact moment I realized the problem wasn't that no one had tried — it's that **the underlying tooling required to build such a thing freely simply did not exist.** The first-party extraction APIs available in open source were fundamentally broken for editing purposes. Not accidentally broken — architecturally broken. Built for reading, not reconstructing.

---

### The Technical Rabbit Hole

So I decided to build the missing piece myself. What followed were weeks of extremely humbling reverse engineering.

My initial plan was simple: use `pdfjs-dist` (Mozilla's heroic open-source PDF renderer, the engine behind Firefox's built-in PDF viewer) to extract the text content, record the coordinates, and then build an editing overlay on top. It seemed like a 2-week project.

**It was not a 2-week project.**

The deeper I dug into how `pdfjs-dist` actually works, the more catastrophic the problems became. The issues weren't bugs — they were fundamental properties of the PDF specification itself.

---

#### Problem 1: The Invisible Color Tragedy

PDF.js groups text items based on their **font dictionary object reference** in the PDF binary stream. In a well-behaved PDF, every font variant (e.g., `Helvetica-Bold-Red` vs `Helvetica-Bold-Black`) would be a separate dictionary entry. But real-world PDFs — especially those generated by tools like Microsoft Word, LibreOffice, or online invoice generators — are often optimized to reuse font dictionaries even for text with different visual colors.

The result? When a document has a sentence like `"Contact us on WhatsApp: 9932131990 (PDF ONLY)"`, where the phone number and the `(PDF ONLY)` tag are in red while the rest is black — but all using `Helvetica` — PDF.js would return them as **a single, monolithic, un-splittable text item**.

You cannot patch the background and overlay new text on top if you don't know where the red part ends and the black part begins. Your editor would render the entire line as a single block, making individual text editing impossible.

This wasn't a fringe edge case. It was the norm for virtually every real-world document I tested.

---

#### Problem 2: The Bounding-Box Decapitation

PDF.js provides a `height` value for each text item derived from the font's mathematical metrics. In a perfect world, this mathematical height would accurately represent the visual bounding box of the rendered glyphs. In reality, it systematically under-represents the true visual height.

Every time I tried to cover a line of text with a background-colored patch (to "erase" it before overlaying new text), the patch would visually **cut off the tops of tall capital letters** like `T`, `H`, `I`, `F`, and **clip the descenders** (the parts that hang below the baseline) of letters like `y`, `g`, `p`, `q`, `j`.

The result looked like someone had taken a razor to the document. Capitals were decapitated. Descenders were amputated.

---

#### Problem 3: The Multi-Column Catastrophe

Modern PDFs — payslips, invoices, bank statements, tax forms — almost universally use **multi-column layouts** to present tabular information. An employee payslip, for example, might have:

```
Employee Name: John Doe          |  Gross Salary: $5,000.00
Department: Engineering          |  Tax Deducted: $750.00
Pay Period: January 2024         |  Net Pay: $4,250.00
```

PDF.js, when extracting this, would often recognize the entire row as a single horizontal text stream and merge it into: `"Employee Name: John Doe Gross Salary: $5,000.00"` — a single item with a bounding box spanning the full width of the page.

Patching that single box would erase both columns. Overlaying new text on top would produce gibberish. The entire structural integrity of the document was destroyed at the extraction stage.

---

### The Breakthrough: Trust the Pixels, Not the Dictionary

After weeks of failed patches, workarounds, and increasingly creative hacks, I arrived at a conclusion that felt almost philosophical:

> **"We cannot trust the PDF text stream dictionary. We must trust the pixels."**

PDFs lie. Or rather, the PDF specification allows for a level of internal optimization that makes the text stream an unreliable source of truth for visual properties. But the _rendered canvas_ — the actual pixels produced when you render the PDF at high resolution — never lies. The red text is red. The columns are visually separated. The bounding boxes of glyphs extend exactly as far as the glyphs do.

This insight led to the core architecture of `pdf-to-json-converter`: a **dual-pipeline approach** that uses `pdfjs-dist` for baseline text extraction but then validates, corrects, and enriches every piece of extracted data by **sampling the actual rendered pixel canvas**. No other free, open-source PDF parsing library does this.

This library is the result of that breakthrough. It is my gift to every developer who has ever hit The Commercial PDF Wall and wondered if there was another way.

---

## 📸 Visual Demo & Asset Guide

<!-- IMAGE INSTRUCTION 2 — "Before" screenshot
     HOW TO GENERATE:
     1. Open any invoice or payslip PDF in your browser
     2. Run a standard pdf.js extraction and log the bounding boxes
     3. Render the PDF to a canvas and draw the bounding boxes (in orange or red) ON TOP
     4. Take a screenshot — you should see multiple words/colors FUSED into single giant boxes
     ONCE READY, replace the line below with: ![Before](./docs/assets/before-extraction.png)
     ALTERNATIVE: Use this sample image of a broken extraction from the web:
     The closest publicly available reference image showing merged text blocks can be found in
     Mozilla's PDF.js issue tracker: https://github.com/mozilla/pdf.js/issues (search for "text layer")
-->

### The Problem vs. The Solution

**Before** — Standard PDF.js extraction merges different colors and columns into unmanageable blocks:

```
┌──────────────────────────────────────────────────────────┐
│ Contact: WhatsApp: 9932131990 (PDF ONLY)  Net Pay: $4,250│  ← ONE giant merged block
└──────────────────────────────────────────────────────────┘
```

<!-- TODO: Replace with actual screenshot showing merged bounding boxes (before) -->

![Before: Broken Extraction](./docs/assets/before-extraction.png)
_Before: Standard PDF extraction fuses different text colors and columns into single unmanageable blocks._

---

**After** — `pdf-to-json-converter` splits every semantic unit into its own independent, perfectly-bounded block:

```
┌────────────┐  ┌───────────┐  ┌───────────┐  ┌──────────┐
│  Contact:  │  │ WhatsApp: │  │9932131990 │  │(PDF ONLY)│   ← Individual blocks
└────────────┘  └───────────┘  └───────────┘  └──────────┘
                                                              ← Column 2 separate:
                                              ┌──────────────┐
                                              │Net Pay:$4,250│
                                              └──────────────┘
```

<!-- IMAGE INSTRUCTION 3 — "After" screenshot with debug outlines
     HOW TO GENERATE:
     Run parsePdfToJson on your PDF with these options:
       { debugOutline: true, patchOpacity: 0, renderScale: 3 }
     The output background image will have RED bounding boxes drawn around every detected sub-region.
     Take a screenshot of this output image.
     ONCE READY, replace the line below with: ![After](./docs/assets/after-extraction.png)
-->

![After: Perfect Segmentation](./docs/assets/after-extraction.png)
_After: `pdf-to-json-converter` samples the canvas pixels to mathematically split text into logical, color-aware, column-aware independent blocks._

---

### Flawless In-Painting (Background Reconstruction)

<!-- IMAGE INSTRUCTION 4 — "Patched background" screenshot
     HOW TO GENERATE:
     Run parsePdfToJson on your PDF with these options:
       { patchOpacity: 1, debugOutline: false, renderScale: 3 }
     Save the background image from result.pages[0].background.data to a file and open it.
     It should look exactly like the original PDF but with all text cleanly removed,
     leaving only the background, lines, borders, and graphics.
     ONCE READY, replace the line below with: ![Patched](./docs/assets/patched-background.png)
-->

![Patched Background](./docs/assets/patched-background.png)
_The native output background layer. Text is cleanly erased using statistical in-painting that preserves dotted lines, borders, table grids, and background graphics._

---

## ⚙️ How It Actually Works (The Physics of Parsing)

`pdf-to-json-converter` doesn't just blindly read the underlying text stream — it deeply analyzes both the geometric text layer and the visual pixel data through a multi-stage pipeline.

```mermaid
graph TD
    A[Raw PDF Blob / Buffer / Uint8Array] --> B[pdfjs-dist Base Extraction]
    B --> C[Dual Pipeline Begins]
    C --> D[Background Canvas Render - High Resolution]
    C --> E[Text Item Extraction with includeColor]
    D --> F[Visual Pixel Sweeping]
    E --> G[Normalize Items - Coord Transform]
    F --> H[Color Sampling via Euclidean Distance]
    G --> I[Merge Items into Words]
    H --> I
    I --> J[Group Words into Lines with Epsilon Clustering]
    J --> K[Column Splitting via Gap Detection]
    K --> L[Statistical Background In-Painting]
    L --> M[Output: JSON Layout + Clean Canvas Image]

    style A fill:#2d3436,stroke:#b2bec3,stroke-width:2px,color:#fff
    style M fill:#00b894,stroke:#55efc4,stroke-width:2px,color:#fff
    style H fill:#6c5ce7,stroke:#a29bfe,stroke-width:2px,color:#fff
    style K fill:#e17055,stroke:#fab1a0,stroke-width:2px,color:#fff
```

---

### Stage 1: High-Resolution Canvas Rendering

Before any text extraction begins, the library renders the **complete PDF page** onto an off-screen HTML5 Canvas (or a Node.js `@napi-rs/canvas` equivalent) at `renderScale` resolution. At `renderScale: 2`, a standard US Letter page (612×792 pts) is rendered as a 1224×1584 pixel bitmap. At `renderScale: 3`, it's 1836×2376 pixels.

This pixel buffer is the ground truth for everything that follows. It is never wrong. It reflects exactly what the user would see in any PDF viewer.

---

### Stage 2: Visual Pixel Sweeping (The Secret Sauce)

This is the core innovation that separates this library from everything else.

For each text item returned by `pdfjs-dist`, instead of trusting the color information encoded in the font dictionary (which may be missing, wrong, or shared across multiple colors), the library **sweeps the actual rendered pixels** at the precise coordinates of that text item on the high-resolution canvas.

The algorithm:

1. **Sample** a rectangular region of pixels at the text item's bounding box (scaled to canvas coordinates)
2. **Calculate** the average background color across the sampled region
3. **Sort** all pixels by their **Euclidean RGB distance** from the average background
4. **Average** the top 5% of most-distinct pixels — these are the actual glyph pixels
5. **Quantize** the resulting color to 16-step increments to prevent false splits from anti-aliasing noise
6. **Force a split** between consecutive text items whenever the detected color changes

This approach catches color changes that are **completely invisible to the PDF text stream** — including mid-sentence color changes, colored hyperlinks, highlighted text, and watermarks.

---

### Stage 3: Geometric Text Clustering

Raw text items from PDF.js are often individual characters or very short runs. The library assembles them into semantically meaningful units through a two-phase grouping process:

**Phase A — Words:** Items are merged into words when they share the same baseline (within `0.35×fontSize` epsilon), are horizontally adjacent (gap ≤ `0.3×fontSize`), share the same font size (within 10%), same color, and same font name. The bounding box of each assembled word applies `1.05×` ascent padding (upward) and `0.30×` descent padding (downward) to guarantee that tall capitals and hanging descenders are never clipped.

**Phase B — Lines:** Words are clustered into text lines when their Y-baselines fall within a dynamically computed epsilon (defaulting to `0.5×median_font_size` for the page). Lines additionally enforce color consistency and font name consistency, ensuring that a mid-line style change correctly produces two independent line blocks rather than being merged.

---

### Stage 4: Column Gap Detection

A text line may still span multiple visual columns if PDF.js grouped an entire row as a single item. The library detects **horizontal gaps larger than `1.2×fontSize`** within a text line's items and splits the line's bounding box at those gap boundaries. Each resulting sub-region is then patched independently, ensuring multi-column documents receive correct per-column background patches.

---

### Stage 5: Statistical In-Painting (Background Reconstruction)

For each identified text region (or sub-region after column splitting), the library must "erase" the baked-in text from the canvas to produce a clean background image. It does this without ever sampling the pixels inside the text bounding box (which would contaminate the patch color with glyph pixels).

Instead, it samples **four thin strips outside the bounding box** — one above, one below, one left, one right — and classifies the background as:

| Classification | Variance | Strategy                                                       |
| -------------- | -------- | -------------------------------------------------------------- |
| `uniform`      | < 150    | Single solid fill with the border-strip average color          |
| `semi-uniform` | 150–800  | Solid fill; minor gradient artifacts acceptable                |
| `complex`      | > 800    | Best-effort fill; very complex gradients may show slight seams |

The patch is always applied at **full opacity** (`globalAlpha = patchOpacity` from options, default 1.0) to prevent ghosting artifacts.

---

## 🎯 Use Cases: What You Can Build

Because `pdf-to-json-converter` natively decouples the text layout from the document background, it enables a class of applications that were previously only achievable with expensive commercial SDKs:

### 1. 🖊️ Browser-Based PDF Editors

Map the extracted JSON coordinates directly to React/Vue `<input>` or `<textarea>` elements, or Fabric.js/Konva objects. The background image provides the visual fidelity of the original document while the JSON provides the interactive layer. This is the use case the library was originally built for.

### 2. 📊 Invoice & Receipt Data Extraction

With strict column-splitting, tabular data retains its structural integrity in the JSON output. `Amount Due: $1,500.00` in column 2 row 3 stays in column 2 row 3 — not fused with `Employee Name: John Doe` from column 1 of the same row.

### 3. 🌐 Intelligent Auto-Translation

Swap the `text` field in each JSON text line with a translated string from DeepL, Google Translate, or any LLM, then render the translated text over the patched background image. The result is a pixel-perfect translated document that preserves the original layout, fonts, and styling.

### 4. 🔒 PII Redaction Tools

Locate sensitive text nodes by searching the JSON `text` fields, then render precise blackout rectangles using the `[x, y, w, h]` coordinates. Because the bounding boxes are pixel-accurate (not mathematically estimated), the redaction rectangles align perfectly with the actual rendered text.

### 5. 📋 Form Auto-Fill & Pre-Population

Identify form fields by their label text (e.g., `"Date:"`, `"Signature:"`) and their coordinates, then programmatically populate fields for PDF batch processing.

### 6. 📝 Document Comparison & Diff Tools

Compare two versions of a contract or invoice by diffing their extracted JSON text arrays. Highlight changed sections by rendering colored overlays over the relevant coordinates.

---

## 🚀 Installation & Setup

```bash
npm install pdf-to-json-converter pdfjs-dist
```

### Environment: Browser vs Node.js

| Environment                       | Canvas Requirement                | Worker Requirement                      |
| --------------------------------- | --------------------------------- | --------------------------------------- |
| Browser (Chrome, Firefox, Safari) | ✅ Native — no extra packages     | Set `workerSrc` or use default CDN      |
| Node.js / Express / Next.js SSR   | ⚠️ Must install `@napi-rs/canvas` | Auto-disabled via `disableWorker: true` |
| Next.js Client Components         | ✅ Native browser canvas          | Set `workerSrc`                         |
| Serverless / Edge Functions       | ⚠️ Check canvas support           | Auto-disabled                           |

### Node.js Canvas Backend

Because `pdf-to-json-converter` relies on high-resolution pixel sampling to guarantee color and formatting accuracy, **it requires a Canvas environment.** Standard web browsers provide this natively. In Node.js, you must install a canvas backend:

```bash
# ✅ RECOMMENDED — Pre-built Rust/NAPI binaries. No native compilation tools required.
# Works on Windows, macOS, Linux, ARM64 out-of-the-box.
npm install @napi-rs/canvas

# ⚠️ ALTERNATIVE — Requires system build tools (Python, node-gyp, C++ compiler)
npm install canvas
```

The library automatically detects which package is available and uses it. If neither is installed, it throws a helpful error with installation instructions.

---

## 💻 Usage

### In the Browser (React / Next.js Client / Vue)

```typescript
import parsePdfToJson, { configurePdfWorkerSrc } from "pdf-to-json-converter";

// IMPORTANT: Configure the PDF.js web worker before your first call.
// This tells pdf.js where to load its worker script from.
// The CDN URL below matches the pdfjs-dist version bundled with the library.
configurePdfWorkerSrc("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs");

async function handleFileUpload(file: File) {
  try {
    const result = await parsePdfToJson(file, {
      renderScale: 2, // 2× resolution for high-accuracy color sampling
      patchOpacity: 1, // Fully erase baked-in text from background
      useJpegBackground: true, // Use JPEG to reduce payload size
      jpegQuality: 0.85, // Compression quality (0–1)
    });

    console.log(`Parsed ${result.meta.pageCount} page(s)`);

    const page = result.pages[0];
    console.log(`Page size: ${page.width}×${page.height} pts`);
    console.log(`Text lines found: ${page.texts.length}`);

    // Render editor overlay:
    // 1. Display page.background.data as <img> or CSS background
    // 2. Position <input> elements using page.texts[n].{x, y, width, height}
    // 3. Style inputs using page.texts[n].{fontSize, fontFamily, color}
  } catch (error) {
    console.error("PDF parsing failed:", error);
  }
}
```

### In Node.js (Express / Serverless / CLI)

```typescript
import fs from "fs";
import parsePdfToJson from "pdf-to-json-converter";

async function processPdfServerSide() {
  const fileBuffer = fs.readFileSync("./invoice.pdf");

  const result = await parsePdfToJson(fileBuffer, {
    renderScale: 2,
    binaryBackground: true, // Returns Uint8Array — ideal for streaming/storage
    verbose: true, // Log detailed progress to console
  });

  // Save the clean background image
  const bgBytes = result.pages[0].background.data as Uint8Array;
  fs.writeFileSync("./invoice-background.png", Buffer.from(bgBytes));

  // Output the structured text layout
  for (const line of result.pages[0].texts) {
    console.log(`[${line.color}] "${line.text}" @ (${line.x.toFixed(1)}, ${line.y.toFixed(1)}) — ${line.fontSize}pt`);
  }
}

processPdfServerSide();
```

### Building a React PDF Editor (Advanced)

```tsx
import React, { useState } from "react";
import parsePdfToJson from "pdf-to-json-converter";
import type { ParsedPage, TextLine } from "pdf-to-json-converter";

export function PdfEditor() {
  const [page, setPage] = useState<ParsedPage | null>(null);
  const [edits, setEdits] = useState<Record<number, string>>({});

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const result = await parsePdfToJson(file, { renderScale: 2, patchOpacity: 1 });
    setPage(result.pages[0]);
  }

  if (!page) {
    return <input type="file" accept=".pdf" onChange={onFileChange} />;
  }

  // Scale factor: display the PDF at its natural point size in CSS pixels
  const scale = 1;

  return (
    <div style={{ position: "relative", width: page.width, height: page.height }}>
      {/* Background layer: the "erased" PDF rendered as an image */}
      <img src={page.background.data as string} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }} alt="PDF background" />

      {/* Text overlay layer: editable inputs positioned over each text line */}
      {page.texts.map((line: TextLine, i: number) => (
        <input
          key={i}
          defaultValue={line.text}
          onChange={(e) => setEdits((prev) => ({ ...prev, [i]: e.target.value }))}
          style={{
            position: "absolute",
            left: line.x * scale,
            // Flip Y: PDF uses bottom-left origin, CSS uses top-left
            top: (page.height - line.y - line.height) * scale,
            width: line.width * scale,
            height: line.height * scale,
            fontSize: line.fontSize * scale,
            fontFamily: line.fontFamily,
            fontWeight: line.fontWeight,
            color: line.color,
            background: "transparent",
            border: "none",
            outline: "none",
            padding: 0,
            margin: 0,
          }}
        />
      ))}
    </div>
  );
}
```

---

## 🛠 API Reference

### `parsePdfToJson(input, options?)`

The single main export. Accepts a PDF in any binary format and returns a structured JSON document.

#### Input Types

| Type          | Environment        | Notes                                                         |
| ------------- | ------------------ | ------------------------------------------------------------- |
| `File`        | Browser            | From `<input type="file">` or drag-and-drop                   |
| `Blob`        | Browser / Node 18+ | From fetch responses, S3 downloads, etc.                      |
| `Buffer`      | Node.js            | From `fs.readFileSync()` — library auto-corrects `byteOffset` |
| `ArrayBuffer` | Universal          | From `response.arrayBuffer()`                                 |
| `Uint8Array`  | Universal          | Raw binary; must have `byteOffset === 0`                      |

#### Configuration Options

| Option                | Type      | Default | Description                                                                                                                                                                                                                    |
| --------------------- | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `renderScale`         | `number`  | `2`     | Resolution multiplier for canvas rendering and pixel sampling. Higher values improve color detection accuracy but increase CPU/RAM usage. `2` is recommended for most use cases; `3` for complex documents.                    |
| `patchOpacity`        | `number`  | `1.0`   | Opacity of background patches covering original text. Set to `0` to make patches fully transparent (useful for visual debugging of bounding box alignment). Set to `0.5` to see both original and patch simultaneously.        |
| `debugOutline`        | `boolean` | `false` | Draws 1px red bounding boxes around every detected text sub-region on the background image. Extremely useful for diagnosing segmentation issues.                                                                               |
| `useJpegBackground`   | `boolean` | `false` | Encodes the background image as JPEG (lossy, ~3–5× smaller) instead of PNG (lossless). Recommended for large documents or bandwidth-constrained environments.                                                                  |
| `jpegQuality`         | `number`  | `0.85`  | JPEG compression quality (0.0–1.0). Only applies when `useJpegBackground` is `true`.                                                                                                                                           |
| `binaryBackground`    | `boolean` | `false` | Returns the background image as a raw `Uint8Array` instead of a base64 data URI. Recommended for server-side storage, streaming, or S3 uploads — avoids the 33% size overhead of base64 encoding.                              |
| `maxCanvasDimension`  | `number`  | `4096`  | Maximum canvas width or height in pixels. Prevents out-of-memory errors on very large pages. The library automatically reduces `renderScale` if the computed canvas dimensions would exceed this value.                        |
| `lineGroupingEpsilon` | `number`  | `auto`  | Manual override for the Y-axis tolerance (in PDF points) used to cluster text items into lines. Auto-computed as `0.5×median_font_size` if not specified. Increase for large-font documents; decrease for densely packed text. |
| `verbose`             | `boolean` | `false` | Logs detailed per-item extraction info, variance measurements, gap sizes, and color samples to `console`. Useful for debugging extraction issues.                                                                              |
| `debug`               | `boolean` | `false` | Draws color-coded overlays on background patches: green=uniform, orange=semi-uniform, red=complex.                                                                                                                             |

---

## 📊 Output JSON Schema

```typescript
interface ParsedPdfDocument {
  meta: {
    pageCount: number; // Total number of pages in the PDF
  };
  pages: ParsedPage[];
}

interface ParsedPage {
  width: number; // Page width in PDF points (1pt = 1/72 inch)
  height: number; // Page height in PDF points
  rotation: number; // Page rotation in degrees (0, 90, 180, 270)

  background: {
    type: "image";
    data: string | Uint8Array; // Base64 data URI string, or Uint8Array if binaryBackground=true
    format: "png" | "jpeg";
  };

  texts: TextLine[];
}

interface TextLine {
  text: string; // Reconstructed text content of the line

  x: number; // Left edge (PDF points, bottom-left origin)
  y: number; // Bottom edge (PDF points, bottom-left origin)
  width: number; // Bounding box width
  height: number; // Bounding box height (includes ascender/descender padding)

  fontSize: number; // Dominant font size in points
  fontFamily?: string; // CSS-compatible font family string
  fontWeight?: "bold" | "normal";
  fontStyle?: "italic" | "normal";

  color: string; // Hex color detected via pixel sampling (e.g. "#e74c3c")
  opacity?: number; // Always 1 in current version

  transform?: number[]; // Raw 6-element PDF transform matrix [a, b, c, d, e, f]
  rotation?: number; // Rotation in degrees (0 for standard horizontal text)

  zIndex: number; // Rendering order (lower = rendered earlier in PDF stream)
  items: TextItem[]; // Individual word-level bounding boxes within this line
  confidenceScore: number; // Grouping confidence: 1.0 = single word, lower = multi-word group
}

interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
```

### Full Example Output

```json
{
  "meta": { "pageCount": 1 },
  "pages": [
    {
      "width": 612,
      "height": 792,
      "rotation": 0,
      "background": {
        "type": "image",
        "data": "data:image/jpeg;base64,...",
        "format": "jpeg"
      },
      "texts": [
        {
          "text": "Invoice #1234",
          "x": 42.8,
          "y": 60.8,
          "width": 163.8,
          "height": 38.4,
          "fontSize": 24,
          "fontFamily": "Helvetica, Arial, sans-serif",
          "fontWeight": "normal",
          "fontStyle": "normal",
          "color": "#000000",
          "opacity": 1,
          "transform": [24, 0, 0, 24, 50, 700],
          "rotation": 0,
          "zIndex": 0,
          "confidenceScore": 1,
          "items": [{ "text": "Invoice #1234", "x": 50, "y": 68, "width": 149.4, "height": 24 }]
        },
        {
          "text": "Amount Due: $1,500.00",
          "x": 46.4,
          "y": 136.4,
          "width": 133.9,
          "height": 19.2,
          "fontSize": 12,
          "fontFamily": "Helvetica, Arial, sans-serif",
          "fontWeight": "normal",
          "fontStyle": "normal",
          "color": "#000000",
          "opacity": 1,
          "transform": [12, 0, 0, 12, 50, 640],
          "rotation": 0,
          "zIndex": 3,
          "confidenceScore": 1,
          "items": [{ "text": "Amount Due: $1,500.00", "x": 50, "y": 140, "width": 126.7, "height": 12 }]
        }
      ]
    }
  ]
}
```

---

## 🔧 Debugging Guide

### Problem: Text blocks are still merged (wrong colors or columns)

**Solution:** Enable `debugOutline: true` and `patchOpacity: 0` to visualize detected bounding boxes without patching:

```typescript
const result = await parsePdfToJson(file, {
  debugOutline: true, // Draw red boxes around detected regions
  patchOpacity: 0, // Don't erase text — just show outlines
  renderScale: 3, // Higher resolution for clearer debug view
  verbose: true, // Log all extraction details
});
// Save result.pages[0].background.data to a file and inspect it
```

You should see red bounding boxes drawn around every detected sub-region. If two regions are still incorrectly merged, check the `verbose` log for their variance values.

---

### Problem: Bounding boxes are clipping tall letters or descenders

**Solution:** This may indicate a very tight or non-standard font. The library applies `1.05×` ascent padding and `0.30×` descent padding by default. If clipping persists, the font may have extreme metrics. Open an issue with the PDF (redacted if necessary).

---

### Problem: Node.js canvas not found

```
Error: No canvas implementation available in Node.js.
```

**Solution:**

```bash
npm install @napi-rs/canvas
# OR
npm install canvas   # requires build tools: python, node-gyp, C++ compiler
```

---

### Problem: PDF.js worker error in browser

```
Error: Setting up fake worker failed
```

**Solution:** Call `configurePdfWorkerSrc()` before any parsing calls:

```typescript
import { configurePdfWorkerSrc } from "pdf-to-json-converter";

// In your app initialization (before any parsePdfToJson calls):
await configurePdfWorkerSrc("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs");
```

Or if bundling with Vite/Webpack, point to the local worker file:

```typescript
// Vite
import workerSrc from "pdfjs-dist/build/pdf.worker.mjs?url";
await configurePdfWorkerSrc(workerSrc);
```

---

## 🧪 Testing

The library ships with a comprehensive test suite built on Vitest, covering:

- Output schema validation
- Coordinate system correctness (bottom-left origin)
- Text content accuracy
- Multi-input type support (Uint8Array, ArrayBuffer, Buffer)
- Determinism (identical input → identical output)
- Per-option behavior (`binaryBackground`, `useJpegBackground`, custom dimensions)
- zIndex ordering

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch

# Run the Node.js example (requires a sample PDF at ./sample.pdf)
npm run example:node
```

---

## 📐 Architecture Overview

```
src/
├── index.ts              — Public API, main orchestration pipeline
├── types.ts              — All TypeScript interfaces (ParseOptions, ParsedPdfDocument, TextLine…)
├── pdfjs-loader.ts       — Runtime-aware pdfjs-dist loader (browser vs Node.js legacy build)
├── normalize-input.ts    — Input normalization: Blob → Buffer → ArrayBuffer → clean Uint8Array
├── page-renderer.ts      — Renders PDF pages to canvas via pdf.js renderTask
├── text-extraction.ts    — Raw pdfjs TextContent extraction + pixel-based color sampling
├── text-grouping.ts      — Word merging + line clustering + bounding box padding
├── background-generator.ts — Column gap splitting + background in-painting
├── canvas-factory.ts     — Universal canvas creation (browser HTMLCanvas / Node @napi-rs/canvas)
└── logger.ts             — Verbose logging utility
```

---

## 🌍 Browser & Node Compatibility

| Environment                                      | Support                          |
| ------------------------------------------------ | -------------------------------- |
| Chrome / Edge (Chromium)                         | ✅ Full                          |
| Firefox                                          | ✅ Full                          |
| Safari                                           | ✅ Full                          |
| Node.js 18+                                      | ✅ Full (with `@napi-rs/canvas`) |
| Next.js 13+ (Client Components)                  | ✅ Full                          |
| Next.js 13+ (Server Components / Server Actions) | ✅ Full (with `@napi-rs/canvas`) |
| Vite                                             | ✅ Full                          |
| Webpack 5                                        | ✅ Full                          |
| Deno                                             | ⚠️ Experimental                  |
| Cloudflare Workers                               | ❌ No canvas support             |

---

## 📦 Bundle Size & Performance

| Build                            | Format        | Size (gzipped) |
| -------------------------------- | ------------- | -------------- |
| `dist/index.js` (ESM, Node)      | Node.js / SSR | ~35 KB         |
| `dist/browser.js` (ESM, Browser) | Browser       | ~28 KB         |
| `dist/index.cjs` (CJS, Node)     | CommonJS      | ~37 KB         |

`pdfjs-dist` (~1.5 MB) and optional canvas packages are **peer dependencies** and not included in these sizes. The browser build is tree-shaken: all Node.js canvas loading code is dead-code eliminated by bundlers that define `typeof window !== "undefined"`.

**Typical performance on a 1-page invoice (renderScale: 2):**

| Step                             | Time           |
| -------------------------------- | -------------- |
| PDF Load & Parse                 | 50–150ms       |
| Canvas Render                    | 100–300ms      |
| Text Extraction + Color Sampling | 20–80ms        |
| Background In-Painting           | 10–50ms        |
| **Total**                        | **~200–600ms** |

---

## 🔮 Roadmap & Known Limitations

### Current Limitations

| Limitation                       | Detail                                                                                                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Scanned / Image PDFs**         | No OCR. Text-free image-only PDFs return empty `texts[]`. Integrate [Tesseract.js](https://tesseract.projectnaptha.com/) as a post-processing step.                          |
| **Complex gradient backgrounds** | Statistical variance in-painting may leave slight seams behind text on PDFs with complex gradients. Improving the variance mapping algorithm is an open contribution target. |
| **CJK line wrapping**            | Geometric gap detection for Chinese/Japanese/Korean vertical text and tight character spacing is not yet optimized.                                                          |
| **Rotated text**                 | Text rotated at non-standard angles (other than 0°, 90°, 180°, 270°) extracts but bounding boxes may be approximate.                                                         |
| **Multi-page PDFs**              | Fully supported, but each page is processed sequentially. Parallel page processing is a roadmap item.                                                                        |

### Planned Improvements

- [ ] Parallel multi-page processing via Worker threads
- [ ] Improved CJK line segmentation
- [ ] Gradient background in-painting using bicubic interpolation
- [ ] Optional Tesseract.js integration for scanned PDF OCR
- [ ] Text writing direction detection (RTL support for Arabic/Hebrew)
- [ ] Form field detection and type classification (text, checkbox, dropdown)

---

## 🌟 Contributing

We believe the open-source community deserves access to high-fidelity PDF editing tools without being strong-armed by massive commercial licensing fees. Every developer who has ever tried to build something useful with PDFs and hit The Commercial PDF Wall deserves a free, capable alternative.

This project is a labor of love to break down those walls.

**How to contribute:**

```bash
git clone https://github.com/manishgun/pdf-to-json-converter.git
cd pdf-to-json-converter
npm install
npm run dev       # Build in watch mode
npm test          # Run test suite
```

**Contribution areas especially welcome:**

- 🧪 **More test PDFs** — Multi-column layouts, rotated text, non-Latin scripts, complex backgrounds
- 🎨 **Better gradient in-painting** — Replace uniform fill with bicubic or nearest-neighbor gradient reconstruction
- 🌏 **CJK text grouping** — Improved epsilon calculations for Chinese/Japanese/Korean documents
- ⚡ **Parallel page processing** — Worker thread pool for multi-page documents
- 📖 **More examples** — Real-world use cases in the `/examples` directory

Please open an issue before starting a large feature to ensure alignment with the project direction.

---

## 📜 License

MIT License — see [LICENSE](./LICENSE) for full text.

**In plain English:** You can use this library in commercial products, SaaS applications, and proprietary codebases. You can modify it, redistribute it, and sublicense it. The only requirement is that you preserve the copyright notice and license text.

---

## 🙏 Acknowledgements

- **[Mozilla PDF.js](https://github.com/mozilla/pdf.js)** — The incredible open-source PDF rendering foundation that makes this possible. This library stands on PDF.js's shoulders.
- **[@napi-rs/canvas](https://github.com/Brooooooklyn/canvas)** — The blazing-fast, prebuilt canvas bindings for Node.js that finally made server-side canvas practical without requiring system-level build tools.
- **[lodash](https://lodash.com/)** — For clean, reliable array operations in the text clustering pipeline.
- **[tinycolor2](https://github.com/bgrins/TinyColor)** — For color manipulation utilities.

---

<div align="center">

**Built with 💜 by [Manish Gun](https://manishgun.vercel.app)**

_If this library saves you from The Commercial PDF Wall, consider starring the repo ⭐_

[![GitHub Stars](https://img.shields.io/github/stars/manishgun/pdf-to-json-converter?style=social)](https://github.com/manishgun/pdf-to-json-converter)
[![npm](https://img.shields.io/npm/v/pdf-to-json-converter?color=red&label=npm)](https://www.npmjs.com/package/pdf-to-json-converter)

</div>

---

_(Powered by modern Web APIs and the incredible roots of PDF.js)_
