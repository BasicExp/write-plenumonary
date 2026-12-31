import { describe, expect, it } from "vitest";
import {
  collectSkippedReleaseNotes,
  compareSemver,
  extractWhatsNewFromGitHubBody,
  parseInlineReleaseNote,
  parseReleaseNotes,
} from "./releaseNotes";

describe("releaseNotes", () => {
  it("parses headings, bullet lists, and paragraphs while stripping top-level H1", () => {
    const raw = `# Release Notes

### Highlights

- **Revision mode**: Highlight text and add notes.
- Typewriter mode preserves cursor position.

Enjoy writing!`;

    expect(parseReleaseNotes(raw)).toEqual([
      { type: "heading", text: "Highlights" },
      {
        type: "list",
        items: [
          "**Revision mode**: Highlight text and add notes.",
          "Typewriter mode preserves cursor position.",
        ],
      },
      { type: "paragraph", text: "Enjoy writing!" },
    ]);
  });

  it("returns an empty list for empty or missing notes", () => {
    expect(parseReleaseNotes("")).toEqual([]);
    expect(parseReleaseNotes("   \n# Release Notes\n")).toEqual([]);
    expect(parseReleaseNotes(undefined)).toEqual([]);
  });

  it("tokenizes inline bold, italic, and code segments", () => {
    expect(
      parseInlineReleaseNote("Added **Revisions** for *Revision* status via `Ctrl+Enter`.")
    ).toEqual([
      { type: "text", text: "Added " },
      { type: "bold", text: "Revisions" },
      { type: "text", text: " for " },
      { type: "italic", text: "Revision" },
      { type: "text", text: " status via " },
      { type: "code", text: "Ctrl+Enter" },
      { type: "text", text: "." },
    ]);
  });

  it("compares semver versions numerically", () => {
    expect(compareSemver("v0.2.10", "v0.2.2")).toBeGreaterThan(0);
    expect(compareSemver("0.2.3", "v0.2.3")).toBe(0);
    expect(compareSemver("0.2.1", "0.3.0")).toBeLessThan(0);
  });

  it("extracts only the What's New section from GitHub release bodies", () => {
    const body = `Automated desktop build of **You Are Write** (v0.2.12).

### What's New

- **Feature A**: Does something great.
- **Bugfix B**: Fixed an edge case.

### Downloads

| Platform | Installer |
| --- | --- |`;

    expect(extractWhatsNewFromGitHubBody(body)).toBe(
      "- **Feature A**: Does something great.\n- **Bugfix B**: Fixed an edge case."
    );
  });

  it("collects release notes for all skipped versions newest-first and ignores older/draft/prerelease", () => {
    const releases = [
      { tag_name: "v0.2.13", body: "### What's New\n\n- Future version", draft: false },
      { tag_name: "v0.2.12", body: "### What's New\n\n- Latest feature\n\n### Downloads\n..." },
      { tag_name: "v0.2.11", body: "### What's New\n\n- Draft release", draft: true },
      { tag_name: "v0.2.10", body: "### What's New\n\n- Skipped version note\n\n### Downloads\n..." },
      { tag_name: "v0.2.9", body: "### What's New\n\n- Current version note" },
      { tag_name: "v0.2.8", body: "### What's New\n\n- Older version note" },
    ];

    const collected = collectSkippedReleaseNotes(releases, "0.2.9", "0.2.12");
    expect(collected.map((c) => c.version)).toEqual(["0.2.12", "0.2.10"]);
    expect(collected[0].blocks).toEqual([{ type: "list", items: ["Latest feature"] }]);
    expect(collected[1].blocks).toEqual([{ type: "list", items: ["Skipped version note"] }]);
  });

  it("falls back to latest.json body if GitHub releases list does not contain target version", () => {
    const collected = collectSkippedReleaseNotes([], "0.2.9", "0.2.12", "- Fallback note");
    expect(collected).toEqual([
      { version: "0.2.12", blocks: [{ type: "list", items: ["Fallback note"] }] },
    ]);
  });
});
