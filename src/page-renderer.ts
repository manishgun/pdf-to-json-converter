import type { CanvasLike, CanvasRenderingContext2DLike } from "./canvas-factory.js";
import { createCanvas } from "./canvas-factory.js";
import type { Logger } from "./logger.js";

export interface RenderResult {
  canvas: CanvasLike;
  ctx: CanvasRenderingContext2DLike;
  scale: number;
  renderWidth: number;
  renderHeight: number;
}

/**
 * Render a pdf.js PDFPageProxy to a canvas.
 *
 * In pdf.js v4, CanvasFactory is a getDocument()-level option (not render()).
 * Since we supply canvasContext directly, pdf.js uses our canvas as-is.
 * No factory injection is needed for basic rendering.
 */
export async function renderPageToCanvas(
  page: import("pdfjs-dist").PDFPageProxy,
  desiredScale: number,
  maxDimension: number,
  logger: Logger
): Promise<RenderResult> {
  const viewport = page.getViewport({ scale: 1 });
  const pageWidth = viewport.width;
  const pageHeight = viewport.height;

  // Clamp scale to prevent OOM
  const maxScaleW = maxDimension / pageWidth;
  const maxScaleH = maxDimension / pageHeight;
  const maxScale = Math.min(maxScaleW, maxScaleH, 3);
  const scale = Math.min(desiredScale, maxScale);

  const renderWidth = Math.round(pageWidth * scale);
  const renderHeight = Math.round(pageHeight * scale);

  logger.log(
    `  renderPage: ${pageWidth.toFixed(0)}x${pageHeight.toFixed(0)} pts → ` +
    `${renderWidth}x${renderHeight}px (scale=${scale.toFixed(2)})`
  );

  const canvas = await createCanvas(renderWidth, renderHeight);
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2DLike;

  const scaledViewport = page.getViewport({ scale });

  const renderTask = page.render({
    canvasContext: ctx as unknown as CanvasRenderingContext2D,
    viewport: scaledViewport,
  });

  await renderTask.promise;

  return { canvas, ctx, scale, renderWidth, renderHeight };
}
