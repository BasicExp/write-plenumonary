import { useEffect, useState } from "react";
import { BookOpen, Globe, IndentIncrease, Paperclip, Save, X } from "lucide-react";
import type { GlobalSettings } from "../lib/project/globalSettings";
import { DEFAULT_TAB_SIZE, type ProjectManifest } from "../lib/project/projectSchema";
import { formatWordCount } from "../lib/project/wordCount";

type SettingsSection = "project" | "global";

interface SettingsModalProps {
  manifest: ProjectManifest;
  projectPath: string;
  globalSettings: GlobalSettings;
  isDesktop: boolean;
  onAttachGlobalFile: () => void;
  onDetachGlobalFile: () => void;
  onSaveProject: (patch: Partial<ProjectManifest>) => void;
  onSaveGlobal: (next: GlobalSettings) => void;
  onClose: () => void;
}

interface FieldDraft {
  author: string;
  wordCountGoal: string;
  tabSize: number;
  autoDrafting: boolean;
}

function parseGoal(raw: string): number | undefined {
  const digits = raw.replace(/[\s,]+/g, "");
  if (!digits) return undefined;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function formatGoalInput(raw: string): string {
  const digits = raw.replace(/\D+/g, "");
  if (!digits) return "";
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? formatWordCount(parsed) : "";
}

export function SettingsModal({
  manifest,
  projectPath,
  globalSettings,
  isDesktop,
  onAttachGlobalFile,
  onDetachGlobalFile,
  onSaveProject,
  onSaveGlobal,
  onClose,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>("project");

  // Project draft
  const [title, setTitle] = useState(manifest.title);
  const [projectDraft, setProjectDraft] = useState<FieldDraft>({
    author: manifest.author ?? "",
    wordCountGoal: manifest.wordCountGoal ? formatWordCount(manifest.wordCountGoal) : "",
    tabSize: manifest.tabSize ?? DEFAULT_TAB_SIZE,
    autoDrafting: manifest.autoDrafting,
  });

  // Global draft
  const [globalDraft, setGlobalDraft] = useState<FieldDraft>({
    author: globalSettings.author ?? "",
    wordCountGoal: globalSettings.wordCountGoal ? formatWordCount(globalSettings.wordCountGoal) : "",
    tabSize: globalSettings.tabSize ?? DEFAULT_TAB_SIZE,
    autoDrafting: globalSettings.autoDrafting,
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const activeDraft = section === "project" ? projectDraft : globalDraft;
  const updateActiveDraft = (patch: Partial<FieldDraft>) => {
    if (section === "project") {
      setProjectDraft((prev) => ({ ...prev, ...patch }));
    } else {
      setGlobalDraft((prev) => ({ ...prev, ...patch }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProject({
      title: title.trim() || "Untitled Project",
      author: projectDraft.author.trim() || undefined,
      wordCountGoal: parseGoal(projectDraft.wordCountGoal),
      tabSize: projectDraft.tabSize,
      autoDrafting: projectDraft.autoDrafting,
    });
    onSaveGlobal({
      author: globalDraft.author.trim() || undefined,
      wordCountGoal: parseGoal(globalDraft.wordCountGoal),
      tabSize: globalDraft.tabSize,
      autoDrafting: globalDraft.autoDrafting,
      attachedFilePath: globalSettings.attachedFilePath,
    });
    onClose();
  };

  const navBtnClass = (active: boolean) =>
    `w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium text-left transition-colors ${
      active
        ? "bg-amber-100/80 text-stone-900"
        : "text-stone-600 hover:bg-stone-200/60 hover:text-stone-900"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50 shrink-0">
          <h2 className="text-sm font-semibold text-stone-900">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 min-h-0">
          {/* Left navigation */}
          <nav className="w-40 shrink-0 border-r border-stone-200 bg-stone-50/70 p-2.5 space-y-1">
            <button
              type="button"
              onClick={() => setSection("global")}
              className={navBtnClass(section === "global")}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Global</span>
            </button>
            <button
              type="button"
              onClick={() => setSection("project")}
              className={navBtnClass(section === "project")}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Project</span>
            </button>
          </nav>

          {/* Right content */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
              {section === "project" ? (
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Project Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                  />
                </div>
              ) : (
                <p className="text-xs text-stone-500 leading-relaxed">
                  Default values applied automatically whenever you create a new project.
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Author</label>
                  <input
                    type="text"
                    value={activeDraft.author}
                    onChange={(e) => updateActiveDraft({ author: e.target.value })}
                    placeholder="e.g. Scalzi"
                    className="w-full px-3 py-1.5 bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Word Count Goal
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={activeDraft.wordCountGoal}
                    onChange={(e) =>
                      updateActiveDraft({ wordCountGoal: formatGoalInput(e.target.value) })
                    }
                    placeholder={`e.g. ${formatWordCount(50000)}`}
                    className="w-full px-3 py-1.5 bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="tab-size-slider"
                    className="flex items-center gap-2 text-xs font-semibold text-stone-800"
                  >
                    <IndentIncrease className="w-4 h-4 text-stone-500 shrink-0" />
                    <span>Tab Indentation</span>
                  </label>
                  <span className="text-xs font-mono text-stone-600">
                    {activeDraft.tabSize} spaces
                  </span>
                </div>
                <input
                  id="tab-size-slider"
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  value={activeDraft.tabSize}
                  onChange={(e) => updateActiveDraft({ tabSize: Number(e.target.value) })}
                  className="w-full accent-amber-600 cursor-pointer"
                />
                <div
                  style={{ tabSize: activeDraft.tabSize }}
                  className="px-2.5 py-1.5 rounded bg-white border border-stone-200/80 font-serif text-xs text-stone-600 whitespace-pre-wrap"
                >
                  {"\tFirst line indent preview…"}
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 p-3 rounded-lg bg-stone-50 border border-stone-200/80">
                <div className="flex items-start gap-2.5">
                  <Save
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      activeDraft.autoDrafting ? "text-amber-600" : "text-stone-400"
                    }`}
                  />
                  <div>
                    <div className="text-xs font-semibold text-stone-800">Auto Drafting</div>
                    <p className="text-[11px] text-stone-500 mt-0.5 leading-relaxed">
                      Automatically copy a section’s latest draft on your first edit each session.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeDraft.autoDrafting}
                  onClick={() => updateActiveDraft({ autoDrafting: !activeDraft.autoDrafting })}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    activeDraft.autoDrafting ? "bg-amber-600" : "bg-stone-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      activeDraft.autoDrafting ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {section === "project" ? (
                <div className="text-[11px] text-stone-400 truncate" title={projectPath}>
                  Folder: <span className="font-mono">{projectPath}</span>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-stone-800">Settings File</div>
                    <div
                      className="text-[11px] text-stone-500 font-mono truncate mt-0.5"
                      title={globalSettings.attachedFilePath || "Device-local defaults"}
                    >
                      {globalSettings.attachedFilePath || "Device-local defaults"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {globalSettings.attachedFilePath && (
                      <button
                        type="button"
                        onClick={onDetachGlobalFile}
                        className="px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                      >
                        Detach
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!isDesktop}
                      title={
                        isDesktop
                          ? "Attach a YAML settings file in a synced folder"
                          : "Available in the desktop app"
                      }
                      onClick={onAttachGlobalFile}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Paperclip className="w-3 h-3 shrink-0" />
                      <span>Attach File…</span>
                    </button>
                  </div>
                </div>
              )}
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
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
