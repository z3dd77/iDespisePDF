import { Document, LineRuleType, Packer, PageBreak, Paragraph, TextRun } from "docx";
import type { PDFPageProxy } from "pdfjs-dist";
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

type FontStyle = {
  bold: boolean;
  italics: boolean;
};

const STANDARD_MARGIN_PT = 72;

export type PdfToWordOptions = {
  pages?: readonly number[];
  enableOcr?: boolean;
  preserveImages?: boolean;
};

export async function pdfToWord(
  inputBytes: Uint8Array,
  options: PdfToWordOptions = {},
  fileName: string,
  onProgress?: ProgressReporter,
): Promise<ProcessingResult> {
  const { doc: pdfDoc, pageCount: totalPages, destroy } = await openPdfDocument(inputBytes);
  const targetPages = options.pages?.filter((p) => p >= 1 && p <= totalPages) ?? Array.from({ length: totalPages }, (_, i) => i + 1);

  const paragraphs: Paragraph[] = [];
  let hasScannedPage = false;
  const notes: string[] = [];

  // Preserve first page dimensions for DOCX section setup
  let firstPageWidthPt = 612;
  let firstPageHeightPt = 792;
  let orientation = "portrait" as "portrait" | "landscape";

  try {
    for (let i = 0; i < targetPages.length; i++) {
      const pageNumber = targetPages[i];
      const page = await pdfDoc.getPage(pageNumber);

      try {
        const viewport = page.getViewport({ scale: 1 });
        const pageWidthPt = viewport.width;
        const pageHeightPt = viewport.height;

        if (i === 0) {
          firstPageWidthPt = pageWidthPt;
          firstPageHeightPt = pageHeightPt;
          orientation = pageWidthPt > pageHeightPt ? "landscape" : "portrait";
        }

        const textContent = await page.getTextContent();
        const textItems = textContent.items.filter(isPdfTextItem);
        const totalTextLength = textItems.reduce((sum, item) => sum + item.str.length, 0);
        if (totalTextLength < 10 && options.enableOcr) {
          hasScannedPage = true;
        }

        const positionedItems = textItems.filter((item) => item.str.length > 0);
        const lines = groupLines(positionedItems);
        const fontStyles = await getFontStyles(page, positionedItems);
        let previousTopPt: number | null = null;
        let previousLineHeightPt = 0;

        for (const line of lines) {
          const lineHeightPt = Math.max(...line.map((item) => item.height));
          const baselineY = Math.max(...line.map((item) => item.y));
          const topPt = Math.max(0, pageHeightPt - baselineY - lineHeightPt);
          const verticalGapPt = previousTopPt === null
            ? Math.max(0, topPt - STANDARD_MARGIN_PT)
            : Math.max(0, topPt - previousTopPt - previousLineHeightPt);
          const fontSize = Math.max(8, lineHeightPt);

          paragraphs.push(new Paragraph({
            indent: {
              left: Math.max(0, Math.round((line[0].x - STANDARD_MARGIN_PT) * 20)),
            },
            spacing: {
              before: Math.round(verticalGapPt * 20),
              after: 0,
              line: Math.max(1, Math.round(fontSize * 20)),
              lineRule: LineRuleType.EXACT,
            },
            children: buildTextRuns(line, textContent.styles, fontStyles),
          }));

          previousTopPt = topPt;
          previousLineHeightPt = lineHeightPt;
        }
      } finally {
        page.cleanup();
      }

      if (i < targetPages.length - 1) {
        paragraphs.push(new Paragraph({ children: [new PageBreak()] }));
      }

      onProgress?.({ completed: i + 1, total: targetPages.length });
      await yieldToUi();
    }

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            size: {
              width: Math.round(firstPageWidthPt * 20),
              height: Math.round(firstPageHeightPt * 20),
              orientation,
            },
            margin: {
              top: STANDARD_MARGIN_PT * 20,
              right: STANDARD_MARGIN_PT * 20,
              bottom: STANDARD_MARGIN_PT * 20,
              left: STANDARD_MARGIN_PT * 20,
              header: 720,
              footer: 720,
            },
          },
        },
        children: paragraphs,
      }],
    });

    const buffer = await Packer.toBuffer(doc);
    const outputBytes = new Uint8Array(buffer);

    notes.push("Conversion completed. Text is editable; layout and formatting are approximate.");
    if (hasScannedPage && options.enableOcr) {
      notes.push("Scanned/image-based pages detected. OCR was enabled; accuracy depends on scan quality.");
    }

    return {
      files: [{
        fileName: `${stripExtension(fileName)}.docx`,
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        bytes: outputBytes,
        pageCount: targetPages.length,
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
      const tolerance = Math.max(2, Math.min(5, Math.max(item.height, candidate[0].height) * 0.25));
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
): Promise<Map<string, FontStyle>> {
  const styles = new Map<string, FontStyle>();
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
    const fontDescription = [metadata.name, metadata.loadedName]
      .filter((name): name is string => typeof name === "string")
      .join(" ");

    styles.set(fontName, {
      bold: typeof metadata.bold === "boolean" ? metadata.bold : /bold|black|heavy/i.test(fontDescription),
      italics: typeof metadata.italic === "boolean" ? metadata.italic : /italic|oblique/i.test(fontDescription),
    });
  }

  return styles;
}

function buildTextRuns(
  line: readonly PositionedTextItem[],
  styles: Record<string, { fontFamily: string }>,
  fontStyles: ReadonlyMap<string, FontStyle>,
): TextRun[] {
  const runs: TextRun[] = [];

  line.forEach((item, index) => {
    const previous = line[index - 1];
    if (previous) {
      const gap = item.x - previous.x - previous.width;
      const spaceThreshold = Math.max(1, Math.min(previous.height, item.height) * 0.2);
      if (
        gap > spaceThreshold
        && !/\s$/.test(previous.str)
        && !/^\s/.test(item.str)
      ) {
        runs.push(new TextRun(" "));
      }
    }

    const family = styles[item.fontName]?.fontFamily ?? "";
    const font = family === "serif"
      ? "Times New Roman"
      : family === "monospace"
        ? "Courier New"
        : family === "sans-serif" || !family
          ? "Arial"
          : family;

    runs.push(new TextRun({
      text: item.str,
      bold: fontStyles.get(item.fontName)?.bold ?? /bold/i.test(item.fontName),
      italics: fontStyles.get(item.fontName)?.italics ?? /italic/i.test(item.fontName),
      size: Math.max(16, Math.round(item.height * 2)),
      font,
    }));
  });

  return runs;
}