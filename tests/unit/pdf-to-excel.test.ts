import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";

import { pdfToExcel } from "@/lib/pdf/pdf-to-excel";

describe("pdfToExcel", () => {
  it("exports positioned page text into separate Excel worksheets", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);

    for (const [pageIndex, rows] of [
      [
        ["Name", "Quantity", "Price & tax"],
        ["Apples", "3", "$2.50"],
      ],
      [
        ["Item", "Total"],
        ["Pears", "$4.00"],
      ],
    ].entries()) {
      const page = pdf.addPage([612, 792]);
      rows.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
          page.drawText(value, {
            x: [36, 220, 400][columnIndex],
            y: 720 - rowIndex * 30 - pageIndex * 2,
            size: 12,
            font,
          });
        });
      });
    }

    const result = await pdfToExcel(await pdf.save(), "tables.pdf");
    const workbook = unzipSync(result.files[0].bytes);
    const workbookXml = strFromU8(workbook["xl/workbook.xml"]);
    const firstSheet = strFromU8(workbook["xl/worksheets/sheet1.xml"]);
    const secondSheet = strFromU8(workbook["xl/worksheets/sheet2.xml"]);

    expect(result.files).toHaveLength(1);
    expect(result.files[0].fileName).toBe("tables.xlsx");
    expect(result.files[0].mimeType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(result.files[0].pageCount).toBe(2);
    expect(workbookXml).toContain('name="Page 1"');
    expect(workbookXml).toContain('name="Page 2"');
    expect(firstSheet).toContain('r="A1"');
    expect(firstSheet).toContain('r="A2"');
    expect(firstSheet).not.toMatch(/<c r="[B-Z]/);
    expect(firstSheet).toContain("Price &amp; tax");
    expect(firstSheet).toContain("Quantity");
    expect(firstSheet).toContain("Apples");
    expect(firstSheet).toContain("$2.50");
    expect(secondSheet).toContain("Pears");
    expect(result.notes.some((note) => note.includes("column A"))).toBe(true);
    expect(firstSheet).toContain('<col min="1" max="1" width="140.00" customWidth="1"/>');
    expect(firstSheet).toMatch(/<row r="1" ht="[1-9]\d*\.\d{2}" customHeight="1">/);
  });

  it("preserves bold, italic, font size, and family in Excel cells", async () => {
    const pdf = await PDFDocument.create();
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
    const page = pdf.addPage([612, 792]);
    page.drawText("Regular", { x: 36, y: 720, size: 12, font: regular });
    page.drawText("Bold", { x: 36, y: 690, size: 14, font: bold });
    page.drawText("Italic", { x: 36, y: 660, size: 10, font: italic });

    const result = await pdfToExcel(await pdf.save(), "styles.pdf");
    const workbook = unzipSync(result.files[0].bytes);
    const worksheet = strFromU8(workbook["xl/worksheets/sheet1.xml"]);

    expect(worksheet).toContain('<rFont val="Arial"/>');
    expect(worksheet).toContain("<b/>");
    expect(worksheet).toContain("<i/>");
    expect(worksheet).toContain('<sz val="28"/>');
    expect(worksheet).toContain('<sz val="20"/>');
  });

  it("rejects PDFs that have no selectable text", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([612, 792]);

    await expect(pdfToExcel(await pdf.save(), "scan.pdf")).rejects.toMatchObject({
      code: "no-result",
    });
  });
});
