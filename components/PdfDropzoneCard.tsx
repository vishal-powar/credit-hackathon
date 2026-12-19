"use client";

import { useRef, useState } from "react";
import { validatePdfFile } from "@/lib/pdf-validation";

export type ImportMode = "merge" | "replace";

interface PdfDropzoneCardProps {
  importMode: ImportMode;
  onImportModeChange: (mode: ImportMode) => void;
  hasExistingTransactions: boolean;
  isBusy: boolean;
  isUploadingPdf: boolean;
  onValidPdfSelected: (file: File) => Promise<void> | void;
  onValidationError: (message: string) => void;
}

export function PdfDropzoneCard({
  importMode,
  onImportModeChange,
  hasExistingTransactions,
  isBusy,
  isUploadingPdf,
  onValidPdfSelected,
  onValidationError,
}: PdfDropzoneCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);

  const effectiveMode: ImportMode = hasExistingTransactions
    ? importMode
    : "replace";

  async function processFile(file: File | undefined) {
    if (!file || isBusy) return;
    const validation = await validatePdfFile(file);
    if (!validation.valid) {
      setSelectedFileName(null);
      onValidationError(validation.error);
      return;
    }
    setSelectedFileName(file.name);
    await onValidPdfSelected(file);
  }

  return (
    <section className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-sm backdrop-blur-xs transition hover:border-slate-300 dark:border-zinc-700/90 dark:bg-zinc-900/90 dark:hover:border-zinc-600">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <path d="M12 18v-6" />
              <path d="m9 15 3-3 3 3" />
            </svg>
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Bank Statement PDF
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Monthly, quarterly, or annual statements (.pdf, max 20 MB)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/90"
            role="group"
            aria-label="Import Mode"
          >
            <button
              type="button"
              disabled={!hasExistingTransactions || isBusy}
              onClick={() => onImportModeChange("merge")}
              title={
                hasExistingTransactions
                  ? "Append and deduplicate with existing transactions"
                  : "Available after loading initial transactions"
              }
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                effectiveMode === "merge"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-zinc-700 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-zinc-300 dark:hover:text-white dark:disabled:text-zinc-500"
              }`}
            >
              Merge
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onImportModeChange("replace")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                effectiveMode === "replace"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-zinc-700 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-zinc-300 dark:hover:text-white dark:disabled:text-zinc-500"
              }`}
            >
              New History
            </button>
          </div>
        </div>
      </div>

      <div
        role="button"
        tabIndex={isBusy ? -1 : 0}
        aria-disabled={isBusy}
        onClick={() => {
          if (!isBusy) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if (!isBusy && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (isBusy) return;
          const droppedFile = e.dataTransfer.files?.[0];
          void processFile(droppedFile);
        }}
        className={`mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-6 text-center transition ${
          isDragging
            ? "border-blue-500 bg-blue-50/80 dark:border-blue-400 dark:bg-blue-950/35"
            : "border-slate-300/90 bg-slate-50/80 hover:border-blue-400 hover:bg-blue-50/40 dark:border-zinc-700 dark:bg-zinc-800/55 dark:hover:border-blue-500/70 dark:hover:bg-zinc-800/85"
        } ${isBusy ? "cursor-not-allowed opacity-75" : "cursor-pointer"}`}
      >
        <p className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
          {isUploadingPdf
            ? `Analyzing ${selectedFileName ?? "statement"} with Gemini...`
            : "Drag & drop your bank statement PDF"}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {effectiveMode === "merge"
            ? "Smart deduplication will skip overlapping entries automatically."
            : "Starts a clean history from this statement."}
        </p>

        <button
          type="button"
          disabled={isBusy}
          onClick={(e) => {
            e.stopPropagation();
            if (!isBusy) inputRef.current?.click();
          }}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 dark:bg-blue-600 dark:hover:bg-blue-500 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-400"
        >
          {isUploadingPdf ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              Analyzing PDF...
            </>
          ) : (
            "Choose PDF"
          )}
        </button>

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          disabled={isBusy}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            void processFile(file);
            e.target.value = "";
          }}
        />
      </div>
    </section>
  );
}
