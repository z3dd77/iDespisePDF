import {
  Combine,
  FileOutput,
  Images,
  ImagePlus,
  ListOrdered,
  Lock,
  Minimize2,
  RotateCw,
  Scissors,
  type LucideIcon,
} from "lucide-react";

export type ToolStatus = "planned" | "in-progress" | "available";

export type ToolSlug =
  | "merge"
  | "split"
  | "compress"
  | "rotate"
  | "reorder"
  | "extract-pages"
  | "images-to-pdf"
  | "pdf-to-images"
  | "protect"
  | "delete-pages"
  | "add-page-numbers"
  | "unlock"
  | "compare"
  | "pdf-to-word"
  | "pdf-to-excel"
  | "word-to-pdf"
  | "excel-to-pdf";

export type ToolDefinition = {
  slug: ToolSlug;
  name: string;
  summary: string;
  description: string;
  icon: LucideIcon;
  status: ToolStatus;
  /** Scope and limitations stated up front instead of discovered after the fact. */
  caveat?: string;
  capabilities: readonly string[];
};

export const STATUS_LABEL: Record<ToolStatus, string> = {
  planned: "Not built yet",
  "in-progress": "In progress",
  available: "Available",
};

export const TOOLS: readonly ToolDefinition[] = [
  {
    slug: "delete-pages",
    name: "Delete PDF Pages",
    summary: "Remove selected pages from a PDF.",
    description:
      "Choose pages to delete and produce a new PDF that preserves the original page order for the remaining pages.",
    icon: Scissors,
    status: "available",
    capabilities: [
      "Select pages via thumbnails or range input",
      "Prevent deletion of all pages",
      "Generate a new PDF without modifying the source",
    ],
  },
  {
    slug: "add-page-numbers",
    name: "Add Page Numbers",
    summary: "Overlay page numbers onto PDF pages.",
    description:
      "Configure number format, position, font size, colour and offset, then add visible page numbers to the document.",
    icon: Scissors,
    status: "available",
    capabilities: [
      "Top or bottom placement with left/center/right alignment",
      "Custom start number and offset",
      "Multiple formatting styles (1, 1 of N, Page 1 of N)",
    ],
  },
  {
    slug: "compare",
    name: "Compare PDFs",
    summary: "Show visual and textual differences between two PDFs.",
    description:
      "Compare page counts and selectable text on matching page numbers, with side-by-side page previews for visual review.",
    icon: Scissors,
    status: "available",
    capabilities: [
      "Compare selectable text on corresponding page numbers",
      "Highlight added or removed text and pages present only at the end of one PDF",
      "Review side-by-side page previews (visual differences are not detected automatically)",
    ],
  },
  {
    slug: "unlock",
    name: "Unlock PDF",
    summary: "Remove password protection from a PDF when the password is known.",
    description:
      "Enter the open password, decrypt the PDF locally, and output an unencrypted copy.",
    icon: Scissors,
    status: "available",
    capabilities: [
      "Prompt for password securely",
      "Validate password and report errors",
      "Produce an unprotected PDF",
    ],
  },

  {
    slug: "merge",
    name: "Merge PDFs",
    summary: "Join several PDFs into a single document, in the order you set.",
    description:
      "Combine multiple PDF files into one. Pages are copied in the order you arrange, and the output is assembled in this tab.",
    icon: Combine,
    status: "available",
    capabilities: [
      "Add two or more PDFs and arrange their order",
      "Combine them into one document without re-encoding pages",
      "Download the merged file directly from the browser",
    ],
  },
  {
    slug: "split",
    name: "Split PDF",
    summary: "Divide one PDF into separate files by page range.",
    description:
      "Break a document into smaller files by custom range, fixed group size, or one file per page. The source is only read.",
    icon: Scissors,
    status: "available",
    capabilities: [
      "Split at specific page ranges",
      "Split every N pages into equal parts",
      "Download each resulting file separately",
    ],
  },
  {
    slug: "compress",
    name: "Compress PDF",
    summary: "Reduce file size, with the quality tradeoff stated honestly.",
    description:
      "Re-render each page at a chosen resolution and quality, then rebuild the document. The result is measured against the original, and only offered when it is genuinely smaller.",
    icon: Minimize2,
    status: "available",
    caveat:
      "Compression works by re-rendering every page as an image. Selectable text, links, annotations, form fields, bookmarks, and accessibility data do not survive. If a rebuilt file is not smaller, no file is produced for it and the original is left untouched.",
    capabilities: [
      "Compress one or more PDFs with the same preset",
      "See the measured size before and after for each result",
      "Get no file instead of a larger one, with skipped files named and explained",
    ],
  },
  {
    slug: "rotate",
    name: "Rotate PDF",
    summary: "Turn pages upright, individually or all at once.",
    description:
      "Fix sideways scans. Rotation is applied to page orientation rather than re-rendering content, so text stays sharp and selectable.",
    icon: RotateCw,
    status: "available",
    capabilities: [
      "Rotate any page by 90, 180, or 270 degrees",
      "Apply one rotation to every page",
      "Preview the pending rotation before exporting",
    ],
  },
  {
    slug: "reorder",
    name: "Reorder pages",
    summary: "Drag pages into the order you actually want.",
    description:
      "Rearrange pages with a thumbnail grid, then export the new order. Original page content is copied, not re-rendered.",
    icon: ListOrdered,
    status: "available",
    capabilities: [
      "See page thumbnails for orientation",
      "Move pages with drag or keyboard controls",
      "Export the new page order as a new file",
    ],
  },
  {
    slug: "extract-pages",
    name: "Extract pages",
    summary: "Pull selected pages into a brand-new PDF.",
    description:
      "Keep only the pages you need. The source is never modified, and the new document contains exactly your selection.",
    icon: FileOutput,
    status: "available",
    capabilities: [
      "Select pages from a thumbnail grid or a range",
      "Build one new PDF from only the selected pages",
      "Leave the source file untouched",
    ],
  },
  {
    slug: "images-to-pdf",
    name: "Images to PDF",
    summary: "Turn PNG and JPEG images into one PDF.",
    description:
      "Bundle photos or scans into a single document with control over page size, fit, orientation, and margins.",
    icon: ImagePlus,
    status: "available",
    caveat:
      "PNG and JPEG only. HEIC, TIFF, SVG, and WebP are not supported. Images are embedded at their original resolution and are not recompressed, so the PDF can be larger than the source images.",
    capabilities: [
      "Add PNG or JPEG images and arrange their order",
      "Choose page size, fit, orientation, and margin",
      "Export one combined PDF",
    ],
  },
  {
    slug: "pdf-to-images",
    name: "PDF to images",
    summary: "Export PDF pages as PNG or JPEG files.",
    description:
      "Render pages to images for slides or previews. Output is raster, so text becomes pixels rather than selectable text.",
    icon: Images,
    status: "available",
    caveat:
      "PNG and JPEG output only, capped at 120 pages per run and by a per-page pixel budget. Rendering a large document at 3x can exhaust browser memory, so the cap is enforced with a clear message.",
    capabilities: [
      "Choose which pages to render",
      "Pick PNG or JPEG output and a scale",
      "Download images individually or in sequence",
    ],
  },
  {
    slug: "protect",
    name: "Protect PDF",
    summary: "Add real AES-256 password protection.",
    description:
      "Encrypt a PDF so it cannot be opened without the password you set. Encryption happens in this tab; the password is never stored or transmitted.",
    icon: Lock,
    status: "available",
    caveat:
      "Permission flags (printing, copying, editing) are advisory: some third-party tools ignore them. The open password is the real protection. A lost password cannot be recovered by this app.",
    capabilities: [
      "Encrypt a PDF with a user-supplied password",
      "Set owner permissions for printing, copying, and editing",
      "Verify the output requires the password",
    ],
  },
  {
    slug: "pdf-to-word",
    name: "PDF to Word",
    summary: "Convert a PDF into a Microsoft Word document.",
    description: "Extract the text and layout from a PDF and produce a .docx file.",
    icon: FileOutput,
    status: "available",
    capabilities: [
      "Convert PDF pages to editable Word format",
      "Preserve page dimensions and orientation",
      "Extract embedded images and reconstruct tables",
      "Support OCR for scanned pages (offline)",
    ],
  },
  {
    slug: "pdf-to-excel",
    name: "PDF to Excel",
    summary: "Extract PDF text into a single Excel column.",
    description:
      "Extract selectable text from each PDF page into a separate Excel worksheet, keeping each text line in column A.",
    icon: FileOutput,
    status: "available",
    caveat:
      "Column detection is heuristic and works best when the PDF has selectable text and consistent column spacing. Scanned pages need OCR and are not extracted.",
    capabilities: [
      "Create one worksheet for each page with selectable text",
      "Keep each text line in column A in reading order",
      "Export the extracted data as an .xlsx workbook locally",
    ],
  },
  {
    slug: "word-to-pdf",
    name: "Word to PDF",
    summary: "Convert a Word document into a PDF.",
    description: "Take a .docx file and produce a PDF preserving layout.",
    icon: FileOutput,
    status: "planned",
    capabilities: [
      "Convert Word documents to PDF",
    ],
  },
  {
    slug: "excel-to-pdf",
    name: "Excel to PDF",
    summary: "Convert an Excel spreadsheet into a PDF.",
    description: "Render an .xlsx file as a PDF document.",
    icon: FileOutput,
    status: "planned",
    capabilities: [
      "Convert Excel sheets to PDF",
    ],
  },
];

const HIDDEN_TOOL_SLUGS: readonly ToolSlug[] = ["word-to-pdf", "excel-to-pdf"];
export const LISTED_TOOLS = TOOLS.filter(
  (tool) => !HIDDEN_TOOL_SLUGS.includes(tool.slug),
);

export function getTool(slug: ToolSlug): ToolDefinition {
  const tool = TOOLS.find((candidate) => candidate.slug === slug);

  if (!tool) {
    throw new Error(`Unknown tool slug: ${slug}`);
  }

  return tool;
}
export const TOOL_COUNT = LISTED_TOOLS.length;
export const AVAILABLE_TOOL_COUNT = LISTED_TOOLS.filter(
  (tool) => tool.status === "available",
).length;
