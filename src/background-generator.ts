import type { CanvasRenderingContext2DLike } from "./canvas-factory.js";
import type { TextLine } from "./types.js";
import type { Logger } from "./logger.js";

// ─── Pixel sampling helpers ───────────────────────────────────────────────────

interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

function getPixels(ctx: CanvasRenderingContext2DLike, x: number, y: number, w: number, h: number): Uint8ClampedArray {
  const clamped = {
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
    w: Math.max(1, Math.round(w)),
    h: Math.max(1, Math.round(h)),
  };
  return ctx.getImageData(clamped.x, clamped.y, clamped.w, clamped.h).data;
}

function sampleAverageColor(ctx: CanvasRenderingContext2DLike, x: number, y: number, w: number, h: number): RGBA {
  const data = getPixels(ctx, x, y, w, h);
  let r = 0,
    g = 0,
    b = 0,
    a = 0,
    count = 0;

  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    a += data[i + 3];
    count++;
  }

  if (count === 0) return { r: 255, g: 255, b: 255, a: 255 };
  return {
    r: Math.round(r / count),
    g: Math.round(g / count),
    b: Math.round(b / count),
    a: Math.round(a / count),
  };
}

function computeColorVariance(data: Uint8ClampedArray): number {
  if (data.length < 4) return 0;

  let sumR = 0,
    sumG = 0,
    sumB = 0;
  const count = data.length / 4;

  for (let i = 0; i < data.length; i += 4) {
    sumR += data[i];
    sumG += data[i + 1];
    sumB += data[i + 2];
  }

  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;

  let variance = 0;
  for (let i = 0; i < data.length; i += 4) {
    variance += (data[i] - meanR) ** 2 + (data[i + 1] - meanG) ** 2 + (data[i + 2] - meanB) ** 2;
  }

  return variance / count;
}

type BackgroundType = "uniform" | "semi-uniform" | "complex";

function classifyBackground(variance: number): BackgroundType {
  if (variance < 150) return "uniform";
  if (variance < 800) return "semi-uniform";
  return "complex";
}

// ─── Patch strategy ───────────────────────────────────────────────────────────

function patchUniform(ctx: CanvasRenderingContext2DLike, x: number, y: number, w: number, h: number, color: RGBA): void {
  ctx.fillStyle = `rgba(${color.r},${color.g},${color.b},${color.a / 255})`;
  ctx.fillRect(x, y, w, h);
}

/**
 * Sample background color from the border strips OUTSIDE the bounding box.
 * This is the key to correct background reconstruction — we never average
 * text pixels into the fill color.
 *
 * Probes up to 4 thin strips just outside each edge of the text bounds,
 * clamped to canvas dimensions, then returns their weighted average.
 */
function sampleBorderColor(
  ctx: CanvasRenderingContext2DLike,
  x: number,
  y: number,
  w: number,
  h: number,
  canvasWidth: number,
  canvasHeight: number,
  margin: number,
): RGBA {
  const samples: RGBA[] = [];

  // Top strip
  if (y - margin >= 0) {
    samples.push(sampleAverageColor(ctx, x, Math.max(0, y - margin), w, margin));
  }
  // Bottom strip
  if (y + h + margin <= canvasHeight) {
    samples.push(sampleAverageColor(ctx, x, y + h, w, margin));
  }
  // Left strip
  if (x - margin >= 0) {
    samples.push(sampleAverageColor(ctx, Math.max(0, x - margin), y, margin, h));
  }
  // Right strip
  if (x + w + margin <= canvasWidth) {
    samples.push(sampleAverageColor(ctx, x + w, y, margin, h));
  }

  // Fallback: if we're in a corner with no usable strips, sample own region
  if (samples.length === 0) {
    return sampleAverageColor(ctx, x, y, w, h);
  }

  return {
    r: Math.round(samples.reduce((s, c) => s + c.r, 0) / samples.length),
    g: Math.round(samples.reduce((s, c) => s + c.g, 0) / samples.length),
    b: Math.round(samples.reduce((s, c) => s + c.b, 0) / samples.length),
    a: Math.round(samples.reduce((s, c) => s + c.a, 0) / samples.length),
  };
}

// ─── Horizontal gap splitting ─────────────────────────────────────────────────

interface SubRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Split a TextLine into 1-N horizontal sub-regions by detecting large word gaps.
 *
 * In multi-column PDFs, text extraction often groups an entire row into a single
 * TextLine even though the words belong to visually separate columns with
 * different background colors. By detecting gaps that are much larger than the
 * average intra-line word spacing, we can split the bounding box at column
 * boundaries and patch each column independently.
 *
 * @param line - The TextLine to split
 */
function splitLineIntoSubRegions(line: TextLine): SubRegion[] {
  const fallback: SubRegion[] = [{ x: line.x, y: line.y, width: line.width, height: line.height }];

  if (!line.items || line.items.length <= 1) return fallback;

  // Sort words left-to-right
  const sorted = [...line.items].sort((a, b) => a.x - b.x);

  const gaps: number[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    gaps.push(sorted[i + 1].x - (sorted[i].x + sorted[i].width));
  }

  // Typical inter-word space is ~0.3x font size.
  // A gap > 1.2x font size indicates a column break or large visual separation.
  const splitThreshold = line.fontSize * 1.2;

  const regions: SubRegion[] = [];
  let clusterX = sorted[0].x;
  let clusterRight = sorted[0].x + sorted[0].width;

  // Re-apply the horizontal padding that 'groupIntoLines' added to the whole line
  const padX = line.fontSize * 0.05;

  for (let i = 0; i < gaps.length; i++) {
    const nextItem = sorted[i + 1];
    if (gaps[i] > splitThreshold) {
      // Flush current cluster
      regions.push({ 
        x: clusterX - padX, 
        y: line.y, 
        width: (clusterRight - clusterX) + padX * 2, 
        height: line.height 
      });
      clusterX = nextItem.x;
    }
    clusterRight = nextItem.x + nextItem.width;
  }
  
  // Flush final cluster
  regions.push({ 
    x: clusterX - padX, 
    y: line.y, 
    width: (clusterRight - clusterX) + padX * 2, 
    height: line.height 
  });

  return regions;
}

// ─── Main background generation ───────────────────────────────────────────────

export interface PatchRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  type: BackgroundType;
}

export interface BackgroundResult {
  patchRegions: PatchRegion[];
}

/**
 * Remove text from a rendered canvas by patching each text line's bounding box
 * with a background-matching fill.
 *
 * The fill color is ALWAYS derived from pixel strips OUTSIDE the text bounding
 * box, so text pixel values never contaminate the sampled background colour.
 */
export function removeTextFromCanvas(
  ctx: CanvasRenderingContext2DLike,
  lines: TextLine[],
  pageWidth: number,
  pageHeight: number,
  scale: number,
  patchOpacity: number,
  debugOutline: boolean,
  debug: boolean,
  logger: Logger,
): PatchRegion[] {
  const canvasW = Math.round(pageWidth * scale);
  const canvasH = Math.round(pageHeight * scale);
  // Use a very tight margin (2px) to prevent sampling off the edge of thin coloured bars
  const margin = Math.max(Math.ceil(2 * scale), 2);

  // Sort top-to-bottom (ascending canvas Y) so earlier lines are patched first,
  // providing clean border strips for the lines that follow.
  const sortedLines = [...lines].sort((a, b) => a.y - b.y);

  const patchRegions: PatchRegion[] = [];

  for (const line of sortedLines) {
    // Split the line horizontally at large inter-word gaps (column boundaries).
    // This ensures each patch region covers only one visual column even when
    // pdf.js groups the entire row into a single TextLine.
    const subRegions = splitLineIntoSubRegions(line);

    for (const sub of subRegions) {
      // sub.x / sub.y are in PDF point space (top-left origin). Scale to pixels.
      const rx = Math.max(0, Math.round(sub.x * scale));
      const ry = Math.max(0, Math.round(sub.y * scale));
      const rw = Math.min(Math.round(sub.width * scale), canvasW - rx);
      const rh = Math.min(Math.round(sub.height * scale), canvasH - ry);

      if (rw <= 0 || rh <= 0) continue;

      // Step 1: classify background in this sub-region
      const regionData = getPixels(ctx, rx, ry, rw, rh);
      const variance = computeColorVariance(regionData);
      const bgType = classifyBackground(variance);

      logger.log(`  patch "${line.text.slice(0, 20)}" [${sub.width.toFixed(0)}w] variance=${variance.toFixed(0)} type=${bgType}`);

      // Step 2: sample fill colour from border strips OUTSIDE this sub-region
      const bgColor = sampleBorderColor(ctx, rx, ry, rw, rh, canvasW, canvasH, margin);
      bgColor.a = 255; // always fully opaque — partial alpha causes ghosting

      // Step 3: set opacity based on config, then fill
      ctx.globalAlpha = patchOpacity;
      patchUniform(ctx, rx, ry, rw, rh, bgColor);

      patchRegions.push({ x: rx, y: ry, w: rw, h: rh, type: bgType });

      // Step 4: draw debug outline if requested
      if (debugOutline) {
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = "rgba(255, 0, 0, 0.8)";
        ctx.lineWidth = Math.max(1, Math.round(1 * scale));
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }
  }

  if (debug) {
    drawDebugOverlays(ctx, patchRegions);
  }

  return patchRegions;
}

function drawDebugOverlays(ctx: CanvasRenderingContext2DLike, regions: PatchRegion[]): void {
  const colorMap: Record<BackgroundType, string> = {
    uniform: "rgba(0,255,0,0.4)",
    "semi-uniform": "rgba(255,165,0,0.4)",
    complex: "rgba(255,0,0,0.4)",
  };

  for (const region of regions) {
    ctx.fillStyle = colorMap[region.type];
    ctx.fillRect(region.x, region.y, region.w, region.h);
  }
}
