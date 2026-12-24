export interface FontPreset {
  id: string;
  label: string;
  group: "System" | "Google Fonts";
  stack: string;
  googleFamily?: string;
}

export const FONT_PRESETS: FontPreset[] = [
  // System (always available offline)
  {
    id: "georgia",
    label: "Georgia",
    group: "System",
    stack: 'Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, serif',
  },
  {
    id: "palatino",
    label: "Palatino",
    group: "System",
    stack: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
  },
  {
    id: "times",
    label: "Times New Roman",
    group: "System",
    stack: '"Times New Roman", Times, Georgia, serif',
  },
  {
    id: "system-sans",
    label: "System Sans",
    group: "System",
    stack: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: "helvetica",
    label: "Helvetica / Arial",
    group: "System",
    stack: '"Helvetica Neue", Arial, "Segoe UI", sans-serif',
  },
  {
    id: "mono",
    label: "Monospace",
    group: "System",
    stack: 'ui-monospace, "Cascadia Code", "SFMono-Regular", Menlo, Consolas, monospace',
  },

  // Google Fonts (loaded lazily on demand, with graceful offline fallback)
  {
    id: "lora",
    label: "Lora",
    group: "Google Fonts",
    stack: '"Lora", Georgia, serif',
    googleFamily: "Lora:ital,wght@0,400..700;1,400..700",
  },
  {
    id: "eb-garamond",
    label: "EB Garamond",
    group: "Google Fonts",
    stack: '"EB Garamond", Georgia, serif',
    googleFamily: "EB+Garamond:ital,wght@0,400..700;1,400..700",
  },
  {
    id: "libre-baskerville",
    label: "Libre Baskerville",
    group: "Google Fonts",
    stack: '"Libre Baskerville", Georgia, serif',
    googleFamily: "Libre+Baskerville:ital,wght@0,400;0,700;1,400",
  },
  {
    id: "crimson-pro",
    label: "Crimson Pro",
    group: "Google Fonts",
    stack: '"Crimson Pro", Georgia, serif',
    googleFamily: "Crimson+Pro:ital,wght@0,400..700;1,400..700",
  },
  {
    id: "merriweather",
    label: "Merriweather",
    group: "Google Fonts",
    stack: '"Merriweather", Georgia, serif',
    googleFamily: "Merriweather:ital,wght@0,300;0,400;0,700;1,400",
  },
  {
    id: "playfair-display",
    label: "Playfair Display",
    group: "Google Fonts",
    stack: '"Playfair Display", Georgia, serif',
    googleFamily: "Playfair+Display:ital,wght@0,400..700;1,400..700",
  },
  {
    id: "inter",
    label: "Inter",
    group: "Google Fonts",
    stack: '"Inter", ui-sans-serif, system-ui, sans-serif',
    googleFamily: "Inter:wght@400;500;600;700",
  },
  {
    id: "dm-sans",
    label: "DM Sans",
    group: "Google Fonts",
    stack: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    googleFamily: "DM+Sans:ital,wght@0,400;0,500;0,700;1,400",
  },
  {
    id: "source-sans-3",
    label: "Source Sans 3",
    group: "Google Fonts",
    stack: '"Source Sans 3", ui-sans-serif, system-ui, sans-serif',
    googleFamily: "Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400",
  },
  {
    id: "jetbrains-mono",
    label: "JetBrains Mono",
    group: "Google Fonts",
    stack: '"JetBrains Mono", ui-monospace, monospace',
    googleFamily: "JetBrains+Mono:ital,wght@0,400;0,600;1,400",
  },
];

const loadedFamilies = new Set<string>();

/**
 * Lazily injects a Google Fonts stylesheet into <head> if `fontFamily` matches
 * a configured Google Font preset. Fails silently when offline.
 */
export function ensureGoogleFontLoaded(fontFamily: string) {
  if (typeof document === "undefined") return;
  const preset = FONT_PRESETS.find((p) => p.stack === fontFamily && p.googleFamily);
  if (!preset || !preset.googleFamily || loadedFamilies.has(preset.googleFamily)) {
    return;
  }

  loadedFamilies.add(preset.googleFamily);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${preset.googleFamily}&display=swap`;
  link.dataset.googleFont = preset.id;
  document.head.appendChild(link);
}
