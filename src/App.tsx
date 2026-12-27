import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Cloud, FolderOpen, FolderPlus, Lock, RotateCcw, Unlock } from "lucide-react";
import { TiptapEditor } from "./lib/editor/TiptapEditor";
import {
  CelebrationOverlay,
  type CelebrationEvent,
  type CelebrationKind,
} from "./components/CelebrationOverlay";
import { ConflictBanner } from "./components/ConflictBanner";
import { DemoBanner } from "./components/DemoBanner";
import { ExportModal } from "./components/ExportModal";
import { NewProjectModal } from "./components/NewProjectModal";
import { UpdateBanner } from "./components/UpdateBanner";
import { WordGroupEditor } from "./components/WordGroupEditor";
import { WordGroupInspector } from "./components/WordGroupInspector";
import { Inspector } from "./components/Inspector";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar, type SectionContentMatch } from "./components/Sidebar";
import { StatusBar, type SaveStatus } from "./components/StatusBar";
import { formatDraftDisplayLabel } from "./lib/project/autoDrafting";
import {
  createBrowserDemoProjects,
  loadRecentProjects,
  removeRecentProject,
  replaceRecentProjectPath,
  saveRecentProject,
  type RecentProject,
} from "./lib/project/recentProjects";
import { resolveIsDemoMode, setDevDemoModeOverride } from "./lib/env";
import {
  loadGlobalSettings,
  readAttachedGlobalSettingsFile,
  saveGlobalSettings,
  writeAttachedGlobalSettingsFile,
  type GlobalSettings,
} from "./lib/project/globalSettings";
import {
  DEFAULT_TAB_SIZE,
  normalizeSectionStatus,
  type DraftFrontmatter,
  type ProjectManifest,
} from "./lib/project/projectSchema";
import { ProjectService, type LoadedDraft, type ProjectIndex } from "./lib/project/projectService";
import {
  createEmptyWordGroupsFile,
  createWordGroupId,
  loadWordGroups,
  saveWordGroups,
  type WordGroup,
  type WordGroupsFile,
} from "./lib/project/wordGroups";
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
  const [showExport, setShowExport] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [activeWordGroupId, setActiveWordGroupId] = useState<string | null>(null);
  const [wordGroups, setWordGroups] = useState<WordGroupsFile>(() => createEmptyWordGroupsFile());
  const [focusMatch, setFocusMatch] = useState<{
    term: string;
    occurrenceIndex: number;
    nonce: number;
    matchSubstring?: boolean;
  } | null>(null);
  const [demoMode, setDemoMode] = useState<boolean>(() => resolveIsDemoMode());
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>(() => loadGlobalSettings());
  const [celebration, setCelebration] = useState<CelebrationEvent | null>(null);
  const [missingProject, setMissingProject] = useState<RecentProject | null>(null);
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
      setActiveWordGroupId(null);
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

      let idx = await svc.loadProject(fallbackTitle);
      if (idx.folders.length === 0) {
        const entries = await svc.adapter.listFiles();
        const hasManifest = entries.some((e) => !e.isDir && e.path === "project.yaml");
        if (!hasManifest) {
          idx = await svc.scaffoldNewProject(
            idx.manifest.title,
            undefined,
            "Chapters",
            globalSettings
          );
        }
      }
      setProjectIndex(idx);
      setWordGroups(await loadWordGroups(svc.adapter));
      setActiveWordGroupId(null);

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
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes("PROJECT_NOT_FOUND:")) {
            setMissingProject(last);
          }
        });
    }

    const initialGlobal = loadGlobalSettings();
    if (initialGlobal.attachedFilePath) {
      void readAttachedGlobalSettingsFile(initialGlobal.attachedFilePath)
        .then((loaded) => {
          if (loaded) {
            setGlobalSettings(saveGlobalSettings(loaded));
          }
        })
        .catch(() => {
          // Attached file may be temporarily offline or moved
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

  const handleCreateProject = () => {
    setShowNewProject(true);
  };

  const handleConfirmCreateProject = async (rawTitle: string) => {
    const title = rawTitle.trim();
    if (!title) return;
    setShowNewProject(false);

    if (isDesktop) {
      const parent = await openDialog({
        directory: true,
        multiple: false,
        title: "Choose a folder for your new project",
      });
      if (typeof parent !== "string" || !parent) return;
      const slug = title
        .replace(/[<>:"/\\|?*]/g, "-")
        .trim();
      const sep = parent.includes("\\") ? "\\" : "/";
      const targetRoot = `${parent.replace(/[\\/]+$/, "")}${sep}${slug}`;
      try {
        const { root, adapter } = await LocalFilesystemAdapter.openProject(targetRoot, {
          createIfMissing: true,
        });
        const svc = new ProjectService(adapter);
        await svc.scaffoldNewProject(title, undefined, "Chapters", globalSettings);
        await mountProject(root, svc, title);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    // Browser demo mode: create a new in-memory project and switch to it
    const id = `demo://${Date.now()}`;
    const adapter = new MemoryStorageAdapter(id);
    const svc = new ProjectService(adapter);
    await svc.scaffoldNewProject(title, undefined, "Chapters", globalSettings);
    demoProjectsRef.current[id] = { name: title, path: id, adapter };
    setRecentProjects((prev) => [
      { id, name: title, path: id, lastOpenedMs: Date.now() },
      ...prev,
    ]);
    await mountProject(id, svc, title);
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
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("PROJECT_NOT_FOUND:")) {
        const recent = recentProjects.find((p) => p.path === path) ?? {
          id: path,
          name: path.split(/[\\/]/).filter(Boolean).pop() || "Project",
          path,
          lastOpenedMs: Date.now(),
        };
        setMissingProject(recent);
        return;
      }
      setErrorBanner(msg);
    }
  };

  const handleLocateMovedProject = async () => {
    if (!isDesktop || !missingProject) return;
    const oldProj = missingProject;
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: `Locate "${oldProj.name}" folder`,
    });
    if (typeof selected !== "string" || !selected) return;

    try {
      const { root, adapter } = await LocalFilesystemAdapter.openProject(selected);
      const svc = new ProjectService(adapter);
      const idx = await svc.loadProject(oldProj.name);
      setRecentProjects(replaceRecentProjectPath(oldProj.path, root, idx.manifest.title));
      setMissingProject(null);
      await mountProject(root, svc, idx.manifest.title);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    }
  };

  const handleForgetProject = async (path: string) => {
    if (isDesktop) {
      setRecentProjects(removeRecentProject(path));
    } else {
      delete demoProjectsRef.current[path];
      setRecentProjects((prev) => prev.filter((p) => p.path !== path));
    }

    if (path === projectPath) {
      await flushPendingSave();
      service?.resetSession();
      if (isDesktop) {
        await LocalFilesystemAdapter.closeProject().catch(() => {});
      }
      setService(null);
      setProjectIndex(null);
      setProjectPath("");
      setActiveSectionId(null);
      setLoadedDraft(null);
      setFrontmatter({});
      setEditorBody("");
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

  const handleToggleDemoMode = () => {
    setDemoMode((prev) => {
      const next = !prev;
      setDevDemoModeOverride(next);
      return next;
    });
  };

  const handleSaveGlobalSettings = (next: GlobalSettings) => {
    const saved = saveGlobalSettings(next);
    setGlobalSettings(saved);
    if (isDesktop && saved.attachedFilePath) {
      void writeAttachedGlobalSettingsFile(saved.attachedFilePath, saved).catch((err) => {
        setErrorBanner(err instanceof Error ? err.message : String(err));
      });
    }
  };

  const handleAttachGlobalFile = async () => {
    if (!isDesktop) return;
    const selected = await openDialog({
      multiple: false,
      title: "Attach Global Settings File",
      filters: [{ name: "YAML Settings", extensions: ["yaml", "yml"] }],
    });
    if (typeof selected !== "string" || !selected) return;

    try {
      const loaded = await readAttachedGlobalSettingsFile(selected);
      if (loaded) {
        setGlobalSettings(saveGlobalSettings(loaded));
      } else {
        const next = saveGlobalSettings({ ...globalSettings, attachedFilePath: selected });
        setGlobalSettings(next);
        await writeAttachedGlobalSettingsFile(selected, next);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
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

  const missingProjectModal = missingProject && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setMissingProject(null);
      }}
    >
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 space-y-2">
          <h3 className="text-sm font-semibold text-stone-900">
            Project Folder Moved?
          </h3>
          <p className="text-xs text-stone-600 leading-relaxed">
            We couldn’t find <strong>{missingProject.name}</strong> at its last known location. If
            you moved or renamed the folder, locate it to update the path.
          </p>
          <div
            className="text-[11px] text-stone-400 font-mono truncate pt-0.5"
            title={missingProject.path}
          >
            Last seen: {missingProject.path}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-stone-100 bg-stone-50/70">
          <button
            type="button"
            onClick={() => {
              const target = missingProject.path;
              setMissingProject(null);
              void handleForgetProject(target);
            }}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md text-stone-500 hover:text-red-600 hover:bg-red-50"
          >
            Forget Project
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMissingProject(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:bg-stone-200/70"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => void handleLocateMovedProject()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Locate Folder…</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Welcome screen when no project is mounted yet
  if (!service || !projectIndex) {
    return (
      <div className="h-full flex items-center justify-center bg-stone-50 p-8">
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-xl shadow-sm p-8 text-center space-y-6">
          <img
            src="/app-icon.svg"
            alt="You Are Write"
            className="w-16 h-16 mx-auto rounded-2xl shadow-sm"
          />
          <div>
            <h1 className="text-xl font-semibold text-stone-900">You Are Write</h1>
            <p className="text-xs text-stone-400 mt-0.5">
              by{" "}
              <a
                href="https://plenumonary.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-700 underline decoration-amber-700/40 underline-offset-2 hover:text-amber-800 hover:decoration-amber-800 transition-colors"
              >
                Plenumonary Studios
              </a>
            </p>
            <p className="text-sm text-stone-500 mt-2">
              No subscription, just writing.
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
          <div className="pt-4 border-t border-stone-100 flex items-start gap-2 text-left text-xs text-stone-500 leading-relaxed">
            <Cloud className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
            <span>
              Tip: Create your project folder inside <strong>iCloud</strong>,{" "}
              <strong>OneDrive</strong>, or <strong>Google Drive</strong> to sync seamlessly across
              devices.
            </span>
          </div>
        </div>
        {showNewProject && (
          <NewProjectModal
            onCreate={(title) => void handleConfirmCreateProject(title)}
            onClose={() => setShowNewProject(false)}
          />
        )}
        {missingProjectModal}
      </div>
    );
  }

  const isViewingHistorical = Boolean(loadedDraft && !loadedDraft.isLatest);
  const isFinished = normalizeSectionStatus(frontmatter.status) === "finished";
  const isEditorLocked = isViewingHistorical || isFinished;

  return (
    <div className="h-full flex flex-col bg-stone-50 text-stone-900">
      {demoMode && <DemoBanner />}
      <UpdateBanner isDesktop={isDesktop} />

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
              onExportProject={() => setShowExport(true)}
              onSelectProject={handleSelectProject}
              onForgetProject={(path) => void handleForgetProject(path)}
            />
            <Sidebar
              folders={projectIndex.folders}
              activeSectionId={activeSectionId}
              wordGroups={wordGroups.groups}
              activeWordGroupId={activeWordGroupId}
              onSelectSection={(id) => {
                setFocusMatch(null);
                void openSection(service, id);
              }}
              onCreateFolder={(name) => void handleCreateFolder(name)}
              onRenameFolder={(o, n) => void handleRenameFolder(o, n)}
              onDeleteFolder={(name) => void handleDeleteFolder(name)}
              onCreateSection={(f, t) => void handleCreateSection(f, t)}
              onDeleteSection={(f, s) => void handleDeleteSection(f, s)}
              onMoveSection={(f, s, d) => void handleMoveSection(f, s, d)}
              onSelectWordGroup={(id) => {
                void flushPendingSave();
                setActiveWordGroupId(id);
              }}
              onCreateWordGroup={(name) => {
                void (async () => {
                  const created: WordGroup = {
                    id: createWordGroupId(name),
                    name,
                    words: [],
                  };
                  const next = {
                    ...wordGroups,
                    groups: [...wordGroups.groups, created],
                  };
                  await saveWordGroups(service.adapter, next);
                  setWordGroups(next);
                  await flushPendingSave();
                  setActiveWordGroupId(created.id);
                })();
              }}
              onDeleteWordGroup={(group) => {
                void (async () => {
                  if (
                    !window.confirm(
                      `Delete word group "${group.name}"? This does not edit your prose.`
                    )
                  ) {
                    return;
                  }
                  const next = {
                    ...wordGroups,
                    groups: wordGroups.groups.filter((g) => g.id !== group.id),
                  };
                  await saveWordGroups(service.adapter, next);
                  setWordGroups(next);
                  if (activeWordGroupId === group.id) {
                    setActiveWordGroupId(null);
                  }
                })();
              }}
              onSearchSectionContent={async (query) => {
                const q = query.trim();
                if (!q) return {};
                const regex = new RegExp(
                  q
                    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
                    .replace(/['’]/g, "['’]")
                    .replace(/["“”]/g, '["“”]'),
                  "gi"
                );
                const results: Record<string, SectionContentMatch[]> = {};
                for (const folder of projectIndex.folders) {
                  for (const sec of folder.sections) {
                    try {
                      const body =
                        sec.id === activeSectionId
                          ? editorBody
                          : (await service.readSectionDraft(sec.id)).document.body;
                      const found: SectionContentMatch[] = [];
                      let match: RegExpExecArray | null;
                      let occurrenceIndex = 0;
                      regex.lastIndex = 0;
                      while ((match = regex.exec(body)) !== null) {
                        const start = Math.max(0, match.index - 22);
                        const end = Math.min(body.length, match.index + match[0].length + 28);
                        const snippet = body.slice(start, end).replace(/\s+/g, " ").trim();
                        found.push({
                          occurrenceIndex,
                          snippet: `${start > 0 ? "…" : ""}${snippet}${end < body.length ? "…" : ""}`,
                        });
                        occurrenceIndex += 1;
                      }
                      if (found.length > 0) {
                        results[sec.id] = found;
                      }
                    } catch {
                      // Skip unreadable section
                    }
                  }
                }
                return results;
              }}
              onSelectContentMatch={(sectionId, query, occurrenceIndex) => {
                setFocusMatch({
                  term: query,
                  occurrenceIndex,
                  nonce: Date.now(),
                  matchSubstring: true,
                });
                void openSection(service, sectionId);
              }}
            />
          </aside>
        )}

        <main className="flex-1 flex flex-col min-w-0 bg-stone-50">
          {activeWordGroupId &&
          wordGroups.groups.some((g) => g.id === activeWordGroupId) ? (
            <WordGroupEditor
              group={wordGroups.groups.find((g) => g.id === activeWordGroupId)!}
              wordGroups={wordGroups}
              projectIndex={projectIndex}
              service={service}
              onSaveWordGroups={async (next) => {
                await saveWordGroups(service.adapter, next);
                setWordGroups(next);
              }}
              onFlushPendingSave={flushPendingSave}
              onAfterBulkReplace={async () => {
                await refreshIndex(service, projectIndex.manifest.title);
                if (activeSectionId) {
                  const reloaded = await service.readSectionDraft(activeSectionId);
                  setLoadedDraft(reloaded);
                  setFrontmatter(reloaded.document.frontmatter);
                  setEditorBody(reloaded.document.body);
                  setReloadNonce((n) => n + 1);
                }
              }}
              onJumpToUsage={(sectionId, term, occurrenceIndex) => {
                setFocusMatch({ term, occurrenceIndex, nonce: Date.now() });
                void openSection(service, sectionId);
              }}
            />
          ) : (
            <>
              {saveStatus === "conflict" && activeSectionId && loadedDraft && (
                <ConflictBanner
                  onReload={() => void openSection(service, activeSectionId, loadedDraft.draftFile)}
                  onKeepMine={() => void flushPendingSave()}
                  onSaveAsNewDraft={() => void handleCreateManualDraft()}
                />
              )}

              {isViewingHistorical && loadedDraft && activeSectionId && (
                <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      Viewing historical draft{" "}
                      <strong>{formatDraftDisplayLabel(loadedDraft.draftFile)}</strong> (read-only)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRestoreDraft(loadedDraft.draftFile)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-medium"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore as New Draft</span>
                  </button>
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
                  wordGroups={wordGroups.groups}
                  focusMatch={focusMatch}
                  onChange={handleEditorChange}
                  onHeadingChange={(title) => handleUpdateFrontmatter({ title })}
                  onSubheadingChange={(subheading) => handleUpdateFrontmatter({ subheading })}
                  onFontOverrideChange={(patch) => handleUpdateFrontmatter(patch)}
                  onOpenSettings={() => setShowSettings(true)}
                  onOpenWordGroup={(groupId) => {
                    void flushPendingSave();
                    setActiveWordGroupId(groupId);
                  }}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center text-sm text-stone-400">
                  Select or create a section to start writing.
                </div>
              )}
            </>
          )}
        </main>

        {showInspector &&
          activeWordGroupId &&
          wordGroups.groups.some((g) => g.id === activeWordGroupId) && (
            <WordGroupInspector
              group={wordGroups.groups.find((g) => g.id === activeWordGroupId)!}
              wordGroups={wordGroups}
              onSaveWordGroups={async (next) => {
                await saveWordGroups(service.adapter, next);
                setWordGroups(next);
              }}
            />
          )}

        {showInspector && !activeWordGroupId && activeSectionId && loadedDraft && (
          <Inspector
            frontmatter={frontmatter}
            allDrafts={loadedDraft.allDrafts}
            activeDraftFile={loadedDraft.draftFile}
            isViewingHistorical={isViewingHistorical}
            isFinished={isFinished}
            onUpdateFrontmatter={handleUpdateFrontmatter}
            onSelectDraft={(df) => void openSection(service, activeSectionId, df)}
            onCreateManualDraft={() => void handleCreateManualDraft()}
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
        demoMode={demoMode}
        onToggleDemoMode={handleToggleDemoMode}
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

      {showExport && (
        <ExportModal
          projectIndex={projectIndex}
          service={service}
          isDesktop={isDesktop}
          onFlushPendingSave={flushPendingSave}
          onClose={() => setShowExport(false)}
        />
      )}

      {showNewProject && (
        <NewProjectModal
          onCreate={(title) => void handleConfirmCreateProject(title)}
          onClose={() => setShowNewProject(false)}
        />
      )}

      <CelebrationOverlay event={celebration} />
      {missingProjectModal}
    </div>
  );
}

export default App;
