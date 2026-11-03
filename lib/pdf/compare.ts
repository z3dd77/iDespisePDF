import { openPdfDocument, yieldToUi } from "./raster";
import type { ProgressReporter } from "./types";

export type PageComparisonStatus =
  | "same"
  | "changed"
  | "only-before"
  | "only-after"
  | "no-text";

export type PageComparison = {
  pageNumber: number;
  status: PageComparisonStatus;
  removedLines: string[];
  addedLines: string[];
};

export type PdfComparison = {
  beforePageCount: number;
  afterPageCount: number;
  pages: PageComparison[];
};

type PdfDocument = Awaited<ReturnType<typeof openPdfDocument>>;

type PdfTextItem = {
  str: string;
  hasEOL: boolean;
};

export async function comparePdfs(
  beforeBytes: Uint8Array,
  afterBytes: Uint8Array,
  onProgress?: ProgressReporter,
): Promise<PdfComparison> {
  const before = await openPdfDocument(beforeBytes);

  try {
    const after = await openPdfDocument(afterBytes);

    try {
      const totalPages = before.pageCount + after.pageCount;
      let completed = 0;
      const beforePages = await extractPages(before, () => {
        completed += 1;
        onProgress?.({ completed, total: totalPages });
      });
      const afterPages = await extractPages(after, () => {
        completed += 1;
        onProgress?.({ completed, total: totalPages });
      });

      return {
        beforePageCount: before.pageCount,
        afterPageCount: after.pageCount,
        pages: comparePageTexts(beforePages, afterPages),
      };
    } finally {
      await after.destroy();
    }
  } finally {
    await before.destroy();
  }
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
  if (!item || typeof item !== "object") {
    return false;
  }

  const value = item as Record<string, unknown>;
  return typeof value.str === "string" && typeof value.hasEOL === "boolean";
}

async function extractPages(
  document: PdfDocument,
  onPage: () => void,
): Promise<string[]> {
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= document.pageCount; pageNumber += 1) {
    const page = await document.doc.getPage(pageNumber);

    try {
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = "";

      for (const item of content.items) {
        if (!isPdfTextItem(item)) {
          continue;
        }

        currentLine += item.str;

        if (item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = "";
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      pages.push(lines.join("\n"));
    } finally {
      page.cleanup();
    }

    onPage();
    await yieldToUi();
  }

  return pages;
}

function normalizeLine(line: string): string {
  return line.trim().replace(/\s+/g, " ");
}

function diffLines(
  beforeText: string,
  afterText: string,
): { removedLines: string[]; addedLines: string[] } {
  const beforeLines = beforeText.split("\n").filter((line) => line.trim());
  const afterLines = afterText.split("\n").filter((line) => line.trim());
  const remainingAfter = new Map<string, number>();

  for (const line of afterLines) {
    const key = normalizeLine(line);
    remainingAfter.set(key, (remainingAfter.get(key) ?? 0) + 1);
  }

  const removedLines: string[] = [];

  for (const line of beforeLines) {
    const key = normalizeLine(line);
    const count = remainingAfter.get(key) ?? 0;

    if (count > 0) {
      remainingAfter.set(key, count - 1);
    } else {
      removedLines.push(line);
    }
  }

  const remainingBefore = new Map<string, number>();

  for (const line of beforeLines) {
    const key = normalizeLine(line);
    remainingBefore.set(key, (remainingBefore.get(key) ?? 0) + 1);
  }

  const addedLines: string[] = [];

  for (const line of afterLines) {
    const key = normalizeLine(line);
    const count = remainingBefore.get(key) ?? 0;

    if (count > 0) {
      remainingBefore.set(key, count - 1);
    } else {
      addedLines.push(line);
    }
  }

  return { removedLines, addedLines };
}

function comparePageTexts(
  beforePages: readonly string[],
  afterPages: readonly string[],
): PageComparison[] {
  const pageCount = Math.max(beforePages.length, afterPages.length);

  return Array.from({ length: pageCount }, (_, index) => {
    const beforeText = beforePages[index] ?? "";
    const afterText = afterPages[index] ?? "";
    const pageNumber = index + 1;

    if (index >= beforePages.length) {
      return {
        pageNumber,
        status: "only-after",
        removedLines: [],
        addedLines: afterText.split("\n").filter(Boolean),
      };
    }

    if (index >= afterPages.length) {
      return {
        pageNumber,
        status: "only-before",
        removedLines: beforeText.split("\n").filter(Boolean),
        addedLines: [],
      };
    }

    if (!beforeText.trim() && !afterText.trim()) {
      return {
        pageNumber,
        status: "no-text",
        removedLines: [],
        addedLines: [],
      };
    }

    const { removedLines, addedLines } = diffLines(beforeText, afterText);
    const sameText =
      normalizeLine(beforeText) === normalizeLine(afterText);

    return {
      pageNumber,
      status: sameText ? "same" : "changed",
      removedLines,
      addedLines,
    };
  });
}
