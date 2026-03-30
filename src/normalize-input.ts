/**
 * Normalize any supported input type to a clean Uint8Array.
 *
 * IMPORTANT: pdfjs-dist requires a Uint8Array with byteOffset === 0.
 * Node.js Buffers use a shared ArrayBuffer pool and often have byteOffset > 0,
 * so we must always copy them rather than wrap.
 *
 * Works in both Node.js and browser.
 */
export async function normalizeInput(
  input: Blob | Buffer | ArrayBuffer | Uint8Array
): Promise<Uint8Array> {
  // Blob (browser or Node 18+) — must come before Uint8Array check
  // because some environments have Blob as a class
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    const arrayBuffer = await input.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  }

  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }

  // Uint8Array or any subclass (including Node.js Buffer).
  // Always copy to a fresh Uint8Array with byteOffset === 0.
  // pdfjs-dist will throw "Please provide binary data as Uint8Array, rather
  // than Buffer" if it receives a Buffer or a Uint8Array with byteOffset > 0.
  if (input instanceof Uint8Array) {
    if (input.byteOffset === 0 && input.constructor === Uint8Array) {
      // Already clean — no copy needed
      return input;
    }
    // Buffer subclass or non-zero offset — make a clean copy
    return new Uint8Array(input);
  }

  throw new Error(
    `Unsupported input type: ${Object.prototype.toString.call(input)}. ` +
    `Expected Blob, Buffer, ArrayBuffer, or Uint8Array.`
  );
}
