import { describe, expect, it } from "vitest";
import { LocalStorageAdapter } from "./localStorageAdapter";

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("LocalStorageAdapter", () => {
  it("seeds initial files and persists edits across instances", async () => {
    const storage = createMockStorage();
    const first = new LocalStorageAdapter(
      "demo://harbor-novel",
      {
        "project.yaml": "title: Harbor\n",
        "Chapters/ch-1/2026-12-27_100000.md": "Initial draft",
      },
      storage
    );

    expect(await first.readFile("Chapters/ch-1/2026-12-27_100000.md")).toBe("Initial draft");
    await first.writeFile("Chapters/ch-1/2026-12-27_100000.md", "Edited draft persisted");
    await first.createDir("Notes");

    // Simulate page reload with a brand new adapter instance
    const reloaded = new LocalStorageAdapter(
      "demo://harbor-novel",
      {
        "project.yaml": "title: Harbor\n",
        "Chapters/ch-1/2026-12-27_100000.md": "Initial draft",
      },
      storage
    );

    expect(await reloaded.readFile("Chapters/ch-1/2026-12-27_100000.md")).toBe(
      "Edited draft persisted"
    );
    const entries = await reloaded.listFiles();
    expect(entries.some((e) => e.isDir && e.path === "Notes")).toBe(true);
  });

  it("clears persisted state cleanly", async () => {
    const storage = createMockStorage();
    const adapter = new LocalStorageAdapter(
      "demo://clear-test",
      { "project.yaml": "title: Original\n" },
      storage
    );
    await adapter.writeFile("project.yaml", "title: Changed\n");

    LocalStorageAdapter.clearPersisted("demo://clear-test", storage);

    const fresh = new LocalStorageAdapter(
      "demo://clear-test",
      { "project.yaml": "title: Original\n" },
      storage
    );
    expect(await fresh.readFile("project.yaml")).toBe("title: Original\n");
  });
});
