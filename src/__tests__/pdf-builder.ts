/**
 * Builds a minimal but valid PDF binary in memory.
 * Uses only a standard Type1 font (Helvetica) — no embedding required.
 *
 * @param lines  Array of {text, x, y, size} to place on a single page.
 * @param width  Page width in pts (default 612 = US Letter)
 * @param height Page height in pts (default 792 = US Letter)
 */
export function buildMinimalPdf(
  lines: Array<{ text: string; x: number; y: number; size: number }>,
  width = 612,
  height = 792
): Uint8Array {
  // Build the content stream
  const streamParts: string[] = ["BT", "/F1 0 Tf"]; // font set per line
  for (const ln of lines) {
    streamParts.push(`/F1 ${ln.size} Tf`);
    streamParts.push(`${ln.x} ${ln.y} Td`);
    // Reset Td each time using absolute-ish positioning
    streamParts.push(`(${escapePdfString(ln.text)}) Tj`);
    // Move back so next Td is additive from origin
    streamParts.push(`-${ln.x} -${ln.y} Td`);
  }
  streamParts.push("ET");
  const streamBody = streamParts.join("\n");

  const objects: string[] = [];

  // 1: Catalog
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  // 2: Pages
  objects.push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj");
  // 3: Page
  objects.push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}]\n` +
      `   /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj`
  );
  // 4: Content stream
  objects.push(
    `4 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj`
  );
  // 5: Font
  objects.push(
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj"
  );

  // Build the file with xref table
  const header = "%PDF-1.4\n";
  let body = header;
  const offsets: number[] = [];

  for (const obj of objects) {
    offsets.push(body.length);
    body += obj + "\n\n";
  }

  const xrefOffset = body.length;
  body += "xref\n";
  body += `0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (const off of offsets) {
    body += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  body += `startxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(body);
}

function escapePdfString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
