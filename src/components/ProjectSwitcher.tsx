import { useState, useRef, useEffect } from "react";
import { ChevronDown, Cloud, Download, FolderOpen, FolderPlus, Check, Pencil, X } from "lucide-react";
import type { RecentProject } from "../lib/project/recentProjects";

interface ProjectSwitcherProps {
  currentTitle: string;
  currentPath: string;
  currentDisplayPath?: string;
  recentProjects: RecentProject[];
  canOpenFolder: boolean;
  onOpenFolder: () => void;
  onCreateProject: () => void;
  onExportProject: () => void;
  onEditProject: () => void;
  onSelectProject: (path: string) => void;
  onForgetProject: (path: string) => void;
}

function formatDisplayPath(path: string, displayPath?: string): string {
  if (displayPath) return displayPath;
  if (path.startsWith("\\\\?\\UNC\\")) {
    return `\\\\${path.slice(8)}`;
  }
  if (path.startsWith("\\\\?\\")) {
    return path.slice(4);
  }
  return path;
}

export function ProjectSwitcher({
  currentTitle,
  currentPath,
  currentDisplayPath,
  recentProjects,
  canOpenFolder,
  onOpenFolder,
  onCreateProject,
  onExportProject,
  onEditProject,
  onSelectProject,
  onForgetProject,
}: ProjectSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [pendingForget, setPendingForget] = useState<RecentProject | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!pendingForget) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingForget(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingForget]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-stone-200/60 transition-colors border-b border-stone-200"
      >
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/app-icon.svg"
            alt="You Are Write"
            className="w-6 h-6 rounded-md shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-stone-900 truncate">{currentTitle}</div>
            <div
              className="text-[11px] text-stone-500 truncate"
              title={formatDisplayPath(currentPath, currentDisplayPath)}
            >
              {formatDisplayPath(currentPath, currentDisplayPath)}
            </div>
          </div>
        </div>
        <ChevronDown className="w-4 h-4 text-stone-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute left-2 right-2 top-full mt-1 bg-white border border-stone-200 rounded-lg shadow-lg z-30 py-1 text-sm">
          <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-stone-400">
            Switch Project
          </div>

          {recentProjects.length > 0 && (
            <div className="max-h-48 overflow-y-auto border-b border-stone-100 pb-1 mb-1">
              {recentProjects.map((proj) => {
                const isActive = proj.path === currentPath;
                return (
                  <div
                    key={proj.path}
                    className={`group w-full flex items-center justify-between gap-1 px-3 py-1.5 hover:bg-stone-100 ${
                      isActive ? "bg-amber-50/70 text-stone-900 font-medium" : "text-stone-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        if (!isActive) onSelectProject(proj.path);
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="truncate">{proj.name}</div>
                      <div className="text-[11px] text-stone-400 truncate font-normal">
                        {formatDisplayPath(proj.path, proj.displayPath)}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {isActive && (
                        <button
                          type="button"
                          title="Edit project title & settings"
                          aria-label={`Edit project ${proj.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(false);
                            onEditProject();
                          }}
                          className="p-0.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isActive && <Check className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
                      <button
                        type="button"
                        title="Forget Project"
                        aria-label={`Forget project ${proj.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(false);
                          setPendingForget(proj);
                        }}
                        className="p-0.5 rounded text-stone-400 opacity-0 group-hover:opacity-100 hover:text-red-600 hover:bg-red-50 transition-all"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {canOpenFolder && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenFolder();
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-stone-700 hover:bg-stone-100"
            >
              <FolderOpen className="w-4 h-4 text-stone-500" />
              <span>Open Project</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onCreateProject();
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-stone-700 hover:bg-stone-100"
          >
            <FolderPlus className="w-4 h-4 text-stone-500" />
            <span>New Project</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onExportProject();
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-stone-700 hover:bg-stone-100"
          >
            <Download className="w-4 h-4 text-stone-500" />
            <span>Export</span>
          </button>

          <div className="mt-1 pt-2 px-3 pb-1.5 border-t border-stone-100 flex items-start gap-2 text-[11px] text-stone-500 leading-relaxed">
            <Cloud className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
            <span>
              Create your projects inside <strong>iCloud</strong>,{" "}
              <strong>OneDrive</strong>, or <strong>Google Drive</strong> folders to sync
              seamlessly across devices.
            </span>
          </div>
        </div>
      )}

      {pendingForget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPendingForget(null);
          }}
        >
          <div className="w-full max-w-sm bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 space-y-2">
              <h3 className="text-sm font-semibold text-stone-900">
                Forget “{pendingForget.name}”?
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                This will <strong>not delete any of your files</strong>. It will only remove this
                project from your recent list. You can add it again later.
              </p>
              <div
                className="text-[11px] text-stone-400 font-mono truncate pt-0.5"
                title={formatDisplayPath(pendingForget.path, pendingForget.displayPath)}
              >
                {formatDisplayPath(pendingForget.path, pendingForget.displayPath)}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-stone-100 bg-stone-50/70">
              <button
                type="button"
                onClick={() => setPendingForget(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:bg-stone-200/70"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingForget.path;
                  setPendingForget(null);
                  onForgetProject(target);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
              >
                Forget Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
