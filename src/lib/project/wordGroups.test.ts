import { describe, expect, it } from "vitest";
import { MemoryStorageAdapter } from "../storage/memoryAdapter";
import { ProjectService } from "./projectService";
import {
  countWordUsagesInText,
  findWordUsagesAcrossProject,
  parseWordGroups,
  replaceWordAcrossProject,
  replaceWordInText,
  serializeWordGroups,
} from "./wordGroups";

describe("wordGroups", () => {
  it("round-trips word groups YAML cleanly", () => {
    const input = {
      schemaVersion: 1,
      groups: [
        {
          id: "wg-elena",
          name: "Elena",
          description: "Lead navigator",
          words: [
            { term: "Elena", note: "First name" },
            { term: "Vance" },
          ],
        },
      ],
    };

    const reparsed = parseWordGroups(serializeWordGroups(input));
    expect(reparsed.groups).toHaveLength(1);
    expect(reparsed.groups[0].name).toBe("Elena");
    expect(reparsed.groups[0].words).toEqual([
      { term: "Elena", note: "First name" },
      { term: "Vance" },
    ]);
  });

  it("matches whole words only (case-insensitive)", () => {
    const text = "The arm was warm near the harbor alarm. An ARM waved.";
    expect(countWordUsagesInText(text, "arm")).toBe(2);
  });

  it("treats straight and curly apostrophes and quotes as equivalent", () => {
    const text = "Dustin’s coat hung beside Dustin's lantern in the “harbor” inn.";
    expect(countWordUsagesInText(text, "Dustin's")).toBe(2);
    expect(countWordUsagesInText(text, "Dustin’s")).toBe(2);
    expect(countWordUsagesInText(text, '"harbor"')).toBe(1);

    const { text: replaced, replacements } = replaceWordInText(text, "Dustin's", "Clara's");
    expect(replacements).toBe(2);
    expect(replaced).toBe("Clara's coat hung beside Clara's lantern in the “harbor” inn.");
  });

  it("preserves capitalization when replacing words", () => {
    const { text, replacements } = replaceWordInText(
      "Elena met elena while ELENA watched.",
      "elena",
      "clara"
    );
    expect(replacements).toBe(3);
    expect(text).toBe("Clara met clara while CLARA watched.");
  });

  it("uses exact replacement casing when preserveCase is false", () => {
    const { text, replacements } = replaceWordInText(
      "Lamp beside the lamp and LAMP.",
      "lamp",
      "camp",
      false
    );
    expect(replacements).toBe(3);
    expect(text).toBe("camp beside the camp and camp.");
  });

  it("finds and replaces words across project sections while respecting Auto Drafting", async () => {
    const adapter = new MemoryStorageAdapter("test", {
      "project.yaml": [
        "schemaVersion: 1",
        "title: Test Book",
        "autoDrafting: true",
        "folders:",
        "  - name: Chapters",
        "    sections:",
        "      - chapter-1",
      ].join("\n"),
      "Chapters/chapter-1/2026-12-20_090000.md":
        "---\ntitle: Chapter 1\n---\n\nElena stepped onto the pier. Elena smiled.",
    });

    const service = new ProjectService(adapter);
    const index = await service.loadProject();

    const usages = await findWordUsagesAcrossProject(service, index, "Elena");
    expect(usages).toHaveLength(1);
    expect(usages[0].matchCount).toBe(2);

    const replaced = await replaceWordAcrossProject(service, index, "Elena", "Mara", true);
    expect(replaced.sectionsUpdated).toBe(1);
    expect(replaced.totalReplacements).toBe(2);

    const drafts = await service.listSectionDrafts("Chapters/chapter-1");
    expect(drafts).toHaveLength(2);
    const latest = await service.readSectionDraft("Chapters/chapter-1");
    expect(latest.document.body).toBe("Mara stepped onto the pier. Mara smiled.");
  });
});
