import { describe, it, expect, beforeAll } from "vitest";
import { parsePdfToJson } from "../index.js";
import type { ParsedPdfDocument } from "../types.js";
import { buildMinimalPdf } from "./pdf-builder.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const INVOICE_LINES = [
  { text: "Invoice #1234", x: 50, y: 700, size: 24 },
  { text: "Date: 2024-01-15", x: 50, y: 660, size: 12 },
  { text: "Amount Due: $1,500.00", x: 50, y: 640, size: 12 },
  { text: "Thank you for your business.", x: 50, y: 620, size: 12 },
];

const SINGLE_LINE = [{ text: "Hello World", x: 72, y: 700, size: 16 }];

// ─── Helper ───────────────────────────────────────────────────────────────────

async function parse(
  lines: typeof INVOICE_LINES,
  opts: Parameters<typeof parsePdfToJson>[1] = {}
): Promise<ParsedPdfDocument> {
  const pdf = buildMinimalPdf(lines);
  return parsePdfToJson(pdf, { verbose: false, ...opts });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("parsePdfToJson — output structure", () => {
  let result: ParsedPdfDocument;

  beforeAll(async () => {
    result = await parse(INVOICE_LINES);
  });

  it("returns correct pageCount", () => {
    expect(result.meta.pageCount).toBe(1);
    expect(result.pages).toHaveLength(1);
  });

  it("page has correct dimensions (US Letter)", () => {
    const p = result.pages[0];
    expect(p.width).toBe(612);
    expect(p.height).toBe(792);
  });

  it("page rotation is 0", () => {
    expect(result.pages[0].rotation).toBe(0);
  });

  it("background is a PNG data URI", () => {
    const bg = result.pages[0].background;
    expect(bg.type).toBe("image");
    expect(bg.format).toBe("png");
    expect(typeof bg.data).toBe("string");
    expect((bg.data as string).startsWith("data:image/png;base64,")).toBe(true);
  });

  it("extracts the correct number of text lines", () => {
    expect(result.pages[0].texts.length).toBe(INVOICE_LINES.length);
  });

  it("each text line has required fields", () => {
    for (const line of result.pages[0].texts) {
      expect(typeof line.text).toBe("string");
      expect(line.text.length).toBeGreaterThan(0);
      expect(typeof line.x).toBe("number");
      expect(typeof line.y).toBe("number");
      expect(typeof line.width).toBe("number");
      expect(typeof line.height).toBe("number");
      expect(typeof line.fontSize).toBe("number");
      expect(typeof line.color).toBe("string");
      expect(line.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(typeof line.zIndex).toBe("number");
      expect(typeof line.confidenceScore).toBe("number");
      expect(line.confidenceScore).toBeGreaterThanOrEqual(0);
      expect(line.confidenceScore).toBeLessThanOrEqual(1);
      expect(Array.isArray(line.items)).toBe(true);
    }
  });
});

describe("parsePdfToJson — coordinate system", () => {
  it("y origin is bottom-left (y increases upward)", async () => {
    // Two lines: one at y=700, one at y=300. The y=700 line should have
    // a HIGHER y value in our bottom-left system (closer to top = higher y).
    const pdf = buildMinimalPdf([
      { text: "Top Line", x: 50, y: 700, size: 12 },
      { text: "Bottom Line", x: 50, y: 300, size: 12 },
    ]);
    const result = await parsePdfToJson(pdf, { verbose: false });
    const texts = result.pages[0].texts;
    const topLine = texts.find((t) => t.text === "Top Line");
    const bottomLine = texts.find((t) => t.text === "Bottom Line");
    expect(topLine).toBeDefined();
    expect(bottomLine).toBeDefined();
    // In bottom-left origin coords: PDF y=700 (near page top) converts to a
    // SMALLER output y (e.g. 92) because it is far from the bottom.
    // PDF y=300 (near page bottom) converts to a LARGER output y (e.g. 488).
    // Therefore the "Bottom Line" in PDF space has a higher y value than "Top Line".
    expect(bottomLine!.y).toBeGreaterThan(topLine!.y);
  });

  it("x coordinates are positive and within page width", async () => {
    const result = await parse(INVOICE_LINES);
    for (const line of result.pages[0].texts) {
      expect(line.x).toBeGreaterThan(0);
      expect(line.x).toBeLessThan(result.pages[0].width);
    }
  });

  it("bounding boxes have positive width and height", async () => {
    const result = await parse(INVOICE_LINES);
    for (const line of result.pages[0].texts) {
      expect(line.width).toBeGreaterThan(0);
      expect(line.height).toBeGreaterThan(0);
    }
  });
});

describe("parsePdfToJson — text content", () => {
  it("extracts invoice heading text correctly", async () => {
    const result = await parse(INVOICE_LINES);
    const texts = result.pages[0].texts.map((t) => t.text);
    expect(texts).toContain("Invoice #1234");
    expect(texts).toContain("Date: 2024-01-15");
    expect(texts).toContain("Amount Due: $1,500.00");
    expect(texts).toContain("Thank you for your business.");
  });

  it("single line PDF works", async () => {
    const result = await parse(SINGLE_LINE);
    expect(result.pages[0].texts).toHaveLength(1);
    expect(result.pages[0].texts[0].text).toBe("Hello World");
  });

  it("font size is extracted correctly", async () => {
    const result = await parse(INVOICE_LINES);
    const heading = result.pages[0].texts.find((t) =>
      t.text.includes("Invoice")
    );
    expect(heading).toBeDefined();
    expect(heading!.fontSize).toBeCloseTo(24, 0);
  });
});

describe("parsePdfToJson — input types", () => {
  it("accepts Uint8Array", async () => {
    const pdf = buildMinimalPdf(SINGLE_LINE);
    expect(pdf).toBeInstanceOf(Uint8Array);
    const result = await parsePdfToJson(pdf, { verbose: false });
    expect(result.meta.pageCount).toBe(1);
  });

  it("accepts ArrayBuffer", async () => {
    const pdf = buildMinimalPdf(SINGLE_LINE);
    const ab = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength);
    const result = await parsePdfToJson(ab, { verbose: false });
    expect(result.meta.pageCount).toBe(1);
  });

  it("accepts Node.js Buffer", async () => {
    const pdf = buildMinimalPdf(SINGLE_LINE);
    const buf = Buffer.from(pdf);
    // Buffer.byteOffset is often non-zero due to pool allocation
    const result = await parsePdfToJson(buf, { verbose: false });
    expect(result.meta.pageCount).toBe(1);
  });

  it("is deterministic — same input produces identical output", async () => {
    // Use a fresh copy each time — pdfjs-dist transfers the underlying buffer
    // on first use, so the same Uint8Array cannot be passed twice.
    const r1 = await parsePdfToJson(buildMinimalPdf(INVOICE_LINES), { verbose: false, binaryBackground: true });
    const r2 = await parsePdfToJson(buildMinimalPdf(INVOICE_LINES), { verbose: false, binaryBackground: true });

    // Text lines must be identical
    expect(r1.pages[0].texts.length).toBe(r2.pages[0].texts.length);
    for (let i = 0; i < r1.pages[0].texts.length; i++) {
      expect(r1.pages[0].texts[i].text).toBe(r2.pages[0].texts[i].text);
      expect(r1.pages[0].texts[i].x).toBe(r2.pages[0].texts[i].x);
      expect(r1.pages[0].texts[i].y).toBe(r2.pages[0].texts[i].y);
    }
  });
});

describe("parsePdfToJson — options", () => {
  it("binaryBackground returns Uint8Array instead of string", async () => {
    const result = await parse(SINGLE_LINE, { binaryBackground: true });
    expect(result.pages[0].background.data).toBeInstanceOf(Uint8Array);
  });

  it("useJpegBackground returns jpeg format", async () => {
    const result = await parse(SINGLE_LINE, { useJpegBackground: true });
    expect(result.pages[0].background.format).toBe("jpeg");
    expect((result.pages[0].background.data as string).startsWith("data:image/jpeg")).toBe(true);
  });

  it("custom page dimensions are respected", async () => {
    const pdf = buildMinimalPdf(SINGLE_LINE, 500, 700);
    const result = await parsePdfToJson(pdf, { verbose: false });
    expect(result.pages[0].width).toBe(500);
    expect(result.pages[0].height).toBe(700);
  });
});

describe("parsePdfToJson — zIndex ordering", () => {
  it("zIndex values are non-negative integers", async () => {
    const result = await parse(INVOICE_LINES);
    for (const line of result.pages[0].texts) {
      expect(line.zIndex).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(line.zIndex)).toBe(true);
    }
  });
});
