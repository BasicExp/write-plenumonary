import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { BookOpen, FolderOpen, FolderPlus, Lock, RotateCcw, Unlock } from "lucide-react";
import { TiptapEditor } from "./lib/editor/TiptapEditor";
import {
  CelebrationOverlay,
  type CelebrationEvent,
  type CelebrationKind,
} from "./components/CelebrationOverlay";
import { ConflictBanner } from "./components/ConflictBanner";
import { Inspector } from "./components/Inspector";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { StatusBar, type SaveStatus } from "./components/StatusBar";
import { formatDraftDisplayLabel } from "./lib/project/autoDrafting";
import {
  createBrowserDemoProjects,
  loadRecentProjects,
  saveRecentProject,
  type RecentProject,
} from "./lib/project/recentProjects";
import {
  loadGlobalSettings,
  saveGlobalSettings,
  type GlobalSettings,
} from "./lib/project/globalSettings";
import {
  DEFAULT_TAB_SIZE,
  normalizeSectionStatus,
  type DraftFrontmatter,
  type ProjectManifest,
} from "./lib/project/projectSchema";
import { ProjectService, type LoadedDraft, type ProjectIndex } from "./lib/project/projectService";
import { countWords } from "./lib/project/wordCount";
import { isTauriRuntime, LocalFilesystemAdapter } from "./lib/storage/localAdapter";
import { MemoryStorageAdapter } from "./lib/storage/memoryAdapter";

const AUTOSAVE_DEBOUNCE_MS = 1500;

export function App() {
  const isDesktop = useMemo(() => isTauriRuntime(), []);
  const demoProjectsRef = useRef(createBrowserDemoProjects());

  const [service, setService] = useState<ProjectService | null>(null);
  const [projectPath, setProjectPath] = useState<string>("");
  const [projectIndex, setProjectIndex] = useState<ProjectIndex | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(() =>
    isDesktop
      ? loadRecentProjects()
      : Object.values(demoProjectsRef.current).map((d) => ({
          id: d.path,
          name: d.name,
          path: d.path,
          lastOpenedMs: Date.now(),
        }))
  );

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [loadedDraft, setLoadedDraft] = useState<LoadedDraft | null>(null);
  const [editorBody, setEditorBody] = useState<string>("");
  const [frontmatter, setFrontmatter] = useState<DraftFrontmatter>({});
  const [reloadNonce, setReloadNonce] = useState(0);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [showSidebar, setShowSidebar] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>(() => loadGlobalSettings());
  const [celebration, setCelebration] = useState<CelebrationEvent | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const prevSectionGoalStateRef = useRef<{
    sectionId: string | null;
    goal?: number;
    count: number;
  }>({ sectionId: null, goal: undefined, count: 0 });
  const prevProjectGoalStateRef = useRef<{
    projectPath: string;
    goal?: number;
    count: number;
  }>({ projectPath: "", goal: undefined, count: 0 });

  const triggerCelebration = useCallback((kind: CelebrationKind) => {
    setCelebration((prev) => ({ kind, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const isDirtyRef = useRef(false);
  const pendingSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestStateRef = useRef({
    service,
    projectIndex,
    activeSectionId,
    loadedDraft,
    editorBody,
    frontmatter,
  });
  latestStateRef.current = {
    service,
    projectIndex,
    activeSectionId,
    loadedDraft,
    editorBody,
    frontmatter,
  };

  const refreshIndex = useCallback(async (svc: ProjectService, fallbackTitle?: string) => {
    const idx = await svc.loadProject(fallbackTitle);
    setProjectIndex(idx);
    return idx;
  }, []);

  const flushPendingSave = useCallback(async () => {
    if (pendingSaveRef.current) {
      clearTimeout(pendingSaveRef.current);
      pendingSaveRef.current = null;
    }

    const {
      service: svc,
      projectIndex: idx,
      activeSectionId: secId,
      loadedDraft: draft,
      editorBody: body,
      frontmatter: fm,
    } = latestStateRef.current;

    if (!isDirtyRef.current || !svc || !idx || !secId || (draft && !draft.isLatest)) {
      return;
    }

    setSaveStatus("saving");
    try {
      const result = await svc.saveSectionEdit(secId, fm, body, idx.manifest.autoDrafting);
      isDirtyRef.current = false;
      setSaveStatus("saved");

      const updatedDrafts = await svc.listSectionDrafts(secId);
      setLoadedDraft((prev) =>
        prev && prev.sectionId === secId
          ? {
              ...prev,
              draftFile: result.draftFile,
              draftPath: result.draftPath,
              allDrafts: updatedDrafts,
              isLatest: true,
              document: { frontmatter: fm, body, hasFrontmatter: true },
            }
          : prev
      );
      await refreshIndex(svc, idx.manifest.title);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
      setSaveStatus("unsaved");
    }
  }, [refreshIndex]);

  const openSection = useCallback(
    async (svc: ProjectService, sectionId: string, specificDraft?: string) => {
      await flushPendingSave();
      const loaded = await svc.readSectionDraft(sectionId, specificDraft);
      isDirtyRef.current = false;
      setActiveSectionId(sectionId);
      setLoadedDraft(loaded);
      setFrontmatter(loaded.document.frontmatter);
      setEditorBody(loaded.document.body);
      setReloadNonce((n) => n + 1);
      setSaveStatus("saved");
    },
    [flushPendingSave]
  );

  const mountProject = useCallback(
    async (path: string, svc: ProjectService, fallbackTitle?: string) => {
      await flushPendingSave();
      if (latestStateRef.current.service) {
        latestStateRef.current.service.resetSession();
      }
      setErrorBanner(null);
      setService(svc);
      setProjectPath(path);

      const idx = await svc.loadProject(fallbackTitle);
      setProjectIndex(idx);

      if (isDesktop) {
        setRecentProjects(saveRecentProject({ id: path, name: idx.manifest.title, path }));
      }

      const firstSection = idx.folders.flatMap((f) => f.sections)[0];
      if (firstSection) {
        await openSection(svc, firstSection.id);
      } else {
        setActiveSectionId(null);
        setLoadedDraft(null);
        setFrontmatter({});
        setEditorBody("");
      }
    },
    [flushPendingSave, isDesktop, openSection]
  );

  // Boot: load demo project in browser mode, or last recent project on desktop
  useEffect(() => {
    if (!isDesktop) {
      const firstDemo = Object.values(demoProjectsRef.current)[0];
      if (firstDemo) {
        void mountProject(firstDemo.path, new ProjectService(firstDemo.adapter), firstDemo.name);
      }
      return;
    }

    const recents = loadRecentProjects();
    if (recents.length > 0) {
      const last = recents[0];
      void LocalFilesystemAdapter.openProject(last.path)
        .then(({ root, adapter }) => mountProject(root, new ProjectService(adapter), last.name))
        .catch(() => {
          // Folder may have been moved; fall back to welcome screen
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Watch active project for external cloud-sync changes
  useEffect(() => {
    if (!service) return;
    let disposed = false;
    let unwatch: (() => void) | null = null;

    void service.adapter
      .watch(async (event) => {
        if (disposed) return;
        const {
          service: svc,
          projectIndex: idx,
          activeSectionId: secId,
          loadedDraft: draft,
        } = latestStateRef.current;
        if (!svc || !idx) return;

        if (draft && event.path === draft.draftPath && event.kind === "modified") {
          try {
            const onDisk = await svc.adapter.readFile(event.path);
            if (svc.isSelfWrite(event.path, onDisk)) return;

            if (isDirtyRef.current) {
              setSaveStatus("conflict");
            } else if (secId) {
              await openSection(svc, secId, draft.draftFile);
            }
          } catch {
            // File may be mid-rename
          }
          return;
        }

        // Refresh sidebar index for structural changes or new drafts from another device
        if (event.path.endsWith(".md") || event.path === "project.yaml") {
          try {
            await refreshIndex(svc, idx.manifest.title);
          } catch {
            // Ignore transient sync errors
          }
        }
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unwatch = fn;
        }
      });

    return () => {
      disposed = true;
      unwatch?.();
    };
  }, [service, openSection, refreshIndex]);

  // Flush autosave on window blur / unload
  useEffect(() => {
    const handleBlur = () => {
      void flushPendingSave();
    };
    window.addEventListener("blur", handleBlur);
    window.addEventListener("beforeunload", handleBlur);
    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("beforeunload", handleBlur);
    };
  }, [flushPendingSave]);

  const scheduleAutosave = useCallback(() => {
    isDirtyRef.current = true;
    setSaveStatus("unsaved");
    if (pendingSaveRef.current) {
      clearTimeout(pendingSaveRef.current);
    }
    pendingSaveRef.current = setTimeout(() => {
      void flushPendingSave();
    }, AUTOSAVE_DEBOUNCE_MS);
  }, [flushPendingSave]);

  const handleEditorChange = useCallback(
    (nextMarkdown: string) => {
      setEditorBody(nextMarkdown);
      scheduleAutosave();
    },
    [scheduleAutosave]
  );

  const handleUpdateFrontmatter = useCallback(
    (patch: Partial<DraftFrontmatter>) => {
      if (patch.status !== undefined) {
        const prevStatus = normalizeSectionStatus(latestStateRef.current.frontmatter.status);
        const nextStatus = normalizeSectionStatus(patch.status);
        if (prevStatus !== "finished" && nextStatus === "finished") {
          triggerCelebration("section");
        }
      }
      setFrontmatter((prev) => ({ ...prev, ...patch }));
      scheduleAutosave();
    },
    [scheduleAutosave, triggerCelebration]
  );

  const handleOpenFolder = async () => {
    if (!isDesktop) return;
    const selected = await openDialog({ directory: true, multiple: false, title: "Open Project Folder" });
    if (typeof selected === "string" && selected) {
      try {
        const { root, adapter } = await LocalFilesystemAdapter.openProject(selected);
        const folderName = root.split(/[\\/]/).filter(Boolean).pop() || "Untitled Project";
        await mountProject(root, new ProjectService(adapter), folderName);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleCreateProject = async () => {
    const title = window.prompt("New project title:");
    if (!title?.trim()) return;

    if (isDesktop) {
      const parent = await openDialog({
        directory: true,
        multiple: false,
        title: "Choose a folder for your new project",
      });
      if (typeof parent !== "string" || !parent) return;
      const slug = title
        .trim()
        .replace(/[<>:"/\\|?*]/g, "-")
        .trim();
      const sep = parent.includes("\\") ? "\\" : "/";
      const targetRoot = `${parent.replace(/[\\/]+$/, "")}${sep}${slug}`;
      try {
        const { root, adapter } = await LocalFilesystemAdapter.openProject(targetRoot);
        const svc = new ProjectService(adapter);
        await svc.scaffoldNewProject(title.trim(), undefined, "Manuscript", globalSettings);
        await mountProject(root, svc, title.trim());
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    // Browser demo mode: create a new in-memory project and switch to it
    const id = `demo://${Date.now()}`;
    const adapter = new MemoryStorageAdapter(id);
    const svc = new ProjectService(adapter);
    await svc.scaffoldNewProject(title.trim(), undefined, "Manuscript", globalSettings);
    demoProjectsRef.current[id] = { name: title.trim(), path: id, adapter };
    setRecentProjects((prev) => [
      { id, name: title.trim(), path: id, lastOpenedMs: Date.now() },
      ...prev,
    ]);
    await mountProject(id, svc, title.trim());
  };

  const handleSelectProject = async (path: string) => {
    if (!isDesktop) {
      const demo = demoProjectsRef.current[path];
      if (demo) {
        await mountProject(demo.path, new ProjectService(demo.adapter), demo.name);
      }
      return;
    }

    try {
      const { root, adapter } = await LocalFilesystemAdapter.openProject(path);
      const recent = recentProjects.find((p) => p.path === path);
      await mountProject(root, new ProjectService(adapter), recent?.name);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleAutoDrafting = async () => {
    if (!service || !projectIndex) return;
    const nextManifest = {
      ...projectIndex.manifest,
      autoDrafting: !projectIndex.manifest.autoDrafting,
    };
    await service.saveManifest(nextManifest);
    setProjectIndex({ ...projectIndex, manifest: nextManifest });
  };

  const handleSaveGlobalSettings = (next: GlobalSettings) => {
    setGlobalSettings(saveGlobalSettings(next));
  };

  const handleAttachGlobalFile = async () => {
    if (!isDesktop) return;
    const selected = await openDialog({
      multiple: false,
      title: "Attach Global Settings File",
      filters: [{ name: "YAML Settings", extensions: ["yaml", "yml"] }],
    });
    if (typeof selected === "string" && selected) {
      setGlobalSettings((prev) => saveGlobalSettings({ ...prev, attachedFilePath: selected }));
    }
  };

  const handleDetachGlobalFile = () => {
    setGlobalSettings((prev) => saveGlobalSettings({ ...prev, attachedFilePath: undefined }));
  };

  const handleSaveSettings = async (patch: Partial<ProjectManifest>) => {
    if (!service || !projectIndex) return;
    const nextManifest: ProjectManifest = {
      ...projectIndex.manifest,
      ...patch,
    };
    await service.saveManifest(nextManifest);
    setProjectIndex({ ...projectIndex, manifest: nextManifest });
    setRecentProjects((prev) =>
      prev.map((p) => (p.path === projectPath ? { ...p, name: nextManifest.title } : p))
    );
    if (isDesktop) {
      saveRecentProject({ id: projectPath, name: nextManifest.title, path: projectPath });
    }
  };

  const handleCreateFolder = async (name: string) => {
    if (!service || !projectIndex) return;
    await flushPendingSave();
    await service.createFolder(projectIndex.manifest, name);
    await refreshIndex(service, projectIndex.manifest.title);
  };

  const handleRenameFolder = async (oldName: string, newName: string) => {
    if (!service || !projectIndex) return;
    await flushPendingSave();
    const { name: resolvedName } = await service.renameFolder(
      projectIndex.manifest,
      oldName,
      newName
    );
    await refreshIndex(service, projectIndex.manifest.title);
    if (activeSectionId?.startsWith(`${oldName}/`)) {
      const nextId = `${resolvedName}/${activeSectionId.slice(oldName.length + 1)}`;
      await openSection(service, nextId);
    }
  };

  const handleDeleteFolder = async (name: string) => {
    if (!service || !projectIndex) return;
    await flushPendingSave();
    await service.deleteFolder(projectIndex.manifest, name);
    const idx = await refreshIndex(service, projectIndex.manifest.title);
    if (activeSectionId?.startsWith(`${name}/`)) {
      const fallback = idx.folders.flatMap((f) => f.sections)[0];
      if (fallback) {
        await openSection(service, fallback.id);
      } else {
        setActiveSectionId(null);
        setLoadedDraft(null);
      }
    }
  };

  const handleCreateSection = async (folderName: string, title: string) => {
    if (!service || !projectIndex) return;
    await flushPendingSave();
    const { sectionId } = await service.createSection(projectIndex.manifest, folderName, title);
    await refreshIndex(service, projectIndex.manifest.title);
    await openSection(service, sectionId);
  };

  const handleDeleteSection = async (folderName: string, slug: string) => {
    if (!service || !projectIndex) return;
    await flushPendingSave();
    await service.deleteSection(projectIndex.manifest, folderName, slug);
    const idx = await refreshIndex(service, projectIndex.manifest.title);
    if (activeSectionId === `${folderName}/${slug}`) {
      const fallback = idx.folders.flatMap((f) => f.sections)[0];
      if (fallback) {
        await openSection(service, fallback.id);
      } else {
        setActiveSectionId(null);
        setLoadedDraft(null);
      }
    }
  };

  const handleMoveSection = async (
    folderName: string,
    slug: string,
    direction: "up" | "down"
  ) => {
    if (!service || !projectIndex) return;
    const folder = projectIndex.folders.find((f) => f.name === folderName);
    if (!folder) return;
    const order = folder.sections.map((s) => s.slug);
    const idx = order.indexOf(slug);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= order.length) return;
    [order[idx], order[swapIdx]] = [order[swapIdx], order[idx]];
    await service.reorderSections(projectIndex.manifest, folderName, order);
    await refreshIndex(service, projectIndex.manifest.title);
  };

  const handleCreateManualDraft = async () => {
    if (!service || !projectIndex || !activeSectionId) return;
    await flushPendingSave();
    const { draftFile } = await service.createManualDraft(activeSectionId, frontmatter, editorBody);
    await refreshIndex(service, projectIndex.manifest.title);
    await openSection(service, activeSectionId, draftFile);
  };

  const handleRestoreDraft = async (draftFile: string) => {
    if (!service || !projectIndex || !activeSectionId) return;
    await flushPendingSave();
    const restored = await service.restoreDraftAsNew(activeSectionId, draftFile);
    await refreshIndex(service, projectIndex.manifest.title);
    await openSection(service, activeSectionId, restored.draftFile);
  };

  const sectionWordCount = useMemo(() => countWords(editorBody), [editorBody]);
  const sectionWordCountGoal =
    typeof frontmatter.wordCountGoal === "number" && frontmatter.wordCountGoal > 0
      ? frontmatter.wordCountGoal
      : undefined;
  const projectWordCount = projectIndex?.totalWordCount ?? 0;
  const projectWordCountGoal = projectIndex?.manifest.wordCountGoal;

  // Trigger section celebration when crossing the section word count goal
  useEffect(() => {
    const prev = prevSectionGoalStateRef.current;
    if (
      activeSectionId &&
      prev.sectionId === activeSectionId &&
      sectionWordCountGoal &&
      prev.goal === sectionWordCountGoal &&
      prev.count < sectionWordCountGoal &&
      sectionWordCount >= sectionWordCountGoal
    ) {
      triggerCelebration("section");
    }
    prevSectionGoalStateRef.current = {
      sectionId: activeSectionId,
      goal: sectionWordCountGoal,
      count: sectionWordCount,
    };
  }, [activeSectionId, sectionWordCount, sectionWordCountGoal, triggerCelebration]);

  // Trigger larger celebration when crossing the project word count goal
  useEffect(() => {
    const prev = prevProjectGoalStateRef.current;
    if (
      projectPath &&
      prev.projectPath === projectPath &&
      projectWordCountGoal &&
      prev.goal === projectWordCountGoal &&
      prev.count < projectWordCountGoal &&
      projectWordCount >= projectWordCountGoal
    ) {
      triggerCelebration("project");
    }
    prevProjectGoalStateRef.current = {
      projectPath,
      goal: projectWordCountGoal,
      count: projectWordCount,
    };
  }, [projectPath, projectWordCount, projectWordCountGoal, triggerCelebration]);

  // Welcome screen when no project is mounted yet
  if (!service || !projectIndex) {
    return (
      <div className="h-full flex items-center justify-center bg-stone-50 p-8">
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-xl shadow-sm p-8 text-center space-y-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-amber-100 text-amber-800">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-stone-900">Plenumonary</h1>
            <p className="text-sm text-stone-500 mt-1">
              File-backed, cloud-agnostic writing with automatic per-session drafting.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            {isDesktop && (
              <button
                type="button"
                onClick={handleOpenFolder}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Open Project Folder</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCreateProject}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-stone-300 text-stone-800 text-sm font-medium hover:bg-stone-50"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Create New Project</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isViewingHistorical = Boolean(loadedDraft && !loadedDraft.isLatest);
  const isFinished = normalizeSectionStatus(frontmatter.status) === "finished";
  const isEditorLocked = isViewingHistorical || isFinished;

  return (
    <div className="h-full flex flex-col bg-stone-50 text-stone-900">
      {errorBanner && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-800 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="underline font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {showSidebar && (
          <aside className="w-64 shrink-0 border-r border-stone-200 bg-stone-100/80 flex flex-col h-full">
            <ProjectSwitcher
              currentTitle={projectIndex.manifest.title}
              currentPath={projectPath}
              recentProjects={recentProjects}
              isDesktop={isDesktop}
              onOpenFolder={handleOpenFolder}
              onCreateProject={handleCreateProject}
              onSelectProject={handleSelectProject}
            />
            <Sidebar
              folders={projectIndex.folders}
              activeSectionId={activeSectionId}
              onSelectSection={(id) => void openSection(service, id)}
              onCreateFolder={(name) => void handleCreateFolder(name)}
              onRenameFolder={(o, n) => void handleRenameFolder(o, n)}
              onDeleteFolder={(name) => void handleDeleteFolder(name)}
              onCreateSection={(f, t) => void handleCreateSection(f, t)}
              onDeleteSection={(f, s) => void handleDeleteSection(f, s)}
              onMoveSection={(f, s, d) => void handleMoveSection(f, s, d)}
            />
          </aside>
        )}

        <main className="flex-1 flex flex-col min-w-0 bg-stone-50">
          {saveStatus === "conflict" && activeSectionId && loadedDraft && (
            <ConflictBanner
              onReload={() => void openSection(service, activeSectionId, loadedDraft.draftFile)}
              onKeepMine={() => void flushPendingSave()}
              onSaveAsNewDraft={() => void handleCreateManualDraft()}
            />
          )}

          {isViewingHistorical && loadedDraft && activeSectionId && (
            <div className="bg-stone-200/80 border-b border-stone-300 px-4 py-2 flex items-center justify-between text-xs text-stone-800">
              <span>
                Viewing historical draft{" "}
                <strong>{formatDraftDisplayLabel(loadedDraft.draftFile)}</strong> (read-only)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRestoreDraft(loadedDraft.draftFile)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-stone-900 text-white hover:bg-stone-800 font-medium"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restore as New Draft</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openSection(service, activeSectionId)}
                  className="px-2.5 py-1 rounded bg-white border border-stone-300 hover:bg-stone-100 font-medium"
                >
                  Return to Latest
                </button>
              </div>
            </div>
          )}

          {!isViewingHistorical && isFinished && activeSectionId && (
            <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 flex items-center justify-between text-xs text-emerald-950">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>
                  This section is marked <strong>Finished</strong> and locked to prevent accidental
                  edits.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleUpdateFrontmatter({ status: "revision" })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 font-medium"
              >
                <Unlock className="w-3 h-3" />
                <span>Unlock for Revisions</span>
              </button>
            </div>
          )}

          {activeSectionId && loadedDraft ? (
            <TiptapEditor
              documentKey={`${activeSectionId}:${loadedDraft.draftFile}:${reloadNonce}`}
              markdown={editorBody}
              heading={typeof frontmatter.title === "string" ? frontmatter.title : ""}
              subheading={typeof frontmatter.subheading === "string" ? frontmatter.subheading : ""}
              tabSize={projectIndex.manifest.tabSize ?? DEFAULT_TAB_SIZE}
              typography={projectIndex.manifest.typography}
              toolbar={projectIndex.manifest.toolbar}
              fontFamilyOverride={
                typeof frontmatter.fontFamily === "string" ? frontmatter.fontFamily : undefined
              }
              fontSizeOverride={
                typeof frontmatter.fontSizePx === "number" ? frontmatter.fontSizePx : undefined
              }
              readOnly={isEditorLocked}
              onChange={handleEditorChange}
              onHeadingChange={(title) => handleUpdateFrontmatter({ title })}
              onSubheadingChange={(subheading) => handleUpdateFrontmatter({ subheading })}
              onFontOverrideChange={(patch) => handleUpdateFrontmatter(patch)}
              onOpenSettings={() => setShowSettings(true)}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-stone-400">
              Select or create a section to start writing.
            </div>
          )}
        </main>

        {showInspector && activeSectionId && loadedDraft && (
          <Inspector
            frontmatter={frontmatter}
            allDrafts={loadedDraft.allDrafts}
            activeDraftFile={loadedDraft.draftFile}
            isViewingHistorical={isViewingHistorical}
            isFinished={isFinished}
            onUpdateFrontmatter={handleUpdateFrontmatter}
            onSelectDraft={(df) => void openSection(service, activeSectionId, df)}
            onCreateManualDraft={() => void handleCreateManualDraft()}
            onRestoreDraft={(df) => void handleRestoreDraft(df)}
          />
        )}
      </div>

      <StatusBar
        saveStatus={saveStatus}
        sectionWordCount={sectionWordCount}
        sectionWordCountGoal={
          typeof frontmatter.wordCountGoal === "number" ? frontmatter.wordCountGoal : undefined
        }
        projectWordCount={projectIndex.totalWordCount}
        projectWordCountGoal={projectIndex.manifest.wordCountGoal}
        autoDraftingEnabled={projectIndex.manifest.autoDrafting}
        hasForkedInSession={
          activeSectionId ? service.autoDrafting.hasForkedInSession(activeSectionId) : false
        }
        showSidebar={showSidebar}
        showInspector={showInspector}
        onToggleSidebar={() => setShowSidebar((v) => !v)}
        onToggleInspector={() => setShowInspector((v) => !v)}
        onToggleAutoDrafting={() => void handleToggleAutoDrafting()}
      />

      {showSettings && (
        <SettingsModal
          manifest={projectIndex.manifest}
          projectPath={projectPath}
          globalSettings={globalSettings}
          isDesktop={isDesktop}
          onAttachGlobalFile={() => void handleAttachGlobalFile()}
          onDetachGlobalFile={handleDetachGlobalFile}
          onSaveProject={(patch) => void handleSaveSettings(patch)}
          onSaveGlobal={handleSaveGlobalSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      <CelebrationOverlay event={celebration} />
    </div>
  );
}

export default App;
