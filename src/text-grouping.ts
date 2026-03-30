import _ from "lodash";
import type { NormalizedItem, Word, TextLine, TextItem } from "./types.js";
import type { Logger } from "./logger.js";
import { rotationFromTransform } from "./text-extraction.js";

// ─── Step 2: Merge items into words ──────────────────────────────────────────

/**
 * Estimate the "space width" for a given font size.
 * Rather than using a fixed threshold, we derive it from the font size.
 * Typical space width is ~0.25–0.35x the font size.
 */
function estimateSpaceWidth(fontSize: number): number {
  return fontSize * 0.3;
}

/**
 * Merge consecutive normalized items into words.
 *
 * Rules:
 * - Items on same baseline (within epsilon) and close horizontally → merge
 * - Gap larger than dynamic space width → new word
 * - Different font size (>20% diff) → new word
 */
export function mergeIntoWords(
  items: NormalizedItem[],
  logger: Logger
): Word[] {
  if (items.length === 0) return [];

  // Sort by y (baseline) descending in page coords, then x ascending
  // Since y is bottom-left, higher y = higher on page
  const sorted = _.orderBy(items, ["y", "x"], ["desc", "asc"]);

  const words: Word[] = [];
  let current: NormalizedItem[] = [sorted[0]];

  const flushWord = (group: NormalizedItem[]): void => {
    if (group.length === 0) return;
    const first = group[0];
    const last = group[group.length - 1];

    const x = first.x;
    // i.y is the bottom-most bound of the text (including descender space).
    // Subtract full height (1.0) to reach the top edge, plus 5% buffer.
    const minY = Math.min(...group.map((i) => i.y - i.height * 1.05)); 
    const right = last.x + last.width;
    // Add a 30% buffer downwards to ensure low-hanging descenders (like 'p', 'y', 'g') aren't clipped.
    const maxY = Math.max(...group.map((i) => i.y + i.height * 0.30)); 
    const width = right - x;
    const height = maxY - minY;

    words.push({
      text: group.map((i) => i.text).join(""),
      x,
      y: minY, // top edge of bounding box
      width,
      height,
      fontSize: first.fontSize,
      fontName: first.fontName,
      color: first.color,
      opacity: first.opacity,
      transform: first.transform,
      zIndex: first.zIndex,
      items: group,
    });
  };

  for (let i = 1; i < sorted.length; i++) {
    const prev = current[current.length - 1];
    const curr = sorted[i];

    const baselineEpsilon = Math.max(prev.fontSize, curr.fontSize) * 0.35;
    const sameBaseline = Math.abs(prev.y - curr.y) <= baselineEpsilon;

    const spaceWidth = estimateSpaceWidth(
      (prev.fontSize + curr.fontSize) / 2
    );
    const gap = curr.x - (prev.x + prev.width);
    const closeEnough = gap <= spaceWidth && gap >= -(prev.width * 0.5); // allow slight overlap

    const fontSizeRatio =
      Math.max(prev.fontSize, curr.fontSize) /
      Math.min(prev.fontSize, curr.fontSize);
    const sameFontSize = fontSizeRatio < 1.1; // Strict 10% tolerance for words
    const sameColor = prev.color === curr.color;
    const sameFontName = prev.fontName === curr.fontName;

    if (sameBaseline && closeEnough && sameFontSize && sameColor && sameFontName) {
      current.push(curr);
    } else {
      flushWord(current);
      current = [curr];
    }
  }
  flushWord(current);

  logger.log(`  mergeIntoWords: ${items.length} items → ${words.length} words`);
  return words;
}

// ─── Step 3: Group words into lines ──────────────────────────────────────────

/**
 * Compute dynamic epsilon for Y-grouping based on the median font size
 * of the words being grouped.
 */
function computeLineEpsilon(words: Word[]): number {
  if (words.length === 0) return 4;
  const sizes = words.map((w) => w.fontSize).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  return median * 0.5;
}

/**
 * Group words into text lines.
 *
 * A line is defined as a set of words whose baselines are within epsilon of
 * each other. Words are then sorted left-to-right within each line.
 *
 * Split if:
 * - Y difference > epsilon
 * - Font size differs by more than 60% (major heading vs body transition)
 */
export function groupIntoLines(
  words: Word[],
  overrideEpsilon: number | undefined,
  logger: Logger
): TextLine[] {
  if (words.length === 0) return [];

  const epsilon = overrideEpsilon ?? computeLineEpsilon(words);
  logger.log(`  groupIntoLines: epsilon=${epsilon.toFixed(2)}`);

  // Sort words by y descending (top of page first), then x
  const sorted = _.orderBy(words, ["y"], ["desc"]);

  const lineGroups: Word[][] = [];
  let currentLine: Word[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = currentLine[currentLine.length - 1];
    const curr = sorted[i];

    const yDiff = Math.abs(prev.y - curr.y);

    // Font size ratio check: if dramatically different, may be new line
    const fontRatio =
      Math.max(prev.fontSize, curr.fontSize) /
      Math.min(prev.fontSize, curr.fontSize);

    const sameY = yDiff <= epsilon;
    const compatibleSize = fontRatio < 1.15; // Strict size check for visual continuity
    const sameColor = prev.color === curr.color;
    const sameFontName = prev.fontName === curr.fontName;

    // We only group words into the same horizontal line if their Y-basis is similar
    // AND they share identical visual styling. This ensures mixed-style sentences 
    // break into separate block elements for perfect 1:1 format reconstruction.
    if (sameY && compatibleSize && sameColor && sameFontName) {
      currentLine.push(curr);
    } else {
      lineGroups.push(currentLine);
      currentLine = [curr];
    }
  }
  lineGroups.push(currentLine);

  logger.log(`  groupIntoLines: ${words.length} words → ${lineGroups.length} lines`);

  // Convert line groups into TextLine objects
  const lines: TextLine[] = lineGroups.map((group, lineIndex) => {
    // Sort left to right
    const sortedGroup = _.orderBy(group, ["x"], ["asc"]);

    const text = sortedGroup.map((w) => w.text).join(" ").trim();

    // Bounding box
    const x = sortedGroup[0].x;
    const right = Math.max(...sortedGroup.map((w) => w.x + w.width));
    const top = Math.max(...sortedGroup.map((w) => w.y + w.height));
    const bottom = Math.min(...sortedGroup.map((w) => w.y));
    const width = right - x;
    const height = top - bottom;

    // Dominant font properties (by largest font size item)
    const dominant = _.maxBy(sortedGroup, "fontSize")!;
    const fontSize = dominant.fontSize;

    // Parse font weight/style from font name heuristic
    const fontLower = dominant.fontName.toLowerCase();
    const fontWeight = fontLower.includes("bold") ? "bold" : "normal";
    const fontStyle = fontLower.includes("italic") ? "italic" : "normal";

    // Rotation from transform
    const rotation = dominant.transform
      ? rotationFromTransform(dominant.transform)
      : 0;

    // zIndex: minimum (earliest rendered) in group
    const zIndex = Math.min(...sortedGroup.map((w) => w.zIndex));

    // Confidence: 1.0 for single word, reduce slightly for multi-word groupings
    // with varying fonts or y-positions
    const yVariance =
      sortedGroup.length > 1
        ? _.meanBy(sortedGroup, (w) =>
            Math.abs(w.y - _.meanBy(sortedGroup, "y"))
          )
        : 0;
    const confidenceScore = Math.max(
      0.4,
      1.0 - yVariance / (fontSize * 0.5) - (sortedGroup.length > 5 ? 0.05 : 0)
    );

    // Items for this line
    const items: TextItem[] = sortedGroup.map((w) => ({
      text: w.text,
      x: w.x,
      y: w.y,
      width: w.width,
      height: w.height,
    }));

    return {
      text,
      x,
      y: bottom,
      width,
      height,
      fontSize,
      fontFamily: extractFontFamily(dominant.fontName),
      fontWeight: fontWeight as "bold" | "normal",
      fontStyle: fontStyle as "italic" | "normal",
      color: dominant.color,
      opacity: dominant.opacity,
      transform: dominant.transform,
      rotation: Math.abs(rotation) > 0.5 ? rotation : 0,
      zIndex,
      items,
      confidenceScore: Math.min(1, Math.round(confidenceScore * 100) / 100),
    } satisfies TextLine;
  });

  // Add bounding box padding
  return lines.map((line) => applyBoundingBoxPadding(line));
}

function applyBoundingBoxPadding(line: TextLine): TextLine {
  // Ultra-tight padding: just enough to hide font anti-aliasing artifacts (approx 1 scaled pixel).
  // Prevents adjacent distinct formatting blocks from excessively overlapping each other.
  const padX = line.fontSize * 0.05;
  const padY = line.fontSize * 0.05;
  return {
    ...line,
    x: line.x - padX,
    y: line.y - padY,
    width: line.width + padX * 2,
    height: line.height + padY * 2,
  };
}

/**
 * Map pdf.js font name to a usable CSS font-family.
 * e.g. "BCDFEE+Arial-Bold" → "Arial"
 */
function extractFontFamily(fontName: string): string {
  // Strip subset prefix (e.g. "ABCDEF+")
  const stripped = fontName.replace(/^[A-Z]{6}\+/, "");
  // Remove Bold/Italic suffixes for the family name
  const family = stripped
    .replace(/[-_](Bold|Italic|Regular|Medium|Light|Semibold)/gi, "")
    .replace(/,.*$/, "")
    .trim();

  // Map common PDF font names to safe CSS equivalents
  const mappings: Record<string, string> = {
    "TimesNewRoman": "Times New Roman",
    "Times": "Times New Roman",
    "Helvetica": "Helvetica, Arial, sans-serif",
    "Arial": "Arial, sans-serif",
    "Courier": "Courier New, monospace",
    "CourierNew": "Courier New, monospace",
    "Symbol": "Symbol",
    "ZapfDingbats": "ZapfDingbats",
  };

  return mappings[family] || family || "sans-serif";
}
