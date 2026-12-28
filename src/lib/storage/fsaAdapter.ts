import type { FileChangeEvent, FileEntry, StorageAdapter } from "./types";

const MAX_WALK_DEPTH = 3;
const DEFAULT_POLL_INTERVAL_MS = 4000;

function normalizePath(rawPath: string): string {
  return rawPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function splitPath(rawPath: string): string[] {
  if (rawPath.includes("\0")) {
    throw new Error(`Unsafe path rejected: '${rawPath}'`);
  }
  const norm = normalizePath(rawPath);
  if (!norm) return [];
  const parts = norm.split("/").filter(Boolean);
  for (const part of parts) {
    if (part === "." || part === "..") {
      throw new Error(`Unsafe path rejected: '${rawPath}'`);
    }
  }
  return parts;
}

function isNotFoundError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "NotFoundError") ||
    (typeof err === "object" && err !== null && "name" in err && (err as { name: string }).name === "NotFoundError")
  );
}

interface SnapshotEntry {
  isDir: boolean;
  modifiedMs: number;
  sizeBytes: number;
}

export class FileSystemAccessAdapter implements StorageAdapter {
  readonly id: string;
  readonly rootHandle: FileSystemDirectoryHandle;
  private readonly pollIntervalMs: number;

  constructor(
    id: string,
    rootHandle: FileSystemDirectoryHandle,
    options?: { pollIntervalMs?: number }
  ) {
    this.id = id;
    this.rootHandle = rootHandle;
    this.pollIntervalMs = options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  }

  private async getDirHandle(
    parts: string[],
    create: boolean
  ): Promise<FileSystemDirectoryHandle> {
    let current = this.rootHandle;
    for (const part of parts) {
      current = await current.getDirectoryHandle(part, { create });
    }
    return current;
  }

  private async walkDirectory(
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number,
    out: FileEntry[]
  ): Promise<void> {
    if (depth > MAX_WALK_DEPTH) return;

    for await (const [name, handle] of dirHandle.entries()) {
      // Skip hidden dot-directories (e.g. .git, .assets) but allow root dotfiles if needed
      if (handle.kind === "directory" && name.startsWith(".")) {
        continue;
      }
      const entryPath = prefix ? `${prefix}/${name}` : name;

      if (handle.kind === "directory") {
        out.push({
          path: entryPath,
          isDir: true,
          modifiedMs: 0,
          sizeBytes: 0,
        });
        if (depth < MAX_WALK_DEPTH) {
          await this.walkDirectory(
            handle as FileSystemDirectoryHandle,
            entryPath,
            depth + 1,
            out
          );
        }
      } else if (handle.kind === "file") {
        try {
          const file = await (handle as FileSystemFileHandle).getFile();
          out.push({
            path: entryPath,
            isDir: false,
            modifiedMs: file.lastModified,
            sizeBytes: file.size,
          });
        } catch (err) {
          if (!isNotFoundError(err)) throw err;
        }
      }
    }
  }

  async listFiles(dir?: string): Promise<FileEntry[]> {
    const parts = dir ? splitPath(dir) : [];
    let startHandle = this.rootHandle;
    const prefix = parts.join("/");

    if (parts.length > 0) {
      try {
        startHandle = await this.getDirHandle(parts, false);
      } catch (err) {
        if (isNotFoundError(err)) return [];
        throw err;
      }
    }

    const entries: FileEntry[] = [];
    await this.walkDirectory(startHandle, prefix, parts.length + 1, entries);
    entries.sort((a, b) => a.path.localeCompare(b.path));
    return entries;
  }

  async readFile(rawPath: string): Promise<string> {
    const parts = splitPath(rawPath);
    if (parts.length === 0) {
      throw new Error("Invalid empty file path.");
    }
    const fileName = parts[parts.length - 1];
    const parentHandle = await this.getDirHandle(parts.slice(0, -1), false);
    const fileHandle = await parentHandle.getFileHandle(fileName, { create: false });
    const file = await fileHandle.getFile();
    return file.text();
  }

  async writeFile(rawPath: string, content: string): Promise<void> {
    const parts = splitPath(rawPath);
    if (parts.length === 0) {
      throw new Error("Invalid empty file path.");
    }
    const fileName = parts[parts.length - 1];
    const parentHandle = await this.getDirHandle(parts.slice(0, -1), true);
    const fileHandle = await parentHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(content);
      await writable.close();
    } catch (err) {
      await writable.abort().catch(() => {});
      throw err;
    }
  }

  async createDir(rawPath: string): Promise<void> {
    const parts = splitPath(rawPath);
    if (parts.length === 0) return;
    await this.getDirHandle(parts, true);
  }

  async deleteEntry(rawPath: string): Promise<void> {
    const parts = splitPath(rawPath);
    if (parts.length === 0) return;
    const name = parts[parts.length - 1];
    try {
      const parentHandle = await this.getDirHandle(parts.slice(0, -1), false);
      await parentHandle.removeEntry(name, { recursive: true });
    } catch (err) {
      if (isNotFoundError(err)) return;
      throw err;
    }
  }

  private async copyDirectoryRecursive(
    sourceDir: FileSystemDirectoryHandle,
    targetDir: FileSystemDirectoryHandle
  ): Promise<void> {
    for await (const [name, handle] of sourceDir.entries()) {
      if (handle.kind === "directory") {
        const nextTarget = await targetDir.getDirectoryHandle(name, { create: true });
        await this.copyDirectoryRecursive(handle as FileSystemDirectoryHandle, nextTarget);
      } else if (handle.kind === "file") {
        const file = await (handle as FileSystemFileHandle).getFile();
        const targetFile = await targetDir.getFileHandle(name, { create: true });
        const writable = await targetFile.createWritable();
        try {
          await writable.write(await file.arrayBuffer());
          await writable.close();
        } catch (err) {
          await writable.abort().catch(() => {});
          throw err;
        }
      }
    }
  }

  async renameEntry(rawOldPath: string, rawNewPath: string): Promise<void> {
    const oldParts = splitPath(rawOldPath);
    const newParts = splitPath(rawNewPath);
    if (oldParts.length === 0 || newParts.length === 0) return;
    if (oldParts.join("/") === newParts.join("/")) return;

    const oldName = oldParts[oldParts.length - 1];
    const newName = newParts[newParts.length - 1];
    const oldParent = await this.getDirHandle(oldParts.slice(0, -1), false);
    const newParent = await this.getDirHandle(newParts.slice(0, -1), true);

    // Try as file first
    try {
      const fileHandle = await oldParent.getFileHandle(oldName, { create: false });
      if (typeof fileHandle.move === "function") {
        try {
          await fileHandle.move(newParent, newName);
          return;
        } catch {
          // Fall through to copy + delete
        }
      }
      const file = await fileHandle.getFile();
      const targetFile = await newParent.getFileHandle(newName, { create: true });
      const writable = await targetFile.createWritable();
      try {
        await writable.write(await file.arrayBuffer());
        await writable.close();
      } catch (err) {
        await writable.abort().catch(() => {});
        throw err;
      }
      await oldParent.removeEntry(oldName);
      return;
    } catch (err) {
      if (!isNotFoundError(err) && !(err instanceof DOMException && err.name === "TypeMismatchError")) {
        throw err;
      }
    }

    // Otherwise handle as directory (copy recursively + delete old)
    const oldDir = await oldParent.getDirectoryHandle(oldName, { create: false });
    const newDir = await newParent.getDirectoryHandle(newName, { create: true });
    await this.copyDirectoryRecursive(oldDir, newDir);
    await oldParent.removeEntry(oldName, { recursive: true });
  }

  private async takeSnapshot(): Promise<Map<string, SnapshotEntry>> {
    const entries = await this.listFiles();
    const map = new Map<string, SnapshotEntry>();
    for (const entry of entries) {
      map.set(entry.path, {
        isDir: entry.isDir,
        modifiedMs: entry.modifiedMs,
        sizeBytes: entry.sizeBytes,
      });
    }
    return map;
  }

  async watch(onEvent: (event: FileChangeEvent) => void): Promise<() => void> {
    let disposed = false;
    let polling = false;
    let prevSnapshot = new Map<string, SnapshotEntry>();

    try {
      prevSnapshot = await this.takeSnapshot();
    } catch {
      // Ignore initial snapshot errors
    }

    const poll = async () => {
      if (disposed || polling) return;
      if (typeof document !== "undefined" && document.hidden) return;
      polling = true;
      try {
        const next = await this.takeSnapshot();
        if (disposed) return;

        for (const [path, meta] of next.entries()) {
          const prev = prevSnapshot.get(path);
          if (!prev) {
            onEvent({ kind: "created", path });
          } else if (
            !meta.isDir &&
            (prev.modifiedMs !== meta.modifiedMs || prev.sizeBytes !== meta.sizeBytes)
          ) {
            onEvent({ kind: "modified", path });
          }
        }

        for (const path of prevSnapshot.keys()) {
          if (!next.has(path)) {
            onEvent({ kind: "deleted", path });
          }
        }

        prevSnapshot = next;
      } catch {
        // Ignore transient disk/sync errors while polling
      } finally {
        polling = false;
      }
    };

    const timer = setInterval(() => {
      void poll();
    }, this.pollIntervalMs);

    const handleVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void poll();
      }
    };
    const handleFocus = () => {
      void poll();
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleFocus);
    }

    return () => {
      disposed = true;
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleFocus);
      }
    };
  }
}
