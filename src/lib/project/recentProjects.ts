import { LocalStorageAdapter } from "../storage/localStorageAdapter";

export interface RecentProject {
  id: string;
  name: string;
  path: string;
  /** Optional human-readable location label (used for browser FSA handles like `fsa://<uuid>`). */
  displayPath?: string;
  lastOpenedMs: number;
}

export function isDemoPath(path: string): boolean {
  return path.startsWith("demo://");
}

const RECENT_KEY = "plenumonary.recentProjects.v1";

function isUriPath(path: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(path);
}

function stripVerbatimPrefix(path: string): string {
  if (isUriPath(path)) return path;
  if (path.startsWith("\\\\?\\UNC\\")) return `\\\\${path.slice(8)}`;
  if (path.startsWith("\\\\?\\")) return path.slice(4);
  return path;
}

function projectDedupeKey(path: string): string {
  if (isUriPath(path)) return path;
  const clean = stripVerbatimPrefix(path).replace(/[\\/]+$/, "");
  return /^[A-Za-z]:\\/.test(clean) ? clean.toLowerCase() : clean;
}

export function loadRecentProjects(): RecentProject[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const sorted = parsed
      .filter((item): item is RecentProject => Boolean(item && typeof item.path === "string"))
      .map((item) => {
        const cleanPath = stripVerbatimPrefix(item.path);
        return { ...item, id: cleanPath, path: cleanPath };
      })
      .sort((a, b) => b.lastOpenedMs - a.lastOpenedMs);

    const seen = new Set<string>();
    const deduped: RecentProject[] = [];
    for (const item of sorted) {
      const key = projectDedupeKey(item.path);
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
      if (deduped.length >= 10) break;
    }
    return deduped;
  } catch {
    return [];
  }
}

export function saveRecentProject(project: Omit<RecentProject, "lastOpenedMs">): RecentProject[] {
  const cleanPath = stripVerbatimPrefix(project.path);
  const targetKey = projectDedupeKey(cleanPath);
  const existing = loadRecentProjects().filter((p) => projectDedupeKey(p.path) !== targetKey);
  const next: RecentProject[] = [
    { ...project, id: cleanPath, path: cleanPath, lastOpenedMs: Date.now() },
    ...existing,
  ].slice(0, 10);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeRecentProject(path: string): RecentProject[] {
  const targetKey = projectDedupeKey(path);
  const next = loadRecentProjects().filter((p) => projectDedupeKey(p.path) !== targetKey);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function replaceRecentProjectPath(
  oldPath: string,
  newPath: string,
  name: string,
  displayPath?: string
): RecentProject[] {
  const cleanNew = stripVerbatimPrefix(newPath);
  const oldKey = projectDedupeKey(oldPath);
  const newKey = projectDedupeKey(cleanNew);
  const remaining = loadRecentProjects().filter((p) => {
    const key = projectDedupeKey(p.path);
    return key !== oldKey && key !== newKey;
  });
  const next: RecentProject[] = [
    {
      id: cleanNew,
      name,
      path: cleanNew,
      ...(displayPath ? { displayPath } : {}),
      lastOpenedMs: Date.now(),
    },
    ...remaining,
  ].slice(0, 10);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function createBrowserDemoProjects(): Record<
  string,
  { name: string; path: string; displayPath: string; adapter: LocalStorageAdapter }
> {
  return {
    "demo://harbor-novel": {
      name: "The Fog at Harbor's Edge",
      path: "demo://harbor-novel",
      displayPath: "Demo · Browser Storage",
      adapter: new LocalStorageAdapter("demo://harbor-novel", {
        "project.yaml": [
          "schemaVersion: 1",
          "title: The Fog at Harbor's Edge",
          "author: Demo Writer",
          "autoDrafting: true",
          "wordCountGoal: 50000",
          "folders:",
          "  - name: Manuscript",
          "    sections:",
          "      - 01-the-arrival",
          "      - 02-the-lighthouse",
          "  - name: Characters",
          "    sections:",
          "      - elena-vance",
        ].join("\n"),
        "Manuscript/01-the-arrival/2026-12-20_091500.md": [
          "---",
          "title: The Arrival",
          "status: draft",
          "synopsis: Elena steps off the ferry into a wall of coastal fog.",
          "---",
          "",
          "The ferry horn groaned twice before the pier appeared through the mist.",
        ].join("\n"),
        "Manuscript/01-the-arrival/2026-12-22_184000.md": [
          "---",
          "title: The Arrival",
          "status: revision",
          "synopsis: Elena steps off the ferry into a wall of coastal fog.",
          "highlightComments:",
          "  - id: hc-demo-1",
          "    highlightId: hl-demo-1",
          "    text: Check if this simile is too close to the kerosene lantern imagery in Chapter 2.",
          "    createdAt: '2026-12-22T18:45:00.000Z'",
          "  - id: hc-demo-2",
          "    highlightId: hl-demo-2",
          "    text: Confirm Pier Four matches the harbor map sketch in Chapter 3.",
          "    createdAt: '2026-12-22T18:47:00.000Z'",
          "  - id: hc-demo-3",
          "    highlightId: hl-demo-3",
          "    text: Great hook—echo this chalk mark again when Elena meets the keeper.",
          "    createdAt: '2026-12-22T18:50:00.000Z'",
          "---",
          "",
          'The harbor lamps flickered against the fog <mark data-highlight-id="hl-demo-1" data-highlight-color="yellow">like submerged lanterns</mark>. Elena gripped the strap of her satchel and stepped onto the <mark data-highlight-id="hl-demo-2" data-highlight-color="blue">slick timber of Pier Four</mark>.',
          "",
          'Someone had left a chalk mark on the bollard—<mark data-highlight-id="hl-demo-3" data-highlight-color="green">three short lines, tilted east</mark>.',
        ].join("\n"),
        "Manuscript/02-the-lighthouse/2026-12-23_110500.md": [
          "---",
          "title: The Lighthouse",
          "status: outline",
          "synopsis: First meeting with the keeper.",
          "---",
          "",
          "Up the basalt stairs, the wind smelled of salt and kerosene.",
        ].join("\n"),
        "Characters/elena-vance/2026-12-21_142000.md": [
          "---",
          "title: Elena Vance",
          "status: draft",
          "synopsis: Cartographer and reluctant investigator.",
          "---",
          "",
          "**Role:** Protagonist",
          "",
          "Observant, methodical, carries a brass compass she never trusts near iron hulls.",
        ].join("\n"),
        "word-groups.yaml": [
          "schemaVersion: 1",
          "groups:",
          "  - id: wg-characters",
          "    name: Characters",
          "    description: Main characters and people in the harbor.",
          "    words:",
          "      - term: Elena",
          "      - term: keeper",
          "  - id: wg-locations",
          "    name: Locations",
          "    description: Coastal landmarks and recurring places.",
          "    words:",
          "      - term: Pier Four",
          "      - term: harbor",
          "      - term: lighthouse",
          "  - id: wg-motifs",
          "    name: Motifs",
          "    description: Recurring imagery, weather, and props.",
          "    words:",
          "      - term: fog",
          "      - term: lanterns",
          "      - term: compass",
          "      - term: kerosene",
        ].join("\n"),
      }),
    },
    "demo://short-stories": {
      name: "Collected Short Fiction",
      path: "demo://short-stories",
      displayPath: "Demo · Browser Storage",
      adapter: new LocalStorageAdapter("demo://short-stories", {
        "project.yaml": [
          "schemaVersion: 1",
          "title: Collected Short Fiction",
          "autoDrafting: true",
          "folders:",
          "  - name: Stories",
          "    sections:",
          "      - clockwork-rain",
        ].join("\n"),
        "Stories/clockwork-rain/2026-12-23_200000.md": [
          "---",
          "title: Clockwork Rain",
          "status: draft",
          "---",
          "",
          "Every Tuesday at four, the clouds over Meridian ticked.",
        ].join("\n"),
        "word-groups.yaml": [
          "schemaVersion: 1",
          "groups:",
          "  - id: wg-places",
          "    name: Places",
          "    description: Cities and settings across the collection.",
          "    words:",
          "      - term: Meridian",
          "  - id: wg-motifs",
          "    name: Motifs",
          "    description: Weather and mechanical imagery.",
          "    words:",
          "      - term: clouds",
          "      - term: rain",
        ].join("\n"),
      }),
    },
  };
}
