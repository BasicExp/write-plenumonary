import { describe, expect, it } from "vitest";
import {
  DEFAULT_EDITOR_TOOLBAR,
  DEFAULT_HIGHLIGHT_COLOR,
  normalizeEditorToolbar,
  normalizeHighlightColor,
  parseDraftDocument,
  parseProjectManifest,
  serializeDraftDocument,
} from "./projectSchema";
import {
  applyGlobalDefaultsToManifest,
  getDefaultGlobalSettings,
  parseGlobalSettingsYaml,
  serializeGlobalSettingsYaml,
} from "./globalSettings";
import {
  extractHighlightsFromMarkdown,
  normalizeHighlightComments,
} from "./highlights";
import { countWords } from "./wordCount";
import { markdownBodyToHtml } from "../export/exportCompiler";

describe("highlights & revision settings", () => {
  it("keeps revision toolbar option off by default and supports legacy highlight flag", () => {
    expect(DEFAULT_EDITOR_TOOLBAR.revision).toBe(false);
    expect(normalizeEditorToolbar({}).revision).toBe(false);
    expect(normalizeEditorToolbar({ revision: true }).revision).toBe(true);
    expect(normalizeEditorToolbar({ highlight: true }).revision).toBe(true);
  });

  it("normalizes and persists defaultHighlightColor in project and global settings", () => {
    expect(DEFAULT_HIGHLIGHT_COLOR).toBe("yellow");
    expect(normalizeHighlightColor("blue")).toBe("blue");
    expect(normalizeHighlightColor("invalid")).toBe("yellow");

    const globalDefaults = getDefaultGlobalSettings();
    expect(globalDefaults.defaultHighlightColor).toBe("yellow");
    expect(globalDefaults.toolbar.revision).toBe(false);

    const yamlText = serializeGlobalSettingsYaml({
      ...globalDefaults,
      defaultHighlightColor: "pink",
      toolbar: { ...globalDefaults.toolbar, revision: true },
    });
    const parsedGlobal = parseGlobalSettingsYaml(yamlText, "/tmp/settings.yaml");
    expect(parsedGlobal?.defaultHighlightColor).toBe("pink");
    expect(parsedGlobal?.toolbar.revision).toBe(true);

    const manifest = applyGlobalDefaultsToManifest(
      parseProjectManifest("title: Test\nfolders: []\n"),
      parsedGlobal!
    );
    expect(manifest.defaultHighlightColor).toBe("pink");
    expect(manifest.toolbar?.revision).toBe(true);
  });

  it("extracts highlight regions with colors in document order from markdown", () => {
    const md =
      'First <mark data-highlight-id="hl-1" data-highlight-color="green">alpha beta</mark> and <mark data-highlight-id="hl-2">**gamma**</mark>.';
    expect(extractHighlightsFromMarkdown(md)).toEqual([
      { id: "hl-1", text: "alpha beta", color: "green" },
      { id: "hl-2", text: "gamma", color: "yellow" },
    ]);
  });

  it("enforces a single comment per highlight and round-trips in draft frontmatter", () => {
    const serialized = serializeDraftDocument(
      {
        title: "Chapter 1",
        highlightComments: [
          {
            id: "hc-1",
            highlightId: "hl-1",
            text: "First draft note",
          },
          {
            id: "hc-2",
            highlightId: "hl-1",
            text: "Updated single comment",
            createdAt: "2026-12-31T12:00:00.000Z",
          },
        ],
      },
      'Some <mark data-highlight-id="hl-1" data-highlight-color="blue">highlighted text</mark>.'
    );

    const parsed = parseDraftDocument(serialized);
    expect(normalizeHighlightComments(parsed.frontmatter.highlightComments)).toEqual([
      {
        id: "hc-2",
        highlightId: "hl-1",
        text: "Updated single comment",
        createdAt: "2026-12-31T12:00:00.000Z",
      },
    ]);

    const emptySerialized = serializeDraftDocument({ highlightComments: [] }, "Plain body");
    expect(emptySerialized).toBe("Plain body");
  });

  it("does not count mark HTML tags as words", () => {
    expect(
      countWords(
        'Hello <mark data-highlight-id="hl-123" data-highlight-color="orange">brave new</mark> world.'
      )
    ).toBe(4);
  });

  it("unwraps mark tags cleanly when exporting to HTML", () => {
    const html = markdownBodyToHtml(
      'She saw a <mark data-highlight-id="hl-1" data-highlight-color="purple">**bright** lantern</mark>.'
    );
    expect(html).toBe("<p>She saw a <strong>bright</strong> lantern.</p>");
  });
});
