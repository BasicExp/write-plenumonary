import { invoke } from "@tauri-apps/api/core";
import yaml from "js-yaml";
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PAGE_SIZE,
  DEFAULT_TAB_SIZE,
  normalizeEditorToolbar,
  normalizeHighlightColor,
  normalizePageSize,
  normalizeTypography,
  type EditorToolbarSettings,
  type HighlightColorId,
  type PageSizeId,
  type ProjectManifest,
  type TypographySettings,
} from "./projectSchema";

export interface GlobalSettings {
  author?: string;
  wordCountGoal?: number;
  tabSize: number;
  pageSize: PageSizeId;
  autoDrafting: boolean;
  typography: TypographySettings;
  toolbar: EditorToolbarSettings;
  defaultHighlightColor: HighlightColorId;
  /** Optional path to a user-chosen synced YAML file (desktop Tauri mode). */
  attachedFilePath?: string;
}

const GLOBAL_SETTINGS_KEY = "plenumonary.globalSettings.v1";

export function getDefaultGlobalSettings(): GlobalSettings {
  return {
    tabSize: DEFAULT_TAB_SIZE,
    pageSize: DEFAULT_PAGE_SIZE,
    autoDrafting: true,
    typography: normalizeTypography(),
    toolbar: normalizeEditorToolbar(),
    defaultHighlightColor: DEFAULT_HIGHLIGHT_COLOR,
  };
}

function normalizeGlobalObject(parsed: Record<string, unknown>, attachedFilePath?: string): GlobalSettings {
  return {
    author: typeof parsed.author === "string" && parsed.author.trim() ? parsed.author : undefined,
    wordCountGoal:
      typeof parsed.wordCountGoal === "number" && parsed.wordCountGoal > 0
        ? parsed.wordCountGoal
        : undefined,
    tabSize:
      typeof parsed.tabSize === "number" && Number.isFinite(parsed.tabSize)
        ? Math.min(16, Math.max(2, Math.round(parsed.tabSize)))
        : DEFAULT_TAB_SIZE,
    pageSize: normalizePageSize(parsed.pageSize),
    autoDrafting: typeof parsed.autoDrafting === "boolean" ? parsed.autoDrafting : true,
    typography: normalizeTypography(parsed.typography),
    toolbar: normalizeEditorToolbar(parsed.toolbar),
    defaultHighlightColor: normalizeHighlightColor(parsed.defaultHighlightColor),
    attachedFilePath:
      attachedFilePath ??
      (typeof parsed.attachedFilePath === "string" && parsed.attachedFilePath.trim()
        ? parsed.attachedFilePath
        : undefined),
  };
}

export function loadGlobalSettings(): GlobalSettings {
  if (typeof window === "undefined") {
    return getDefaultGlobalSettings();
  }
  try {
    const raw = window.localStorage.getItem(GLOBAL_SETTINGS_KEY);
    if (!raw) return getDefaultGlobalSettings();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return normalizeGlobalObject(parsed);
  } catch {
    return getDefaultGlobalSettings();
  }
}

export function saveGlobalSettings(settings: GlobalSettings): GlobalSettings {
  const normalized: GlobalSettings = {
    author: settings.author?.trim() || undefined,
    wordCountGoal:
      typeof settings.wordCountGoal === "number" && settings.wordCountGoal > 0
        ? settings.wordCountGoal
        : undefined,
    tabSize: Math.min(16, Math.max(2, Math.round(settings.tabSize || DEFAULT_TAB_SIZE))),
    pageSize: normalizePageSize(settings.pageSize),
    autoDrafting: Boolean(settings.autoDrafting),
    typography: normalizeTypography(settings.typography),
    toolbar: normalizeEditorToolbar(settings.toolbar),
    defaultHighlightColor: normalizeHighlightColor(settings.defaultHighlightColor),
    attachedFilePath: settings.attachedFilePath?.trim() || undefined,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(GLOBAL_SETTINGS_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

export function serializeGlobalSettingsYaml(settings: GlobalSettings): string {
  const { attachedFilePath: _omit, ...portable } = settings;
  const cleaned: Record<string, unknown> = {
    ...(portable.author ? { author: portable.author } : {}),
    ...(portable.wordCountGoal ? { wordCountGoal: portable.wordCountGoal } : {}),
    tabSize: portable.tabSize,
    pageSize: portable.pageSize,
    autoDrafting: portable.autoDrafting,
    typography: portable.typography,
    toolbar: portable.toolbar,
    defaultHighlightColor: portable.defaultHighlightColor,
  };
  return yaml.dump(cleaned, { lineWidth: 100, noRefs: true, sortKeys: false });
}

export function parseGlobalSettingsYaml(
  raw: string,
  attachedFilePath: string
): GlobalSettings | null {
  if (!raw.trim()) return null;
  try {
    const loaded = yaml.load(raw);
    if (!loaded || typeof loaded !== "object" || Array.isArray(loaded)) {
      return null;
    }
    return normalizeGlobalObject(loaded as Record<string, unknown>, attachedFilePath);
  } catch {
    return null;
  }
}

export async function readAttachedGlobalSettingsFile(
  filePath: string
): Promise<GlobalSettings | null> {
  const raw = await invoke<string>("read_global_settings_file", { filePath });
  return parseGlobalSettingsYaml(raw, filePath);
}

export async function writeAttachedGlobalSettingsFile(
  filePath: string,
  settings: GlobalSettings
): Promise<void> {
  const content = serializeGlobalSettingsYaml(settings);
  await invoke("write_global_settings_file", { filePath, content });
}

export function applyGlobalDefaultsToManifest(
  manifest: ProjectManifest,
  globalSettings: GlobalSettings
): ProjectManifest {
  return {
    ...manifest,
    ...(globalSettings.author ? { author: globalSettings.author } : {}),
    ...(globalSettings.wordCountGoal ? { wordCountGoal: globalSettings.wordCountGoal } : {}),
    tabSize: globalSettings.tabSize,
    pageSize: normalizePageSize(globalSettings.pageSize),
    autoDrafting: globalSettings.autoDrafting,
    typography: normalizeTypography(globalSettings.typography),
    toolbar: normalizeEditorToolbar(globalSettings.toolbar),
    defaultHighlightColor: normalizeHighlightColor(globalSettings.defaultHighlightColor),
  };
}
