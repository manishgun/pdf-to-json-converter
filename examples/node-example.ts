/**
 * Example: Node.js usage
 *
 * Prerequisites:
 *   npm install canvas  (native build required)
 *   ts-node examples/node-example.ts ./invoice.pdf
 */

import { readFileSync, writeFileSync } from "fs";
import parsePdfToJson from "../dist/index.js";
import type { ParsedPdfDocument } from "../src/index.js";

async function main() {
  const pdfPath = process.argv[2] || "./sample.pdf";

  console.log(`Reading PDF: ${pdfPath}`);

  let pdfBuffer: Buffer;
  try {
    pdfBuffer = readFileSync(pdfPath);
  } catch (e) {
    console.error(`Could not read file: ${pdfPath}`);
    process.exit(1);
  }

  console.log("Parsing PDF...");

  const result: ParsedPdfDocument = await parsePdfToJson(pdfBuffer, {
    renderScale: 2,
    maxCanvasDimension: 4096,
    useJpegBackground: false,
    binaryBackground: false,
    debug: false,
    verbose: true,
  });

  console.log(`\nResult: ${result.meta.pageCount} page(s)\n`);

  for (const [i, page] of result.pages.entries()) {
    console.log(`Page ${i + 1}:`);
    console.log(`  Dimensions: ${page.width}x${page.height} pts`);
    console.log(`  Rotation: ${page.rotation}°`);
    console.log(`  Text lines: ${page.texts.length}`);
    console.log(`  Background format: ${page.background.format}`);

    const bgData = page.background.data as string;
    console.log(
      `  Background size: ${Math.round(bgData.length / 1024)}KB (base64)`
    );

    console.log("\n  Sample text lines:");
    for (const line of page.texts.slice(0, 10)) {
      console.log(
        `    "${line.text}" @ (${line.x.toFixed(1)}, ${line.y.toFixed(1)}) ` +
          `${line.width.toFixed(0)}x${line.height.toFixed(0)}pts ` +
          `fs=${line.fontSize.toFixed(1)} conf=${line.confidenceScore}`
      );
    }
  }

  // Save output JSON (strip background data for readability)
  const outputJson = {
    ...result,
    pages: result.pages.map((p) => ({
      ...p,
      background: {
        ...p.background,
        data: `<${typeof p.background.data === "string" ? "base64" : "binary"} data, ${Math.round((p.background.data as string).length / 1024)}KB>`,
      },
    })),
  };

  writeFileSync("output.json", JSON.stringify(outputJson, null, 2));
  console.log("\nSaved output.json (background data omitted for readability)");

  // Save actual result with background
  writeFileSync("output-full.json", JSON.stringify(result, null, 2));
  console.log("Saved output-full.json (full result with background data)");
}

main().catch(console.error);
