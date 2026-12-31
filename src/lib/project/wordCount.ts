export function countWords(text: string): number {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_~`>\[\]()]/g, " ")
    .trim();

  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/** Formats a word count with spaces between groups of three digits (e.g. 12 345). */
export function formatWordCount(count: number): string {
  const normalized = Math.max(0, Math.round(count));
  return String(normalized).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
}
