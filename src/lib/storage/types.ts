export interface FileEntry {
  path: string;
  isDir: boolean;
  modifiedMs: number;
  sizeBytes: number;
}

export interface FileChangeEvent {
  kind: "created" | "modified" | "deleted" | "renamed";
  path: string;
  oldPath?: string;
}

export interface StorageAdapter {
  readonly id: string;
  listFiles(dir?: string): Promise<FileEntry[]>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  createDir(path: string): Promise<void>;
  deleteEntry(path: string): Promise<void>;
  renameEntry(oldPath: string, newPath: string): Promise<void>;
  watch(onEvent: (event: FileChangeEvent) => void): Promise<() => void>;
}
