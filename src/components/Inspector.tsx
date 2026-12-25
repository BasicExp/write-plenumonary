import { History, Lock, Plus, RotateCcw, Target } from "lucide-react";
import { formatDraftDisplayLabel } from "../lib/project/autoDrafting";
import {
  normalizeSectionStatus,
  type DraftFrontmatter,
} from "../lib/project/projectSchema";
import { formatWordCount } from "../lib/project/wordCount";
import { StatusChipDropdown } from "./StatusChipDropdown";

interface InspectorProps {
  frontmatter: DraftFrontmatter;
  allDrafts: string[];
  activeDraftFile: string;
  isViewingHistorical: boolean;
  isFinished: boolean;
  onUpdateFrontmatter: (patch: Partial<DraftFrontmatter>) => void;
  onSelectDraft: (draftFile: string) => void;
  onCreateManualDraft: () => void;
  onRestoreDraft: (draftFile: string) => void;
}

export function Inspector({
  frontmatter,
  allDrafts,
  activeDraftFile,
  isViewingHistorical,
  isFinished,
  onUpdateFrontmatter,
  onSelectDraft,
  onCreateManualDraft,
  onRestoreDraft,
}: InspectorProps) {
  const newestFirst = [...allDrafts].reverse();
  const latestDraft = allDrafts[allDrafts.length - 1];
  const currentStatus = normalizeSectionStatus(frontmatter.status);
  const fieldsLocked = isViewingHistorical || isFinished;

  return (
    <aside className="w-72 shrink-0 border-l border-stone-200 bg-stone-100/70 flex flex-col h-full overflow-y-auto">
      <div className="px-4 py-3 border-b border-stone-200">
        <StatusChipDropdown
          value={currentStatus}
          disabled={isViewingHistorical}
          onChange={(status) => onUpdateFrontmatter({ status })}
        />
      </div>

      <div className="px-4 py-3 border-b border-stone-200 space-y-1">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Heading"
            disabled={fieldsLocked}
            value={typeof frontmatter.title === "string" ? frontmatter.title : ""}
            onChange={(e) => onUpdateFrontmatter({ title: e.target.value })}
            placeholder="Heading"
            className="w-full px-1.5 py-0.5 -mx-1.5 text-sm font-semibold text-stone-900 bg-transparent rounded hover:bg-white/70 focus:bg-white focus:ring-1 focus:ring-amber-400/70 outline-none placeholder:text-stone-400 placeholder:font-normal placeholder:italic disabled:hover:bg-transparent disabled:text-stone-500"
          />
          {fieldsLocked && (
            <Lock
              className={`w-3 h-3 shrink-0 ${isFinished && !isViewingHistorical ? "text-emerald-600" : "text-stone-400"}`}
              aria-label="Locked"
            />
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Subheading"
            disabled={fieldsLocked}
            value={typeof frontmatter.subheading === "string" ? frontmatter.subheading : ""}
            onChange={(e) => onUpdateFrontmatter({ subheading: e.target.value })}
            placeholder="Add subheading…"
            className="w-full px-1.5 py-0.5 -mx-1.5 text-xs italic text-stone-600 bg-transparent rounded hover:bg-white/70 focus:bg-white focus:ring-1 focus:ring-amber-400/70 outline-none placeholder:text-stone-400 disabled:hover:bg-transparent disabled:text-stone-400"
          />
          {fieldsLocked && (
            <Lock
              className={`w-3 h-3 shrink-0 ${isFinished && !isViewingHistorical ? "text-emerald-600" : "text-stone-400"}`}
              aria-label="Locked"
            />
          )}
        </div>

        <div className="pt-1.5 flex items-start gap-1.5">
          <textarea
            rows={3}
            aria-label="Synopsis"
            disabled={fieldsLocked}
            value={typeof frontmatter.synopsis === "string" ? frontmatter.synopsis : ""}
            onChange={(e) => onUpdateFrontmatter({ synopsis: e.target.value })}
            placeholder="Add synopsis…"
            className="w-full px-1.5 py-1 -mx-1.5 text-xs leading-relaxed text-stone-700 bg-transparent rounded hover:bg-white/70 focus:bg-white focus:ring-1 focus:ring-amber-400/70 outline-none resize-none placeholder:text-stone-400 placeholder:italic disabled:hover:bg-transparent disabled:text-stone-500"
          />
          {fieldsLocked && (
            <Lock
              className={`w-3 h-3 mt-1 shrink-0 ${isFinished && !isViewingHistorical ? "text-emerald-600" : "text-stone-400"}`}
              aria-label="Locked"
            />
          )}
        </div>

        <div className="pt-1.5 flex items-center gap-1.5 border-t border-stone-200/70">
          <Target
            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
              typeof frontmatter.wordCountGoal === "number" && frontmatter.wordCountGoal > 0
                ? "text-amber-700"
                : "text-stone-400"
            }`}
          />
          <input
            type="text"
            inputMode="numeric"
            aria-label="Section word count goal"
            disabled={fieldsLocked}
            value={
              typeof frontmatter.wordCountGoal === "number" && frontmatter.wordCountGoal > 0
                ? formatWordCount(frontmatter.wordCountGoal)
                : ""
            }
            onChange={(e) => {
              const digits = e.target.value.replace(/\D+/g, "");
              const parsed = digits ? Number.parseInt(digits, 10) : undefined;
              onUpdateFrontmatter({
                wordCountGoal: parsed && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined,
              });
            }}
            placeholder="Word goal…"
            className="w-full px-1.5 py-0.5 text-xs tabular-nums text-stone-700 bg-transparent rounded hover:bg-white/70 focus:bg-white focus:ring-1 focus:ring-amber-400/70 outline-none placeholder:text-stone-400 placeholder:italic disabled:hover:bg-transparent disabled:text-stone-500"
          />
          {fieldsLocked && (
            <Lock
              className={`w-3 h-3 shrink-0 ${isFinished && !isViewingHistorical ? "text-emerald-600" : "text-stone-400"}`}
              aria-label="Locked"
            />
          )}
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            <History className="w-3.5 h-3.5" />
            <span>Draft History ({allDrafts.length})</span>
          </div>
          <button
            type="button"
            onClick={onCreateManualDraft}
            title="Create a new draft snapshot now"
            className="flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded bg-white border border-stone-200 text-stone-700 hover:bg-stone-50 hover:border-stone-300"
          >
            <Plus className="w-3 h-3" />
            <span>New Draft</span>
          </button>
        </div>

        <div className="space-y-1 overflow-y-auto flex-1">
          {newestFirst.map((draftFile) => {
            const isSelected = draftFile === activeDraftFile;
            const isLatest = draftFile === latestDraft;
            return (
              <div
                key={draftFile}
                onClick={() => onSelectDraft(draftFile)}
                className={`px-2.5 py-2 rounded-md cursor-pointer border transition-colors ${
                  isSelected
                    ? "bg-amber-50 border-amber-300 text-stone-900"
                    : "bg-white/60 border-transparent hover:bg-white hover:border-stone-200 text-stone-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate">
                    {formatDraftDisplayLabel(draftFile)}
                  </span>
                  {isLatest && (
                    <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 shrink-0">
                      Latest
                    </span>
                  )}
                </div>

                {isSelected && !isLatest && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRestoreDraft(draftFile);
                    }}
                    className="mt-2 w-full flex items-center justify-center gap-1.5 px-2 py-1 text-xs font-medium rounded bg-stone-900 text-white hover:bg-stone-800"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore as New Draft</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
