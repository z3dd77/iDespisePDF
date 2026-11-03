import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";

import { comparePdfs } from "@/lib/pdf/compare";

async function createPdf(pages: readonly (readonly string[])[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  for (const lines of pages) {
    const page = pdf.addPage([612, 792]);
    lines.forEach((line, index) => {
      page.drawText(line, {
        x: 36,
        y: 720 - index * 24,
        size: 12,
        font,
      });
    });
  }

  return pdf.save();
}

describe("comparePdfs", () => {
  it("reports changed text and pages that only exist in one document", async () => {
    const before = await createPdf([
      ["Invoice", "Amount: $10"],
      ["Terms and conditions"],
    ]);
    const after = await createPdf([
      ["Invoice", "Amount: $15"],
      ["Terms and conditions"],
      ["Additional notes"],
    ]);
    const progress: Array<{ completed: number; total: number }> = [];

    const result = await comparePdfs(before, after, (value) => {
      progress.push(value);
    });

    expect(result.beforePageCount).toBe(2);
    expect(result.afterPageCount).toBe(3);
    expect(result.pages.map((page) => page.status)).toEqual([
      "changed",
      "same",
      "only-after",
    ]);
    expect(result.pages[0].removedLines).toContain("Amount: $10");
    expect(result.pages[0].addedLines).toContain("Amount: $15");
    expect(result.pages[2].addedLines).toContain("Additional notes");
    expect(progress.at(-1)).toEqual({ completed: 5, total: 5 });
  });

  it("marks pages with no selectable text for visual review", async () => {
    const before = await createPdf([[]]);
    const after = await createPdf([[]]);

    const result = await comparePdfs(before, after);

    expect(result.pages).toEqual([
      expect.objectContaining({
        pageNumber: 1,
        status: "no-text",
        removedLines: [],
        addedLines: [],
      }),
    ]);
  });

  it("reports reordered text even when the same lines remain", async () => {
    const before = await createPdf([["First line", "Second line"]]);
    const after = await createPdf([["Second line", "First line"]]);

    const result = await comparePdfs(before, after);

    expect(result.pages[0]).toMatchObject({
      status: "changed",
      removedLines: [],
      addedLines: [],
    });
  });
});
