import yaml from "js-yaml";
import type { StorageAdapter } from "../storage/types";
import type { ProjectIndex, ProjectService } from "./projectService";

export const WORD_GROUPS_FILE = "word-groups.yaml";

export interface WordGroupEntry {
  term: string;
  note?: string;
}

export interface WordGroup {
  id: string;
  name: string;
  description?: string;
  words: WordGroupEntry[];
}

export interface WordGroupsFile {
  schemaVersion: number;
  groups: WordGroup[];
}

export interface WordUsageMatch {
  sectionId: string;
  folderName: string;
  sectionTitle: string;
  matchCount: number;
  snippets: string[];
}

export function createEmptyWordGroupsFile(): WordGroupsFile {
  return { schemaVersion: 1, groups: [] };
}

export function createWordGroupId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return `wg-${slug || "group"}-${Date.now().toString(36)}`;
}

export function parseWordGroups(raw: string): WordGroupsFile {
  try {
    const parsed = yaml.load(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createEmptyWordGroupsFile();
    }
    const obj = parsed as Record<string, unknown>;
    const rawGroups = Array.isArray(obj.groups) ? obj.groups : [];
    const groups: WordGroup[] = rawGroups
      .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object"))
      .map((g) => {
        const name = typeof g.name === "string" ? g.name.trim() : "";
        const id =
          typeof g.id === "string" && g.id.trim() ? g.id.trim() : createWordGroupId(name);
        const rawWords = Array.isArray(g.words) ? g.words : [];
        const words: WordGroupEntry[] = rawWords
          .map((w) => {
            if (typeof w === "string") {
              return { term: w.trim() };
            }
            if (w && typeof w === "object") {
              const wo = w as Record<string, unknown>;
              const term = typeof wo.term === "string" ? wo.term.trim() : "";
              const note = typeof wo.note === "string" && wo.note.trim() ? wo.note.trim() : undefined;
              return { term, ...(note ? { note } : {}) };
            }
            return { term: "" };
          })
          .filter((w) => w.term.length > 0);
        return {
          id,
          name,
          ...(typeof g.description === "string" && g.description.trim()
            ? { description: g.description.trim() }
            : {}),
          words,
        };
      })
      .filter((g) => g.name.length > 0);

    return {
      schemaVersion: typeof obj.schemaVersion === "number" ? obj.schemaVersion : 1,
      groups,
    };
  } catch {
    return createEmptyWordGroupsFile();
  }
}

export function serializeWordGroups(data: WordGroupsFile): string {
  return yaml.dump(data, { lineWidth: 100, noRefs: true, sortKeys: false });
}

export async function loadWordGroups(adapter: StorageAdapter): Promise<WordGroupsFile> {
  try {
    const raw = await adapter.readFile(WORD_GROUPS_FILE);
    return parseWordGroups(raw);
  } catch {
    return createEmptyWordGroupsFile();
  }
}

export async function saveWordGroups(adapter: StorageAdapter, data: WordGroupsFile): Promise<void> {
  await adapter.writeFile(WORD_GROUPS_FILE, serializeWordGroups(data));
}

function escapeRegExpWithSmartQuotes(value: string): string {
  return value
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/['’]/g, "['’]")
    .replace(/["“”]/g, '["“”]');
}

export function buildWholeWordRegex(term: string): RegExp {
  const trimmed = term.trim();
  const escaped = escapeRegExpWithSmartQuotes(trimmed);
  const startsWithWord = /^\w/.test(trimmed);
  const endsWithWord = /\w$/.test(trimmed);
  const prefix = startsWithWord ? "\\b" : "";
  const suffix = endsWithWord ? "\\b" : "";
  return new RegExp(`${prefix}${escaped}${suffix}`, "gi");
}

function matchCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return replacement.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase() && source.slice(1) === source.slice(1).toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function countWordUsagesInText(text: string, term: string): number {
  const trimmed = term.trim();
  if (!trimmed || !text) return 0;
  const regex = buildWholeWordRegex(trimmed);
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

export function extractUsageSnippets(text: string, term: string, maxSnippets = 3): string[] {
  const trimmed = term.trim();
  if (!trimmed || !text) return [];
  const regex = buildWholeWordRegex(trimmed);
  const snippets: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null && snippets.length < maxSnippets) {
    const start = Math.max(0, match.index - 28);
    const end = Math.min(text.length, match.index + match[0].length + 28);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < text.length ? "…" : "";
    const raw = text.slice(start, end).replace(/\s+/g, " ").trim();
    snippets.push(`${prefix}${raw}${suffix}`);
  }
  return snippets;
}

export function replaceWordInText(
  text: string,
  oldTerm: string,
  newTerm: string,
  preserveCase = true
): { text: string; replacements: number } {
  const trimmedOld = oldTerm.trim();
  const trimmedNew = newTerm.trim();
  if (!trimmedOld || !trimmedNew || !text) {
    return { text, replacements: 0 };
  }
  let replacements = 0;
  const regex = buildWholeWordRegex(trimmedOld);
  const updated = text.replace(regex, (found) => {
    replacements += 1;
    return preserveCase ? matchCase(found, trimmedNew) : trimmedNew;
  });
  return { text: updated, replacements };
}

export async function findWordUsagesAcrossProject(
  service: ProjectService,
  projectIndex: ProjectIndex,
  term: string
): Promise<WordUsageMatch[]> {
  const trimmed = term.trim();
  if (!trimmed) return [];

  const results: WordUsageMatch[] = [];
  for (const folder of projectIndex.folders) {
    for (const sec of folder.sections) {
      try {
        const loaded = await service.readSectionDraft(sec.id);
        const bodyCount = countWordUsagesInText(loaded.document.body, trimmed);
        if (bodyCount > 0) {
          results.push({
            sectionId: sec.id,
            folderName: folder.name,
            sectionTitle: sec.title.trim() || "No Heading",
            matchCount: bodyCount,
            snippets: extractUsageSnippets(loaded.document.body, trimmed),
          });
        }
      } catch {
        // Ignore unreadable section
      }
    }
  }
  return results;
}

export async function replaceWordAcrossProject(
  service: ProjectService,
  projectIndex: ProjectIndex,
  oldTerm: string,
  newTerm: string,
  autoDraftingEnabled: boolean,
  preserveCase = true
): Promise<{ sectionsUpdated: number; totalReplacements: number }> {
  let sectionsUpdated = 0;
  let totalReplacements = 0;

  for (const folder of projectIndex.folders) {
    for (const sec of folder.sections) {
      try {
        const loaded = await service.readSectionDraft(sec.id);
        const { text: nextBody, replacements } = replaceWordInText(
          loaded.document.body,
          oldTerm,
          newTerm,
          preserveCase
        );
        if (replacements > 0) {
          await service.saveSectionEdit(
            sec.id,
            loaded.document.frontmatter,
            nextBody,
            autoDraftingEnabled
          );
          sectionsUpdated += 1;
          totalReplacements += replacements;
        }
      } catch {
        // Skip unreadable section
      }
    }
  }

  return { sectionsUpdated, totalReplacements };
}
