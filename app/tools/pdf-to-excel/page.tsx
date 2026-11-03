import type { Metadata } from "next";

import { PdfToExcelTool } from "@/components/tools/pdf-to-excel-tool";
import { getTool } from "@/lib/tools";

const tool = getTool("pdf-to-excel");

export const metadata: Metadata = {
  title: tool.name,
  description: tool.summary,
};

export default function PdfToExcelPage() {
  return <PdfToExcelTool />;
}
