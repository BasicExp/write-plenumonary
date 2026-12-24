import type { FileChangeEvent, FileEntry, StorageAdapter } from "./types";

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function parentDirs(path: string): string[] {
  const parts = path.split("/");
  const dirs: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    dirs.push(parts.slice(0, i).join("/"));
  }
  return dirs;
}

export class MemoryStorageAdapter implements StorageAdapter {
  readonly id: string;
  private files = new Map<string, { content: string; modifiedMs: number }>();
  private dirs = new Set<string>();
  private listeners = new Set<(event: FileChangeEvent) => void>();

  constructor(id = "memory", initialFiles?: Record<string, string>) {
    this.id = id;
    if (initialFiles) {
      const now = Date.now();
      for (const [rawPath, content] of Object.entries(initialFiles)) {
        const path = normalizePath(rawPath);
        if (!path) continue;
        for (const d of parentDirs(path)) {
          this.dirs.add(d);
        }
        this.files.set(path, { content, modifiedMs: now });
      }
    }
  }

  private emit(event: FileChangeEvent) {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  async listFiles(dir?: string): Promise<FileEntry[]> {
    const prefix = dir ? normalizePath(dir) : "";
    const entries: FileEntry[] = [];

    for (const d of this.dirs) {
      if (!prefix || d.startsWith(`${prefix}/`)) {
        entries.push({
          path: d,
          isDir: true,
          modifiedMs: Date.now(),
          sizeBytes: 0,
        });
      }
    }

    for (const [path, meta] of this.files.entries()) {
      if (!prefix || path.startsWith(`${prefix}/`)) {
        entries.push({
          path,
          isDir: false,
          modifiedMs: meta.modifiedMs,
          sizeBytes: new TextEncoder().encode(meta.content).byteLength,
        });
      }
    }

    entries.sort((a, b) => a.path.localeCompare(b.path));
    return entries;
  }

  async readFile(rawPath: string): Promise<string> {
    const path = normalizePath(rawPath);
    const entry = this.files.get(path);
    if (!entry) {
      throw new Error(`File not found: ${path}`);
    }
    return entry.content;
  }

  async writeFile(rawPath: string, content: string): Promise<void> {
    const path = normalizePath(rawPath);
    const existed = this.files.has(path);
    for (const d of parentDirs(path)) {
      this.dirs.add(d);
    }
    this.files.set(path, { content, modifiedMs: Date.now() });
    this.emit({ kind: existed ? "modified" : "created", path });
  }

  async createDir(rawPath: string): Promise<void> {
    const path = normalizePath(rawPath);
    if (!path) return;
    for (const d of parentDirs(path)) {
      this.dirs.add(d);
    }
    this.dirs.add(path);
    this.emit({ kind: "created", path });
  }

  async deleteEntry(rawPath: string): Promise<void> {
    const path = normalizePath(rawPath);
    this.files.delete(path);
    this.dirs.delete(path);
    for (const key of Array.from(this.files.keys())) {
      if (key.startsWith(`${path}/`)) {
        this.files.delete(key);
      }
    }
    for (const d of Array.from(this.dirs)) {
      if (d.startsWith(`${path}/`)) {
        this.dirs.delete(d);
      }
    }
    this.emit({ kind: "deleted", path });
  }

  async renameEntry(rawOldPath: string, rawNewPath: string): Promise<void> {
    const oldPath = normalizePath(rawOldPath);
    const newPath = normalizePath(rawNewPath);
    if (oldPath === newPath) return;

    const existingFile = this.files.get(oldPath);
    if (existingFile) {
      this.files.delete(oldPath);
      for (const d of parentDirs(newPath)) {
        this.dirs.add(d);
      }
      this.files.set(newPath, { ...existingFile, modifiedMs: Date.now() });
      this.emit({ kind: "renamed", path: newPath, oldPath });
      return;
    }

    if (this.dirs.has(oldPath)) {
      this.dirs.delete(oldPath);
      for (const d of parentDirs(newPath)) {
        this.dirs.add(d);
      }
      this.dirs.add(newPath);

      for (const d of Array.from(this.dirs)) {
        if (d.startsWith(`${oldPath}/`)) {
          this.dirs.delete(d);
          this.dirs.add(`${newPath}${d.slice(oldPath.length)}`);
        }
      }

      for (const [k, v] of Array.from(this.files.entries())) {
        if (k.startsWith(`${oldPath}/`)) {
          this.files.delete(k);
          this.files.set(`${newPath}${k.slice(oldPath.length)}`, v);
        }
      }

      this.emit({ kind: "renamed", path: newPath, oldPath });
    }
  }

  async watch(onEvent: (event: FileChangeEvent) => void): Promise<() => void> {
    this.listeners.add(onEvent);
    return () => {
      this.listeners.delete(onEvent);
    };
  }
}
