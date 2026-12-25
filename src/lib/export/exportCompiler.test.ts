import { describe, expect, it } from "vitest";
import {
  compileProjectToHtml,
  extractDraftDate,
  markdownBodyToHtml,
  selectDraftForCutoff,
} from "./exportCompiler";
import { createDefaultManifest } from "../project/projectSchema";

describe("exportCompiler", () => {
  it("extracts YYYY-MM-DD from timestamped draft filenames", () => {
    expect(extractDraftDate("2026-12-24_143012.md")).toBe("2026-12-24");
    expect(extractDraftDate("2026-01-05_080000-2.md")).toBe("2026-01-05");
    expect(extractDraftDate("notes.md")).toBeNull();
  });

  it("selects the latest draft on or before the cutoff date (inclusive)", () => {
    const drafts = [
      "2026-12-20_090000.md",
      "2026-12-22_080000.md",
      "2026-12-22_193000.md",
      "2026-12-24_100000.md",
    ];

    expect(selectDraftForCutoff(drafts, "2026-12-22")).toBe("2026-12-22_193000.md");
    expect(selectDraftForCutoff(drafts, "2026-12-23")).toBe("2026-12-22_193000.md");
    expect(selectDraftForCutoff(drafts, "2026-12-24")).toBe("2026-12-24_100000.md");
    expect(selectDraftForCutoff(drafts, "2026-12-19")).toBeNull();
  });

  it("renders inline markdown and preserves safe inline font spans", () => {
    const html = markdownBodyToHtml(
      'Hello **bold** and *italic* with <span style="font-size: 24px">big</span> text.'
    );
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain('<span style="font-size: 24px">big</span>');
  });

  it("strips unsafe CSS values from inline font spans", () => {
    const html = markdownBodyToHtml(
      '<span style="font-family: url(https://evil.example/x); font-size: 999px">safe</span>'
    );
    expect(html).not.toContain("url(");
    expect(html).not.toContain("999px");
    expect(html).toContain("safe");
  });

  it("converts manual page breaks for HTML preview and PDF print", () => {
    const html = markdownBodyToHtml(
      'Before break.\n\n<div data-page-break="" class="page-break"></div>\n\nAfter break.'
    );
    expect(html).toContain('<div class="manual-page-break"');
    expect(html).toContain("Before break.");
    expect(html).toContain("After break.");
  });

  it("converts multi-line tiptap-markdown page breaks without leaking raw HTML", () => {
    const html = markdownBodyToHtml(
      'Before break.\n\n<div data-page-break="" class="page-break">\n\n</div>\n\nTesting out page break'
    );
    expect(html).toContain('<div class="manual-page-break"');
    expect(html).not.toContain("data-page-break");
    expect(html).not.toContain("&lt;div");
    expect(html).not.toContain("&lt;/div&gt;");
    expect(html).toContain("Before break.");
    expect(html).toContain("Testing out page break");
  });

  it("compiles a standalone HTML snapshot with title, author, and headings", () => {
    const manifest = createDefaultManifest("The Fog", "Scalzi");
    const html = compileProjectToHtml(
      manifest,
      [
        {
          sectionId: "Chapters/chapter-1",
          folderName: "Chapters",
          heading: "Chapter 1",
          subheading: "The Arrival",
          draftFile: "2026-12-22_100000.md",
          bodyMarkdown: "It was a foggy evening.",
        },
      ],
      {
        format: "html",
        cutoffDate: "2026-12-22",
        includeHeadings: true,
        includeSubheadings: true,
        pageBreaks: true,
        includeTitlePage: true,
      }
    );

    expect(html).toContain("<title>The Fog</title>");
    expect(html).toContain("Scalzi");
    expect(html).toContain("Chapter 1");
    expect(html).toContain("The Arrival");
    expect(html).toContain("It was a foggy evening.");
  });
});
