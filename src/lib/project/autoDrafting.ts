function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Generates a collision-safe, chronologically sortable draft filename:
 * YYYY-MM-DD_HHmmss.md (with -2, -3 suffix if the same second already exists).
 */
export function generateDraftFileName(existingDrafts: string[], now = new Date()): string {
  const base =
    `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}` +
    `_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;

  const existing = new Set(existingDrafts);
  let candidate = `${base}.md`;
  let counter = 2;
  while (existing.has(candidate)) {
    candidate = `${base}-${counter}.md`;
    counter++;
  }
  return candidate;
}

export function isDraftFileName(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(".md") && !fileName.startsWith(".");
}

export function sortDraftFileNames(files: string[]): string[] {
  return [...files].filter(isDraftFileName).sort((a, b) => a.localeCompare(b));
}

export function formatDraftDisplayLabel(fileName: string): string {
  const match = fileName.match(/^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})(?:-(\d+))?\.md$/);
  if (!match) {
    return fileName.replace(/\.md$/i, "");
  }
  const [, date, hh, mm, ss, suffix] = match;
  return `${date} ${hh}:${mm}:${ss}${suffix ? ` (#${suffix})` : ""}`;
}

export interface DraftWriteResolution {
  targetFile: string;
  isNewDraft: boolean;
}

/**
 * Tracks per-session Auto Drafting state.
 * - Opening/reading a section never creates a new draft.
 * - On the first edit in a session (when Auto Drafting is enabled), forks a new
 *   timestamped draft file and binds the section to it for the rest of the session.
 * - When Auto Drafting is disabled, edits save in-place to the latest draft file.
 * - Calling `clear()` resets session state (e.g. on project switch or app close).
 */
export class AutoDraftingSession {
  private sessionDrafts = new Map<string, string>();

  getSessionDraft(sectionPath: string): string | undefined {
    return this.sessionDrafts.get(sectionPath);
  }

  hasForkedInSession(sectionPath: string): boolean {
    return this.sessionDrafts.has(sectionPath);
  }

  resolveWriteTarget(
    sectionPath: string,
    existingDrafts: string[],
    autoDraftingEnabled: boolean,
    now = new Date()
  ): DraftWriteResolution {
    const sorted = sortDraftFileNames(existingDrafts);
    const latest = sorted[sorted.length - 1];

    if (!autoDraftingEnabled) {
      if (latest) {
        return { targetFile: latest, isNewDraft: false };
      }
      const created = generateDraftFileName(sorted, now);
      return { targetFile: created, isNewDraft: true };
    }

    const existingSessionDraft = this.sessionDrafts.get(sectionPath);
    if (existingSessionDraft) {
      return { targetFile: existingSessionDraft, isNewDraft: false };
    }

    const nextDraft = generateDraftFileName(sorted, now);
    this.sessionDrafts.set(sectionPath, nextDraft);
    return { targetFile: nextDraft, isNewDraft: true };
  }

  createManualDraft(sectionPath: string, existingDrafts: string[], now = new Date()): string {
    const sorted = sortDraftFileNames(existingDrafts);
    const nextDraft = generateDraftFileName(sorted, now);
    this.sessionDrafts.set(sectionPath, nextDraft);
    return nextDraft;
  }

  bindSessionDraft(sectionPath: string, draftFile: string) {
    this.sessionDrafts.set(sectionPath, draftFile);
  }

  renameSectionPath(oldSectionPath: string, newSectionPath: string) {
    const draft = this.sessionDrafts.get(oldSectionPath);
    if (draft) {
      this.sessionDrafts.delete(oldSectionPath);
      this.sessionDrafts.set(newSectionPath, draft);
    }
  }

  renameFolderPrefix(oldFolder: string, newFolder: string) {
    const prefix = `${oldFolder}/`;
    for (const [key, value] of Array.from(this.sessionDrafts.entries())) {
      if (key.startsWith(prefix)) {
        this.sessionDrafts.delete(key);
        this.sessionDrafts.set(`${newFolder}/${key.slice(prefix.length)}`, value);
      }
    }
  }

  deleteSectionPath(sectionPath: string) {
    this.sessionDrafts.delete(sectionPath);
  }

  clear() {
    this.sessionDrafts.clear();
  }
}
