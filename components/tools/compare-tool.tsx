"use client";

import { useState } from "react";
import { GitCompareArrows } from "lucide-react";

import { ErrorList, ErrorNotice } from "@/components/tools/error-notice";
import { FileDropZone } from "@/components/tools/file-drop-zone";
import { ProgressPanel } from "@/components/tools/progress-panel";
import { SelectedFileCard } from "@/components/tools/selected-file";
import { ToolShell } from "@/components/tools/tool-shell";
import { usePdfPreview } from "@/hooks/use-pdf-preview";
import { useToolJob } from "@/hooks/use-tool-job";
import { readPdfFiles, type IntakeFile } from "@/lib/files";
import { comparePdfs, type PageComparison } from "@/lib/pdf/compare";
import { getTool } from "@/lib/tools";

const tool = getTool("compare");
const PAGE_BATCH_SIZE = 50;

export function CompareTool() {
  const [beforeFile, setBeforeFile] = useState<IntakeFile | null>(null);
  const [afterFile, setAfterFile] = useState<IntakeFile | null>(null);
  const [beforeErrors, setBeforeErrors] = useState<string[]>([]);
  const [afterErrors, setAfterErrors] = useState<string[]>([]);
  const [showAllPages, setShowAllPages] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH_SIZE);
  const beforePreview = usePdfPreview(beforeFile?.bytes ?? null);
  const afterPreview = usePdfPreview(afterFile?.bytes ?? null);
  const job = useToolJob<Awaited<ReturnType<typeof comparePdfs>>>();

  async function addFile(
    incoming: File[],
    side: "before" | "after",
  ): Promise<void> {
    job.reset();
    const result = await readPdfFiles(incoming);

    if (side === "before") {
      setBeforeErrors(result.errors);
      if (result.accepted[0]) {
        setBeforeFile(result.accepted[0]);
      }
    } else {
      setAfterErrors(result.errors);
      if (result.accepted[0]) {
        setAfterFile(result.accepted[0]);
      }
    }
  }

  function removeFile(side: "before" | "after"): void {
    job.reset();

    if (side === "before") {
      setBeforeFile(null);
      setBeforeErrors([]);
    } else {
      setAfterFile(null);
      setAfterErrors([]);
    }
  }

  const comparisons = job.state.status === "done" ? job.state.result.pages : [];
  const visiblePages = showAllPages
    ? comparisons
    : comparisons.filter((page) => page.status !== "same");
  const displayedPages = visiblePages.slice(0, visibleCount);
  const changedCount = comparisons.filter(
    (page) => page.status === "changed",
  ).length;
  const beforeOnlyCount = comparisons.filter(
    (page) => page.status === "only-before",
  ).length;
  const afterOnlyCount = comparisons.filter(
    (page) => page.status === "only-after",
  ).length;
  const noTextCount = comparisons.filter(
    (page) => page.status === "no-text",
  ).length;
  const canCompare = beforeFile !== null && afterFile !== null;

  return (
    <ToolShell tool={tool}>
      <div className="grid gap-5 md:grid-cols-2">
        <section aria-labelledby="compare-before-title" className="space-y-3">
          <h2
            id="compare-before-title"
            className="text-sm font-semibold text-ink"
          >
            Original PDF
          </h2>
          {beforeFile ? (
            <SelectedFileCard
              name={beforeFile.name}
              size={beforeFile.size}
              pageCount={
                beforePreview.status === "ready"
                  ? beforePreview.pageCount
                  : undefined
              }
              thumbnailUrl={beforePreview.thumbnails[0]}
              disabled={job.isWorking}
              onRemove={() => removeFile("before")}
            />
          ) : (
            <FileDropZone
              accept="pdf"
              onFiles={(files) => void addFile(files, "before")}
              label="Choose original PDF"
              hint="Select the earlier or original version."
              disabled={job.isWorking}
            />
          )}
          <ErrorList messages={beforeErrors} />
          {beforeFile && beforePreview.status === "loading" ? (
            <ProgressPanel
              label="Preparing original page previews"
              progress={beforePreview.progress}
            />
          ) : null}
          {beforeFile && beforePreview.status === "error" ? (
            <ErrorNotice message={beforePreview.message} />
          ) : null}
        </section>

        <section aria-labelledby="compare-after-title" className="space-y-3">
          <h2
            id="compare-after-title"
            className="text-sm font-semibold text-ink"
          >
            Revised PDF
          </h2>
          {afterFile ? (
            <SelectedFileCard
              name={afterFile.name}
              size={afterFile.size}
              pageCount={
                afterPreview.status === "ready"
                  ? afterPreview.pageCount
                  : undefined
              }
              thumbnailUrl={afterPreview.thumbnails[0]}
              disabled={job.isWorking}
              onRemove={() => removeFile("after")}
            />
          ) : (
            <FileDropZone
              accept="pdf"
              onFiles={(files) => void addFile(files, "after")}
              label="Choose revised PDF"
              hint="Select the later or revised version."
              disabled={job.isWorking}
            />
          )}
          <ErrorList messages={afterErrors} />
          {afterFile && afterPreview.status === "loading" ? (
            <ProgressPanel
              label="Preparing revised page previews"
              progress={afterPreview.progress}
            />
          ) : null}
          {afterFile && afterPreview.status === "error" ? (
            <ErrorNotice message={afterPreview.message} />
          ) : null}
        </section>
      </div>

      <p className="rounded-control bg-sunken/70 px-4 py-3 text-xs leading-relaxed text-ink-muted">
        Text is compared by page number using selectable PDF text. Page previews
        are provided for visual review; visual differences are not detected
        automatically. Scanned pages without selectable text need manual visual
        review. Previews are limited to the first 200 pages of each PDF.
      </p>

      {canCompare ? (
        <button
          type="button"
          disabled={job.isWorking}
          onClick={async () => {
            if (!beforeFile || !afterFile) {
              return;
            }

            setVisibleCount(PAGE_BATCH_SIZE);
            setShowAllPages(false);
            await job.run((report) =>
              comparePdfs(beforeFile.bytes, afterFile.bytes, report),
            );
          }}
          className="inline-flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-semibold text-white shadow-raised-sm transition hover:shadow-raised disabled:cursor-not-allowed disabled:opacity-50"
        >
          <GitCompareArrows aria-hidden="true" className="size-4" />
          {job.isWorking ? "Comparing…" : "Compare PDFs"}
        </button>
      ) : null}

      {job.state.status === "working" ? (
        <ProgressPanel
          label="Extracting text and comparing pages"
          progress={job.state.progress}
        />
      ) : null}

      {job.state.status === "error" ? (
        <ErrorNotice message={job.state.message} />
      ) : null}

      {job.state.status === "done" ? (
        <section aria-labelledby="compare-results-title" className="space-y-4">
          <div className="rounded-card border border-white/70 bg-surface p-5 shadow-raised-sm">
            <h2
              id="compare-results-title"
              className="text-base font-semibold text-ink"
            >
              Comparison summary
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {beforeFile?.name}: {job.state.result.beforePageCount} pages ·{" "}
              {afterFile?.name}: {job.state.result.afterPageCount} pages
            </p>
            <ul className="mt-4 flex flex-wrap gap-2 text-xs font-medium">
              <SummaryTag
                label={`${changedCount} pages with text changes`}
                tone="changed"
              />
              <SummaryTag
                label={`${beforeOnlyCount} pages only in original`}
                tone="removed"
              />
              <SummaryTag
                label={`${afterOnlyCount} pages only in revised`}
                tone="added"
              />
              <SummaryTag
                label={`${noTextCount} pages without selectable text`}
                tone="neutral"
              />
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">
              Page-by-page comparison
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowAllPages((current) => !current);
                setVisibleCount(PAGE_BATCH_SIZE);
              }}
              className="rounded-full px-3 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-base"
            >
              {showAllPages ? "Show differences only" : "Show all pages"}
            </button>
          </div>

          {displayedPages.length > 0 ? (
            <ul className="space-y-4">
              {displayedPages.map((page) => (
                <li key={page.pageNumber}>
                  <PageComparisonCard
                    page={page}
                    beforeName={beforeFile?.name ?? "Original"}
                    afterName={afterFile?.name ?? "Revised"}
                    beforeThumbnail={
                      beforePreview.thumbnails[page.pageNumber - 1]
                    }
                    beforePageExists={page.status !== "only-after"}
                    afterThumbnail={
                      afterPreview.thumbnails[page.pageNumber - 1]
                    }
                    afterPageExists={page.status !== "only-before"}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-control bg-sunken/70 px-4 py-3 text-sm text-ink-muted">
              No page differences to show. Choose “Show all pages” to review
              the previews.
            </p>
          )}

          {displayedPages.length < visiblePages.length ? (
            <button
              type="button"
              onClick={() =>
                setVisibleCount((count) => count + PAGE_BATCH_SIZE)
              }
              className="rounded-full bg-surface px-4 py-2 text-sm font-semibold text-accent-strong shadow-raised-xs transition hover:shadow-raised-sm"
            >
              Show next {Math.min(
                PAGE_BATCH_SIZE,
                visiblePages.length - displayedPages.length,
              )}{" "}
              pages
            </button>
          ) : null}
        </section>
      ) : null}
    </ToolShell>
  );
}

function SummaryTag({
  label,
  tone,
}: {
  label: string;
  tone: "changed" | "removed" | "added" | "neutral";
}) {
  const colors = {
    changed: "bg-accent-soft text-accent-strong",
    removed: "bg-planned-bg text-planned-ink",
    added: "bg-ready-bg text-ready-ink",
    neutral: "bg-sunken text-ink-muted",
  };

  return (
    <li className={`rounded-full px-3 py-1.5 ${colors[tone]}`}>{label}</li>
  );
}

function PageComparisonCard({
  page,
  beforeName,
  afterName,
  beforeThumbnail,
  afterThumbnail,
  beforePageExists,
  afterPageExists,
}: {
  page: PageComparison;
  beforeName: string;
  afterName: string;
  beforeThumbnail?: string;
  afterThumbnail?: string;
  beforePageExists: boolean;
  afterPageExists: boolean;
}) {
  const statusLabels = {
    same: "No text changes",
    changed: "Text changed",
    "only-before": "Only in original",
    "only-after": "Only in revised",
    "no-text": "No selectable text",
  };

  return (
    <article className="rounded-card border border-white/70 bg-surface p-4 shadow-raised-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-ink">Page {page.pageNumber}</h4>
        <span className="rounded-full bg-sunken px-3 py-1 text-xs font-medium text-ink-muted">
          {statusLabels[page.status]}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <PagePreview
          name={beforeName}
          pageNumber={page.pageNumber}
          thumbnail={beforeThumbnail}
          pageExists={beforePageExists}
        />
        <PagePreview
          name={afterName}
          pageNumber={page.pageNumber}
          thumbnail={afterThumbnail}
          pageExists={afterPageExists}
        />
      </div>

      {page.status === "changed" ||
      page.status === "only-before" ||
      page.status === "only-after" ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <TextDiff title="Removed from original" lines={page.removedLines} />
          <TextDiff title="Added in revised" lines={page.addedLines} />
        </div>
      ) : null}

      {page.status === "changed" &&
      page.removedLines.length === 0 &&
      page.addedLines.length === 0 ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          The text order changed, but no lines were added or removed.
        </p>
      ) : null}

      {page.status === "no-text" ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Neither page contains selectable text. Review the previews for visual
          changes.
        </p>
      ) : null}
    </article>
  );
}

function PagePreview({
  name,
  pageNumber,
  thumbnail,
  pageExists,
}: {
  name: string;
  pageNumber: number;
  thumbnail?: string;
  pageExists: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-2 truncate text-xs font-medium text-ink-muted">
        {name} · {pageExists ? `Page ${pageNumber}` : "No corresponding page"}
      </p>
      <div
        role={thumbnail ? "img" : undefined}
        aria-label={thumbnail ? `Preview of ${name}, page ${pageNumber}` : undefined}
        className="relative overflow-hidden rounded-control border border-line/60 bg-sunken"
        style={{ aspectRatio: "3 / 4" }}
      >
        {thumbnail ? (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-center bg-no-repeat"
            style={{
              backgroundImage: `url("${thumbnail}")`,
              backgroundSize: "contain",
            }}
          />
        ) : (
          <p className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-ink-muted">
            {pageExists ? "Preview unavailable" : "No corresponding page"}
          </p>
        )}
      </div>
    </div>
  );
}

function TextDiff({
  title,
  lines,
}: {
  title: string;
  lines: readonly string[];
}) {
  return (
    <div className="min-w-0 rounded-control bg-sunken/70 p-3">
      <h5 className="text-xs font-semibold text-ink">{title}</h5>
      {lines.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {lines.map((line, index) => (
            <li
              key={`${index}-${line}`}
              className="break-words text-xs leading-relaxed text-ink-muted"
            >
              {line}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-ink-muted">No lines to show.</p>
      )}
    </div>
  );
}
