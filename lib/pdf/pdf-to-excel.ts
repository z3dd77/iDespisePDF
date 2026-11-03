import { strToU8, zipSync } from "fflate";
import type { PDFPageProxy } from "pdfjs-dist";

import { PdfToolkitError } from "./errors";
import { openPdfDocument, yieldToUi } from "./raster";
import { stripExtension } from "./validate";
import type { ProcessingResult, ProgressReporter } from "./types";

type PdfTextItem = {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
};

type PositionedTextItem = PdfTextItem & {
  x: number;
  y: number;
};

type TextStyle = {
  fontFamily: string;
  bold: boolean;
  italic: boolean;
};

type TextRun = {
  text: string;
  style: TextStyle;
  size: number;
};

type Cell = {
  runs: TextRun[];
};

type WorksheetRow = {
  cells: string[];
  height: number;
};

type Worksheet = {
  pageNumber: number;
  rows: WorksheetRow[];
  columnWidths: number[];
};

export async function pdfToExcel(
  inputBytes: Uint8Array,
  fileName: string,
  onProgress?: ProgressReporter,
): Promise<ProcessingResult> {
  const { doc, pageCount, destroy } = await openPdfDocument(inputBytes);
  const worksheets: Worksheet[] = [];
  const emptyPages: number[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);

      try {
        const content = await page.getTextContent();
        const items = content.items.filter(isPdfTextItem).filter((item) => item.str.trim().length > 0);
        const lines = groupLines(items);
        const fontStyles = await getFontStyles(page, items);
        const cellRows = lines
          .map((line) => lineToCell(line, content.styles, fontStyles))
          .filter((cell) => cell.runs.length > 0);

        if (cellRows.length === 0) {
          emptyPages.push(pageNumber);
        } else {
          worksheets.push({
            pageNumber,
            ...buildRows(cellRows, lines),
          });
        }
      } finally {
        page.cleanup();
      }

      onProgress?.({ completed: pageNumber, total: pageCount });
      await yieldToUi();
    }

    if (worksheets.length === 0) {
      throw new PdfToolkitError("no-result", "No selectable text was found in the PDF.");
    }

    const workbookBytes = createWorkbook(worksheets);
    const notes = [
      "Each page with selectable text is exported to its own worksheet.",
      "Each text line stays in column A. Line spacing, font family, size, bold, and italic styles are preserved where available; review the workbook for layout differences.",
    ];

    if (emptyPages.length > 0) {
      notes.push(
        `Pages ${emptyPages.join(", ")} had no selectable text and were not exported. Scanned pages require OCR.`,
      );
    }

    return {
      files: [{
        fileName: `${stripExtension(fileName)}.xlsx`,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        bytes: workbookBytes,
        pageCount: worksheets.length,
      }],
      notes,
    };
  } finally {
    await destroy();
  }
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
  if (!item || typeof item !== "object") {
    return false;
  }

  const value = item as Record<string, unknown>;
  return typeof value.str === "string"
    && typeof value.dir === "string"
    && Array.isArray(value.transform)
    && value.transform.length >= 6
    && value.transform.every((part) => typeof part === "number")
    && typeof value.width === "number"
    && typeof value.height === "number"
    && typeof value.fontName === "string"
    && typeof value.hasEOL === "boolean";
}

function groupLines(items: readonly PdfTextItem[]): PositionedTextItem[][] {
  const positioned = items
    .map((item) => ({
      ...item,
      x: item.transform[4],
      y: item.transform[5],
    }))
    .filter((item) => Number.isFinite(item.x) && Number.isFinite(item.y))
    .sort((left, right) => right.y - left.y || left.x - right.x);
  const lines: PositionedTextItem[][] = [];

  for (const item of positioned) {
    const line = lines.find((candidate) => {
      const baseline = candidate[0].y;
      const tolerance = Math.max(
        2,
        Math.min(5, Math.max(item.height, candidate[0].height) * 0.25),
      );
      return Math.abs(item.y - baseline) <= tolerance;
    });

    if (line) {
      line.push(item);
      line.sort((left, right) => left.x - right.x);
    } else {
      lines.push([item]);
    }
  }

  return lines;
}

async function getFontStyles(
  page: PDFPageProxy,
  items: readonly PdfTextItem[],
): Promise<Map<string, Omit<TextStyle, "fontFamily">>> {
  const styles = new Map<string, Omit<TextStyle, "fontFamily">>();
  const fontNames = [...new Set(items.map((item) => item.fontName))];
  if (fontNames.length === 0) {
    return styles;
  }

  await page.getOperatorList();
  for (const fontName of fontNames) {
    const font = page.commonObjs.get(fontName);
    const metadata = font && typeof font === "object"
      ? font as { bold?: unknown; italic?: unknown; name?: unknown; loadedName?: unknown }
      : {};
    const description = [metadata.name, metadata.loadedName]
      .filter((name): name is string => typeof name === "string")
      .join(" ");

    styles.set(fontName, {
      bold: typeof metadata.bold === "boolean" ? metadata.bold : /bold|black|heavy/i.test(description),
      italic: typeof metadata.italic === "boolean" ? metadata.italic : /italic|oblique/i.test(description),
    });
  }

  return styles;
}

function lineToCell(
  line: readonly PositionedTextItem[],
  pdfStyles: Record<string, { fontFamily: string }>,
  fontStyles: ReadonlyMap<string, Omit<TextStyle, "fontFamily">>,
): Cell {
  const cell: Cell = { runs: [] };
  let previousItem: PositionedTextItem | null = null;

  for (const item of line) {
    const gap = previousItem ? item.x - previousItem.x - previousItem.width : 0;
    const rawFamily = pdfStyles[item.fontName]?.fontFamily;
    const fontFamily = rawFamily === "serif"
      ? "Times New Roman"
      : rawFamily === "monospace"
        ? "Courier New"
        : rawFamily === "sans-serif" || !rawFamily
          ? "Arial"
          : rawFamily;
    const style = {
      fontFamily,
      bold: fontStyles.get(item.fontName)?.bold ?? /bold/i.test(item.fontName),
      italic: fontStyles.get(item.fontName)?.italic ?? /italic/i.test(item.fontName),
    };
    const text = item.str.trim();

    if (previousItem && gap > Math.max(1, item.height * 0.15) && cell.runs.length > 0) {
      cell.runs[cell.runs.length - 1].text += " ";
    }

    if (text) {
      cell.runs.push({ text, style, size: Math.max(1, item.height) });
    }

    previousItem = item;
  }

  return cell;
}

function buildRows(
  cells: readonly Cell[],
  lines: readonly PositionedTextItem[][],
): Pick<Worksheet, "rows" | "columnWidths"> {
  const rows = cells.map((cell, rowIndex) => {
    const value = cell.runs.map((run) => (
        `<r><rPr><rFont val="${escapeXml(run.style.fontFamily)}"/>` +
        `${run.style.bold ? "<b/>" : ""}${run.style.italic ? "<i/>" : ""}` +
        `<sz val="${Math.round(run.size * 2)}"/></rPr>` +
        `<t xml:space="preserve">${escapeXml(run.text)}</t></r>`
      )).join("");
    const line = lines[rowIndex];
    const currentY = Math.max(...line.map((item) => item.y));
    const nextLine = lines[rowIndex + 1];
    const nextY = nextLine ? Math.max(...nextLine.map((item) => item.y)) : null;
    const fontHeight = Math.max(...line.map((item) => item.height));
    const lineHeight = nextY === null ? fontHeight * 1.2 : currentY - nextY;

    return { cells: [value], height: Math.max(fontHeight * 1.2, lineHeight) };
  });

  return { rows, columnWidths: [140] };
}

function createWorkbook(worksheets: readonly Worksheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypesXml(worksheets.length)),
    "_rels/.rels": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    ),
    "xl/workbook.xml": strToU8(workbookXml(worksheets)),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelationshipsXml(worksheets.length)),
  };

  worksheets.forEach((worksheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(worksheetXml(worksheet));
  });

  return zipSync(files, { level: 6 });
}

function contentTypesXml(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, index) =>
      `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join("");

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets +
    "</Types>";
}

function workbookXml(worksheets: readonly Worksheet[]): string {
  const sheets = worksheets
    .map(
      (worksheet, index) =>
        `<sheet name="Page ${worksheet.pageNumber}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    )
    .join("");

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheets}</sheets></workbook>`;
}

function workbookRelationshipsXml(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, index) =>
      `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
  ).join("");

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets +
    "</Relationships>";
}

function worksheetXml(worksheet: Worksheet): string {
  const columnXml = worksheet.columnWidths
    .map(
      (width, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${width.toFixed(2)}" customWidth="1"/>`,
    )
    .join("");
  const rowXml = worksheet.rows
    .map((row, rowIndex) => {
      const cells = row.cells
        .map((value, columnIndex) => {
          const reference = `${columnName(columnIndex + 1)}${rowIndex + 1}`;
          return value
            ? `<c r="${reference}" t="inlineStr"><is>${value}</is></c>`
            : "";
        })
        .join("");
      return `<row r="${rowIndex + 1}" ht="${row.height.toFixed(2)}" customHeight="1">${cells}</row>`;
    })
    .join("");

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<cols>${columnXml}</cols><sheetData>${rowXml}</sheetData>` +
    '<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>' +
    "</worksheet>";
}

function columnName(column: number): string {
  let value = column;
  let name = "";

  while (value > 0) {
    value -= 1;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }

  return name;
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
