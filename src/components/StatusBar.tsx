import { useEffect, useRef, useState } from "react";
import {
  PanelLeft,
  PanelRight,
  Save,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  FileText,
  Files,
  BookOpen,
  Download,
} from "lucide-react";
import { DOWNLOAD_URL } from "../lib/env";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_PRESETS,
  getPageSizePreset,
  normalizePageSize,
  type PageSizeId,
} from "../lib/project/projectSchema";
import { formatWordCount } from "../lib/project/wordCount";

export type SaveStatus = "saved" | "unsaved" | "saving" | "conflict";

interface StatusBarProps {
  saveStatus: SaveStatus;
  sectionWordCount: number;
  sectionWordCountGoal?: number;
  projectWordCount: number;
  projectWordCountGoal?: number;
  estimatedPageCount?: number;
  manualPageBreakCount?: number;
  pageSize?: PageSizeId;
  onChangePageSize?: (pageSize: PageSizeId) => void;
  autoDraftingEnabled: boolean;
  hasForkedInSession?: boolean;
  isDesktop?: boolean;
  showSidebar: boolean;
  showInspector: boolean;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onToggleAutoDrafting: () => void;
}

interface WordCountPillProps {
  label: string;
  icon: React.ReactNode;
  count: number;
  goal?: number;
}

function WordCountPill({ label, icon, count, goal }: WordCountPillProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pinned) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setPinned(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [pinned]);

  const hasGoal = Boolean(goal && goal > 0);
  const pct = hasGoal ? Math.min(100, Math.round((count / goal!) * 100)) : 0;
  const done = hasGoal && count >= goal!;
  const remaining = hasGoal ? Math.max(0, goal! - count) : 0;
  const showPopover = pinned || hovered;

  return (
    <div
      ref={ref}
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => setPinned((v) => !v)}
        aria-label={`${label} word count: ${formatWordCount(count)}`}
        className={`relative overflow-hidden inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium tabular-nums transition-colors ${
          done
            ? "border-emerald-400/70 bg-white text-emerald-900"
            : pinned
              ? "border-amber-400 bg-white text-stone-900"
              : "border-stone-300/90 bg-white/80 text-stone-700 hover:border-stone-400"
        }`}
      >
        {hasGoal && (
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
              done ? "bg-emerald-500/20" : "bg-amber-500/20"
            }`}
            style={{ width: `${pct}%` }}
          />
        )}
        <span className="relative flex items-center gap-1.5">
          <span className={done ? "text-emerald-700" : "text-stone-500"}>{icon}</span>
          <span>{formatWordCount(count)}</span>
        </span>
      </button>

      {showPopover && (
        <div
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-40 w-52 px-3 py-2.5 rounded-lg bg-white border border-stone-200 shadow-lg text-xs text-stone-600 tabular-nums"
        >
          <div className="flex items-center gap-1.5 font-semibold text-stone-900 mb-1.5">
            <span className={done ? "text-emerald-700" : "text-stone-500"}>{icon}</span>
            <span>{label}</span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-stone-500">Current</span>
            <strong className="text-stone-900">{formatWordCount(count)} words</strong>
          </div>
          {hasGoal ? (
            <>
              <div className="flex items-center justify-between py-0.5">
                <span className="text-stone-500">Goal</span>
                <span className="text-stone-800">{formatWordCount(goal!)} words</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-stone-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    done ? "bg-emerald-600" : "bg-amber-500"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between mt-1 text-[11px]">
                <span className={done ? "text-emerald-700 font-medium" : "text-stone-500"}>
                  {done ? "Goal reached!" : `${formatWordCount(remaining)} left`}
                </span>
                <span className={done ? "text-emerald-700 font-medium" : "text-stone-600"}>
                  {pct}%
                </span>
              </div>
            </>
          ) : (
            <div className="mt-1 pt-1 border-t border-stone-100 text-[11px] text-stone-400">
              No word count goal set
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PageCountPillProps {
  pages: number;
  manualBreakCount: number;
  pageSize: PageSizeId;
  onChangePageSize?: (pageSize: PageSizeId) => void;
}

function PageCountPill({
  pages,
  manualBreakCount,
  pageSize,
  onChangePageSize,
}: PageCountPillProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const preset = getPageSizePreset(pageSize);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Estimated pages: ${pages} (${preset.label})`}
        title="Estimated page count — click to change page size"
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium tabular-nums transition-colors ${
          open
            ? "border-amber-400 bg-white text-stone-900"
            : "border-stone-300/90 bg-white/80 text-stone-700 hover:border-stone-400"
        }`}
      >
        <Files className="w-3 h-3 text-stone-500 shrink-0" />
        <span>
          ~{pages} {pages === 1 ? "pg" : "pgs"}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Estimated page count"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-40 w-64 px-3.5 py-3 rounded-lg bg-white border border-stone-200 shadow-lg text-xs text-stone-600 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 font-semibold text-stone-900">
            <span className="inline-flex items-center gap-1.5">
              <Files className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Estimated Pages</span>
            </span>
            <span className="tabular-nums text-stone-900">
              ~{pages} {pages === 1 ? "page" : "pages"}
            </span>
          </div>

          <p className="text-[11px] text-stone-500 leading-relaxed">
            Approximate count for this section based on your font, text length, selected paper size,
            and any inserted page breaks.
          </p>

          {manualBreakCount > 0 && (
            <div className="text-[11px] text-stone-500">
              Includes <strong>{manualBreakCount}</strong> manual page{" "}
              {manualBreakCount === 1 ? "break" : "breaks"}.
            </div>
          )}

          {onChangePageSize && (
            <div className="pt-2 border-t border-stone-100 space-y-1">
              <label
                htmlFor="statusbar-page-size"
                className="block text-[11px] font-medium text-stone-700"
              >
                Page Size
              </label>
              <select
                id="statusbar-page-size"
                value={normalizePageSize(pageSize)}
                onChange={(e) => onChangePageSize(normalizePageSize(e.target.value))}
                className="w-full px-2 py-1 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none text-stone-800"
              >
                {PAGE_SIZE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.dimensions})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBar({
  saveStatus,
  sectionWordCount,
  sectionWordCountGoal,
  projectWordCount,
  projectWordCountGoal,
  estimatedPageCount,
  manualPageBreakCount = 0,
  pageSize = DEFAULT_PAGE_SIZE,
  onChangePageSize,
  autoDraftingEnabled,
  hasForkedInSession = false,
  isDesktop = false,
  showSidebar,
  showInspector,
  onToggleSidebar,
  onToggleInspector,
  onToggleAutoDrafting,
}: StatusBarProps) {
  return (
    <footer className="h-9 shrink-0 border-t border-stone-200 bg-stone-100 px-3 flex items-center justify-between text-xs text-stone-600 select-none">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Toggle Sidebar"
          aria-pressed={showSidebar}
          className={`p-1 rounded hover:bg-stone-200 transition-colors ${
            showSidebar ? "bg-stone-200/70 text-stone-900" : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="w-px h-3.5 bg-stone-300/80 mx-0.5" />

        <div className="flex items-center gap-1.5">
          {saveStatus === "saved" && (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-stone-500">Saved</span>
            </>
          )}
          {saveStatus === "unsaved" && (
            <>
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span className="text-stone-600">Unsaved…</span>
            </>
          )}
          {saveStatus === "saving" && (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
              <span className="text-stone-600">Saving…</span>
            </>
          )}
          {saveStatus === "conflict" && (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span className="text-amber-800 font-medium">External change</span>
            </>
          )}
        </div>

        {!isDesktop && (
          <>
            <div className="w-px h-3.5 bg-stone-300/80 mx-0.5" />
            <div className="relative group">
              <a
                href={DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-600 text-white hover:bg-amber-700 shadow-xs text-[11px] font-medium transition-colors whitespace-nowrap"
              >
                <Download className="w-3 h-3 shrink-0" />
                <span>Download Desktop App</span>
              </a>

              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-0 mb-2 w-64 px-3 py-2 rounded-lg bg-white border border-stone-200 shadow-lg text-xs text-stone-600 leading-relaxed z-40 whitespace-normal"
              >
                <div className="flex items-start gap-2">
                  <Download className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                  <span>
                    Browsers require re-confirming folder access between sessions. The{" "}
                    <strong>free Desktop App</strong> opens your projects directly without repeated
                    permission checks.
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <WordCountPill
          label="Section"
          icon={<FileText className="w-3 h-3 shrink-0" />}
          count={sectionWordCount}
          goal={sectionWordCountGoal}
        />
        <WordCountPill
          label="Project"
          icon={<BookOpen className="w-3 h-3 shrink-0" />}
          count={projectWordCount}
          goal={projectWordCountGoal}
        />
        {typeof estimatedPageCount === "number" && (
          <PageCountPill
            pages={estimatedPageCount}
            manualBreakCount={manualPageBreakCount}
            pageSize={pageSize}
            onChangePageSize={onChangePageSize}
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative group">
          <button
            type="button"
            onClick={onToggleAutoDrafting}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
              autoDraftingEnabled
                ? "bg-amber-100/80 border-amber-300 text-amber-900 hover:bg-amber-100"
                : "bg-stone-200/70 border-stone-300 text-stone-500 hover:bg-stone-200"
            }`}
          >
            <Save className="w-3 h-3" />
            <span>Auto Drafting: {autoDraftingEnabled ? "ON" : "OFF"}</span>
          </button>

          <div
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 w-64 px-3 py-2 rounded-lg bg-white border border-stone-200 shadow-lg text-xs text-stone-600 leading-relaxed z-40"
          >
            <div className="flex items-start gap-2">
              <Save
                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                  autoDraftingEnabled ? "text-amber-600" : "text-stone-400"
                }`}
              />
              <div>
                {autoDraftingEnabled ? (
                  hasForkedInSession ? (
                    <span>
                      <strong>Auto Drafting</strong> created a session draft. Further edits stay
                      on this draft until you close or switch projects.
                    </span>
                  ) : (
                    <span>
                      <strong>Auto Drafting</strong> is on. Your first edit will automatically
                      create a new draft.
                    </span>
                  )
                ) : (
                  <span>
                    <strong>Auto Drafting</strong> is off. Edits save in-place to the latest draft.
                  </span>
                )}
              </div>
            </div>
            <div className="mt-1.5 pt-1.5 border-t border-stone-100 text-[11px] text-stone-400">
              Click to turn {autoDraftingEnabled ? "off" : "on"} for this project.
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          title="Toggle Inspector"
          aria-pressed={showInspector}
          className={`p-1 rounded hover:bg-stone-200 transition-colors ${
            showInspector ? "bg-stone-200/70 text-stone-900" : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>
    </footer>
  );
}
