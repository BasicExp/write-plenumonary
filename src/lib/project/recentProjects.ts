import { MemoryStorageAdapter } from "../storage/memoryAdapter";

export interface RecentProject {
  id: string;
  name: string;
  path: string;
  lastOpenedMs: number;
}

const RECENT_KEY = "plenumonary.recentProjects.v1";

export function loadRecentProjects(): RecentProject[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentProject => Boolean(item && typeof item.path === "string"))
      .sort((a, b) => b.lastOpenedMs - a.lastOpenedMs)
      .slice(0, 10);
  } catch {
    return [];
  }
}

export function saveRecentProject(project: Omit<RecentProject, "lastOpenedMs">): RecentProject[] {
  const existing = loadRecentProjects().filter((p) => p.path !== project.path);
  const next: RecentProject[] = [
    { ...project, lastOpenedMs: Date.now() },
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

export function createBrowserDemoProjects(): Record<
  string,
  { name: string; path: string; adapter: MemoryStorageAdapter }
> {
  return {
    "demo://harbor-novel": {
      name: "The Fog at Harbor's Edge",
      path: "demo://harbor-novel",
      adapter: new MemoryStorageAdapter("demo://harbor-novel", {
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
          "---",
          "",
          "The harbor lamps flickered against the fog like submerged lanterns. Elena gripped the strap of her satchel and stepped onto the slick timber of Pier Four.",
          "",
          "Someone had left a chalk mark on the bollard—three short lines, tilted east.",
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
      }),
    },
    "demo://short-stories": {
      name: "Collected Short Fiction",
      path: "demo://short-stories",
      adapter: new MemoryStorageAdapter("demo://short-stories", {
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
      }),
    },
  };
}
