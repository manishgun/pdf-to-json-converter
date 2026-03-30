import type { NormalizedItem, RawTextItem } from "./types.js";
import type { Logger } from "./logger.js";

function sampleTextColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): string | null {
  // Add slight padding to capture descending/ascending glyphs
  const rx = Math.max(0, Math.floor(x));
  const ry = Math.max(0, Math.floor(y - h * 0.1));
  const rw = Math.max(1, Math.ceil(w));
  const rh = Math.max(1, Math.ceil(h * 1.2));

  let data;
  try {
    data = ctx.getImageData(rx, ry, rw, rh).data;
  } catch (e) {
    return null;
  }

  // Very thin or tiny bounding boxes might not grab sufficient pixels
  if (data.length < 4) return null;

  let sumR = 0, sumG = 0, sumB = 0;
  let count = 0;
  
  for (let i = 0; i < data.length; i += 4) {
    // Ignore fully transparent pixels
    if (data[i + 3] < 128) continue;
    sumR += data[i];
    sumG += data[i + 1];
    sumB += data[i + 2];
    count++;
  }

  if (count === 0) return null;

  const bgR = sumR / count;
  const bgG = sumG / count;
  const bgB = sumB / count;

  const pixels = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
    pixels.push({ r, g, b, dist });
  }

  // Sort by distance from average background color
  pixels.sort((a, b) => b.dist - a.dist);

  // Take the top 5% of furthest pixels (at least 1, max 20) to average out antialiasing noise
  const topCount = Math.max(1, Math.min(20, Math.floor(pixels.length * 0.05)));
  
  let tr = 0, tg = 0, tb = 0;
  for (let i = 0; i < topCount; i++) {
    tr += pixels[i].r;
    tg += pixels[i].g;
    tb += pixels[i].b;
  }

  const finalR = Math.round(tr / topCount);
  const finalG = Math.round(tg / topCount);
  const finalB = Math.round(tb / topCount);

  // Quantize color to 16-step chunks to avoid false-splits from minor rendering variations
  const quantize = (v: number) => Math.min(255, Math.max(0, Math.round(v / 16) * 16));
  const qr = quantize(finalR);
  const qg = quantize(finalG);
  const qb = quantize(finalB);

  return `#${qr.toString(16).padStart(2, "0")}${qg.toString(16).padStart(2, "0")}${qb.toString(16).padStart(2, "0")}`;
}

// ─── Matrix helpers ───────────────────────────────────────────────────────────

/**
 * Extract font size from a 6-element PDF transform matrix.
 * The matrix is [a, b, c, d, e, f].
 * Font size is approximated as the magnitude of the Y-scale vector [c, d].
 */
export function fontSizeFromTransform(transform: number[]): number {
  const [, b, , d] = transform;
  // Prefer d-component (dominant for upright text), fallback to vector magnitude
  const size = Math.sqrt(b * b + d * d);
  return Math.abs(size) || 12; // default 12 if degenerate
}

/**
 * Extract rotation angle (degrees) from transform matrix.
 */
export function rotationFromTransform(transform: number[]): number {
  const [a, b] = transform;
  const radians = Math.atan2(b, a);
  const degrees = (radians * 180) / Math.PI;
  // Round to nearest degree for determinism
  return Math.round(degrees * 100) / 100;
}

// ─── Color extraction ─────────────────────────────────────────────────────────

/**
 * Extract color from pdf.js text item styles.
 * pdf.js exposes styles via page.getTextContent({ includeMarkedContent: false }).
 */
function extractColor(
  item: any,
  styles: Record<string, PdfJsStyle>,
  fontName: string,
  ctx?: CanvasRenderingContext2D,
  scale: number = 1,
  pageHeight: number = 0
): string {
  // If we have a fully-rendered HD canvas context, sample the pixel color!
  // This bypasses PDF.js completely and gets what the user actually sees.
  if (ctx && item.width > 0 && item.str.trim().length > 0) {
    const fontSize = fontSizeFromTransform(item.transform);
    const height = fontSize;

    // Convert PDF user-space coords -> Canvas px coords
    const rx = item.transform[4] * scale;
    const ry = (pageHeight - item.transform[5] - height) * scale;
    const rw = item.width * scale;
    const rh = height * scale;

    const sampledColor = sampleTextColor(ctx, rx, ry, rw, rh);
    if (sampledColor) return sampledColor;
  }

  const itemColor = item.color;
  if (itemColor) {
    if (Array.isArray(itemColor) || itemColor instanceof Uint8Array || itemColor instanceof Uint8ClampedArray) {
      if (itemColor.length >= 3) {
        // Colors might be 0-255
        const r = itemColor[0] <= 1 ? Math.round(itemColor[0] * 255) : itemColor[0];
        const g = itemColor[1] <= 1 ? Math.round(itemColor[1] * 255) : itemColor[1];
        const b = itemColor[2] <= 1 ? Math.round(itemColor[2] * 255) : itemColor[2];
        return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
      }
    } else if (typeof itemColor === "string") {
      return itemColor;
    }
  }

  // Fallback to older style-based font color or default black
  const style = styles[fontName];
  if (!style) return "#000000";

  const color = (style as unknown as { color?: number[] }).color;
  if (Array.isArray(color) && color.length >= 3) {
    const r = Math.round(color[0] * 255);
    const g = Math.round(color[1] * 255);
    const b = Math.round(color[2] * 255);
    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  }

  return "#000000";
}

/**
 * Extract font family name from pdf.js style.
 * pdf.js may provide fontFamily in the style object.
 */
function extractFontFamily(
  styles: Record<string, PdfJsStyle>,
  fontName: string
): string | undefined {
  const style = styles[fontName];
  if (!style) return undefined;
  return style.fontFamily || undefined;
}

// ─── Main extraction ──────────────────────────────────────────────────────────

export interface PdfJsStyle {
  fontFamily?: string;
  ascent?: number;
  descent?: number;
  vertical?: boolean;
  color?: number[];
}

export interface PdfJsTextContent {
  items: Array<{
    str: string;
    transform: number[];
    width: number;
    height: number;
    fontName: string;
    hasEOL: boolean;
  }>;
  styles: Record<string, PdfJsStyle>;
}

/**
 * Convert raw pdf.js text content into normalized items.
 * All coordinates converted from top-left to bottom-left origin.
 */
export function extractNormalizedItems(
  textContent: PdfJsTextContent,
  pageHeight: number,
  logger: Logger,
  ctx?: CanvasRenderingContext2D,
  scale: number = 1
): NormalizedItem[] {
  const { items, styles } = textContent;
  const normalized: NormalizedItem[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i] as RawTextItem;

    // Skip whitespace-only items
    if (!item.str || item.str.trim() === "") continue;

    const transform = item.transform;
    const fontSize = fontSizeFromTransform(transform);

    // pdf.js transform[4], transform[5] = translation (x, y) in page coords (top-left origin)
    const rawX = transform[4];
    const rawY = transform[5];

    // Convert Y: pdf.js y is baseline from top-left
    // We want bottom-left origin, same units (PDF points)
    const x = rawX;
    const y = pageHeight - rawY;

    // Width: use item.width if truthy, else estimate from fontSize
    const width = item.width > 0 ? item.width : fontSize * item.str.length * 0.6;

    // Height: use fontSize as authoritative height
    const height = fontSize;

    // Extract precise text color (preferring visual pixel sampling first)
    const color = extractColor(item, styles, item.fontName, ctx, scale, pageHeight);
    const fontFamily = extractFontFamily(styles, item.fontName);

    logger.log(
      `  item[${i}] "${item.str}" x=${x.toFixed(1)} y=${y.toFixed(1)} fs=${fontSize.toFixed(1)} color=${color} RAW=${JSON.stringify({ ...item, str: undefined, transform: undefined })}`
    );

    normalized.push({
      text: item.str,
      x,
      y,
      width,
      height,
      fontSize,
      fontName: item.fontName || "unknown",
      transform,
      color,
      opacity: 1,
      zIndex: i,
    });
  }

  return normalized;
}
