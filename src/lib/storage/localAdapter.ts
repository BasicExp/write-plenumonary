import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { FileChangeEvent, FileEntry, StorageAdapter } from "./types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export class LocalFilesystemAdapter implements StorageAdapter {
  readonly id: string;

  constructor(projectRoot: string) {
    this.id = `local:${projectRoot}`;
  }

  static async openProject(
    rootPath: string,
    options?: { createIfMissing?: boolean }
  ): Promise<{ root: string; adapter: LocalFilesystemAdapter }> {
    const resolvedRoot = await invoke<string>("open_project", {
      rootPath,
      createIfMissing: options?.createIfMissing ?? false,
    });
    return {
      root: resolvedRoot,
      adapter: new LocalFilesystemAdapter(resolvedRoot),
    };
  }

  static async closeProject(): Promise<void> {
    await invoke("close_project");
  }

  async listFiles(dir?: string): Promise<FileEntry[]> {
    return invoke<FileEntry[]>("list_files", { dir: dir ?? null });
  }

  async readFile(path: string): Promise<string> {
    return invoke<string>("read_file", { path });
  }

  async writeFile(path: string, content: string): Promise<void> {
    await invoke("write_file", { path, content });
  }

  async createDir(path: string): Promise<void> {
    await invoke("create_dir", { path });
  }

  async deleteEntry(path: string): Promise<void> {
    await invoke("delete_entry", { path });
  }

  async renameEntry(oldPath: string, newPath: string): Promise<void> {
    await invoke("rename_entry", { oldPath, newPath });
  }

  async watch(onEvent: (event: FileChangeEvent) => void): Promise<() => void> {
    const unlisten = await listen<FileChangeEvent>("project-fs-change", (event) => {
      onEvent(event.payload);
    });
    return unlisten;
  }
}
