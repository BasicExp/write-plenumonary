const DB_NAME = "plenumonary.fsa.v1";
const STORE_NAME = "handles";
const DB_VERSION = 1;

export const FSA_URI_PREFIX = "fsa://";

export function isFsaPath(path: string): boolean {
  return path.startsWith(FSA_URI_PREFIX);
}

export function createFsaProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${FSA_URI_PREFIX}${crypto.randomUUID()}`;
  }
  return `${FSA_URI_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.showDirectoryPicker === "function" &&
    typeof indexedDB !== "undefined"
  );
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

export async function saveDirectoryHandle(
  id: string,
  handle: FileSystemDirectoryHandle
): Promise<void> {
  const db = await openHandleDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(handle, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save directory handle."));
    });
  } finally {
    db.close();
  }
}

export async function getDirectoryHandle(id: string): Promise<FileSystemDirectoryHandle | null> {
  const db = await openHandleDb();
  try {
    return await new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const result = req.result;
        resolve(result ? (result as FileSystemDirectoryHandle) : null);
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to read directory handle."));
    });
  } finally {
    db.close();
  }
}

export async function deleteDirectoryHandle(id: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openHandleDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Failed to delete directory handle."));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function queryHandlePermission(
  handle: FileSystemDirectoryHandle,
  mode: FileSystemPermissionMode = "readwrite"
): Promise<PermissionState> {
  if (typeof handle.queryPermission !== "function") {
    return "granted";
  }
  return handle.queryPermission({ mode });
}

export async function requestHandlePermission(
  handle: FileSystemDirectoryHandle,
  mode: FileSystemPermissionMode = "readwrite"
): Promise<PermissionState> {
  if (typeof handle.requestPermission !== "function") {
    return "granted";
  }
  return handle.requestPermission({ mode });
}

/**
 * Verifies that a directory handle still exists on disk and is readable.
 * Throws if the folder was moved or deleted (`NotFoundError`).
 */
export async function verifyDirectoryHandleExists(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  try {
    const iter = handle.entries();
    await iter.next();
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "NotFoundError") {
      return false;
    }
    throw err;
  }
}
