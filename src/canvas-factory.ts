/**
 * Canvas factory — returns a canvas compatible with pdf.js rendering.
 *
 * Node.js: tries packages in order:
 *   1. `canvas`         (Automattic node-canvas — most compatible)
 *   2. `@napi-rs/canvas` (modern, prebuilt binaries on npm)
 * Browser: uses native HTMLCanvasElement.
 *
 * Throws a helpful error if no canvas implementation is found in Node.js.
 */

export interface CanvasLike {
  width: number;
  height: number;
  getContext(contextId: "2d"): CanvasRenderingContext2DLike;
  toDataURL(type?: string, quality?: number): string;
  toBuffer?: (
    type: "image/png" | "image/jpeg",
    config?: { quality: number }
  ) => Buffer;
  // @napi-rs/canvas uses encode() instead of toBuffer()
  encode?: (type: "png" | "jpeg", quality?: number) => Promise<Buffer>;
}

export interface CanvasRenderingContext2DLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  filter: string;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  getImageData(x: number, y: number, w: number, h: number): ImageDataLike;
  putImageData(data: ImageDataLike, x: number, y: number): void;
  drawImage(canvas: CanvasLike, x: number, y: number, w?: number, h?: number): void;
  [key: string]: unknown;
}

export interface ImageDataLike {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

// ─── Environment detection ────────────────────────────────────────────────────

const isNodeEnv =
  typeof window === "undefined" &&
  typeof process !== "undefined" &&
  process.versions != null &&
  process.versions.node != null;

// ─── Node.js canvas loader ────────────────────────────────────────────────────

type CreateCanvasFn = (w: number, h: number) => CanvasLike;
let _createCanvas: CreateCanvasFn | null = null;
let _canvasLoadAttempted = false;

async function getNodeCreateCanvas(): Promise<CreateCanvasFn> {
  if (_createCanvas) return _createCanvas;
  if (_canvasLoadAttempted) {
    throw new Error(
      "No canvas implementation available in Node.js.\n" +
      "Install one of:\n" +
      "  npm install canvas          (requires native build tools)\n" +
      "  npm install @napi-rs/canvas (prebuilt binaries, no build tools needed)"
    );
  }
  _canvasLoadAttempted = true;

  // 1. Try @napi-rs/canvas (modern, prebuilt binaries, highly recommended)
  try {
    // @ts-ignore: optional dependency
    const mod = await import(/* webpackIgnore: true */ "@napi-rs/canvas");
    const factory = mod.createCanvas ?? (mod as any).default?.createCanvas;
    if (typeof factory === "function") {
      _createCanvas = (w, h) => factory(w, h) as unknown as CanvasLike;
      return _createCanvas;
    }
  } catch {
    // not installed
  }

  // 2. Try Automattic/node-canvas (legacy, requires native build tools)
  try {
    // @ts-ignore: optional dependency
    const mod = await import(/* webpackIgnore: true */ "canvas");
    const factory = mod.createCanvas ?? (mod as any).default?.createCanvas;
    if (typeof factory === "function") {
      _createCanvas = (w, h) => factory(w, h) as unknown as CanvasLike;
      return _createCanvas;
    }
  } catch {
    // not installed or failed to load
  }

  throw new Error(
    "No canvas implementation available in Node.js.\n" +
    "Install one of:\n" +
    "  npm install canvas          (requires native build tools)\n" +
    "  npm install @napi-rs/canvas (prebuilt binaries, no build tools needed)"
  );
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function createCanvas(
  width: number,
  height: number
): Promise<CanvasLike> {
  if (isNodeEnv) {
    const factory = await getNodeCreateCanvas();
    return factory(width, height);
  }
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return el as unknown as CanvasLike;
}

export async function canvasToDataURL(
  canvas: CanvasLike,
  format: "png" | "jpeg",
  quality = 0.85
): Promise<string> {
  const mimeType = format === "jpeg" ? "image/jpeg" : "image/png";

  if (isNodeEnv) {
    // @napi-rs/canvas: async encode()
    if (typeof canvas.encode === "function") {
      const buf = await canvas.encode(format, format === "jpeg" ? Math.round(quality * 100) : undefined);
      return `data:${mimeType};base64,${buf.toString("base64")}`;
    }
    // Automattic canvas: sync toBuffer()
    if (typeof canvas.toBuffer === "function") {
      const buf = format === "jpeg"
        ? canvas.toBuffer("image/jpeg", { quality })
        : canvas.toBuffer("image/png");
      return `data:${mimeType};base64,${buf.toString("base64")}`;
    }
  }

  return (canvas as unknown as HTMLCanvasElement).toDataURL(mimeType, quality);
}

export async function canvasToUint8Array(
  canvas: CanvasLike,
  format: "png" | "jpeg",
  quality = 0.85
): Promise<Uint8Array> {
  if (isNodeEnv) {
    if (typeof canvas.encode === "function") {
      const buf = await canvas.encode(format, format === "jpeg" ? Math.round(quality * 100) : undefined);
      return new Uint8Array(buf);
    }
    if (typeof canvas.toBuffer === "function") {
      const buf = format === "jpeg"
        ? canvas.toBuffer("image/jpeg", { quality })
        : canvas.toBuffer("image/png");
      return new Uint8Array(buf);
    }
  }

  const dataUrl = (canvas as unknown as HTMLCanvasElement).toDataURL(
    format === "jpeg" ? "image/jpeg" : "image/png",
    quality
  );
  const base64 = dataUrl.split(",")[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
