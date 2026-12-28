import { describe, expect, it } from "vitest";
import { MemoryStorageAdapter } from "../storage/memoryAdapter";
import { ProjectService } from "./projectService";
import {
  normalizeSectionStatus,
  parseDraftDocument,
  serializeDraftDocument,
} from "./projectSchema";

describe("ProjectService & Auto Drafting", () => {
  it("loads a flat 2-level hierarchy and ignores deeper nested folders", async () => {
    const adapter = new MemoryStorageAdapter("test", {
      "project.yaml": [
        "schemaVersion: 1",
        "title: The Harbor",
        "autoDrafting: true",
        "folders:",
        "  - name: Manuscript",
        "    sections:",
        "      - 01-arrival",
      ].join("\n"),
      "Manuscript/01-arrival/2026-12-20_090000.md":
        "---\ntitle: The Arrival\nstatus: draft\n---\n\nOld text.",
      "Manuscript/01-arrival/2026-12-22_140000.md":
        "---\ntitle: The Arrival\nstatus: revision\n---\n\nUpdated harbor scene with five words.",
      "Manuscript/01-arrival/nested/ignored.md": "Should be ignored",
      "Characters/elena/2026-12-21_100000.md": "Elena is a navigator.",
      ".assets/cover.png": "binary",
    });

    const service = new ProjectService(adapter);
    const index = await service.loadProject();

    expect(index.manifest.title).toBe("The Harbor");
    expect(index.folders.map((f) => f.name)).toEqual(["Manuscript", "Characters"]);
    expect(index.folders[0].sections).toHaveLength(1);
    expect(index.folders[0].sections[0].title).toBe("The Arrival");
    expect(index.folders[0].sections[0].status).toBe("revision");
    expect(index.folders[0].sections[0].draftCount).toBe(2);
    expect(index.folders[0].sections[0].latestDraft).toBe("2026-12-22_140000.md");
    expect(index.folders[0].sections[0].wordCount).toBe(6);

    // Discovered folder without manifest entry still loads cleanly; missing title stays empty
    expect(index.folders[1].sections[0].title).toBe("");
    expect(index.folders[1].sections[0].wordCount).toBe(4);
  });

  it("Auto Drafting ON: copy-on-first-edit forks once per session and resets on session clear", async () => {
    const adapter = new MemoryStorageAdapter("test", {
      "Manuscript/01-arrival/2026-12-20_090000.md":
        "---\ntitle: The Arrival\n---\n\nOriginal paragraph.",
    });

    const service = new ProjectService(adapter);

    // Opening / reading must NOT create any new draft
    const loaded = await service.readSectionDraft("Manuscript/01-arrival");
    expect(loaded.allDrafts).toEqual(["2026-12-20_090000.md"]);

    // First edit in Session 1 forks a new timestamped draft
    const t1 = new Date(2026, 11, 24, 10, 15, 0);
    const save1 = await service.saveSectionEdit(
      "Manuscript/01-arrival",
      { title: "The Arrival" },
      "First edit in session 1.",
      true,
      t1
    );
    expect(save1.isNewDraft).toBe(true);
    expect(save1.draftFile).toBe("2026-12-24_101500.md");

    // Second edit in Session 1 stays on the SAME draft file
    const t2 = new Date(2026, 11, 24, 10, 20, 0);
    const save2 = await service.saveSectionEdit(
      "Manuscript/01-arrival",
      { title: "The Arrival" },
      "Second edit in session 1.",
      true,
      t2
    );
    expect(save2.isNewDraft).toBe(false);
    expect(save2.draftFile).toBe("2026-12-24_101500.md");

    const draftsAfterSession1 = await service.listSectionDrafts("Manuscript/01-arrival");
    expect(draftsAfterSession1).toEqual(["2026-12-20_090000.md", "2026-12-24_101500.md"]);

    // Original draft remains intact
    const orig = await adapter.readFile("Manuscript/01-arrival/2026-12-20_090000.md");
    expect(orig).toContain("Original paragraph.");

    // Resetting session (app restart or project switch) forks a new draft on next edit
    service.resetSession();
    const t3 = new Date(2026, 11, 25, 8, 0, 0);
    const save3 = await service.saveSectionEdit(
      "Manuscript/01-arrival",
      { title: "The Arrival" },
      "Session 2 rewrite.",
      true,
      t3
    );
    expect(save3.isNewDraft).toBe(true);
    expect(save3.draftFile).toBe("2026-12-25_080000.md");
  });

  it("Auto Drafting OFF: edits save in-place and manual draft still creates a snapshot", async () => {
    const adapter = new MemoryStorageAdapter("test", {
      "Notes/world/2026-12-20_090000.md": "---\ntitle: World\n---\n\nInitial notes.",
    });
    const service = new ProjectService(adapter);

    const save1 = await service.saveSectionEdit(
      "Notes/world",
      { title: "World" },
      "Edited in place.",
      false,
      new Date(2026, 11, 24, 12, 0, 0)
    );
    expect(save1.isNewDraft).toBe(false);
    expect(save1.draftFile).toBe("2026-12-20_090000.md");

    // Manual snapshot works even when Auto Drafting is off
    const manual = await service.createManualDraft(
      "Notes/world",
      { title: "World" },
      "Manual snapshot.",
      new Date(2026, 11, 24, 12, 5, 0)
    );
    expect(manual.draftFile).toBe("2026-12-24_120500.md");
    expect(await service.listSectionDrafts("Notes/world")).toEqual([
      "2026-12-20_090000.md",
      "2026-12-24_120500.md",
    ]);
  });

  it("preserves unknown YAML frontmatter fields during round-trip", () => {
    const raw = "---\ntitle: Scene 1\ncustomTag: mystery\npov: Elena\n---\n\nHello world.";
    const parsed = parseDraftDocument(raw);
    expect(parsed.frontmatter.customTag).toBe("mystery");
    expect(parsed.frontmatter.pov).toBe("Elena");

    const serialized = serializeDraftDocument(
      { ...parsed.frontmatter, status: "revision" },
      parsed.body
    );
    const reparsed = parseDraftDocument(serialized);
    expect(reparsed.frontmatter.customTag).toBe("mystery");
    expect(reparsed.frontmatter.pov).toBe("Elena");
    expect(reparsed.frontmatter.status).toBe("revision");
    expect(reparsed.body).toBe("Hello world.");
  });

  it("normalizes legacy and current section statuses", () => {
    expect(normalizeSectionStatus("idea")).toBe("concept");
    expect(normalizeSectionStatus("concept")).toBe("concept");
    expect(normalizeSectionStatus("outline")).toBe("outline");
    expect(normalizeSectionStatus("draft")).toBe("draft");
    expect(normalizeSectionStatus("revised")).toBe("revision");
    expect(normalizeSectionStatus("revision")).toBe("revision");
    expect(normalizeSectionStatus("final")).toBe("finished");
    expect(normalizeSectionStatus("finished")).toBe("finished");
  });

  it("tracks self-write fingerprints accurately", async () => {
    const adapter = new MemoryStorageAdapter("test", {
      "Drafts/intro/2026-12-24_100000.md": "Start",
    });
    const service = new ProjectService(adapter);

    const res = await service.saveSectionEdit(
      "Drafts/intro",
      { title: "Intro" },
      "Updated body",
      false
    );
    const onDisk = await adapter.readFile(res.draftPath);
    expect(service.isSelfWrite(res.draftPath, onDisk)).toBe(true);
    expect(service.isSelfWrite(res.draftPath, onDisk + " external change")).toBe(false);
  });

  it("deletes historical drafts cleanly, refuses deleting the latest, and rejects unsafe filenames", async () => {
    const adapter = new MemoryStorageAdapter("test", {
      "Chapters/ch-1/2026-12-20_090000.md": "First draft",
      "Chapters/ch-1/2026-12-21_100000.md": "Second draft",
    });
    const service = new ProjectService(adapter);

    // Deleting the latest draft must be rejected
    await expect(service.deleteDraft("Chapters/ch-1", "2026-12-21_100000.md")).rejects.toThrow(
      /latest/i
    );
    expect(await adapter.readFile("Chapters/ch-1/2026-12-21_100000.md")).toBe("Second draft");

    // Deleting a historical draft succeeds
    const { remainingDrafts } = await service.deleteDraft("Chapters/ch-1", "2026-12-20_090000.md");
    expect(remainingDrafts).toEqual(["2026-12-21_100000.md"]);
    await expect(adapter.readFile("Chapters/ch-1/2026-12-20_090000.md")).rejects.toThrow();

    await expect(service.deleteDraft("Chapters/ch-1", "../secret.md")).rejects.toThrow();
    await expect(service.deleteDraft("Chapters/ch-1", "sub/file.md")).rejects.toThrow();
    await expect(service.deleteDraft("Chapters/ch-1", "not-markdown.txt")).rejects.toThrow();
  });
});
