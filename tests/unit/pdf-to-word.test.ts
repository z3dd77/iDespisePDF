import { describe, expect, it } from "vitest";
import { pdfToWord } from "@/lib/pdf/pdf-to-word";
import { makePdf } from "../fixtures/pdf-fixtures";

describe("pdfToWord", () => {
  it("produces a .docx file from a simple PDF", async () => {
    const pdf = await makePdf([[100, 100]]);
    const result = await pdfToWord(pdf, {}, "test.pdf");
    expect(result.files.length).toBe(1);
    expect(result.files[0].fileName).toBe("test.docx");
    expect(result.files[0].bytes.length).toBeGreaterThan(0);
    expect(result.files[0].pageCount).toBe(1);
    expect(result.notes.some((n) => n.includes("Conversion completed"))).toBe(true);
  });

  it("preserves multi-page sequence", async () => {
    const pdf = await makePdf([[100, 100], [120, 120]]);
    const result = await pdfToWord(pdf, {}, "multi.pdf");
    expect(result.files[0].pageCount).toBe(2);
  });
});
