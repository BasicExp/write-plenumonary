import {
  PanelLeft,
  PanelRight,
  Save,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Settings,
} from "lucide-react";
import { formatWordCount } from "../lib/project/wordCount";

export type SaveStatus = "saved" | "unsaved" | "saving" | "conflict";

interface StatusBarProps {
  saveStatus: SaveStatus;
  sectionWordCount: number;
  sectionWordCountGoal?: number;
  projectWordCount: number;
  projectWordCountGoal?: number;
  autoDraftingEnabled: boolean;
  hasForkedInSession?: boolean;
  showSidebar: boolean;
  showInspector: boolean;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onToggleAutoDrafting: () => void;
  onOpenSettings: () => void;
}

function GoalMeter({ count, goal }: { count: number; goal?: number }) {
  if (!goal || goal <= 0) return null;
  const pct = Math.min(100, Math.round((count / goal) * 100));
  const done = count >= goal;
  return (
    <span
      className="inline-flex items-center gap-1.5"
      title={`${pct}% of ${formatWordCount(goal)} word goal`}
    >
      <span className="w-14 h-1.5 rounded-full bg-stone-300/80 overflow-hidden inline-block">
        <span
          className={`block h-full rounded-full transition-all duration-300 ${
            done ? "bg-emerald-600" : "bg-amber-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className={`tabular-nums text-[11px] ${done ? "text-emerald-700 font-medium" : "text-stone-500"}`}>
        {pct}%
      </span>
    </span>
  );
}

export function StatusBar({
  saveStatus,
  sectionWordCount,
  sectionWordCountGoal,
  projectWordCount,
  projectWordCountGoal,
  autoDraftingEnabled,
  hasForkedInSession = false,
  showSidebar,
  showInspector,
  onToggleSidebar,
  onToggleInspector,
  onToggleAutoDrafting,
  onOpenSettings,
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

        <button
          type="button"
          onClick={onOpenSettings}
          title="Project Settings"
          aria-label="Project Settings"
          className="p-1 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-200"
        >
          <Settings className="w-4 h-4" />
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
      </div>

      <div className="flex items-center gap-3 text-stone-500">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span>
            Section:{" "}
            <strong className="text-stone-800">{formatWordCount(sectionWordCount)}</strong>
            {sectionWordCountGoal && sectionWordCountGoal > 0 ? (
              <span> / {formatWordCount(sectionWordCountGoal)}</span>
            ) : (
              " words"
            )}
          </span>
          <GoalMeter count={sectionWordCount} goal={sectionWordCountGoal} />
        </span>
        <span className="text-stone-300">|</span>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span>
            Project:{" "}
            <strong className="text-stone-800">{formatWordCount(projectWordCount)}</strong>
            {projectWordCountGoal && projectWordCountGoal > 0 ? (
              <span> / {formatWordCount(projectWordCountGoal)}</span>
            ) : (
              " words"
            )}
          </span>
          <GoalMeter count={projectWordCount} goal={projectWordCountGoal} />
        </span>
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
