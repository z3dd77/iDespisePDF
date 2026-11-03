"use client";

import { useState } from "react";
import { FileOutput } from "lucide-react";

import { ErrorList, ErrorNotice } from "@/components/tools/error-notice";
import { FileDropZone } from "@/components/tools/file-drop-zone";
import { ProgressPanel } from "@/components/tools/progress-panel";
import { ResultPanel } from "@/components/tools/result-panel";
import { SelectedFileCard } from "@/components/tools/selected-file";
import { ToolShell } from "@/components/tools/tool-shell";
import { useToolJob } from "@/hooks/use-tool-job";
import { readPdfFiles, type IntakeFile } from "@/lib/files";
import { pdfToExcel } from "@/lib/pdf/pdf-to-excel";
import type { ProcessingResult } from "@/lib/pdf/types";
import { getTool } from "@/lib/tools";

const tool = getTool("pdf-to-excel");

export function PdfToExcelTool() {
  const [file, setFile] = useState<IntakeFile | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const job = useToolJob<ProcessingResult>();

  async function addFiles(incoming: File[]) {
    job.reset();
    const result = await readPdfFiles(incoming);
    setErrors(result.errors);
    if (result.accepted[0]) {
      setFile(result.accepted[0]);
    }
  }

  return (
    <ToolShell tool={tool}>
      {!file ? (
        <FileDropZone
          accept="pdf"
          onFiles={addFiles}
          label="Choose a PDF to convert"
          hint="Selectable text is extracted locally into an Excel workbook."
        />
      ) : (
        <SelectedFileCard
          name={file.name}
          size={file.size}
          disabled={job.isWorking}
          onRemove={() => {
            job.reset();
            setFile(null);
            setErrors([]);
          }}
        />
      )}

      <ErrorList messages={errors} />

      {file ? (
        <div className="rounded-card border border-white/70 bg-surface p-6 shadow-raised-sm">
          <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-ink-muted">
            About extraction
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink">
            Each page with selectable text becomes a worksheet, with each text
            line kept in column A. Line spacing and available font family, size,
            bold, and italic styles are preserved. Scanned pages require OCR
            and are skipped.
          </p>
        </div>
      ) : null}

      {file ? (
        <button
          type="button"
          disabled={job.isWorking}
          onClick={async () => {
            await job.run((report) => pdfToExcel(file.bytes, file.name, report));
          }}
          className="inline-flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-semibold text-white shadow-raised-sm transition hover:shadow-raised disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileOutput aria-hidden="true" className="size-4" />
          {job.isWorking ? "Converting…" : "Convert to Excel"}
        </button>
      ) : null}

      {job.state.status === "working" ? (
        <ProgressPanel label="Extracting PDF text" progress={job.state.progress} />
      ) : null}

      {job.state.status === "error" ? <ErrorNotice message={job.state.message} /> : null}

      {job.state.status === "done" ? (
        <ResultPanel
          title="Excel workbook ready"
          summary="Extracted PDF text is available in an .xlsx workbook."
          files={job.state.result.files}
          notes={job.state.result.notes}
          resetLabel="Convert another PDF"
          onReset={() => {
            job.reset();
            setFile(null);
            setErrors([]);
          }}
        />
      ) : null}
    </ToolShell>
  );
}
