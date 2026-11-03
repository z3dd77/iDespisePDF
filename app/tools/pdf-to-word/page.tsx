import type { Metadata } from "next";

import { PdfToWordTool } from "@/components/tools/pdf-to-word-tool";
import { getTool } from "@/lib/tools";

const tool = getTool("pdf-to-word");

export const metadata: Metadata = {
  title: tool.name,
  description: tool.summary,
};

export default function PdfToWordPage() {
  return <PdfToWordTool />;
}
