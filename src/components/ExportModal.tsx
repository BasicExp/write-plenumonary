import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Calendar, Download, FileCode, Printer, X } from "lucide-react";
import {
  buildCompiledSection,
  compileProjectToHtml,
  getTodayLocalDate,
  printHtmlAsPdf,
  selectDraftForCutoff,
  triggerHtmlDownload,
  type CompiledSection,
  type ExportFormat,
} from "../lib/export/exportCompiler";
import type { ProjectIndex, ProjectService } from "../lib/project/projectService";

interface ExportModalProps {
  projectIndex: ProjectIndex;
  service: ProjectService;
  isDesktop: boolean;
  onFlushPendingSave: () => Promise<void>;
  onClose: () => void;
}

function toSafeFileName(title: string, ext: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "project"}.${ext}`;
}

export function ExportModal({
  projectIndex,
  service,
  isDesktop,
  onFlushPendingSave,
  onClose,
}: ExportModalProps) {
  const today = useMemo(() => getTodayLocalDate(), []);
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [cutoffDate, setCutoffDate] = useState<string>(today);
  const [includeTitlePage, setIncludeTitlePage] = useState(true);
  const [includeHeadings, setIncludeHeadings] = useState(true);
  const [includeSubheadings, setIncludeSubheadings] = useState(true);
  const [pageBreaks, setPageBreaks] = useState(true);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const folder of projectIndex.folders) {
      for (const sec of folder.sections) {
        initial.add(sec.id);
      }
    }
    return initial;
  });

  const [draftListsBySection, setDraftListsBySection] = useState<Record<string, string[]>>({});
  const [loadingDrafts, setLoadingDrafts] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadAllDraftLists = async () => {
      const map: Record<string, string[]> = {};
      for (const folder of projectIndex.folders) {
        for (const sec of folder.sections) {
          try {
            map[sec.id] = await service.listSectionDrafts(sec.id);
          } catch {
            map[sec.id] = sec.latestDraft ? [sec.latestDraft] : [];
          }
        }
      }
      if (!cancelled) {
        setDraftListsBySection(map);
        setLoadingDrafts(false);
      }
    };
    void loadAllDraftLists();
    return () => {
      cancelled = true;
    };
  }, [projectIndex, service]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const toggleSection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleFolder = (folderName: string) => {
    const folder = projectIndex.folders.find((f) => f.name === folderName);
    if (!folder) return;
    const ids = folder.sections.map((s) => s.id);
    const allChecked = ids.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (allChecked) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const snapshotSummary = useMemo(() => {
    let included = 0;
    let skipped = 0;
    for (const folder of projectIndex.folders) {
      for (const sec of folder.sections) {
        if (!selectedIds.has(sec.id)) continue;
        const drafts = draftListsBySection[sec.id] ?? (sec.latestDraft ? [sec.latestDraft] : []);
        if (selectDraftForCutoff(drafts, cutoffDate)) {
          included += 1;
        } else {
          skipped += 1;
        }
      }
    }
    return { included, skipped };
  }, [projectIndex, selectedIds, draftListsBySection, cutoffDate]);

  const handleExport = async () => {
    setError(null);
    setExporting(true);
    try {
      await onFlushPendingSave();

      const compiled: CompiledSection[] = [];
      for (const folder of projectIndex.folders) {
        for (const sec of folder.sections) {
          if (!selectedIds.has(sec.id)) continue;
          const drafts = await service.listSectionDrafts(sec.id);
          const chosenDraft = selectDraftForCutoff(drafts, cutoffDate);
          if (!chosenDraft) continue;
          const loaded = await service.readSectionDraft(sec.id, chosenDraft);
          compiled.push(buildCompiledSection(loaded));
        }
      }

      if (compiled.length === 0) {
        setError("No selected sections have a draft on or before that date.");
        return;
      }

      const html = compileProjectToHtml(projectIndex.manifest, compiled, {
        format,
        cutoffDate,
        includeTitlePage,
        includeHeadings,
        includeSubheadings,
        pageBreaks,
      });

      if (format === "pdf") {
        printHtmlAsPdf(html);
        onClose();
        return;
      }

      const suggestedName = toSafeFileName(
        cutoffDate < today ? `${projectIndex.manifest.title}-${cutoffDate}` : projectIndex.manifest.title,
        "html"
      );

      if (isDesktop) {
        const targetPath = await saveDialog({
          defaultPath: suggestedName,
          title: "Export HTML",
          filters: [{ name: "HTML Document", extensions: ["html"] }],
        });
        if (!targetPath) return;
        await invoke("write_export_file", { filePath: targetPath, content: html });
      } else {
        triggerHtmlDownload(suggestedName, html);
      }

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50 shrink-0">
          <h2 className="text-sm font-semibold text-stone-900">Export Project</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export"
            className="p-1 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          {error && (
            <div className="px-3 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Format Picker */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-stone-600">Format</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormat("pdf")}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  format === "pdf"
                    ? "bg-amber-50 border-amber-400 text-amber-950"
                    : "bg-white border-stone-200 text-stone-600 hover:bg-stone-50"
                }`}
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>PDF (Print / Save)</span>
              </button>
              <button
                type="button"
                onClick={() => setFormat("html")}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  format === "html"
                    ? "bg-amber-50 border-amber-400 text-amber-950"
                    : "bg-white border-stone-200 text-stone-600 hover:bg-stone-50"
                }`}
              >
                <FileCode className="w-4 h-4 shrink-0" />
                <span>HTML Document</span>
              </button>
            </div>
          </div>

          {/* Draft Cutoff Date */}
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="export-cutoff-date"
                className="flex items-center gap-2 text-xs font-semibold text-stone-800"
              >
                <Calendar className="w-4 h-4 text-stone-500 shrink-0" />
                <span>Draft Cutoff Date</span>
              </label>
              <input
                id="export-cutoff-date"
                type="date"
                value={cutoffDate}
                max={today}
                onChange={(e) => setCutoffDate(e.target.value || today)}
                className="px-2.5 py-1 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none tabular-nums"
              />
            </div>
            <p className="text-[11px] text-stone-500 leading-relaxed">
              {loadingDrafts ? (
                "Checking draft dates…"
              ) : (
                <>
                  Uses the latest draft on or before <strong>{cutoffDate}</strong> (inclusive).{" "}
                  <strong className="text-stone-700">{snapshotSummary.included}</strong>{" "}
                  {snapshotSummary.included === 1 ? "section" : "sections"} included
                  {snapshotSummary.skipped > 0 && (
                    <>
                      , <span className="text-amber-800">{snapshotSummary.skipped} skipped</span>{" "}
                      (created after this date)
                    </>
                  )}
                  .
                </>
              )}
            </p>
          </div>

          {/* Folders & Sections */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-stone-600">Sections to Include</div>
            <div className="max-h-44 overflow-y-auto rounded-lg border border-stone-200 divide-y divide-stone-100">
              {projectIndex.folders.map((folder) => {
                const ids = folder.sections.map((s) => s.id);
                const allChecked = ids.length > 0 && ids.every((id) => selectedIds.has(id));
                return (
                  <div key={folder.name} className="p-2">
                    <label className="flex items-center gap-2 px-1 py-0.5 text-xs font-semibold text-stone-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={() => toggleFolder(folder.name)}
                        className="accent-amber-600 rounded cursor-pointer"
                      />
                      <span>{folder.name}</span>
                    </label>
                    <div className="pl-5 mt-1 space-y-0.5">
                      {folder.sections.map((sec) => {
                        const drafts =
                          draftListsBySection[sec.id] ?? (sec.latestDraft ? [sec.latestDraft] : []);
                        const eligibleDraft = selectDraftForCutoff(drafts, cutoffDate);
                        return (
                          <label
                            key={sec.id}
                            className="flex items-center justify-between gap-2 px-1 py-0.5 text-xs text-stone-700 cursor-pointer rounded hover:bg-stone-50"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(sec.id)}
                                onChange={() => toggleSection(sec.id)}
                                className="accent-amber-600 rounded cursor-pointer shrink-0"
                              />
                              <span
                                className={`truncate ${
                                  !sec.title.trim() ? "italic text-stone-400" : ""
                                }`}
                              >
                                {sec.title.trim() || "No Heading"}
                              </span>
                            </span>
                            {!loadingDrafts && !eligibleDraft && (
                              <span className="text-[10px] text-amber-700 shrink-0">
                                After cutoff
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Formatting switches */}
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { label: "Title Page", checked: includeTitlePage, toggle: () => setIncludeTitlePage((v) => !v) },
              { label: "Headings", checked: includeHeadings, toggle: () => setIncludeHeadings((v) => !v) },
              { label: "Subheadings", checked: includeSubheadings, toggle: () => setIncludeSubheadings((v) => !v) },
              { label: "Page Breaks", checked: pageBreaks, toggle: () => setPageBreaks((v) => !v) },
            ].map((item) => (
              <div
                key={item.label}
                onClick={item.toggle}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-stone-50 border border-stone-200/80 text-xs text-stone-700 cursor-pointer select-none"
              >
                <span>{item.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  onClick={(e) => {
                    e.stopPropagation();
                    item.toggle();
                  }}
                  className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    item.checked ? "bg-amber-600" : "bg-stone-300"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                      item.checked ? "translate-x-3" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-stone-200 bg-stone-50/50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:bg-stone-100"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={exporting || loadingDrafts || snapshotSummary.included === 0}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? "Exporting…" : format === "pdf" ? "Export PDF" : "Export HTML"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
