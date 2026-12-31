import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Code2,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Highlighter,
  IndentIncrease,
  Info,
  MessageSquare,
  MessageSquarePlus,
  Newspaper,
  Palette,
  Paperclip,
  Save,
  SlidersHorizontal,
  Type,
  X,
} from "lucide-react";
import currentReleaseNotesRaw from "../../RELEASE_NOTES.md?raw";
import { DOWNLOAD_URL } from "../lib/env";
import { ensureGoogleFontLoaded } from "../lib/project/googleFonts";
import type { GlobalSettings } from "../lib/project/globalSettings";
import { HIGHLIGHT_COLORS } from "../lib/project/highlights";
import { parseInlineReleaseNote, parseReleaseNotes } from "../lib/project/releaseNotes";
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PAGE_SIZE,
  DEFAULT_TAB_SIZE,
  FONT_PRESETS,
  MAX_PROJECT_NAME_LENGTH,
  PAGE_SIZE_PRESETS,
  normalizeEditorToolbar,
  normalizeHighlightColor,
  normalizePageSize,
  normalizeTypography,
  validateProjectName,
  type EditorToolbarSettings,
  type FontStyleSetting,
  type HighlightColorId,
  type PageSizeId,
  type ProjectManifest,
  type TypographySettings,
} from "../lib/project/projectSchema";
import { formatWordCount } from "../lib/project/wordCount";

type SettingsSection = "project" | "global" | "about";

const REPO_URL = "https://github.com/BasicExp/write-plenumonary";
const ISSUES_URL = `${REPO_URL}/issues`;
const STUDIO_URL = "https://plenumonary.com";
const CURRENT_RELEASE_URL = `${REPO_URL}/releases/tag/v${__APP_VERSION__}`;
const CURRENT_RELEASE_NOTES = parseReleaseNotes(currentReleaseNotesRaw);

function renderReleaseNoteInline(text: string) {
  return parseInlineReleaseNote(text).map((seg, i) => {
    if (seg.type === "bold") {
      return (
        <strong key={i} className="font-semibold text-stone-900">
          {seg.text}
        </strong>
      );
    }
    if (seg.type === "italic") {
      return (
        <em key={i} className="italic">
          {seg.text}
        </em>
      );
    }
    if (seg.type === "code") {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-stone-200/70 text-stone-800 font-mono text-[11px]"
        >
          {seg.text}
        </code>
      );
    }
    return <span key={i}>{seg.text}</span>;
  });
}

interface SettingsModalProps {
  manifest: ProjectManifest;
  projectPath: string;
  globalSettings: GlobalSettings;
  isDesktop: boolean;
  focusProjectTitle?: boolean;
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
  pageSize: PageSizeId;
  autoDrafting: boolean;
  typography: TypographySettings;
  toolbar: EditorToolbarSettings;
  defaultHighlightColor: HighlightColorId;
}

const TYPOGRAPHY_ROWS: { key: keyof TypographySettings; label: string }[] = [
  { key: "h1", label: "H1" },
  { key: "h2", label: "H2" },
  { key: "h3", label: "H3" },
  { key: "body", label: "Body" },
];

const TOOLBAR_OPTIONS: { key: Exclude<keyof EditorToolbarSettings, "revision">; label: string }[] = [
  { key: "bold", label: "Bold" },
  { key: "italic", label: "Italic" },
  { key: "headings", label: "Headings (H1–H3)" },
  { key: "sceneBreak", label: "Scene Break" },
  { key: "pageBreak", label: "Page Break" },
  { key: "bulletList", label: "Bullet List" },
  { key: "orderedList", label: "Numbered List" },
  { key: "blockquote", label: "Blockquote" },
  { key: "fontFamily", label: "Font" },
  { key: "fontSize", label: "Font Size" },
];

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
  focusProjectTitle = false,
  onAttachGlobalFile,
  onDetachGlobalFile,
  onSaveProject,
  onSaveGlobal,
  onClose,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>("project");
  const projectTitleInputRef = useRef<HTMLInputElement>(null);

  // Project draft
  const [title, setTitle] = useState(manifest.title);
  const [projectDraft, setProjectDraft] = useState<FieldDraft>({
    author: manifest.author ?? "",
    wordCountGoal: manifest.wordCountGoal ? formatWordCount(manifest.wordCountGoal) : "",
    tabSize: manifest.tabSize ?? DEFAULT_TAB_SIZE,
    pageSize: normalizePageSize(manifest.pageSize ?? DEFAULT_PAGE_SIZE),
    autoDrafting: manifest.autoDrafting,
    typography: normalizeTypography(manifest.typography),
    toolbar: normalizeEditorToolbar(manifest.toolbar),
    defaultHighlightColor: normalizeHighlightColor(
      manifest.defaultHighlightColor ?? DEFAULT_HIGHLIGHT_COLOR
    ),
  });

  // Global draft
  const [globalDraft, setGlobalDraft] = useState<FieldDraft>({
    author: globalSettings.author ?? "",
    wordCountGoal: globalSettings.wordCountGoal ? formatWordCount(globalSettings.wordCountGoal) : "",
    tabSize: globalSettings.tabSize ?? DEFAULT_TAB_SIZE,
    pageSize: normalizePageSize(globalSettings.pageSize ?? DEFAULT_PAGE_SIZE),
    autoDrafting: globalSettings.autoDrafting,
    typography: normalizeTypography(globalSettings.typography),
    toolbar: normalizeEditorToolbar(globalSettings.toolbar),
    defaultHighlightColor: normalizeHighlightColor(
      globalSettings.defaultHighlightColor ?? DEFAULT_HIGHLIGHT_COLOR
    ),
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!focusProjectTitle) return;
    setSection("project");
    const frame = window.requestAnimationFrame(() => {
      projectTitleInputRef.current?.focus();
      projectTitleInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusProjectTitle]);

  const activeDraft = section === "project" ? projectDraft : globalDraft;
  const updateActiveDraft = (patch: Partial<FieldDraft>) => {
    if (section === "project") {
      setProjectDraft((prev) => ({ ...prev, ...patch }));
    } else {
      setGlobalDraft((prev) => ({ ...prev, ...patch }));
    }
  };

  const updateTypographyRow = (
    key: keyof TypographySettings,
    patch: Partial<FontStyleSetting>
  ) => {
    const updater = (prev: FieldDraft): FieldDraft => ({
      ...prev,
      typography: {
        ...prev.typography,
        [key]: { ...prev.typography[key], ...patch },
      },
    });
    if (section === "project") {
      setProjectDraft(updater);
    } else {
      setGlobalDraft(updater);
    }
  };

  const toggleToolbarOption = (key: keyof EditorToolbarSettings) => {
    const updater = (prev: FieldDraft): FieldDraft => ({
      ...prev,
      toolbar: {
        ...prev.toolbar,
        [key]: !prev.toolbar[key],
      },
    });
    if (section === "project") {
      setProjectDraft(updater);
    } else {
      setGlobalDraft(updater);
    }
  };

  const titleError = validateProjectName(title);
  const titleChanged = title.trim() !== manifest.title.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (titleError) {
      setSection("project");
      return;
    }
    onSaveProject({
      title: title.trim(),
      author: projectDraft.author.trim() || undefined,
      wordCountGoal: parseGoal(projectDraft.wordCountGoal),
      tabSize: projectDraft.tabSize,
      pageSize: projectDraft.pageSize,
      autoDrafting: projectDraft.autoDrafting,
      typography: normalizeTypography(projectDraft.typography),
      toolbar: normalizeEditorToolbar(projectDraft.toolbar),
      defaultHighlightColor: normalizeHighlightColor(projectDraft.defaultHighlightColor),
    });
    onSaveGlobal({
      author: globalDraft.author.trim() || undefined,
      wordCountGoal: parseGoal(globalDraft.wordCountGoal),
      tabSize: globalDraft.tabSize,
      pageSize: globalDraft.pageSize,
      autoDrafting: globalDraft.autoDrafting,
      typography: normalizeTypography(globalDraft.typography),
      toolbar: normalizeEditorToolbar(globalDraft.toolbar),
      defaultHighlightColor: normalizeHighlightColor(globalDraft.defaultHighlightColor),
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
          <nav className="w-40 shrink-0 border-r border-stone-200 bg-stone-50/70 p-2.5 flex flex-col justify-between">
            <div className="space-y-1">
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
              <button
                type="button"
                onClick={() => setSection("about")}
                className={navBtnClass(section === "about")}
              >
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>App Details</span>
              </button>
            </div>

            <div className="px-2 pt-3 mt-3 border-t border-stone-200/80 text-[11px] leading-snug text-stone-400">
              <div className="font-semibold text-stone-600">You Are Write</div>
              <a
                href="https://plenumonary.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-700 underline decoration-amber-700/40 underline-offset-2 hover:text-amber-800 hover:decoration-amber-800 transition-colors"
              >
                Plenumonary Studios
              </a>
            </div>
          </nav>

          {/* Right content */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
              {section === "about" ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-stone-50 border border-stone-200/80 flex items-center gap-3.5">
                    <img
                      src="/app-icon.svg"
                      alt="You Are Write"
                      className="w-12 h-12 rounded-xl shadow-sm shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-stone-900">You Are Write</div>
                      <div className="text-xs text-stone-500 mt-0.5">
                        No subscription, just writing.
                      </div>
                      <div className="text-xs text-stone-500 mt-1">
                        by{" "}
                        <a
                          href={STUDIO_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-700 underline decoration-amber-700/40 underline-offset-2 hover:text-amber-800 hover:decoration-amber-800 transition-colors"
                        >
                          Plenumonary Studios
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-stone-50 border border-stone-200/80 divide-y divide-stone-200/70 text-xs">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <span className="text-stone-500">Version</span>
                      <span className="font-mono font-medium text-stone-800">
                        v{__APP_VERSION__}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <span className="text-stone-500">Runtime</span>
                      <span className="text-stone-800">
                        {isDesktop ? "Desktop App" : "Web Browser"}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                      <span className="text-stone-500">Storage</span>
                      <span className="text-stone-800">
                        {isDesktop
                          ? "Local Filesystem"
                          : projectPath.startsWith("Demo")
                            ? "Browser Local Storage (Demo)"
                            : "Browser File System Access"}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 space-y-1.5">
                    <div className="text-xs font-semibold text-stone-800 px-1 pb-0.5">Links</div>
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white border border-stone-200/80 text-xs text-stone-700 hover:border-stone-300 hover:text-stone-900 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Code2 className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        <span>Source Code (GitHub)</span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    </a>
                    <a
                      href={DOWNLOAD_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white border border-stone-200/80 text-xs text-stone-700 hover:border-stone-300 hover:text-stone-900 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        <span>Latest Releases & Downloads</span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    </a>
                    <a
                      href={ISSUES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white border border-stone-200/80 text-xs text-stone-700 hover:border-stone-300 hover:text-stone-900 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        <span>Report an Issue or Feedback</span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    </a>
                    <a
                      href={STUDIO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white border border-stone-200/80 text-xs text-stone-700 hover:border-stone-300 hover:text-stone-900 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Globe className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        <span>Plenumonary Studios</span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    </a>
                  </div>

                  <p className="text-[11px] text-stone-500 leading-relaxed px-1">
                    Your manuscripts are stored as plain Markdown files inside a folder you own. No
                    accounts, no cloud lock-in, and no telemetry.
                  </p>

                  {CURRENT_RELEASE_NOTES.length > 0 && (
                    <div className="p-3.5 rounded-lg bg-stone-50 border border-stone-200/80 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                          <Newspaper className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Release Notes (v{__APP_VERSION__})</span>
                        </div>
                        <a
                          href={CURRENT_RELEASE_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-amber-700 hover:text-amber-800 hover:underline transition-colors"
                        >
                          <span>GitHub</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                      <div className="space-y-2 text-xs text-stone-700 leading-relaxed">
                        {CURRENT_RELEASE_NOTES.map((block, idx) => {
                          if (block.type === "heading") {
                            return (
                              <h4
                                key={idx}
                                className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 pt-1"
                              >
                                {block.text}
                              </h4>
                            );
                          }
                          if (block.type === "list") {
                            return (
                              <ul
                                key={idx}
                                className="space-y-1.5 list-disc pl-4 marker:text-amber-600"
                              >
                                {block.items.map((item, itemIdx) => (
                                  <li key={itemIdx}>{renderReleaseNoteInline(item)}</li>
                                ))}
                              </ul>
                            );
                          }
                          return <p key={idx}>{renderReleaseNoteInline(block.text)}</p>;
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {section === "project" ? (
                <div className="space-y-4">
                  <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 min-w-0">
                    <div className="text-xs font-semibold text-stone-800">Project Folder</div>
                    <div
                      className="text-[11px] text-stone-500 font-mono truncate mt-0.5"
                      title={projectPath.replace(/^\\\\\?\\/, "")}
                    >
                      {projectPath.replace(/^\\\\\?\\/, "")}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="settings-project-title"
                      className="block text-xs font-medium text-stone-600 mb-1"
                    >
                      Project Title
                    </label>
                    <input
                      ref={projectTitleInputRef}
                      id="settings-project-title"
                      type="text"
                      maxLength={MAX_PROJECT_NAME_LENGTH + 20}
                      aria-invalid={Boolean(titleError)}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className={`w-full px-3 py-1.5 bg-white border rounded-md outline-none ${
                        titleError
                          ? "border-red-400 focus:border-red-500"
                          : "border-stone-200 focus:border-amber-500"
                      }`}
                    />
                    {titleError ? (
                      <p
                        role="alert"
                        className="flex items-start gap-1.5 text-[11px] text-red-600 leading-relaxed mt-1"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{titleError}</span>
                      </p>
                    ) : (
                      titleChanged && (
                        <p className="flex items-start gap-1.5 text-[11px] text-stone-500 leading-relaxed mt-1">
                          <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Changing the project title will not rename the underlying project
                            folder.
                          </span>
                        </p>
                      )
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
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
                  <p className="text-xs text-stone-500 leading-relaxed">
                    Default values applied automatically whenever you create a new project.
                  </p>
                </div>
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

              <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                  <Type className="w-4 h-4 text-stone-500 shrink-0" />
                  <span>Typography</span>
                </div>
                <div className="space-y-2">
                  {TYPOGRAPHY_ROWS.map(({ key, label }) => {
                    const row = activeDraft.typography[key];
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <span className="w-10 shrink-0 text-xs font-medium text-stone-600">
                          {label}
                        </span>
                        <select
                          aria-label={`${label} font family`}
                          value={row.fontFamily}
                          onChange={(e) => {
                            ensureGoogleFontLoaded(e.target.value);
                            updateTypographyRow(key, { fontFamily: e.target.value });
                          }}
                          className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                        >
                          <optgroup label="System Fonts">
                            {FONT_PRESETS.filter((p) => p.group === "System").map((preset) => (
                              <option key={preset.id} value={preset.stack}>
                                {preset.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Google Fonts">
                            {FONT_PRESETS.filter((p) => p.group === "Google Fonts").map((preset) => (
                              <option key={preset.id} value={preset.stack}>
                                {preset.label}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        <div className="relative w-20 shrink-0">
                          <input
                            type="number"
                            aria-label={`${label} font size`}
                            min={10}
                            max={72}
                            value={row.fontSizePx}
                            onChange={(e) => {
                              const n = Number.parseInt(e.target.value, 10);
                              if (Number.isFinite(n)) {
                                updateTypographyRow(key, {
                                  fontSizePx: Math.min(72, Math.max(10, n)),
                                });
                              }
                            }}
                            className="w-full pl-2 pr-6 py-1 text-xs tabular-nums bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                          />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-stone-400">
                            px
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                  <SlidersHorizontal className="w-4 h-4 text-stone-500 shrink-0" />
                  <span>Editor Toolbar</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TOOLBAR_OPTIONS.map(({ key, label }) => {
                    const enabled = activeDraft.toolbar[key];
                    return (
                      <div
                        key={key}
                        onClick={() => toggleToolbarOption(key)}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-white border border-stone-200/80 text-xs text-stone-700 cursor-pointer hover:border-stone-300 select-none"
                      >
                        <span className="truncate">{label}</span>
                        <button
                          type="button"
                          role="switch"
                          aria-label={label}
                          aria-checked={enabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleToolbarOption(key);
                          }}
                          className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                            enabled ? "bg-amber-600" : "bg-stone-300"
                          }`}
                        >
                          <span
                            className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                              enabled ? "translate-x-3" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Revision sub-section */}
                <div className="pt-2.5 mt-2 border-t border-stone-200/80 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-stone-800">Revision</div>
                      <p className="text-[11px] text-stone-500 mt-0.5 leading-relaxed">
                        Always shown when a section is in <strong>Revision</strong> status. Turn
                        this on to show revision tools for all section statuses.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Show Revision tools for all section statuses"
                      aria-checked={activeDraft.toolbar.revision}
                      onClick={() => toggleToolbarOption("revision")}
                      className={`relative inline-flex h-4 w-7 mt-0.5 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        activeDraft.toolbar.revision ? "bg-amber-600" : "bg-stone-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                          activeDraft.toolbar.revision ? "translate-x-3" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200/80 text-[11px] text-stone-600">
                      <Highlighter className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>Highlight</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200/80 text-[11px] text-stone-600">
                      <Palette className="w-3 h-3 text-stone-500 shrink-0" />
                      <span>Highlight Color</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200/80 text-[11px] text-stone-600">
                      <MessageSquarePlus className="w-3 h-3 text-stone-500 shrink-0" />
                      <span>Comment</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200/80 text-[11px] text-stone-600">
                      <Eye className="w-3 h-3 text-stone-500 shrink-0" />
                      <span>Show / Hide Highlights</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs font-medium text-stone-600">
                      Default Highlight Color
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Default highlight color"
                      className="flex items-center gap-1.5"
                    >
                      {HIGHLIGHT_COLORS.map((preset) => {
                        const selected = activeDraft.defaultHighlightColor === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={preset.label}
                            title={preset.label}
                            onClick={() =>
                              updateActiveDraft({ defaultHighlightColor: preset.id })
                            }
                            style={{ backgroundColor: preset.swatch }}
                            className={`w-5 h-5 rounded-full border transition-all cursor-pointer ${
                              selected
                                ? "border-stone-900 ring-2 ring-stone-900/20 scale-110"
                                : "border-stone-300/90 hover:scale-105"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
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

              <div className="p-3 rounded-lg bg-stone-50 border border-stone-200/80 flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="page-size-select"
                    className="block text-xs font-semibold text-stone-800"
                  >
                    Page Size
                  </label>
                  <p className="text-[11px] text-stone-500 mt-0.5 leading-relaxed">
                    Paper size used for estimated page counts in the status bar.
                  </p>
                </div>
                <select
                  id="page-size-select"
                  value={activeDraft.pageSize}
                  onChange={(e) =>
                    updateActiveDraft({ pageSize: normalizePageSize(e.target.value) })
                  }
                  className="shrink-0 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                >
                  {PAGE_SIZE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} ({preset.dimensions})
                    </option>
                  ))}
                </select>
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
                </>
              )}

            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-stone-200 bg-stone-50/50 shrink-0">
              {section === "about" ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
                >
                  Close
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:bg-stone-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(titleError)}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                  >
                    Save
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
