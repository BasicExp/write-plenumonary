import yaml from "js-yaml";

export interface FolderManifestEntry {
  name: string;
  sections: string[];
}

export const DEFAULT_TAB_SIZE = 8;

export interface ProjectManifest {
  schemaVersion: number;
  title: string;
  author?: string;
  autoDrafting: boolean;
  wordCountGoal?: number;
  tabSize?: number;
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

export interface DraftFrontmatter {
  title?: string;
  subheading?: string;
  status?: string;
  synopsis?: string;
  wordCountGoal?: number;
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
    if (value !== undefined && value !== "") {
      cleaned[key] = value;
    }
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
