import { FONT_PRESETS } from "../project/googleFonts";
import {
  DEFAULT_TAB_SIZE,
  normalizeTypography,
  type ProjectManifest,
  type TypographySettings,
} from "../project/projectSchema";
import type { LoadedDraft } from "../project/projectService";
import { sortDraftFileNames } from "../project/autoDrafting";

export type ExportFormat = "html" | "pdf";

export interface ExportOptions {
  format: ExportFormat;
  cutoffDate: string; // YYYY-MM-DD, inclusive
  includeHeadings: boolean;
  includeSubheadings: boolean;
  pageBreaks: boolean;
  includeTitlePage: boolean;
}

export interface CompiledSection {
  sectionId: string;
  folderName: string;
  heading: string;
  subheading: string;
  draftFile: string;
  bodyMarkdown: string;
}

export function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Extracts `YYYY-MM-DD` from timestamped draft filenames like `2026-12-24_143012.md`.
 */
export function extractDraftDate(fileName: string): string | null {
  const match = fileName.match(/^(\d{4}-\d{2}-\d{2})(?:[_-]|$)/);
  return match ? match[1] : null;
}

/**
 * Returns the latest draft filename on or before `cutoffDate` (inclusive).
 * Returns `null` if every draft in the section is strictly after `cutoffDate`.
 */
export function selectDraftForCutoff(draftFiles: string[], cutoffDate: string): string | null {
  const sorted = sortDraftFileNames(draftFiles);
  if (sorted.length === 0) return null;

  const eligible = sorted.filter((file) => {
    const date = extractDraftDate(file);
    // If a file doesn't follow the timestamp convention, include it safely.
    if (!date) return true;
    return date <= cutoffDate;
  });

  return eligible.length > 0 ? eligible[eligible.length - 1] : null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeCssFontFamily(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (/url\s*\(|[<>{};\\`]/i.test(trimmed)) return null;
  if (!/^[a-zA-Z0-9\s,"'-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeCssFontSize(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(\d{1,2})px$/i);
  if (!match) return null;
  const n = Number.parseInt(match[1], 10);
  if (!Number.isFinite(n) || n < 10 || n > 72) return null;
  return `${n}px`;
}

/**
 * Converts inline Markdown (bold, italic, inline code, and safe inline font spans)
 * into clean HTML.
 */
function renderInlineMarkdown(line: string): string {
  // Unwrap inline <mark ...>...</mark> highlight tags so exported manuscripts stay clean
  const withoutMarks = line.replace(/<\/?mark(?:\s+[^>]*)?>/gi, "");

  // Preserve safe <span style="...">...</span> tags produced by our inline font picker
  const tokens: string[] = [];
  const withPlaceholders = withoutMarks.replace(
    /<span\s+style="([^"]*)"\s*>([\s\S]*?)<\/span>/gi,
    (_full, styleAttr: string, inner: string) => {
      const safeParts: string[] = [];
      for (const rawPart of styleAttr.split(";")) {
        const colonIdx = rawPart.indexOf(":");
        if (colonIdx === -1) continue;
        const prop = rawPart.slice(0, colonIdx).trim().toLowerCase();
        const val = rawPart.slice(colonIdx + 1).trim();
        if (prop === "font-family") {
          const safe = sanitizeCssFontFamily(val);
          if (safe) safeParts.push(`font-family: ${safe}`);
        } else if (prop === "font-size") {
          const safe = sanitizeCssFontSize(val);
          if (safe) safeParts.push(`font-size: ${safe}`);
        }
      }
      const idx = tokens.length;
      const escapedInner = renderInlineMarkdown(inner);
      if (safeParts.length === 0) {
        tokens.push(escapedInner);
      } else {
        tokens.push(`<span style="${escapeHtml(safeParts.join("; "))}">${escapedInner}</span>`);
      }
      return `\u0000SPAN${idx}\u0000`;
    }
  );

  let html = escapeHtml(withPlaceholders);

  // Bold + italic
  html = html.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  html = html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");
  html = html.replace(/(?<!_)_([^_]+)_(?!_)/g, "<em>$1</em>");
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");

  // Restore preserved font spans
  html = html.replace(/\u0000SPAN(\d+)\u0000/g, (_m, i) => tokens[Number(i)] ?? "");
  return html;
}

export function markdownBodyToHtml(markdown: string): string {
  const normalized = markdown
    .replace(/\r\n/g, "\n")
    .replace(
      /<div\b[^>]*(?:data-page-break|class="[^"]*page-break[^"]*")[^>]*>\s*<\/div>/gi,
      '\n\n<div data-page-break="" class="page-break"></div>\n\n'
    );
  const lines = normalized.split("\n");
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let inQuote = false;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const content = paragraphLines.map((l) => renderInlineMarkdown(l)).join("<br />\n");
    out.push(`<p>${content}</p>`);
    paragraphLines = [];
  };

  const closeLists = () => {
    if (inUl) {
      out.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      out.push("</ol>");
      inOl = false;
    }
  };

  const closeQuote = () => {
    if (inQuote) {
      flushParagraph();
      out.push("</blockquote>");
      inQuote = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      closeLists();
      closeQuote();
      continue;
    }

    if (/^<div\b[^>]*(?:data-page-break|class="[^"]*page-break[^"]*")[^>]*>\s*<\/div>$/i.test(trimmed)) {
      flushParagraph();
      closeLists();
      closeQuote();
      out.push('<div class="manual-page-break" aria-label="Page Break"></div>');
      continue;
    }

    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      flushParagraph();
      closeLists();
      closeQuote();
      out.push("<hr />");
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      closeLists();
      closeQuote();
      const level = headingMatch[1].length;
      out.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    const quoteMatch = rawLine.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      closeLists();
      if (!inQuote) {
        out.push("<blockquote>");
        inQuote = true;
      }
      paragraphLines.push(quoteMatch[1]);
      continue;
    } else if (inQuote) {
      closeQuote();
    }

    const ulMatch = rawLine.match(/^\s*[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        out.push("<ul>");
        inUl = true;
      }
      out.push(`<li>${renderInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = rawLine.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        out.push("<ol>");
        inOl = true;
      }
      out.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    paragraphLines.push(rawLine);
  }

  flushParagraph();
  closeLists();
  closeQuote();
  return out.join("\n");
}

function collectGoogleFontLinks(typography: TypographySettings, sections: CompiledSection[]): string {
  const needed = new Set<string>();
  const checkStack = (stack: string) => {
    const preset = FONT_PRESETS.find((p) => p.stack === stack && p.googleFamily);
    if (preset?.googleFamily) needed.add(preset.googleFamily);
  };

  checkStack(typography.h1.fontFamily);
  checkStack(typography.h2.fontFamily);
  checkStack(typography.h3.fontFamily);
  checkStack(typography.body.fontFamily);

  for (const sec of sections) {
    const matches = sec.bodyMarkdown.matchAll(/font-family:\s*([^;"]+)/gi);
    for (const m of matches) {
      const value = m[1].trim();
      for (const preset of FONT_PRESETS) {
        if (preset.googleFamily && value.includes(preset.label)) {
          needed.add(preset.googleFamily);
        }
      }
    }
  }

  return Array.from(needed)
    .map(
      (family) =>
        `  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${family}&display=swap" />`
    )
    .join("\n");
}

export function buildCompiledSection(loaded: LoadedDraft): CompiledSection {
  return {
    sectionId: loaded.sectionId,
    folderName: loaded.sectionId.split("/")[0] ?? "",
    heading: typeof loaded.document.frontmatter.title === "string" ? loaded.document.frontmatter.title.trim() : "",
    subheading:
      typeof loaded.document.frontmatter.subheading === "string"
        ? loaded.document.frontmatter.subheading.trim()
        : "",
    draftFile: loaded.draftFile,
    bodyMarkdown: loaded.document.body,
  };
}

export function compileProjectToHtml(
  manifest: ProjectManifest,
  sections: CompiledSection[],
  options: ExportOptions
): string {
  const typography = normalizeTypography(manifest.typography);
  const tabSize = Math.min(16, Math.max(2, Math.round(Number(manifest.tabSize) || DEFAULT_TAB_SIZE)));
  const googleLinks = collectGoogleFontLinks(typography, sections);
  const isSnapshot = options.cutoffDate < getTodayLocalDate();

  const titlePageHtml = options.includeTitlePage
    ? `  <section class="title-page">
    <h1 class="book-title">${escapeHtml(manifest.title)}</h1>
    ${manifest.author ? `<p class="book-author">${escapeHtml(manifest.author)}</p>` : ""}
    ${isSnapshot ? `<p class="snapshot-note">Snapshot as of ${escapeHtml(options.cutoffDate)}</p>` : ""}
  </section>\n`
    : "";

  const sectionsHtml = sections
    .map((sec, idx) => {
      const cls =
        options.pageBreaks && (idx > 0 || options.includeTitlePage)
          ? "manuscript-section page-break"
          : "manuscript-section";
      const headerHtml =
        (options.includeHeadings && sec.heading) || (options.includeSubheadings && sec.subheading)
          ? `    <header class="section-header">
      ${options.includeHeadings && sec.heading ? `<h1 class="section-heading">${escapeHtml(sec.heading)}</h1>` : ""}
      ${options.includeSubheadings && sec.subheading ? `<p class="section-subheading">${escapeHtml(sec.subheading)}</p>` : ""}
    </header>\n`
          : "";
      const bodyHtml = markdownBodyToHtml(sec.bodyMarkdown);
      return `  <article class="${cls}">\n${headerHtml}    <div class="section-body">\n${bodyHtml}\n    </div>\n  </article>`;
    })
    .join("\n\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(manifest.title)}</title>
${googleLinks}
  <style>
    :root {
      --body-font: ${sanitizeCssFontFamily(typography.body.fontFamily) ?? "Georgia, serif"};
      --body-size: ${typography.body.fontSizePx}px;
      --h1-font: ${sanitizeCssFontFamily(typography.h1.fontFamily) ?? "sans-serif"};
      --h1-size: ${typography.h1.fontSizePx}px;
      --h2-font: ${sanitizeCssFontFamily(typography.h2.fontFamily) ?? "sans-serif"};
      --h2-size: ${typography.h2.fontSizePx}px;
      --h3-font: ${sanitizeCssFontFamily(typography.h3.fontFamily) ?? "sans-serif"};
      --h3-size: ${typography.h3.fontSizePx}px;
      --tab-size: ${tabSize};
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      padding: 3rem 1.5rem;
      background: #ffffff;
      color: #1c1917;
      font-family: var(--body-font);
      font-size: var(--body-size);
      line-height: 1.8;
      tab-size: var(--tab-size);
    }

    main {
      max-width: 44rem;
      margin: 0 auto;
    }

    .title-page {
      text-align: center;
      padding: 6rem 1rem 5rem;
      border-bottom: 1px solid #e7e5e4;
      margin-bottom: 4rem;
    }

    .book-title {
      font-family: var(--h1-font);
      font-size: calc(var(--h1-size) * 1.4);
      font-weight: 700;
      margin: 0;
      line-height: 1.2;
    }

    .book-author {
      font-family: var(--body-font);
      font-size: 1.1em;
      color: #57534e;
      margin: 1rem 0 0;
    }

    .snapshot-note {
      font-size: 0.8em;
      font-style: italic;
      color: #78716c;
      margin: 2rem 0 0;
    }

    .manuscript-section {
      margin-bottom: 3.5rem;
    }

    .section-header {
      text-align: center;
      margin-bottom: 2.25rem;
      padding-bottom: 1.25rem;
      border-bottom: 1px solid #e7e5e4;
    }

    .section-heading {
      font-family: var(--h1-font);
      font-size: var(--h1-size);
      font-weight: 600;
      margin: 0;
      line-height: 1.25;
    }

    .section-subheading {
      font-family: var(--body-font);
      font-size: 0.95em;
      font-style: italic;
      color: #57534e;
      margin: 0.5rem 0 0;
    }

    .section-body p {
      margin: 0 0 1.1em;
      white-space: pre-wrap;
    }

    .section-body h1 {
      font-family: var(--h1-font);
      font-size: var(--h1-size);
      margin: 1.4em 0 0.6em;
      line-height: 1.25;
    }

    .section-body h2 {
      font-family: var(--h2-font);
      font-size: var(--h2-size);
      margin: 1.3em 0 0.5em;
      line-height: 1.3;
    }

    .section-body h3 {
      font-family: var(--h3-font);
      font-size: var(--h3-size);
      margin: 1.1em 0 0.45em;
      line-height: 1.35;
    }

    .section-body blockquote {
      border-left: 3px solid #d6d3d1;
      padding-left: 1rem;
      margin: 1.2em 0;
      color: #57534e;
      font-style: italic;
    }

    .section-body hr {
      border: none;
      border-top: 1px solid #d6d3d1;
      margin: 2rem auto;
      width: 40%;
    }

    .manual-page-break {
      position: relative;
      border-top: 2px dashed #d6d3d1;
      margin: 2.5rem 0;
      height: 0;
    }

    .manual-page-break::after {
      content: "Page Break";
      position: absolute;
      top: -0.75em;
      left: 50%;
      transform: translateX(-50%);
      background: #ffffff;
      padding: 0 0.75rem;
      font-family: ui-sans-serif, system-ui, sans-serif;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #a8a29e;
    }

    @media print {
      @page {
        margin: 0.9in 0.85in;
      }

      body {
        padding: 0;
      }

      main {
        max-width: none;
      }

      .title-page {
        border-bottom: none;
        padding-top: 30vh;
        margin-bottom: 0;
      }

      .page-break {
        page-break-before: always;
        break-before: page;
      }

      .manual-page-break {
        border: none;
        margin: 0;
        page-break-before: always;
        break-before: page;
      }

      .manual-page-break::after {
        display: none;
      }
    }
  </style>
</head>
<body>
<main>
${titlePageHtml}${sectionsHtml}
</main>
</body>
</html>
`;
}

export function triggerHtmlDownload(fileName: string, htmlContent: string) {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printHtmlAsPdf(htmlContent: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-same-origin allow-modals");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    win.addEventListener("afterprint", cleanup, { once: true });
    window.setTimeout(() => {
      win.focus();
      win.print();
      cleanup();
    }, 250);
  };

  iframe.srcdoc = htmlContent;
}
