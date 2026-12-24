import { useState, useRef, useEffect } from "react";
import { ChevronDown, FolderOpen, FolderPlus, BookOpen, Check } from "lucide-react";
import type { RecentProject } from "../lib/project/recentProjects";

interface ProjectSwitcherProps {
  currentTitle: string;
  currentPath: string;
  recentProjects: RecentProject[];
  isDesktop: boolean;
  onOpenFolder: () => void;
  onCreateProject: () => void;
  onSelectProject: (path: string) => void;
}

export function ProjectSwitcher({
  currentTitle,
  currentPath,
  recentProjects,
  isDesktop,
  onOpenFolder,
  onCreateProject,
  onSelectProject,
}: ProjectSwitcherProps) {
  const [open, setOpen] = useState(false);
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

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-stone-200/60 transition-colors border-b border-stone-200"
      >
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-amber-700 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-stone-900 truncate">{currentTitle}</div>
            <div className="text-[11px] text-stone-500 truncate" title={currentPath}>
              {currentPath}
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
                  <button
                    key={proj.path}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!isActive) onSelectProject(proj.path);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-stone-100 ${
                      isActive ? "bg-amber-50/70 text-stone-900 font-medium" : "text-stone-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{proj.name}</div>
                      <div className="text-[11px] text-stone-400 truncate">{proj.path}</div>
                    </div>
                    {isActive && <Check className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {isDesktop && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenFolder();
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-stone-700 hover:bg-stone-100"
            >
              <FolderOpen className="w-4 h-4 text-stone-500" />
              <span>Open Project Folder…</span>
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
            <span>New Project…</span>
          </button>
        </div>
      )}
    </div>
  );
}
