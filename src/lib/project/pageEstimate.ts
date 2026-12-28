import { getPageSizePreset, type PageSizeId } from "./projectSchema";

const PAGE_SAMPLE_TEXT =
  "The quick brown fox jumps over the lazy dog. etaoin shrdlu cmfwyp vbgkqjxz 1234567890";

function measureAverageCharWidth(fontFamily: string, fontSizePx: number): number {
  const fallback = fontSizePx * 0.5;
  if (typeof document === "undefined") return fallback;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return fallback;
    ctx.font = `${fontSizePx}px ${fontFamily}`;
    const width = ctx.measureText(PAGE_SAMPLE_TEXT).width;
    return width > 0 ? width / PAGE_SAMPLE_TEXT.length : fallback;
  } catch {
    return fallback;
  }
}

export interface PageEstimateInput {
  markdown: string;
  heading?: string;
  subheading?: string;
  pageSize?: PageSizeId;
  bodyFontFamily: string;
  bodyFontSizePx: number;
  h1FontFamily: string;
  h1FontSizePx: number;
  h2FontFamily: string;
  h2FontSizePx: number;
  h3FontFamily: string;
  h3FontSizePx: number;
}

export interface PageEstimateResult {
  pages: number;
  manualBreakCount: number;
}

const MANUAL_BREAK_RE = /<div\b[^>]*?(?:data-page-break|class="[^"]*\bpage-break\b[^"]*")[^>]*>[\s\S]*?<\/div>/gi;

/**
 * Estimates printed page count for a section from its Markdown content,
 * font metrics, paper size preset, and explicit manual page breaks.
 * Independent of editor/window width.
 */
export function estimatePageCount(input: PageEstimateInput): PageEstimateResult {
  const preset = getPageSizePreset(input.pageSize);
  const bodyLineHeightPx = input.bodyFontSizePx * 1.8;
  const paragraphGapLines = 1.1 / 1.8;
  const linesPerPage = Math.max(5, preset.heightPx / bodyLineHeightPx);
  const avgCharWidth = measureAverageCharWidth(input.bodyFontFamily, input.bodyFontSizePx);
  const charsPerLine = Math.max(20, preset.widthPx / avgCharWidth);

  const segments = input.markdown.split(MANUAL_BREAK_RE);
  const manualBreakCount = Math.max(0, segments.length - 1);

  let totalPages = 0;

  for (let segIdx = 0; segIdx < segments.length; segIdx++) {
    let segLines = 0;

    // Account for section header on Page 1
    if (segIdx === 0) {
      const hasHeading = Boolean(input.heading?.trim());
      const hasSubheading = Boolean(input.subheading?.trim());
      if (hasHeading || hasSubheading) {
        let headerPx = 64; // mb-10 (40px) + pb-6 (24px)
        if (hasHeading) {
          headerPx += input.h1FontSizePx * 1.25;
        }
        if (hasSubheading) {
          headerPx += 8 + 24; // mt-2 + subheading line
        }
        segLines += headerPx / bodyLineHeightPx;
      }
    }

    const rawBlocks = segments[segIdx].replace(/\r\n/g, "\n").split(/\n{2,}/);
    for (const rawBlock of rawBlocks) {
      const block = rawBlock.trim();
      if (!block) continue;

      if (/^---\s*$/.test(block) || /^\*\*\*\s*$/.test(block)) {
        segLines += 64 / bodyLineHeightPx;
        continue;
      }

      const headingMatch = block.match(/^(#{1,3})\s+([\s\S]*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2].trim();
        const fontFamily =
          level === 1 ? input.h1FontFamily : level === 2 ? input.h2FontFamily : input.h3FontFamily;
        const fontSizePx =
          level === 1 ? input.h1FontSizePx : level === 2 ? input.h2FontSizePx : input.h3FontSizePx;
        const hCharWidth = measureAverageCharWidth(fontFamily, fontSizePx);
        const hCharsPerLine = Math.max(12, preset.widthPx / hCharWidth);
        const hLines = Math.max(1, Math.ceil(text.length / hCharsPerLine));
        const hLineHeightPx = fontSizePx * (level === 1 ? 1.25 : level === 2 ? 1.3 : 1.35);
        const hMarginPx = fontSizePx * (level === 1 ? 2.0 : level === 2 ? 1.8 : 1.55);
        segLines += (hLines * hLineHeightPx + hMarginPx) / bodyLineHeightPx;
        continue;
      }

      // Treat each explicit newline inside a paragraph block as its own line
      const lines = block.split("\n");
      for (const line of lines) {
        const clean = line.replace(/[*_`~]/g, "").trim();
        segLines += clean.length > 0 ? Math.ceil(clean.length / charsPerLine) : 1;
      }
      segLines += paragraphGapLines;
    }

    totalPages += Math.max(1, Math.ceil(segLines / linesPerPage));
  }

  return {
    pages: Math.max(1, totalPages),
    manualBreakCount,
  };
}
