import type { HighlightComment } from "./projectSchema";

export type HighlightColorId = "yellow" | "green" | "blue" | "pink" | "orange" | "purple";

export interface HighlightColorPreset {
  id: HighlightColorId;
  label: string;
  swatch: string;
  bg: string;
  activeBg: string;
  accent: string;
}

export const DEFAULT_HIGHLIGHT_COLOR: HighlightColorId = "yellow";

export const HIGHLIGHT_COLORS: readonly HighlightColorPreset[] = [
  {
    id: "yellow",
    label: "Yellow",
    swatch: "#fde047",
    bg: "#fef08a",
    activeBg: "#fde047",
    accent: "#eab308",
  },
  {
    id: "green",
    label: "Green",
    swatch: "#86efac",
    bg: "#bbf7d0",
    activeBg: "#86efac",
    accent: "#22c55e",
  },
  {
    id: "blue",
    label: "Blue",
    swatch: "#93c5fd",
    bg: "#bfdbfe",
    activeBg: "#93c5fd",
    accent: "#3b82f6",
  },
  {
    id: "pink",
    label: "Pink",
    swatch: "#f9a8d4",
    bg: "#fbcfe8",
    activeBg: "#f9a8d4",
    accent: "#ec4899",
  },
  {
    id: "orange",
    label: "Orange",
    swatch: "#fdba74",
    bg: "#fed7aa",
    activeBg: "#fdba74",
    accent: "#f97316",
  },
  {
    id: "purple",
    label: "Purple",
    swatch: "#d8b4fe",
    bg: "#e9d5ff",
    activeBg: "#d8b4fe",
    accent: "#a855f7",
  },
] as const;

export function normalizeHighlightColor(raw?: unknown): HighlightColorId {
  if (typeof raw !== "string") return DEFAULT_HIGHLIGHT_COLOR;
  const lower = raw.trim().toLowerCase();
  const match = HIGHLIGHT_COLORS.find((c) => c.id === lower);
  return match ? match.id : DEFAULT_HIGHLIGHT_COLOR;
}

export function getHighlightColorPreset(raw?: unknown): HighlightColorPreset {
  const id = normalizeHighlightColor(raw);
  return HIGHLIGHT_COLORS.find((c) => c.id === id) ?? HIGHLIGHT_COLORS[0];
}

export interface HighlightRegion {
  id: string;
  text: string;
  color: HighlightColorId;
}

export function createHighlightId(): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `hl-${Date.now().toString(36)}-${rand}`;
}

export function createHighlightCommentId(): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `hc-${Date.now().toString(36)}-${rand}`;
}

/**
 * Normalizes highlight comments from draft frontmatter, enforcing at most one
 * comment per highlightId (keeping the most recent non-empty entry).
 */
export function normalizeHighlightComments(raw: unknown): HighlightComment[] {
  if (!Array.isArray(raw)) return [];
  const byHighlightId = new Map<string, HighlightComment>();
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : "";
    const highlightId =
      typeof obj.highlightId === "string" && obj.highlightId.trim()
        ? obj.highlightId.trim()
        : "";
    const text = typeof obj.text === "string" ? obj.text : "";
    if (!id || !highlightId || !text.trim()) continue;
    byHighlightId.set(highlightId, {
      id,
      highlightId,
      text,
      ...(typeof obj.createdAt === "string" && obj.createdAt.trim()
        ? { createdAt: obj.createdAt }
        : {}),
    });
  }
  return Array.from(byHighlightId.values());
}

/**
 * Extracts highlighted regions in document order from Markdown containing
 * `<mark data-highlight-id="...">...</mark>` tags.
 */
export function extractHighlightsFromMarkdown(markdown: string): HighlightRegion[] {
  const byId = new Map<string, { texts: string[]; color: HighlightColorId }>();
  const order: string[] = [];
  const regex = /<mark\b([^>]*)>([\s\S]*?)<\/mark>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/data-highlight-id="([^"]+)"/i);
    if (!idMatch) continue;
    const id = idMatch[1].trim();
    if (!id) continue;
    const colorMatch = attrs.match(/data-highlight-color="([^"]+)"/i);
    const color = normalizeHighlightColor(colorMatch?.[1]);
    const plainText = match[2]
      .replace(/<[^>]+>/g, "")
      .replace(/[*_`~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!byId.has(id)) {
      byId.set(id, { texts: [], color });
      order.push(id);
    }
    if (plainText) {
      byId.get(id)!.texts.push(plainText);
    }
  }
  return order.map((id) => {
    const entry = byId.get(id)!;
    return {
      id,
      text: entry.texts.join(" ").trim(),
      color: entry.color,
    };
  });
}
