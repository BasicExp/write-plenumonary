export type ReleaseNoteBlock =
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "paragraph"; text: string };

export interface ReleaseNoteInlineSegment {
  type: "text" | "bold" | "italic" | "code";
  text: string;
}

export interface VersionReleaseNotes {
  version: string;
  blocks: ReleaseNoteBlock[];
}

export interface GitHubReleaseSummary {
  tag_name?: string;
  body?: string | null;
  draft?: boolean;
  prerelease?: boolean;
}

/**
 * Compares two semver-like strings (e.g. "v0.2.10" vs "0.2.2").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (raw: string) =>
    raw
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((part) => {
        const n = Number.parseInt(part, 10);
        return Number.isFinite(n) ? n : 0;
      });

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

/**
 * Extracts only the "### What's New" section from a full GitHub release body
 * (ignoring Downloads, First-time install, and Build from source sections).
 */
export function extractWhatsNewFromGitHubBody(body?: string | null): string {
  if (!body || typeof body !== "string") return "";
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const startIdx = lines.findIndex((line) => /^#{2,3}\s+What['’]s New\s*$/i.test(line.trim()));
  if (startIdx !== -1) {
    const collected: string[] = [];
    for (let i = startIdx + 1; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (/^#{2,3}\s+/.test(trimmed) || /^---+$/.test(trimmed)) {
        break;
      }
      collected.push(lines[i]);
    }
    return collected.join("\n").trim();
  }
  // If the release body doesn't have the automated Downloads template, treat the whole body as notes
  if (!lines.some((line) => /^###\s+Downloads\b/i.test(line.trim()))) {
    return lines.join("\n").trim();
  }
  return "";
}

/**
 * Collects formatted release notes for all releases strictly newer than `currentVersion`
 * and up to `targetVersion`, sorted newest-first.
 */
export function collectSkippedReleaseNotes(
  releases: readonly GitHubReleaseSummary[],
  currentVersion: string,
  targetVersion: string,
  fallbackTargetBody?: string | null
): VersionReleaseNotes[] {
  const matched: VersionReleaseNotes[] = [];
  const seen = new Set<string>();

  for (const rel of releases) {
    if (rel.draft || rel.prerelease) continue;
    const rawTag = typeof rel.tag_name === "string" ? rel.tag_name.trim() : "";
    if (!rawTag) continue;
    const version = rawTag.replace(/^v/i, "");
    if (seen.has(version)) continue;
    if (compareSemver(version, currentVersion) <= 0) continue;
    if (compareSemver(version, targetVersion) > 0) continue;

    seen.add(version);
    const extracted = extractWhatsNewFromGitHubBody(rel.body);
    const blocks = parseReleaseNotes(extracted);
    if (blocks.length > 0) {
      matched.push({ version, blocks });
    }
  }

  // Ensure the target version is included if fallbackTargetBody has notes
  const normalizedTarget = targetVersion.trim().replace(/^v/i, "");
  if (!matched.some((m) => compareSemver(m.version, normalizedTarget) === 0)) {
    const fallbackBlocks = parseReleaseNotes(fallbackTargetBody);
    if (fallbackBlocks.length > 0) {
      matched.push({ version: normalizedTarget, blocks: fallbackBlocks });
    }
  }

  matched.sort((a, b) => compareSemver(b.version, a.version));
  return matched;
}

/**
 * Parses clean Markdown release notes (headings, bullet lists, paragraphs)
 * into structured blocks for safe React rendering in the in-app updater modal.
 */
export function parseReleaseNotes(raw?: string | null): ReleaseNoteBlock[] {
  if (!raw || typeof raw !== "string") return [];
  const normalized = raw
    .replace(/\r\n/g, "\n")
    .replace(/^\s*#\s+[^\n]*\n?/, "")
    .trim();
  if (!normalized) return [];

  const lines = normalized.split("\n");
  const blocks: ReleaseNoteBlock[] = [];
  let listItems: string[] = [];
  let paragraphLines: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: "list", items: listItems });
      listItems = [];
    }
  };

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", text: paragraphLines.join(" ") });
      paragraphLines = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      flushParagraph();
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      flushParagraph();
      blocks.push({ type: "heading", text: headingMatch[1].trim() });
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      listItems.push(bulletMatch[1].trim());
      continue;
    }

    flushList();
    paragraphLines.push(trimmed);
  }

  flushList();
  flushParagraph();
  return blocks;
}

/**
 * Tokenizes simple inline Markdown (**bold**, *italic*, `code`) into safe segments.
 */
export function parseInlineReleaseNote(text: string): ReleaseNoteInlineSegment[] {
  const segments: ReleaseNoteInlineSegment[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      segments.push({ type: "bold", text: token.slice(2, -2) });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      segments.push({ type: "italic", text: token.slice(1, -1) });
    } else if (token.startsWith("`") && token.endsWith("`")) {
      segments.push({ type: "code", text: token.slice(1, -1) });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", text: text.slice(lastIndex) });
  }

  return segments;
}
