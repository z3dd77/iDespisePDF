"use client";

import { useState } from "react";
import { FileOutput } from "lucide-react";

import { ErrorList, ErrorNotice } from "@/components/tools/error-notice";
import { FileDropZone } from "@/components/tools/file-drop-zone";
import { ProgressPanel } from "@/components/tools/progress-panel";
import { ResultPanel } from "@/components/tools/result-panel";
import { SelectedFileCard } from "@/components/tools/selected-file";
import { ToolShell } from "@/components/tools/tool-shell";
import { usePdfPreview } from "@/hooks/use-pdf-preview";
import { useToolJob } from "@/hooks/use-tool-job";
import { readPdfFiles, type IntakeFile } from "@/lib/files";
import { pdfToWord } from "@/lib/pdf/pdf-to-word";
import { getTool } from "@/lib/tools";
import type { ProcessingResult } from "@/lib/pdf/types";

const tool = getTool("pdf-to-word");

export function PdfToWordTool() {
  const [file, setFile] = useState<IntakeFile | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const preview = usePdfPreview(file?.bytes ?? null);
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
          hint="The PDF will be converted to an editable .docx file locally."
        />
      ) : (
        <SelectedFileCard
          name={file.name}
          size={file.size}
          pageCount={preview.status === "ready" ? preview.pageCount : undefined}
          disabled={job.isWorking}
          onRemove={() => {
            job.reset();
            setFile(null);
            setErrors([]);
          }}
        />
      )}

      <ErrorList messages={errors} />

      {preview.status === "loading" ? (
        <ProgressPanel label="Rendering page previews" progress={preview.progress} />
      ) : null}

      {preview.status === "error" ? <ErrorNotice message={preview.message} /> : null}

      {file && preview.status === "ready" ? (
        <>
          <div className="rounded-card border border-white/70 bg-surface p-6 shadow-raised-sm">
            <h3 className="text-sm font-semibold uppercase tracking-[0.08em] text-ink-muted">Options</h3>
            <p className="mt-3 text-sm text-ink">
              Desktop conversion preserves editable text, images, tables, and layout. OCR for scanned PDFs is not supported yet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={job.isWorking}
              onClick={async () => {
                if (!file) return;
                await job.run(async (report) => {
                  const desktopConverter = window.idespiseDesktop?.pdf?.toWord;
                  if (desktopConverter) {
                    try {
                      report({ completed: 0, total: 1 });
                      const bytes = await desktopConverter(file.bytes);
                      report({ completed: 1, total: 1 });
                      return {
                        files: [{
                          fileName: `${file.name.replace(/\.pdf$/i, "")}.docx`,
                          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" as const,
                          bytes,
                          pageCount: preview.pageCount,
                        }],
                        notes: ["Converted locally with pdf2docx. Text, images, tables, and layout remain editable where the PDF structure allows."],
                      };
                    } catch {
                      const fallback = await pdfToWord(file.bytes, {}, file.name, report);
                      return {
                        ...fallback,
                        notes: [...fallback.notes, "The high-fidelity pdf2docx engine was unavailable, so basic text conversion was used."],
                      };
                    }
                  }
                  return pdfToWord(file.bytes, {}, file.name, report);
                });
              }}
              className="inline-flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-semibold text-white shadow-raised-sm transition hover:shadow-raised disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileOutput aria-hidden="true" className="size-4" />
              {job.isWorking ? "Converting…" : "Convert to Word"}
            </button>
          </div>
        </>
      ) : null}

      {job.state.status === "working" ? (
        <ProgressPanel label="Converting PDF to DOCX" progress={job.state.progress} />
      ) : null}

      {job.state.status === "error" ? <ErrorNotice message={job.state.message} /> : null}

      {job.state.status === "done" ? (
        <ResultPanel
          title="Word document ready"
          summary="Your PDF has been converted to a .docx file."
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
