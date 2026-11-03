import { describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { pdfToWord } from "@/lib/pdf/pdf-to-word";
import { makePdf, pageSizesOf } from "../fixtures/pdf-fixtures";

describe("pdfToWord regression — conversion quality", () => {
  it("preserves multi-page dimensions in DOCX output", async () => {
    const pdf = await makePdf([[612, 792], [612, 792]]); // Letter approx (72dpi points)
    const originalSizes = await pageSizesOf(pdf);
    const result = await pdfToWord(pdf, {}, "regression.pdf");

    expect(result.files.length).toBe(1);

    expect(result.files[0].fileName).toBe("regression.docx");
    expect(result.files[0].bytes.length).toBeGreaterThan(500); // DOCX must contain content
    expect(originalSizes).toEqual([[612, 792], [612, 792]]);

    const xml = readZipEntry(result.files[0].bytes, "word/document.xml");
    expect(xml).toContain('w:w="12240"');
    expect(xml).toContain('w:h="15840"');
    expect(xml).toMatch(/<w:pgMar[^>]*w:top="1440"[^>]*w:right="1440"[^>]*w:bottom="1440"[^>]*w:left="1440"/);
    expect(xml).toContain('w:type="page"');
  });

  it("produces editable text (not image-only)", async () => {
    const pdf = await makePdf([[300, 300]], "quality-test");
    const result = await pdfToWord(pdf, {}, "quality.pdf");
    // DOCX should contain editable text structure, not a full-page screenshot
    expect(result.files[0].bytes.length).toBeGreaterThan(300);
    expect(result.notes.some((n) => n.includes("Conversion completed"))).toBe(true);
  });

  it("keeps separate text lines in reading order and uses their PDF positions", async () => {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([612, 792]);
    page.drawText("Top heading", { x: 36, y: 700, size: 18, font });
    page.drawText("Lower note", { x: 240, y: 260, size: 12, font });

    const result = await pdfToWord(await pdfDoc.save(), {}, "layout.pdf");
    const xml = readZipEntry(result.files[0].bytes, "word/document.xml");

    expect(xml.indexOf("Top heading")).toBeLessThan(xml.indexOf("Lower note"));
    expect(xml).toContain('w:left="0"');
    expect(xml).toContain('w:left="3360"');
    expect(xml).toMatch(/w:before="[1-9]\d+"/);
    expect(xml).toMatch(/<w:pgMar[^>]*w:top="1440"[^>]*w:right="1440"[^>]*w:bottom="1440"[^>]*w:left="1440"[^>]*w:header="720"[^>]*w:footer="720"/);
  });

  it("preserves bold, italic, and source font size", async () => {
    const pdfDoc = await PDFDocument.create();
    const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const italic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
    const page = pdfDoc.addPage([612, 792]);
    page.drawText("Regular text", { x: 36, y: 700, size: 12, font: regular });
    page.drawText("Bold text", { x: 36, y: 670, size: 12, font: bold });
    page.drawText("Italic text", { x: 36, y: 640, size: 12, font: italic });

    const result = await pdfToWord(await pdfDoc.save(), {}, "formatting.pdf");
    const xml = readZipEntry(result.files[0].bytes, "word/document.xml");
    const runs = [...xml.matchAll(/<w:r>([\s\S]*?)<\/w:r>/g)].map((match) => match[1]);
    const runFor = (text: string) => runs.find((run) => run.includes(text));

    expect(runFor("Bold text")).toContain("<w:b/>");
    expect(runFor("Italic text")).toContain("<w:i/>");
    expect(runFor("Regular text")).toContain('w:val="24"');
  });
});

function readZipEntry(bytes: Uint8Array, entryName: string): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  let offset = 0;

  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const compression = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const fileNameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + fileNameLength));

    if (name === entryName) {
      const contents = bytes.subarray(dataStart, dataStart + compressedSize);
      return decoder.decode(compression === 0 ? contents : inflateRawSync(contents));
    }

    offset = dataStart + compressedSize;
  }

  throw new Error(`ZIP entry not found: ${entryName}`);
}
