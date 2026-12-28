import type { StorageAdapter } from "../storage/types";
import {
  AutoDraftingSession,
  generateDraftFileName,
  isDraftFileName,
  sortDraftFileNames,
} from "./autoDrafting";
import {
  createDefaultManifest,
  parseDraftDocument,
  parseProjectManifest,
  PROJECT_MANIFEST_FILE,
  sanitizeFolderName,
  serializeDraftDocument,
  serializeProjectManifest,
  type DraftFrontmatter,
  type ParsedDraftDocument,
  type ProjectManifest,
} from "./projectSchema";
import { countWords } from "./wordCount";

export interface SectionSummary {
  id: string; // "<folderName>/<sectionSlug>"
  folderName: string;
  slug: string;
  title: string;
  status?: string;
  synopsis?: string;
  latestDraft: string;
  draftCount: number;
  wordCount: number;
}

export interface FolderSummary {
  name: string;
  sections: SectionSummary[];
  wordCount: number;
}

export interface ProjectIndex {
  manifest: ProjectManifest;
  folders: FolderSummary[];
  totalWordCount: number;
}

export interface LoadedDraft {
  sectionId: string;
  draftFile: string;
  draftPath: string;
  document: ParsedDraftDocument;
  rawContent: string;
  allDrafts: string[];
  isLatest: boolean;
}

/** Fast deterministic string fingerprint for self-write filtering */
export function fingerprintContent(content: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < content.length; i++) {
    const ch = content.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)}:${content.length}`;
}

export class ProjectService {
  readonly adapter: StorageAdapter;
  readonly autoDrafting = new AutoDraftingSession();
  private lastWrittenHashes = new Map<string, string>();

  constructor(adapter: StorageAdapter) {
    this.adapter = adapter;
  }

  private async writeTracked(path: string, content: string): Promise<void> {
    this.lastWrittenHashes.set(path, fingerprintContent(content));
    await this.adapter.writeFile(path, content);
  }

  isSelfWrite(path: string, diskContent: string): boolean {
    const last = this.lastWrittenHashes.get(path);
    if (!last) return false;
    return last === fingerprintContent(diskContent);
  }

  resetSession() {
    this.autoDrafting.clear();
    this.lastWrittenHashes.clear();
  }

  async scaffoldNewProject(
    title: string,
    author?: string,
    initialFolderName = "Chapters",
    defaults?: Partial<
      Pick<
        ProjectManifest,
        "author" | "wordCountGoal" | "tabSize" | "pageSize" | "autoDrafting" | "typography" | "toolbar"
      >
    >
  ): Promise<ProjectIndex> {
    const chaptersFolder = sanitizeFolderName(initialFolderName);
    const notesFolder = "Notes";
    const chapterSlug = "chapter-1";
    const notesSlug = "brain-storming";
    const draftFile = generateDraftFileName([]);

    const baseManifest = createDefaultManifest(title, author ?? defaults?.author);
    const manifest: ProjectManifest = {
      ...baseManifest,
      ...(defaults?.wordCountGoal ? { wordCountGoal: defaults.wordCountGoal } : {}),
      ...(typeof defaults?.tabSize === "number" ? { tabSize: defaults.tabSize } : {}),
      ...(defaults?.pageSize ? { pageSize: defaults.pageSize } : {}),
      ...(typeof defaults?.autoDrafting === "boolean"
        ? { autoDrafting: defaults.autoDrafting }
        : {}),
      ...(defaults?.typography ? { typography: defaults.typography } : {}),
      ...(defaults?.toolbar ? { toolbar: defaults.toolbar } : {}),
      folders: [
        { name: chaptersFolder, sections: [chapterSlug] },
        { name: notesFolder, sections: [notesSlug] },
      ],
    };

    await this.adapter.createDir(".assets");
    await this.adapter.createDir(`${chaptersFolder}/${chapterSlug}`);
    await this.adapter.createDir(`${notesFolder}/${notesSlug}`);
    await this.writeTracked(PROJECT_MANIFEST_FILE, serializeProjectManifest(manifest));
    await this.writeTracked(
      `${chaptersFolder}/${chapterSlug}/${draftFile}`,
      serializeDraftDocument({ title: "Chapter 1", status: "draft" }, "")
    );
    await this.writeTracked(
      `${notesFolder}/${notesSlug}/${draftFile}`,
      serializeDraftDocument({ title: "Brain Storming", status: "draft" }, "")
    );

    this.autoDrafting.bindSessionDraft(`${chaptersFolder}/${chapterSlug}`, draftFile);
    this.autoDrafting.bindSessionDraft(`${notesFolder}/${notesSlug}`, draftFile);

    return this.loadProject(title);
  }

  async loadProject(fallbackTitle = "Untitled Project"): Promise<ProjectIndex> {
    const entries = await this.adapter.listFiles();

    // 1. Read or initialize manifest
    let manifest: ProjectManifest;
    const hasManifest = entries.some((e) => !e.isDir && e.path === PROJECT_MANIFEST_FILE);
    if (hasManifest) {
      const raw = await this.adapter.readFile(PROJECT_MANIFEST_FILE);
      manifest = parseProjectManifest(raw, fallbackTitle);
    } else {
      manifest = createDefaultManifest(fallbackTitle);
    }

    // 2. Discover flat 2-level hierarchy on disk: Top-Level Folder -> Section Folder -> Draft .md
    const diskFolders = new Map<string, Map<string, string[]>>();

    for (const entry of entries) {
      const parts = entry.path.split("/");
      if (parts[0].startsWith(".")) continue;

      if (parts.length === 1 && entry.isDir) {
        if (!diskFolders.has(parts[0])) {
          diskFolders.set(parts[0], new Map());
        }
      } else if (parts.length === 2 && entry.isDir) {
        if (parts[1].startsWith(".")) continue;
        if (!diskFolders.has(parts[0])) {
          diskFolders.set(parts[0], new Map());
        }
        const sectionsMap = diskFolders.get(parts[0])!;
        if (!sectionsMap.has(parts[1])) {
          sectionsMap.set(parts[1], []);
        }
      } else if (parts.length === 3 && !entry.isDir) {
        if (parts[1].startsWith(".") || !isDraftFileName(parts[2])) continue;
        if (!diskFolders.has(parts[0])) {
          diskFolders.set(parts[0], new Map());
        }
        const sectionsMap = diskFolders.get(parts[0])!;
        if (!sectionsMap.has(parts[1])) {
          sectionsMap.set(parts[1], []);
        }
        sectionsMap.get(parts[1])!.push(parts[2]);
      }
      // Anything deeper than 3 parts (nested subfolders) is intentionally ignored
    }

    // 3. Order folders using manifest, appending any newly discovered disk folders
    const orderedFolderNames: string[] = [];
    const seenFolders = new Set<string>();
    for (const mf of manifest.folders) {
      if (diskFolders.has(mf.name) && !seenFolders.has(mf.name)) {
        orderedFolderNames.push(mf.name);
        seenFolders.add(mf.name);
      }
    }
    for (const diskFolder of Array.from(diskFolders.keys()).sort((a, b) => a.localeCompare(b))) {
      if (!seenFolders.has(diskFolder)) {
        orderedFolderNames.push(diskFolder);
        seenFolders.add(diskFolder);
      }
    }

    // 4. Build FolderSummary & SectionSummary (only reading the LATEST draft per section!)
    const folders: FolderSummary[] = [];
    let totalWordCount = 0;

    for (const folderName of orderedFolderNames) {
      const sectionsMap = diskFolders.get(folderName)!;
      const manifestFolder = manifest.folders.find((f) => f.name === folderName);

      const orderedSectionSlugs: string[] = [];
      const seenSections = new Set<string>();
      if (manifestFolder) {
        for (const s of manifestFolder.sections) {
          if (sectionsMap.has(s) && !seenSections.has(s)) {
            orderedSectionSlugs.push(s);
            seenSections.add(s);
          }
        }
      }
      for (const diskSlug of Array.from(sectionsMap.keys()).sort((a, b) => a.localeCompare(b))) {
        if (!seenSections.has(diskSlug)) {
          orderedSectionSlugs.push(diskSlug);
          seenSections.add(diskSlug);
        }
      }

      const sections: SectionSummary[] = [];
      let folderWordCount = 0;

      for (const slug of orderedSectionSlugs) {
        const sortedDrafts = sortDraftFileNames(sectionsMap.get(slug) ?? []);
        const latestDraft = sortedDrafts[sortedDrafts.length - 1] ?? "";
        const sectionId = `${folderName}/${slug}`;

        let title = "";
        let status: string | undefined;
        let synopsis: string | undefined;
        let wordCount = 0;

        if (latestDraft) {
          try {
            const raw = await this.adapter.readFile(`${sectionId}/${latestDraft}`);
            const parsed = parseDraftDocument(raw);
            if (typeof parsed.frontmatter.title === "string" && parsed.frontmatter.title.trim()) {
              title = parsed.frontmatter.title.trim();
            }
            if (typeof parsed.frontmatter.status === "string") {
              status = parsed.frontmatter.status;
            }
            if (typeof parsed.frontmatter.synopsis === "string") {
              synopsis = parsed.frontmatter.synopsis;
            }
            wordCount = countWords(parsed.body);
          } catch {
            // Keep fallback values if a file disappeared mid-scan
          }
        }

        folderWordCount += wordCount;
        sections.push({
          id: sectionId,
          folderName,
          slug,
          title,
          status,
          synopsis,
          latestDraft,
          draftCount: sortedDrafts.length,
          wordCount,
        });
      }

      totalWordCount += folderWordCount;
      folders.push({
        name: folderName,
        sections,
        wordCount: folderWordCount,
      });
    }

    return {
      manifest,
      folders,
      totalWordCount,
    };
  }

  async saveManifest(manifest: ProjectManifest): Promise<void> {
    await this.writeTracked(PROJECT_MANIFEST_FILE, serializeProjectManifest(manifest));
  }

  async listSectionDrafts(sectionId: string): Promise<string[]> {
    const entries = await this.adapter.listFiles(sectionId);
    const files = entries
      .filter((e) => !e.isDir && e.path.startsWith(`${sectionId}/`))
      .map((e) => e.path.slice(sectionId.length + 1))
      .filter((rel) => !rel.includes("/") && isDraftFileName(rel));
    return sortDraftFileNames(files);
  }

  async readSectionDraft(sectionId: string, specificDraft?: string): Promise<LoadedDraft> {
    const allDrafts = await this.listSectionDrafts(sectionId);
    const latest = allDrafts[allDrafts.length - 1];
    const draftFile = specificDraft && allDrafts.includes(specificDraft) ? specificDraft : latest;

    if (!draftFile) {
      return {
        sectionId,
        draftFile: "",
        draftPath: "",
        document: { frontmatter: {}, body: "", hasFrontmatter: false },
        rawContent: "",
        allDrafts: [],
        isLatest: true,
      };
    }

    const draftPath = `${sectionId}/${draftFile}`;
    const rawContent = await this.adapter.readFile(draftPath);
    const document = parseDraftDocument(rawContent);

    return {
      sectionId,
      draftFile,
      draftPath,
      document,
      rawContent,
      allDrafts,
      isLatest: draftFile === latest,
    };
  }

  async saveSectionEdit(
    sectionId: string,
    frontmatter: DraftFrontmatter,
    body: string,
    autoDraftingEnabled: boolean,
    now = new Date()
  ): Promise<{ draftFile: string; draftPath: string; isNewDraft: boolean; wordCount: number }> {
    const existingDrafts = await this.listSectionDrafts(sectionId);
    const { targetFile, isNewDraft } = this.autoDrafting.resolveWriteTarget(
      sectionId,
      existingDrafts,
      autoDraftingEnabled,
      now
    );

    const draftPath = `${sectionId}/${targetFile}`;
    const serialized = serializeDraftDocument(frontmatter, body);
    await this.writeTracked(draftPath, serialized);

    return {
      draftFile: targetFile,
      draftPath,
      isNewDraft,
      wordCount: countWords(body),
    };
  }

  async createManualDraft(
    sectionId: string,
    frontmatter: DraftFrontmatter,
    body: string,
    now = new Date()
  ): Promise<{ draftFile: string; draftPath: string }> {
    const existingDrafts = await this.listSectionDrafts(sectionId);
    const targetFile = this.autoDrafting.createManualDraft(sectionId, existingDrafts, now);
    const draftPath = `${sectionId}/${targetFile}`;
    const serialized = serializeDraftDocument(frontmatter, body);
    await this.writeTracked(draftPath, serialized);
    return { draftFile: targetFile, draftPath };
  }

  async restoreDraftAsNew(
    sectionId: string,
    sourceDraftFile: string,
    now = new Date()
  ): Promise<{ draftFile: string; draftPath: string; document: ParsedDraftDocument }> {
    const raw = await this.adapter.readFile(`${sectionId}/${sourceDraftFile}`);
    const parsed = parseDraftDocument(raw);
    const { draftFile, draftPath } = await this.createManualDraft(
      sectionId,
      parsed.frontmatter,
      parsed.body,
      now
    );
    return { draftFile, draftPath, document: parsed };
  }

  async deleteDraft(
    sectionId: string,
    draftFile: string
  ): Promise<{ remainingDrafts: string[] }> {
    if (
      !draftFile ||
      draftFile.includes("/") ||
      draftFile.includes("\\") ||
      draftFile.includes("..") ||
      !isDraftFileName(draftFile)
    ) {
      throw new Error(`Invalid draft file name: ${draftFile}`);
    }

    const currentDrafts = await this.listSectionDrafts(sectionId);
    const latestDraft = currentDrafts[currentDrafts.length - 1];
    if (draftFile === latestDraft) {
      throw new Error("Cannot delete the latest draft.");
    }

    const draftPath = `${sectionId}/${draftFile}`;
    await this.adapter.deleteEntry(draftPath);
    this.lastWrittenHashes.delete(draftPath);
    if (this.autoDrafting.getSessionDraft(sectionId) === draftFile) {
      this.autoDrafting.deleteSectionPath(sectionId);
    }

    const remainingDrafts = await this.listSectionDrafts(sectionId);
    return { remainingDrafts };
  }

  async createFolder(manifest: ProjectManifest, rawName: string): Promise<{ name: string; manifest: ProjectManifest }> {
    const baseName = sanitizeFolderName(rawName);
    const existingNames = new Set(manifest.folders.map((f) => f.name));
    let name = baseName;
    let i = 2;
    while (existingNames.has(name)) {
      name = `${baseName} ${i}`;
      i++;
    }

    await this.adapter.createDir(name);
    const updated: ProjectManifest = {
      ...manifest,
      folders: [...manifest.folders, { name, sections: [] }],
    };
    await this.saveManifest(updated);
    return { name, manifest: updated };
  }

  async renameFolder(
    manifest: ProjectManifest,
    oldName: string,
    rawNewName: string
  ): Promise<{ name: string; manifest: ProjectManifest }> {
    const newName = sanitizeFolderName(rawNewName);
    if (newName === oldName) return { name: oldName, manifest };

    await this.adapter.renameEntry(oldName, newName);
    this.autoDrafting.renameFolderPrefix(oldName, newName);

    const updated: ProjectManifest = {
      ...manifest,
      folders: manifest.folders.map((f) => (f.name === oldName ? { ...f, name: newName } : f)),
    };
    await this.saveManifest(updated);
    return { name: newName, manifest: updated };
  }

  async deleteFolder(manifest: ProjectManifest, folderName: string): Promise<ProjectManifest> {
    await this.adapter.deleteEntry(folderName);
    const updated: ProjectManifest = {
      ...manifest,
      folders: manifest.folders.filter((f) => f.name !== folderName),
    };
    await this.saveManifest(updated);
    return updated;
  }

  async createSection(
    manifest: ProjectManifest,
    folderName: string,
    title: string,
    now = new Date()
  ): Promise<{ sectionId: string; slug: string; draftFile: string; manifest: ProjectManifest }> {
    const baseSlug = sanitizeFolderName(title).toLowerCase().replace(/\s+/g, "-");
    const folderEntry = manifest.folders.find((f) => f.name === folderName);
    const existingSlugs = new Set(folderEntry?.sections ?? []);

    let slug = baseSlug || "untitled-section";
    let i = 2;
    while (existingSlugs.has(slug)) {
      slug = `${baseSlug}-${i}`;
      i++;
    }

    const sectionId = `${folderName}/${slug}`;
    const draftFile = generateDraftFileName([], now);
    await this.adapter.createDir(sectionId);
    await this.writeTracked(
      `${sectionId}/${draftFile}`,
      serializeDraftDocument({ title: title.trim() || "Untitled Section", status: "draft" }, "")
    );

    // Bind newly created section to its initial draft for the current session
    // so immediate typing writes into this new section's first draft rather than
    // spawning a second empty draft seconds later.
    this.autoDrafting.bindSessionDraft(sectionId, draftFile);

    const nextFolders = folderEntry
      ? manifest.folders.map((f) =>
          f.name === folderName ? { ...f, sections: [...f.sections, slug] } : f
        )
      : [...manifest.folders, { name: folderName, sections: [slug] }];

    const updated: ProjectManifest = { ...manifest, folders: nextFolders };
    await this.saveManifest(updated);
    return { sectionId, slug, draftFile, manifest: updated };
  }

  async deleteSection(
    manifest: ProjectManifest,
    folderName: string,
    slug: string
  ): Promise<ProjectManifest> {
    const sectionId = `${folderName}/${slug}`;
    await this.adapter.deleteEntry(sectionId);
    this.autoDrafting.deleteSectionPath(sectionId);

    const updated: ProjectManifest = {
      ...manifest,
      folders: manifest.folders.map((f) =>
        f.name === folderName ? { ...f, sections: f.sections.filter((s) => s !== slug) } : f
      ),
    };
    await this.saveManifest(updated);
    return updated;
  }

  async reorderSections(
    manifest: ProjectManifest,
    folderName: string,
    newSectionOrder: string[]
  ): Promise<ProjectManifest> {
    const updated: ProjectManifest = {
      ...manifest,
      folders: manifest.folders.map((f) =>
        f.name === folderName ? { ...f, sections: newSectionOrder } : f
      ),
    };
    await this.saveManifest(updated);
    return updated;
  }
}
