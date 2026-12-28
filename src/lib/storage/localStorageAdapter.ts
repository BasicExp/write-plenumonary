import { MemoryStorageAdapter } from "./memoryAdapter";
import type { FileChangeEvent, FileEntry, StorageAdapter } from "./types";

interface PersistedDemoState {
  files: Record<string, string>;
  dirs: string[];
}

function getStorageKey(id: string): string {
  return `plenumonary.demoStorage.v1.${id}`;
}

function readPersistedState(
  storageKey: string,
  storage?: Storage
): PersistedDemoState | null {
  const target = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!target) return null;
  try {
    const raw = target.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedDemoState>;
    if (!parsed || typeof parsed !== "object" || !parsed.files || typeof parsed.files !== "object") {
      return null;
    }
    const files: Record<string, string> = Object.create(null);
    for (const [k, v] of Object.entries(parsed.files)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (typeof v === "string") files[k] = v;
    }
    const dirs = Array.isArray(parsed.dirs)
      ? parsed.dirs.filter((d): d is string => typeof d === "string")
      : [];
    return { files, dirs };
  } catch {
    return null;
  }
}

/**
 * Browser localStorage-backed adapter used for Demo Mode ("Try Demo").
 * Hydrates from localStorage if available; otherwise seeds from `initialFiles`.
 * All mutations persist automatically to localStorage so edits survive refreshes.
 */
export class LocalStorageAdapter implements StorageAdapter {
  readonly id: string;
  private readonly storageKey: string;
  private readonly backing: MemoryStorageAdapter;
  private readonly storage?: Storage;

  constructor(
    id: string,
    initialFiles?: Record<string, string>,
    storage?: Storage
  ) {
    this.id = id;
    this.storageKey = getStorageKey(id);
    this.storage = storage;

    const persisted = readPersistedState(this.storageKey, storage);
    if (persisted) {
      this.backing = new MemoryStorageAdapter(id, persisted.files);
      for (const dir of persisted.dirs) {
        void this.backing.createDir(dir);
      }
    } else {
      this.backing = new MemoryStorageAdapter(id, initialFiles);
      void this.persist();
    }
  }

  private async persist(): Promise<void> {
    const target =
      this.storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return;
    try {
      const entries = await this.backing.listFiles();
      const files: Record<string, string> = {};
      const dirs: string[] = [];
      for (const entry of entries) {
        if (entry.isDir) {
          dirs.push(entry.path);
        } else {
          files[entry.path] = await this.backing.readFile(entry.path);
        }
      }
      const payload: PersistedDemoState = { files, dirs };
      target.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or serialization errors
    }
  }

  static clearPersisted(id: string, storage?: Storage): void {
    const target = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return;
    try {
      target.removeItem(getStorageKey(id));
    } catch {
      // Ignore storage errors
    }
  }

  listFiles(dir?: string): Promise<FileEntry[]> {
    return this.backing.listFiles(dir);
  }

  readFile(path: string): Promise<string> {
    return this.backing.readFile(path);
  }

  async writeFile(path: string, content: string): Promise<void> {
    await this.backing.writeFile(path, content);
    await this.persist();
  }

  async createDir(path: string): Promise<void> {
    await this.backing.createDir(path);
    await this.persist();
  }

  async deleteEntry(path: string): Promise<void> {
    await this.backing.deleteEntry(path);
    await this.persist();
  }

  async renameEntry(oldPath: string, newPath: string): Promise<void> {
    await this.backing.renameEntry(oldPath, newPath);
    await this.persist();
  }

  watch(onEvent: (event: FileChangeEvent) => void): Promise<() => void> {
    return this.backing.watch(onEvent);
  }
}
