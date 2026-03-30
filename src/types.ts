// ─── Public Types ────────────────────────────────────────────────────────────

export interface ParseOptions {
  /**
   * Render scale for background image capture.
   * Higher = better quality, more memory.
   * Default: 2. Capped at 3 internally.
   */
  renderScale?: number;

  /**
   * Maximum canvas dimension (width or height) in pixels.
   * Prevents OOM on large pages. Default: 4096.
   */
  maxCanvasDimension?: number;

  /**
   * Return background as JPEG instead of PNG (smaller, lossy).
   * Useful for large pages. Default: false.
   */
  useJpegBackground?: boolean;

  /**
   * JPEG quality if useJpegBackground=true. 0–1. Default: 0.85.
   */
  jpegQuality?: number;

  /**
   * Return background as Uint8Array instead of base64 string.
   * Default: false.
   */
  binaryBackground?: boolean;

  /**
   * Enable debug mode: draws bounding boxes on the background image.
   * Default: false.
   */
  debug?: boolean;

  /**
   * Enable verbose logging to console.
   * Default: false.
   */
  verbose?: boolean;

  /**
   * Opacity of the background patches that cover text.
   * Useful for debugging (e.g., set to 0.4 to see original text under patches).
   * Range: 0.0 to 1.0. Default: 1.0.
   */
  patchOpacity?: number;

  /**
   * Output thin red border around background patches for debugging bounding boxes.
   * Default: false.
   */
  debugOutline?: boolean;

  /**
   * Y-alignment tolerance for grouping text into lines (in PDF units).
   * Default: auto-computed per line.
   */
  lineGroupingEpsilon?: number;
}

export interface ParsedPdfDocument {
  meta: {
    pageCount: number;
  };
  pages: ParsedPage[];
}

export interface ParsedPage {
  width: number;
  height: number;
  rotation: number;

  background: {
    type: "image";
    /** base64 data URI OR raw binary, depending on options.binaryBackground */
    data: string | Uint8Array;
    format: "png" | "jpeg";
  };

  texts: TextLine[];
}

export interface TextLine {
  text: string;

  /** Bottom-left origin, PDF units */
  x: number;
  y: number;

  width: number;
  height: number;

  fontSize: number;
  fontFamily?: string;
  fontWeight?: string;
  fontStyle?: string;

  color: string;
  opacity?: number;

  letterSpacing?: number;

  /** Raw 6-element transform matrix from pdf.js */
  transform?: number[];
  /** Rotation in degrees derived from transform */
  rotation?: number;

  /** Rendering order (0-based) */
  zIndex: number;

  items: TextItem[];

  /**
   * 0–1. Reduced when grouping was uncertain.
   * 1 = high confidence single-item line.
   */
  confidenceScore: number;
}

export interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

// ─── Internal Types ───────────────────────────────────────────────────────────

export interface RawTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
}

export interface NormalizedItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  transform: number[];
  color: string;
  opacity: number;
  zIndex: number;
}

export interface Word {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  color: string;
  opacity: number;
  transform: number[];
  zIndex: number;
  items: NormalizedItem[];
}
