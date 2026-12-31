import yaml from "js-yaml";

export interface FolderManifestEntry {
  name: string;
  sections: string[];
}

import { FONT_PRESETS } from "./googleFonts";
import {
  DEFAULT_HIGHLIGHT_COLOR,
  normalizeHighlightColor,
  type HighlightColorId,
} from "./highlights";

export { FONT_PRESETS, DEFAULT_HIGHLIGHT_COLOR, normalizeHighlightColor };
export type { HighlightColorId };

export const DEFAULT_TAB_SIZE = 8;

export interface PageSizePreset {
  id: PageSizeId;
  label: string;
  dimensions: string;
  /** Usable body width in CSS pixels at 96 dpi after typical print margins. */
  widthPx: number;
  /** Usable body height in CSS pixels at 96 dpi after typical print margins. */
  heightPx: number;
}

export type PageSizeId = "letter" | "legal" | "a4" | "a5" | "trade6x9" | "digest";

export const DEFAULT_PAGE_SIZE: PageSizeId = "letter";

export const PAGE_SIZE_PRESETS: readonly PageSizePreset[] = [
  { id: "letter", label: "US Letter", dimensions: '8.5 × 11"', widthPx: 643, heightPx: 883 },
  { id: "legal", label: "US Legal", dimensions: '8.5 × 14"', widthPx: 643, heightPx: 1171 },
  { id: "a4", label: "A4", dimensions: "210 × 297 mm", widthPx: 624, heightPx: 950 },
  { id: "a5", label: "A5", dimensions: "148 × 210 mm", widthPx: 451, heightPx: 679 },
  { id: "trade6x9", label: "Trade Paperback", dimensions: '6 × 9"', widthPx: 432, heightPx: 720 },
  { id: "digest", label: "Digest", dimensions: '5.5 × 8.5"', widthPx: 384, heightPx: 672 },
] as const;

export function normalizePageSize(raw?: unknown): PageSizeId {
  if (typeof raw !== "string") return DEFAULT_PAGE_SIZE;
  const match = PAGE_SIZE_PRESETS.find((p) => p.id === raw);
  return match ? match.id : DEFAULT_PAGE_SIZE;
}

export function getPageSizePreset(raw?: unknown): PageSizePreset {
  const id = normalizePageSize(raw);
  return PAGE_SIZE_PRESETS.find((p) => p.id === id) ?? PAGE_SIZE_PRESETS[0];
}

export function getPageSizeHeightPx(raw?: unknown): number {
  return getPageSizePreset(raw).heightPx;
}

export interface FontStyleSetting {
  fontFamily: string;
  fontSizePx: number;
}

export interface TypographySettings {
  h1: FontStyleSetting;
  h2: FontStyleSetting;
  h3: FontStyleSetting;
  body: FontStyleSetting;
}

const PALATINO_STACK =
  FONT_PRESETS.find((f) => f.id === "palatino")?.stack ?? FONT_PRESETS[0].stack;
const LORA_STACK =
  FONT_PRESETS.find((f) => f.id === "lora")?.stack ?? FONT_PRESETS[0].stack;

export const DEFAULT_TYPOGRAPHY: TypographySettings = {
  h1: { fontFamily: LORA_STACK, fontSizePx: 30 },
  h2: { fontFamily: LORA_STACK, fontSizePx: 23 },
  h3: { fontFamily: LORA_STACK, fontSizePx: 19 },
  body: { fontFamily: PALATINO_STACK, fontSizePx: 18 },
};

function parseFontStyle(raw: unknown, fallback: FontStyleSetting): FontStyleSetting {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...fallback };
  const obj = raw as Record<string, unknown>;
  const fontFamily =
    typeof obj.fontFamily === "string" && obj.fontFamily.trim()
      ? obj.fontFamily.trim()
      : fallback.fontFamily;
  const fontSizePx =
    typeof obj.fontSizePx === "number" && Number.isFinite(obj.fontSizePx)
      ? Math.min(72, Math.max(10, Math.round(obj.fontSizePx)))
      : fallback.fontSizePx;
  return { fontFamily, fontSizePx };
}

export function normalizeTypography(raw?: unknown): TypographySettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      h1: { ...DEFAULT_TYPOGRAPHY.h1 },
      h2: { ...DEFAULT_TYPOGRAPHY.h2 },
      h3: { ...DEFAULT_TYPOGRAPHY.h3 },
      body: { ...DEFAULT_TYPOGRAPHY.body },
    };
  }
  const obj = raw as Record<string, unknown>;
  return {
    h1: parseFontStyle(obj.h1, DEFAULT_TYPOGRAPHY.h1),
    h2: parseFontStyle(obj.h2, DEFAULT_TYPOGRAPHY.h2),
    h3: parseFontStyle(obj.h3, DEFAULT_TYPOGRAPHY.h3),
    body: parseFontStyle(obj.body, DEFAULT_TYPOGRAPHY.body),
  };
}

export interface EditorToolbarSettings {
  bold: boolean;
  italic: boolean;
  headings: boolean;
  blockquote: boolean;
  bulletList: boolean;
  orderedList: boolean;
  sceneBreak: boolean;
  pageBreak: boolean;
  fontFamily: boolean;
  fontSize: boolean;
  /** When true, Revision tools show for all section statuses (always shown in Revision status). */
  revision: boolean;
}

export const DEFAULT_EDITOR_TOOLBAR: EditorToolbarSettings = {
  bold: true,
  italic: true,
  headings: true,
  blockquote: false,
  bulletList: false,
  orderedList: false,
  sceneBreak: true,
  pageBreak: true,
  fontFamily: false,
  fontSize: false,
  revision: false,
};

export function normalizeEditorToolbar(raw?: unknown): EditorToolbarSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_EDITOR_TOOLBAR };
  }
  const obj = raw as Record<string, unknown>;
  const pick = (key: keyof EditorToolbarSettings) =>
    typeof obj[key] === "boolean" ? (obj[key] as boolean) : DEFAULT_EDITOR_TOOLBAR[key];
  const revision =
    typeof obj.revision === "boolean"
      ? obj.revision
      : typeof obj.highlight === "boolean"
        ? obj.highlight
        : DEFAULT_EDITOR_TOOLBAR.revision;
  return {
    bold: pick("bold"),
    italic: pick("italic"),
    headings: pick("headings"),
    blockquote: pick("blockquote"),
    bulletList: pick("bulletList"),
    orderedList: pick("orderedList"),
    sceneBreak: pick("sceneBreak"),
    pageBreak: pick("pageBreak"),
    fontFamily: pick("fontFamily"),
    fontSize: pick("fontSize"),
    revision,
  };
}

export interface ProjectManifest {
  schemaVersion: number;
  title: string;
  author?: string;
  autoDrafting: boolean;
  wordCountGoal?: number;
  tabSize?: number;
  pageSize?: PageSizeId;
  typography?: TypographySettings;
  toolbar?: EditorToolbarSettings;
  defaultHighlightColor?: HighlightColorId;
  folders: FolderManifestEntry[];
  createdAt?: string;
  [key: string]: unknown;
}

export const SECTION_STATUSES = [
  { value: "concept", label: "Concept" },
  { value: "outline", label: "Outline" },
  { value: "draft", label: "Draft" },
  { value: "revision", label: "Revision" },
  { value: "finished", label: "Finished" },
] as const;

export type SectionStatus = (typeof SECTION_STATUSES)[number]["value"];

export function normalizeSectionStatus(raw?: unknown): SectionStatus {
  if (typeof raw !== "string") return "draft";
  const lower = raw.trim().toLowerCase();
  if (lower === "idea" || lower === "concept") return "concept";
  if (lower === "outline") return "outline";
  if (lower === "revised" || lower === "revision") return "revision";
  if (lower === "final" || lower === "finished") return "finished";
  return "draft";
}

export interface HighlightComment {
  id: string;
  highlightId: string;
  text: string;
  createdAt?: string;
}

export interface DraftFrontmatter {
  title?: string;
  subheading?: string;
  status?: string;
  synopsis?: string;
  wordCountGoal?: number;
  fontFamily?: string;
  fontSizePx?: number;
  highlightComments?: HighlightComment[];
  [key: string]: unknown;
}

export interface ParsedDraftDocument {
  frontmatter: DraftFrontmatter;
  body: string;
  hasFrontmatter: boolean;
}

export const PROJECT_MANIFEST_FILE = "project.yaml";

export function createDefaultManifest(title: string, author?: string): ProjectManifest {
  return {
    schemaVersion: 1,
    title: title.trim() || "Untitled Project",
    ...(author?.trim() ? { author: author.trim() } : {}),
    autoDrafting: true,
    folders: [],
    createdAt: new Date().toISOString(),
  };
}

export function parseProjectManifest(raw: string, fallbackTitle = "Untitled Project"): ProjectManifest {
  try {
    const parsed = yaml.load(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createDefaultManifest(fallbackTitle);
    }
    const obj = parsed as Record<string, unknown>;
    const rawFolders = Array.isArray(obj.folders) ? obj.folders : [];
    const folders: FolderManifestEntry[] = rawFolders
      .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
      .map((f) => ({
        name: typeof f.name === "string" ? f.name : "",
        sections: Array.isArray(f.sections)
          ? f.sections.filter((s): s is string => typeof s === "string")
          : [],
      }))
      .filter((f) => f.name.length > 0);

    return {
      ...obj,
      schemaVersion: typeof obj.schemaVersion === "number" ? obj.schemaVersion : 1,
      title: typeof obj.title === "string" && obj.title.trim() ? obj.title : fallbackTitle,
      author: typeof obj.author === "string" ? obj.author : undefined,
      autoDrafting: typeof obj.autoDrafting === "boolean" ? obj.autoDrafting : true,
      wordCountGoal: typeof obj.wordCountGoal === "number" ? obj.wordCountGoal : undefined,
      tabSize:
        typeof obj.tabSize === "number" && Number.isFinite(obj.tabSize)
          ? Math.min(16, Math.max(2, Math.round(obj.tabSize)))
          : undefined,
      pageSize: obj.pageSize ? normalizePageSize(obj.pageSize) : undefined,
      typography: obj.typography ? normalizeTypography(obj.typography) : undefined,
      toolbar: obj.toolbar ? normalizeEditorToolbar(obj.toolbar) : undefined,
      defaultHighlightColor: obj.defaultHighlightColor
        ? normalizeHighlightColor(obj.defaultHighlightColor)
        : undefined,
      folders,
      createdAt: typeof obj.createdAt === "string" ? obj.createdAt : undefined,
    };
  } catch {
    return createDefaultManifest(fallbackTitle);
  }
}

export function serializeProjectManifest(manifest: ProjectManifest): string {
  return yaml.dump(manifest, {
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function parseDraftDocument(raw: string): ParsedDraftDocument {
  const match = raw.match(FRONTMATTER_REGEX);
  if (!match) {
    return {
      frontmatter: {},
      body: raw,
      hasFrontmatter: false,
    };
  }

  let frontmatter: DraftFrontmatter = {};
  try {
    const loaded = yaml.load(match[1]);
    if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) {
      frontmatter = loaded as DraftFrontmatter;
    }
  } catch {
    // Malformed frontmatter falls back to treating file as plain body
    return {
      frontmatter: {},
      body: raw,
      hasFrontmatter: false,
    };
  }

  const body = raw.slice(match[0].length).replace(/^\r?\n/, "");
  return {
    frontmatter,
    body,
    hasFrontmatter: true,
  };
}

export function serializeDraftDocument(frontmatter: DraftFrontmatter, body: string): string {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined || value === "") continue;
    if (key === "highlightComments" && Array.isArray(value) && value.length === 0) continue;
    cleaned[key] = value;
  }

  const normalizedBody = body.replace(/\r\n/g, "\n");
  if (Object.keys(cleaned).length === 0) {
    return normalizedBody;
  }

  const yamlBlock = yaml
    .dump(cleaned, {
      lineWidth: 100,
      noRefs: true,
      sortKeys: false,
    })
    .trimEnd();

  return `---\n${yamlBlock}\n---\n\n${normalizedBody}`;
}

const ILLEGAL_FOLDER_CHARS_REGEX = /[<>:"/\\|?*\x00-\x1F\x7F]/;
const WINDOWS_RESERVED_NAME_REGEX = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
export const MAX_PROJECT_NAME_LENGTH = 100;

/**
 * Validates that a project name is safe to use as a folder name across
 * Windows, macOS, and Linux. Returns an error message, or `null` if valid.
 */
export function validateProjectName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Project name cannot be empty.";
  }
  if (trimmed.length > MAX_PROJECT_NAME_LENGTH) {
    return `Project name must be ${MAX_PROJECT_NAME_LENGTH} characters or fewer.`;
  }
  if (ILLEGAL_FOLDER_CHARS_REGEX.test(trimmed)) {
    return 'Project name cannot contain < > : " / \\ | ? * or control characters.';
  }
  if (trimmed.startsWith(".") || trimmed.endsWith(".")) {
    return "Project name cannot start or end with a period (.).";
  }
  if (WINDOWS_RESERVED_NAME_REGEX.test(trimmed)) {
    return `"${trimmed}" is a reserved system name and cannot be used as a folder name.`;
  }
  return null;
}

export function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/^\.+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Untitled";
}

export function humanizeSlug(slug: string): string {
  return slug
    .replace(/^\d+[-_\s]+/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim() || slug;
}
