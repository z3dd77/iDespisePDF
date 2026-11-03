import type { Metadata } from "next";

import { CompareTool } from "@/components/tools/compare-tool";
import { getTool } from "@/lib/tools";

const tool = getTool("compare");

export const metadata: Metadata = {
  title: tool.name,
  description: tool.summary,
};

export default function ComparePage() {
  return <CompareTool />;
}
