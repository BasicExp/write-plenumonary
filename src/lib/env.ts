import { isTauriRuntime } from "./storage/localAdapter";

const DEV_DEMO_KEY = "plenumonary.devDemoMode";

/**
 * True only in the hosted web demo build (never inside the native Tauri desktop app).
 * In local dev (`import.meta.env.DEV`), can be toggled at runtime via localStorage.
 */
export function resolveIsDemoMode(): boolean {
  if (isTauriRuntime()) return false;
  if (import.meta.env.DEV && typeof window !== "undefined") {
    try {
      const override = window.localStorage.getItem(DEV_DEMO_KEY);
      if (override === "true") return true;
      if (override === "false") return false;
    } catch {
      // Ignore storage errors
    }
  }
  return import.meta.env.VITE_DEMO_MODE === "true";
}

export function setDevDemoModeOverride(enabled: boolean): void {
  if (!import.meta.env.DEV || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEV_DEMO_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage errors
  }
}

export const isDemoMode: boolean = resolveIsDemoMode();

/**
 * Permanent URL pointing to the newest published desktop release.
 * Can be overridden with `VITE_DOWNLOAD_URL`.
 */
export const DOWNLOAD_URL: string =
  import.meta.env.VITE_DOWNLOAD_URL?.trim() ||
  "https://github.com/BasicExp/write-plenumonary/releases/latest";
