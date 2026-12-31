import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Cloud, Download, FolderOpen, FolderPlus, Lock, Play, RefreshCw, RotateCcw, Unlock } from "lucide-react";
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
import { RevisionsPanel } from "./components/RevisionsPanel";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar, type SectionContentMatch } from "./components/Sidebar";
import { StatusBar, type SaveStatus } from "./components/StatusBar";
import { formatDraftDisplayLabel } from "./lib/project/autoDrafting";
import {
  createBrowserDemoProjects,
  isDemoPath,
  loadRecentProjects,
  removeRecentProject,
  replaceRecentProjectPath,
  saveRecentProject,
  type RecentProject,
} from "./lib/project/recentProjects";
import { DOWNLOAD_URL, isFileSystemAccessSupported } from "./lib/env";
import {
  loadGlobalSettings,
  readAttachedGlobalSettingsFile,
  saveGlobalSettings,
  writeAttachedGlobalSettingsFile,
  type GlobalSettings,
} from "./lib/project/globalSettings";
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PAGE_SIZE,
  DEFAULT_TAB_SIZE,
  DEFAULT_TYPOGRAPHY,
  normalizeEditorToolbar,
  normalizeHighlightColor,
  normalizeSectionStatus,
  serializeDraftDocument,
  type DraftFrontmatter,
  type ProjectManifest,
} from "./lib/project/projectSchema";
import {
  createHighlightCommentId,
  normalizeHighlightComments,
  type HighlightRegion,
} from "./lib/project/highlights";
import { estimatePageCount } from "./lib/project/pageEstimate";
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
import { FileSystemAccessAdapter } from "./lib/storage/fsaAdapter";
import {
  createFsaProjectId,
  deleteDirectoryHandle,
  getDirectoryHandle,
  isFsaPath,
  queryHandlePermission,
  requestHandlePermission,
  saveDirectoryHandle,
  verifyDirectoryHandleExists,
} from "./lib/storage/handleStore";
import { LocalStorageAdapter } from "./lib/storage/localStorageAdapter";

const AUTOSAVE_DEBOUNCE_MS = 1500;

export function App() {
  const isDesktop = useMemo(() => isTauriRuntime(), []);
  const canUseFsa = useMemo(() => !isDesktop && isFileSystemAccessSupported(), [isDesktop]);
  const canOpenFolder = isDesktop || canUseFsa;
  const demoProjectsRef = useRef(createBrowserDemoProjects());

  const [service, setService] = useState<ProjectService | null>(null);
  const [projectPath, setProjectPath] = useState<string>("");
  const [projectDisplayPath, setProjectDisplayPath] = useState<string | undefined>(undefined);
  const [projectIndex, setProjectIndex] = useState<ProjectIndex | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(() =>
    loadRecentProjects().filter((p) => (isDesktop ? !isFsaPath(p.path) : isFsaPath(p.path)))
  );
  const [reconnectProject, setReconnectProject] = useState<{
    recent: RecentProject;
    handle: FileSystemDirectoryHandle;
  } | null>(null);

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [loadedDraft, setLoadedDraft] = useState<LoadedDraft | null>(null);
  const [editorBody, setEditorBody] = useState<string>("");
  const [frontmatter, setFrontmatter] = useState<DraftFrontmatter>({});
  const [reloadNonce, setReloadNonce] = useState(0);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [showSidebar, setShowSidebar] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showRevisionsPanel, setShowRevisionsPanel] = useState(false);
  const [typewriterMode, setTypewriterMode] = useState(false);
  const [hideRevisionsInTypewriter, setHideRevisionsInTypewriter] = useState(false);
  const enteredFullscreenByTypewriterRef = useRef(false);
  const [showHighlights, setShowHighlights] = useState(true);
  const [highlights, setHighlights] = useState<HighlightRegion[]>([]);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const [focusHighlight, setFocusHighlight] = useState<{ id: string; nonce: number } | null>(null);
  const [removeHighlightRequest, setRemoveHighlightRequest] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const [commentFocusRequest, setCommentFocusRequest] = useState<{
    highlightId: string;
    nonce: number;
  } | null>(null);
  const [focusSearchNonce, setFocusSearchNonce] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [focusProjectTitleInSettings, setFocusProjectTitleInSettings] = useState(false);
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

  const enterTypewriterMode = useCallback(() => {
    setHideRevisionsInTypewriter(false);
    setTypewriterMode(true);
    if (isDesktop) {
      void (async () => {
        try {
          const win = getCurrentWindow();
          const alreadyFullscreen = await win.isFullscreen();
          if (!alreadyFullscreen) {
            await win.setFullscreen(true);
            enteredFullscreenByTypewriterRef.current = true;
          }
        } catch {
          // Ignore fullscreen errors
        }
      })();
      return;
    }
    if (
      typeof document !== "undefined" &&
      !document.fullscreenElement &&
      typeof document.documentElement.requestFullscreen === "function"
    ) {
      enteredFullscreenByTypewriterRef.current = true;
      void document.documentElement.requestFullscreen().catch(() => {
        enteredFullscreenByTypewriterRef.current = false;
      });
    }
  }, [isDesktop]);

  const exitTypewriterMode = useCallback(() => {
    setTypewriterMode(false);
    if (!enteredFullscreenByTypewriterRef.current) return;
    enteredFullscreenByTypewriterRef.current = false;
    if (isDesktop) {
      void getCurrentWindow().setFullscreen(false).catch(() => {});
      return;
    }
    if (
      typeof document !== "undefined" &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === "function"
    ) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [isDesktop]);

  useEffect(() => {
    if (isDesktop) return;
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && enteredFullscreenByTypewriterRef.current) {
        enteredFullscreenByTypewriterRef.current = false;
        setTypewriterMode(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [isDesktop]);

  const isDirtyRef = useRef(false);
  const saveStatusRef = useRef<SaveStatus>("saved");
  saveStatusRef.current = saveStatus;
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

    // Never write or fork a new draft if the serialized content is identical to what was loaded
    if (draft && draft.draftFile) {
      const nextSerialized = serializeDraftDocument(fm, body);
      const loadedSerialized = serializeDraftDocument(
        draft.document.frontmatter,
        draft.document.body
      );
      if (nextSerialized === loadedSerialized || nextSerialized === draft.rawContent) {
        isDirtyRef.current = false;
        setSaveStatus("saved");
        return;
      }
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
              rawContent: serializeDraftDocument(fm, body),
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
      setShowRevisionsPanel(false);
      setHideRevisionsInTypewriter(false);
      setActiveHighlightId(null);
      setFocusHighlight(null);
      setCommentFocusRequest(null);
      setReloadNonce((n) => n + 1);
      setSaveStatus("saved");
    },
    [flushPendingSave]
  );

  const mountProject = useCallback(
    async (
      path: string,
      svc: ProjectService,
      fallbackTitle?: string,
      displayPath?: string
    ) => {
      await flushPendingSave();
      if (latestStateRef.current.service) {
        latestStateRef.current.service.resetSession();
      }
      setErrorBanner(null);
      setReconnectProject(null);
      setService(svc);
      setProjectPath(path);
      setProjectDisplayPath(displayPath);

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

      if (!isDemoPath(path)) {
        const saved = saveRecentProject({
          id: path,
          name: idx.manifest.title,
          path,
          ...(displayPath ? { displayPath } : {}),
        });
        setRecentProjects(
          saved.filter((p) => (isDesktop ? !isFsaPath(p.path) : isFsaPath(p.path)))
        );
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
    [flushPendingSave, globalSettings, isDesktop, openSection]
  );

  // Boot: auto-open last remembered project on desktop or web (with one-click reconnect if needed);
  // first-time visitors stay on the landing screen.
  useEffect(() => {
    if (!isDesktop) {
      if (!canUseFsa) return;
      const webRecents = loadRecentProjects().filter((p) => isFsaPath(p.path));
      if (webRecents.length === 0) return;

      const last = webRecents[0];
      void getDirectoryHandle(last.path)
        .then(async (handle) => {
          if (!handle) {
            setMissingProject(last);
            return;
          }
          const perm = await queryHandlePermission(handle, "readwrite");
          if (perm === "granted") {
            const exists = await verifyDirectoryHandleExists(handle);
            if (!exists) {
              setMissingProject(last);
              return;
            }
            const adapter = new FileSystemAccessAdapter(last.path, handle);
            await mountProject(last.path, new ProjectService(adapter), last.name, last.displayPath);
          } else {
            setReconnectProject({ recent: last, handle });
          }
        })
        .catch(() => {
          setMissingProject(last);
        });
      return;
    }

    const recents = loadRecentProjects().filter((p) => !isFsaPath(p.path));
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

  // Global Ctrl/Cmd+F shortcut to focus sidebar search, and Esc to exit Typewriter Mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
        if (!latestStateRef.current.service || !latestStateRef.current.projectIndex) return;
        e.preventDefault();
        exitTypewriterMode();
        setShowSidebar(true);
        setFocusSearchNonce((n) => n + 1);
        return;
      }
      if (e.key === "Escape" && typewriterMode && !showSettings && !showExport && !showNewProject) {
        exitTypewriterMode();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [typewriterMode, showSettings, showExport, showNewProject, exitTypewriterMode]);

  // Flush autosave on window blur / tab hide and guard against losing dirty edits on unload
  useEffect(() => {
    const handleBlur = () => {
      void flushPendingSave();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingSave();
      }
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      void flushPendingSave();
      if (isDirtyRef.current || saveStatusRef.current === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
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
      if (nextMarkdown === latestStateRef.current.editorBody) return;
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

  const handleSaveHighlightComment = useCallback(
    (highlightId: string, text: string) => {
      const trimmed = text.trim();
      const existing = normalizeHighlightComments(latestStateRef.current.frontmatter.highlightComments);
      if (!trimmed) {
        const next = existing.filter((c) => c.highlightId !== highlightId);
        handleUpdateFrontmatter({ highlightComments: next.length > 0 ? next : undefined });
        return;
      }
      const existingForHighlight = existing.find((c) => c.highlightId === highlightId);
      const next = existingForHighlight
        ? existing.map((c) => (c.highlightId === highlightId ? { ...c, text: trimmed } : c))
        : [
            ...existing,
            {
              id: createHighlightCommentId(),
              highlightId,
              text: trimmed,
              createdAt: new Date().toISOString(),
            },
          ];
      handleUpdateFrontmatter({ highlightComments: next });
    },
    [handleUpdateFrontmatter]
  );

  const handleDeleteHighlightComment = useCallback(
    (highlightId: string) => {
      const existing = normalizeHighlightComments(latestStateRef.current.frontmatter.highlightComments);
      const next = existing.filter((c) => c.highlightId !== highlightId);
      handleUpdateFrontmatter({ highlightComments: next.length > 0 ? next : undefined });
    },
    [handleUpdateFrontmatter]
  );

  const handleRemoveHighlight = useCallback(
    (highlightId: string) => {
      setRemoveHighlightRequest({ id: highlightId, nonce: Date.now() });
      const existing = normalizeHighlightComments(latestStateRef.current.frontmatter.highlightComments);
      const next = existing.filter((c) => c.highlightId !== highlightId);
      if (next.length !== existing.length) {
        handleUpdateFrontmatter({ highlightComments: next.length > 0 ? next : undefined });
      }
      setActiveHighlightId((prev) => (prev === highlightId ? null : prev));
    },
    [handleUpdateFrontmatter]
  );

  const handleRequestAddComment = useCallback((highlightId: string) => {
    setShowInspector(true);
    setShowRevisionsPanel(true);
    setHideRevisionsInTypewriter(false);
    setActiveHighlightId(highlightId);
    setCommentFocusRequest({ highlightId, nonce: Date.now() });
  }, []);

  const handleOpenFolder = async () => {
    if (isDesktop) {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        title: "Open Project Folder",
      });
      if (typeof selected === "string" && selected) {
        try {
          const { root, adapter } = await LocalFilesystemAdapter.openProject(selected);
          const folderName = root.split(/[\\/]/).filter(Boolean).pop() || "Untitled Project";
          await mountProject(root, new ProjectService(adapter), folderName);
        } catch (err) {
          setErrorBanner(err instanceof Error ? err.message : String(err));
        }
      }
      return;
    }

    if (!canUseFsa || typeof window.showDirectoryPicker !== "function") {
      setErrorBanner(
        "Opening folders directly in the browser requires Chrome, Edge, Brave, or Arc on desktop."
      );
      return;
    }

    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      const id = createFsaProjectId();
      const displayPath = `Browser Folder · ${handle.name}`;
      await saveDirectoryHandle(id, handle);
      const adapter = new FileSystemAccessAdapter(id, handle);
      await mountProject(id, new ProjectService(adapter), handle.name, displayPath);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setErrorBanner(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTryDemo = async () => {
    const firstDemo = Object.values(demoProjectsRef.current)[0];
    if (firstDemo) {
      await mountProject(
        firstDemo.path,
        new ProjectService(firstDemo.adapter),
        firstDemo.name,
        firstDemo.displayPath
      );
    }
  };

  const handleExitDemo = async () => {
    await flushPendingSave();
    service?.resetSession();
    exitTypewriterMode();
    setService(null);
    setProjectIndex(null);
    setProjectPath("");
    setProjectDisplayPath(undefined);
    setActiveSectionId(null);
    setActiveWordGroupId(null);
    setLoadedDraft(null);
    setFrontmatter({});
    setEditorBody("");
    setSaveStatus("saved");
  };

  const handleReconnectProject = async () => {
    if (!reconnectProject) return;
    const { recent, handle } = reconnectProject;
    try {
      const perm = await requestHandlePermission(handle, "readwrite");
      if (perm !== "granted") return;
      const exists = await verifyDirectoryHandleExists(handle);
      if (!exists) {
        setReconnectProject(null);
        setMissingProject(recent);
        return;
      }
      const adapter = new FileSystemAccessAdapter(recent.path, handle);
      await mountProject(recent.path, new ProjectService(adapter), recent.name, recent.displayPath);
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotFoundError") {
        setReconnectProject(null);
        setMissingProject(recent);
        return;
      }
      setErrorBanner(err instanceof Error ? err.message : String(err));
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

    if (canUseFsa && typeof window.showDirectoryPicker === "function") {
      try {
        const parentHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        const slug = title.replace(/[<>:"/\\|?*]/g, "-").trim() || "Untitled Project";
        const projectDirHandle = await parentHandle.getDirectoryHandle(slug, { create: true });
        const id = createFsaProjectId();
        const displayPath = `Browser Folder · ${projectDirHandle.name}`;
        await saveDirectoryHandle(id, projectDirHandle);
        const adapter = new FileSystemAccessAdapter(id, projectDirHandle);
        const svc = new ProjectService(adapter);
        await svc.scaffoldNewProject(title, undefined, "Chapters", globalSettings);
        await mountProject(id, svc, title, displayPath);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setErrorBanner(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    // Fallback when File System Access is unavailable: create a localStorage demo project
    const id = `demo://${Date.now()}`;
    const displayPath = "Demo · Browser Storage";
    const adapter = new LocalStorageAdapter(id);
    const svc = new ProjectService(adapter);
    await svc.scaffoldNewProject(title, undefined, "Chapters", globalSettings);
    demoProjectsRef.current[id] = { name: title, path: id, displayPath, adapter };
    await mountProject(id, svc, title, displayPath);
  };

  const handleSelectProject = async (path: string) => {
    if (isDemoPath(path)) {
      const demo = demoProjectsRef.current[path];
      if (demo) {
        await mountProject(demo.path, new ProjectService(demo.adapter), demo.name, demo.displayPath);
      }
      return;
    }

    if (isFsaPath(path)) {
      const recent = recentProjects.find((p) => p.path === path) ?? {
        id: path,
        name: "Browser Project",
        path,
        lastOpenedMs: Date.now(),
      };
      try {
        const handle = await getDirectoryHandle(path);
        if (!handle) {
          setMissingProject(recent);
          return;
        }
        let perm = await queryHandlePermission(handle, "readwrite");
        if (perm !== "granted") {
          perm = await requestHandlePermission(handle, "readwrite");
        }
        if (perm !== "granted") return;
        const exists = await verifyDirectoryHandleExists(handle);
        if (!exists) {
          setMissingProject(recent);
          return;
        }
        const adapter = new FileSystemAccessAdapter(path, handle);
        await mountProject(path, new ProjectService(adapter), recent.name, recent.displayPath);
      } catch (err) {
        if (err instanceof DOMException && err.name === "NotFoundError") {
          setMissingProject(recent);
          return;
        }
        setErrorBanner(err instanceof Error ? err.message : String(err));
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
    if (!missingProject) return;
    const oldProj = missingProject;

    if (isDesktop) {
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
        setRecentProjects(
          replaceRecentProjectPath(oldProj.path, root, idx.manifest.title).filter(
            (p) => !isFsaPath(p.path)
          )
        );
        setMissingProject(null);
        await mountProject(root, svc, idx.manifest.title);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    if (!canUseFsa || typeof window.showDirectoryPicker !== "function") return;
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      const newId = createFsaProjectId();
      const displayPath = `Browser Folder · ${handle.name}`;
      await saveDirectoryHandle(newId, handle);
      if (isFsaPath(oldProj.path)) {
        await deleteDirectoryHandle(oldProj.path);
      }
      const adapter = new FileSystemAccessAdapter(newId, handle);
      const svc = new ProjectService(adapter);
      const idx = await svc.loadProject(oldProj.name);
      setRecentProjects(
        replaceRecentProjectPath(oldProj.path, newId, idx.manifest.title, displayPath).filter((p) =>
          isFsaPath(p.path)
        )
      );
      setMissingProject(null);
      await mountProject(newId, svc, idx.manifest.title, displayPath);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setErrorBanner(err instanceof Error ? err.message : String(err));
    }
  };

  const handleForgetProject = async (path: string) => {
    if (isDemoPath(path)) {
      LocalStorageAdapter.clearPersisted(path);
      delete demoProjectsRef.current[path];
    } else {
      if (isFsaPath(path)) {
        await deleteDirectoryHandle(path);
      }
      if (reconnectProject?.recent.path === path) {
        setReconnectProject(null);
      }
      const next = removeRecentProject(path);
      setRecentProjects(next.filter((p) => (isDesktop ? !isFsaPath(p.path) : isFsaPath(p.path))));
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
      setProjectDisplayPath(undefined);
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
    if (!isDemoPath(projectPath)) {
      saveRecentProject({
        id: projectPath,
        name: nextManifest.title,
        path: projectPath,
        ...(projectDisplayPath ? { displayPath: projectDisplayPath } : {}),
      });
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

  const handleDeleteDraft = async (draftFile: string) => {
    if (!service || !projectIndex || !activeSectionId) return;
    const isDeletingActive = loadedDraft?.draftFile === draftFile;
    if (isDeletingActive) {
      if (pendingSaveRef.current) {
        clearTimeout(pendingSaveRef.current);
        pendingSaveRef.current = null;
      }
      isDirtyRef.current = false;
    } else {
      await flushPendingSave();
    }

    try {
      const { remainingDrafts } = await service.deleteDraft(activeSectionId, draftFile);
      await refreshIndex(service, projectIndex.manifest.title);

      if (isDeletingActive) {
        const nextLatest = remainingDrafts[remainingDrafts.length - 1];
        if (nextLatest) {
          await openSection(service, activeSectionId, nextLatest);
        } else {
          setLoadedDraft({
            sectionId: activeSectionId,
            draftFile: "",
            draftPath: "",
            document: { frontmatter: {}, body: "", hasFrontmatter: false },
            rawContent: "",
            allDrafts: [],
            isLatest: true,
          });
          setFrontmatter({});
          setEditorBody("");
          setReloadNonce((n) => n + 1);
          setSaveStatus("saved");
        }
      } else if (loadedDraft) {
        const newLatest = remainingDrafts[remainingDrafts.length - 1];
        setLoadedDraft({
          ...loadedDraft,
          allDrafts: remainingDrafts,
          isLatest: loadedDraft.draftFile === newLatest,
        });
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    }
  };

  const sectionWordCount = useMemo(() => countWords(editorBody), [editorBody]);
  const sectionWordCountGoal =
    typeof frontmatter.wordCountGoal === "number" && frontmatter.wordCountGoal > 0
      ? frontmatter.wordCountGoal
      : undefined;
  const activePageSize = projectIndex?.manifest.pageSize ?? DEFAULT_PAGE_SIZE;
  const activeTypography = projectIndex?.manifest.typography ?? DEFAULT_TYPOGRAPHY;
  const pageEstimate = useMemo(() => {
    if (!activeSectionId || !loadedDraft) return null;
    const bodyFontFamily =
      typeof frontmatter.fontFamily === "string" && frontmatter.fontFamily
        ? frontmatter.fontFamily
        : activeTypography.body.fontFamily;
    const bodyFontSizePx =
      typeof frontmatter.fontSizePx === "number" && frontmatter.fontSizePx > 0
        ? frontmatter.fontSizePx
        : activeTypography.body.fontSizePx;
    return estimatePageCount({
      markdown: editorBody,
      heading: typeof frontmatter.title === "string" ? frontmatter.title : "",
      subheading: typeof frontmatter.subheading === "string" ? frontmatter.subheading : "",
      pageSize: activePageSize,
      bodyFontFamily,
      bodyFontSizePx,
      h1FontFamily: activeTypography.h1.fontFamily,
      h1FontSizePx: activeTypography.h1.fontSizePx,
      h2FontFamily: activeTypography.h2.fontFamily,
      h2FontSizePx: activeTypography.h2.fontSizePx,
      h3FontFamily: activeTypography.h3.fontFamily,
      h3FontSizePx: activeTypography.h3.fontSizePx,
    });
  }, [activeSectionId, loadedDraft, editorBody, frontmatter, activePageSize, activeTypography]);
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
            title={missingProject.displayPath ?? missingProject.path}
          >
            Last seen: {missingProject.displayPath ?? missingProject.path}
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

  const switcherProjects = useMemo<RecentProject[]>(() => {
    if (!isDemoPath(projectPath)) return recentProjects;
    const demos: RecentProject[] = Object.values(demoProjectsRef.current).map((d) => ({
      id: d.path,
      name: d.name,
      path: d.path,
      displayPath: d.displayPath,
      lastOpenedMs: 0,
    }));
    return [...demos, ...recentProjects];
  }, [projectPath, recentProjects]);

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

          {errorBanner && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800 flex items-center justify-between gap-2 text-left">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="underline font-medium shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {reconnectProject && (
            <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200/90 space-y-2.5 text-left">
              <div className="text-xs text-amber-950">
                <div className="font-semibold truncate">Resume “{reconnectProject.recent.name}”</div>
                <div className="text-[11px] text-amber-800/90 mt-0.5">
                  Click to grant folder access and pick up right where you left off.
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleReconnectProject()}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reconnect Folder</span>
              </button>
              <p className="text-[11px] text-amber-900/80 leading-relaxed">
                Browsers require re-confirming folder access between sessions. The{" "}
                <a
                  href={DOWNLOAD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline decoration-amber-700/50 underline-offset-2 hover:text-amber-950"
                >
                  free Desktop App
                </a>{" "}
                opens your projects directly without repeated permission checks.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void handleOpenFolder()}
              disabled={!canOpenFolder}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Open Project Folder</span>
            </button>
            <button
              type="button"
              onClick={handleCreateProject}
              disabled={!canOpenFolder}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-stone-300 text-stone-800 text-sm font-medium hover:bg-stone-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Create New Project</span>
            </button>

            {!isDesktop && !canUseFsa && (
              <p className="text-[11px] text-stone-500 leading-relaxed px-1">
                Opening folders directly in the browser requires Chrome, Edge, Brave, or Arc on
                desktop.
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleTryDemo()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-100 border border-stone-200 text-stone-700 text-sm font-medium hover:bg-stone-200/70 transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Try Demo</span>
            </button>

            {!isDesktop && (
              <a
                href={DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-amber-800 hover:bg-amber-50 text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Desktop App</span>
              </a>
            )}
          </div>
          <div className="pt-4 border-t border-stone-100 flex items-start gap-2 text-left text-xs text-stone-500 leading-relaxed">
            <Cloud className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
            <span>
              Create your projects inside <strong>iCloud</strong>,{" "}
              <strong>OneDrive</strong>, or <strong>Google Drive</strong> folders to sync
              seamlessly across devices.
            </span>
          </div>
        </div>
        {showNewProject && (
          <NewProjectModal
            canChooseFolder={canOpenFolder}
            onCreate={(title) => void handleConfirmCreateProject(title)}
            onClose={() => setShowNewProject(false)}
          />
        )}
        {missingProjectModal}
      </div>
    );
  }

  const isViewingHistorical = Boolean(loadedDraft && !loadedDraft.isLatest);
  const currentSectionStatus = normalizeSectionStatus(frontmatter.status);
  const isFinished = currentSectionStatus === "finished";
  const isRevisionStatus = currentSectionStatus === "revision";
  const isEditorLocked = isViewingHistorical || isFinished;
  const isDemoProject = isDemoPath(projectPath);
  const activeToolbar = normalizeEditorToolbar(projectIndex.manifest.toolbar);
  const revisionToolsEnabled = activeToolbar.revision || isRevisionStatus;
  const effectiveShowHighlights = revisionToolsEnabled && showHighlights;
  const defaultHighlightColor = normalizeHighlightColor(
    projectIndex.manifest.defaultHighlightColor ?? DEFAULT_HIGHLIGHT_COLOR
  );
  const activeHighlightHasComment = Boolean(
    activeHighlightId &&
      normalizeHighlightComments(frontmatter.highlightComments).some(
        (c) => c.highlightId === activeHighlightId
      )
  );

  return (
    <div className="h-full flex flex-col bg-stone-50 text-stone-900">
      {!typewriterMode && isDemoProject && (
        <DemoBanner onExitDemo={() => void handleExitDemo()} />
      )}
      {!typewriterMode && <UpdateBanner isDesktop={isDesktop} />}

      {!typewriterMode && errorBanner && (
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
        {!typewriterMode && showSidebar && (
          <aside className="w-64 shrink-0 border-r border-stone-200 bg-stone-100/80 flex flex-col h-full">
            <ProjectSwitcher
              currentTitle={projectIndex.manifest.title}
              currentPath={projectPath}
              currentDisplayPath={projectDisplayPath}
              recentProjects={switcherProjects}
              canOpenFolder={canOpenFolder}
              onOpenFolder={() => void handleOpenFolder()}
              onCreateProject={handleCreateProject}
              onExportProject={() => setShowExport(true)}
              onEditProject={() => {
                setFocusProjectTitleInSettings(true);
                setShowSettings(true);
              }}
              onSelectProject={handleSelectProject}
              onForgetProject={(path) => void handleForgetProject(path)}
            />
            <Sidebar
              folders={projectIndex.folders}
              activeSectionId={activeSectionId}
              wordGroups={wordGroups.groups}
              activeWordGroupId={activeWordGroupId}
              focusSearchNonce={focusSearchNonce}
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
                  toolbar={activeToolbar}
                  fontFamilyOverride={
                    typeof frontmatter.fontFamily === "string" ? frontmatter.fontFamily : undefined
                  }
                  fontSizeOverride={
                    typeof frontmatter.fontSizePx === "number" ? frontmatter.fontSizePx : undefined
                  }
                  readOnly={isEditorLocked}
                  typewriterMode={typewriterMode}
                  showRevisionTools={revisionToolsEnabled}
                  defaultHighlightColor={defaultHighlightColor}
                  showHighlights={effectiveShowHighlights}
                  activeHighlightId={activeHighlightId}
                  activeHighlightHasComment={activeHighlightHasComment}
                  focusHighlight={focusHighlight}
                  removeHighlightRequest={removeHighlightRequest}
                  wordGroups={wordGroups.groups}
                  focusMatch={focusMatch}
                  onChange={handleEditorChange}
                  onHeadingChange={(title) => handleUpdateFrontmatter({ title })}
                  onSubheadingChange={(subheading) => handleUpdateFrontmatter({ subheading })}
                  onFontOverrideChange={(patch) => handleUpdateFrontmatter(patch)}
                  onOpenSettings={() => {
                    setFocusProjectTitleInSettings(false);
                    setShowSettings(true);
                  }}
                  onToggleTypewriterMode={() => {
                    if (typewriterMode) {
                      exitTypewriterMode();
                    } else {
                      enterTypewriterMode();
                    }
                  }}
                  onToggleShowHighlights={() => setShowHighlights((v) => !v)}
                  onActiveHighlightChange={(nextId) => {
                    setActiveHighlightId(nextId);
                    if (nextId && effectiveShowHighlights) {
                      setShowRevisionsPanel(true);
                    } else if (!nextId) {
                      setShowRevisionsPanel(false);
                    }
                  }}
                  onHighlightsChange={setHighlights}
                  onRequestAddComment={handleRequestAddComment}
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

        {!typewriterMode &&
          showInspector &&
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

        {!typewriterMode && showInspector && !activeWordGroupId && activeSectionId && loadedDraft && (
          revisionToolsEnabled && showRevisionsPanel ? (
            <RevisionsPanel
              mode="inspector"
              frontmatter={frontmatter}
              isViewingHistorical={isViewingHistorical}
              isFinished={isFinished}
              highlights={highlights}
              activeHighlightId={activeHighlightId}
              commentFocusRequest={commentFocusRequest}
              onFocusHighlight={(id) => {
                setActiveHighlightId(id);
                setFocusHighlight({ id, nonce: Date.now() });
              }}
              onRemoveHighlight={handleRemoveHighlight}
              onSaveHighlightComment={handleSaveHighlightComment}
              onDeleteHighlightComment={handleDeleteHighlightComment}
              onBack={() => setShowRevisionsPanel(false)}
            />
          ) : (
            <Inspector
              frontmatter={frontmatter}
              allDrafts={loadedDraft.allDrafts}
              activeDraftFile={loadedDraft.draftFile}
              isViewingHistorical={isViewingHistorical}
              isFinished={isFinished}
              revisionsEnabled={revisionToolsEnabled}
              revisionCount={highlights.length}
              onOpenRevisions={() => setShowRevisionsPanel(true)}
              onUpdateFrontmatter={handleUpdateFrontmatter}
              onSelectDraft={(df) => void openSection(service, activeSectionId, df)}
              onCreateManualDraft={() => void handleCreateManualDraft()}
              onDeleteDraft={(df) => void handleDeleteDraft(df)}
            />
          )
        )}

        {typewriterMode &&
          effectiveShowHighlights &&
          !activeWordGroupId &&
          activeSectionId &&
          loadedDraft &&
          highlights.length > 0 &&
          !hideRevisionsInTypewriter && (
            <RevisionsPanel
              mode="typewriter"
              frontmatter={frontmatter}
              isViewingHistorical={isViewingHistorical}
              isFinished={isFinished}
              highlights={highlights}
              activeHighlightId={activeHighlightId}
              commentFocusRequest={commentFocusRequest}
              onFocusHighlight={(id) => {
                setActiveHighlightId(id);
                setFocusHighlight({ id, nonce: Date.now() });
              }}
              onRemoveHighlight={handleRemoveHighlight}
              onSaveHighlightComment={handleSaveHighlightComment}
              onDeleteHighlightComment={handleDeleteHighlightComment}
              onHideRevisions={() => {
                setHideRevisionsInTypewriter(true);
                setShowHighlights(false);
              }}
            />
          )}
      </div>

      {!typewriterMode && (
        <StatusBar
          saveStatus={saveStatus}
          sectionWordCount={sectionWordCount}
          sectionWordCountGoal={
            typeof frontmatter.wordCountGoal === "number" ? frontmatter.wordCountGoal : undefined
          }
          projectWordCount={projectIndex.totalWordCount}
          projectWordCountGoal={projectIndex.manifest.wordCountGoal}
          estimatedPageCount={!activeWordGroupId ? pageEstimate?.pages : undefined}
          manualPageBreakCount={pageEstimate?.manualBreakCount ?? 0}
          pageSize={activePageSize}
          autoDraftingEnabled={projectIndex.manifest.autoDrafting}
          hasForkedInSession={
            activeSectionId ? service.autoDrafting.hasForkedInSession(activeSectionId) : false
          }
          isDesktop={isDesktop}
          showSidebar={showSidebar}
          showInspector={showInspector}
          onToggleSidebar={() => setShowSidebar((v) => !v)}
          onToggleInspector={() => setShowInspector((v) => !v)}
          onToggleAutoDrafting={() => void handleToggleAutoDrafting()}
        />
      )}

      {showSettings && (
        <SettingsModal
          manifest={projectIndex.manifest}
          projectPath={projectDisplayPath ?? projectPath}
          globalSettings={globalSettings}
          isDesktop={isDesktop}
          focusProjectTitle={focusProjectTitleInSettings}
          onAttachGlobalFile={() => void handleAttachGlobalFile()}
          onDetachGlobalFile={handleDetachGlobalFile}
          onSaveProject={(patch) => void handleSaveSettings(patch)}
          onSaveGlobal={handleSaveGlobalSettings}
          onClose={() => {
            setShowSettings(false);
            setFocusProjectTitleInSettings(false);
          }}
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
          canChooseFolder={canOpenFolder}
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
