import { describe, expect, it } from "vitest";
import { FileSystemAccessAdapter } from "./fsaAdapter";
import type { FileChangeEvent } from "./types";

function makeDomError(name: string, message: string): DOMException {
  return new DOMException(message, name);
}

class MockFileHandle {
  readonly kind = "file" as const;
  name: string;
  content: string;
  lastModified: number;

  constructor(name: string, content = "", lastModified = Date.now()) {
    this.name = name;
    this.content = content;
    this.lastModified = lastModified;
  }

  async getFile(): Promise<File> {
    const content = this.content;
    const lastModified = this.lastModified;
    const size = new TextEncoder().encode(content).byteLength;
    return {
      size,
      lastModified,
      text: async () => content,
      arrayBuffer: async () => new TextEncoder().encode(content).buffer,
    } as unknown as File;
  }

  async createWritable(): Promise<FileSystemWritableFileStream> {
    let staged = this.content;
    return {
      write: async (data: string | BufferSource) => {
        if (typeof data === "string") {
          staged = data;
        } else {
          staged = new TextDecoder().decode(data);
        }
      },
      close: async () => {
        this.content = staged;
        this.lastModified += 1000;
      },
      abort: async () => {},
    } as unknown as FileSystemWritableFileStream;
  }
}

class MockDirHandle {
  readonly kind = "directory" as const;
  name: string;
  private children = new Map<string, MockDirHandle | MockFileHandle>();

  constructor(name: string) {
    this.name = name;
  }

  async *entries(): AsyncIterableIterator<[string, FileSystemHandle]> {
    for (const [k, v] of this.children.entries()) {
      yield [k, v as unknown as FileSystemHandle];
    }
  }

  async getDirectoryHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<FileSystemDirectoryHandle> {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== "directory") {
        throw makeDomError("TypeMismatchError", `${name} is not a directory`);
      }
      return existing as unknown as FileSystemDirectoryHandle;
    }
    if (options?.create) {
      const created = new MockDirHandle(name);
      this.children.set(name, created);
      return created as unknown as FileSystemDirectoryHandle;
    }
    throw makeDomError("NotFoundError", `Directory not found: ${name}`);
  }

  async getFileHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<FileSystemFileHandle> {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== "file") {
        throw makeDomError("TypeMismatchError", `${name} is not a file`);
      }
      return existing as unknown as FileSystemFileHandle;
    }
    if (options?.create) {
      const created = new MockFileHandle(name, "", 1000);
      this.children.set(name, created);
      return created as unknown as FileSystemFileHandle;
    }
    throw makeDomError("NotFoundError", `File not found: ${name}`);
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.has(name)) {
      throw makeDomError("NotFoundError", `Entry not found: ${name}`);
    }
    this.children.delete(name);
  }
}

describe("FileSystemAccessAdapter", () => {
  it("supports createDir, writeFile, readFile, listFiles, and skips hidden dot-folders", async () => {
    const root = new MockDirHandle("MyNovel");
    const adapter = new FileSystemAccessAdapter(
      "fsa://test-1",
      root as unknown as FileSystemDirectoryHandle
    );

    await adapter.createDir(".assets");
    await adapter.writeFile(".assets/cover.txt", "ignored");
    await adapter.writeFile("project.yaml", "title: Test Novel\n");
    await adapter.writeFile("Chapters/ch-1/2026-12-27_100000.md", "Hello world");

    expect(await adapter.readFile("project.yaml")).toBe("title: Test Novel\n");
    expect(await adapter.readFile("Chapters/ch-1/2026-12-27_100000.md")).toBe("Hello world");

    const entries = await adapter.listFiles();
    const paths = entries.map((e) => e.path);
    expect(paths).toContain("project.yaml");
    expect(paths).toContain("Chapters");
    expect(paths).toContain("Chapters/ch-1");
    expect(paths).toContain("Chapters/ch-1/2026-12-27_100000.md");
    expect(paths.some((p) => p.startsWith(".assets"))).toBe(false);
  });

  it("renames files and recursively renames directories", async () => {
    const root = new MockDirHandle("MyNovel");
    const adapter = new FileSystemAccessAdapter(
      "fsa://test-2",
      root as unknown as FileSystemDirectoryHandle
    );

    await adapter.writeFile("Chapters/ch-1/2026-12-27_100000.md", "Chapter text");
    await adapter.renameEntry("Chapters/ch-1/2026-12-27_100000.md", "Chapters/ch-1/2026-12-27_110000.md");
    expect(await adapter.readFile("Chapters/ch-1/2026-12-27_110000.md")).toBe("Chapter text");

    await adapter.renameEntry("Chapters", "Manuscript");
    expect(await adapter.readFile("Manuscript/ch-1/2026-12-27_110000.md")).toBe("Chapter text");

    const entries = await adapter.listFiles();
    expect(entries.some((e) => e.path.startsWith("Chapters"))).toBe(false);
  });

  it("deletes files and directories cleanly", async () => {
    const root = new MockDirHandle("MyNovel");
    const adapter = new FileSystemAccessAdapter(
      "fsa://test-3",
      root as unknown as FileSystemDirectoryHandle
    );

    await adapter.writeFile("Notes/idea/2026-12-27_100000.md", "Draft");
    await adapter.deleteEntry("Notes");
    expect(await adapter.listFiles("Notes")).toEqual([]);
  });

  it("emits created, modified, and deleted events when polling detects external changes", async () => {
    const root = new MockDirHandle("MyNovel");
    const adapter = new FileSystemAccessAdapter(
      "fsa://test-4",
      root as unknown as FileSystemDirectoryHandle,
      { pollIntervalMs: 25 }
    );

    await adapter.writeFile("Chapters/ch-1/draft.md", "Initial");

    const events: FileChangeEvent[] = [];
    const unwatch = await adapter.watch((e) => events.push(e));

    // Modify existing file and create a new file
    await adapter.writeFile("Chapters/ch-1/draft.md", "Updated content from sync");
    await adapter.writeFile("Chapters/ch-1/draft-2.md", "Second draft");

    await new Promise((r) => setTimeout(r, 70));

    // Delete file
    await adapter.deleteEntry("Chapters/ch-1/draft-2.md");
    await new Promise((r) => setTimeout(r, 70));

    unwatch();

    expect(events.some((e) => e.kind === "modified" && e.path === "Chapters/ch-1/draft.md")).toBe(true);
    expect(events.some((e) => e.kind === "created" && e.path === "Chapters/ch-1/draft-2.md")).toBe(true);
    expect(events.some((e) => e.kind === "deleted" && e.path === "Chapters/ch-1/draft-2.md")).toBe(true);
  });
});
