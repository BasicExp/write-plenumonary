import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { Download, ExternalLink, Loader2, Newspaper, X } from "lucide-react";
import {
  collectSkippedReleaseNotes,
  parseInlineReleaseNote,
  parseReleaseNotes,
  type GitHubReleaseSummary,
  type VersionReleaseNotes,
} from "../lib/project/releaseNotes";

const REPO_URL = "https://github.com/BasicExp/write-plenumonary";
const RELEASES_API_URL = "https://api.github.com/repos/BasicExp/write-plenumonary/releases?per_page=25";

interface UpdateBannerProps {
  isDesktop: boolean;
}

function renderInlineSegments(text: string) {
  return parseInlineReleaseNote(text).map((seg, i) => {
    if (seg.type === "bold") {
      return (
        <strong key={i} className="font-semibold text-stone-900">
          {seg.text}
        </strong>
      );
    }
    if (seg.type === "italic") {
      return (
        <em key={i} className="italic">
          {seg.text}
        </em>
      );
    }
    if (seg.type === "code") {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-stone-200/70 text-stone-800 font-mono text-[11px]"
        >
          {seg.text}
        </code>
      );
    }
    return <span key={i}>{seg.text}</span>;
  });
}

export function UpdateBanner({ isDesktop }: UpdateBannerProps) {
  const [update, setUpdate] = useState<Update | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [versionNotes, setVersionNotes] = useState<VersionReleaseNotes[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void check()
        .then((found) => {
          if (!cancelled && found) {
            setUpdate(found);
          }
        })
        .catch(() => {
          // Offline or no published latest.json yet — fail silently
        });
    }, 2000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isDesktop]);

  // Fetch release notes for all versions between the current version and the update version
  useEffect(() => {
    if (!update) {
      setVersionNotes([]);
      return;
    }

    let cancelled = false;
    const fallbackBlocks = parseReleaseNotes(update.body);
    const fallbackEntries: VersionReleaseNotes[] =
      fallbackBlocks.length > 0
        ? [{ version: update.version.replace(/^v/i, ""), blocks: fallbackBlocks }]
        : [];
    setVersionNotes(fallbackEntries);
    setLoadingNotes(true);

    void fetch(RELEASES_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as GitHubReleaseSummary[];
      })
      .then((releases) => {
        if (cancelled || !Array.isArray(releases)) return;
        const collected = collectSkippedReleaseNotes(
          releases,
          __APP_VERSION__,
          update.version,
          update.body
        );
        if (collected.length > 0) {
          setVersionNotes(collected);
        }
      })
      .catch(() => {
        // Keep fallback notes from latest.json if GitHub API is unreachable or rate-limited
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingNotes(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [update]);

  useEffect(() => {
    if (!showUpgradeModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !installing) {
        setShowUpgradeModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showUpgradeModal, installing]);

  if (!update || dismissed) return null;

  const handleInstall = async () => {
    setError(null);
    setInstalling(true);
    setProgressPct(0);
    try {
      let downloaded = 0;
      let total = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            setProgressPct(Math.min(100, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === "Finished") {
          setProgressPct(100);
        }
      });
      await relaunch();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setInstalling(false);
    }
  };

  return (
    <>
      <div className="shrink-0 bg-emerald-50 border-b border-emerald-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
        <div className="flex items-center gap-2 min-w-0">
          <Download className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>
            <strong>You Are Write v{update.version}</strong> is available.
            {error && <span className="ml-2 text-red-700">{error}</span>}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={installing}
            onClick={() => setShowUpgradeModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-700 text-white hover:bg-emerald-800 text-[11px] font-medium disabled:opacity-60 transition-colors"
          >
            {installing ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>
                  {progressPct !== null ? `Upgrading… ${progressPct}%` : "Upgrading…"}
                </span>
              </>
            ) : (
              <span>Upgrade</span>
            )}
          </button>
          {!installing && (
            <button
              type="button"
              aria-label="Dismiss update banner"
              onClick={() => setDismissed(true)}
              className="p-0.5 rounded text-emerald-700 hover:bg-emerald-200/70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {showUpgradeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !installing) {
              setShowUpgradeModal(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-modal-title"
            className="w-full max-w-lg bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50 shrink-0">
              <div className="flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-amber-600 shrink-0" />
                <h2
                  id="upgrade-modal-title"
                  className="text-sm font-semibold text-stone-900"
                >
                  Upgrade to v{update.version}
                </h2>
              </div>
              {!installing && (
                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(false)}
                  aria-label="Close upgrade dialog"
                  className="p-1 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              <p className="text-xs text-stone-500">
                Current version: <span className="font-mono text-stone-700">v{__APP_VERSION__}</span>
                {" → "}
                New version: <span className="font-mono font-medium text-stone-900">v{update.version}</span>
              </p>

              {loadingNotes && versionNotes.length === 0 ? (
                <div className="flex items-center gap-2 py-4 text-xs text-stone-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading release notes…</span>
                </div>
              ) : versionNotes.length === 0 ? (
                <div className="p-3.5 rounded-lg bg-stone-50 border border-stone-200/80 text-xs text-stone-500">
                  No release notes were published for this update.
                </div>
              ) : (
                versionNotes.map((entry) => (
                  <div
                    key={entry.version}
                    className="p-3.5 rounded-lg bg-stone-50 border border-stone-200/80 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                        <Newspaper className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Release Notes (v{entry.version})</span>
                      </div>
                      <a
                        href={`${REPO_URL}/releases/tag/v${entry.version}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-amber-700 hover:text-amber-800 hover:underline transition-colors"
                      >
                        <span>GitHub</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                    <div className="space-y-2 text-xs text-stone-700 leading-relaxed">
                      {entry.blocks.map((block, idx) => {
                        if (block.type === "heading") {
                          return (
                            <h4
                              key={idx}
                              className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 pt-1"
                            >
                              {block.text}
                            </h4>
                          );
                        }
                        if (block.type === "list") {
                          return (
                            <ul
                              key={idx}
                              className="space-y-1.5 list-disc pl-4 marker:text-amber-600"
                            >
                              {block.items.map((item, itemIdx) => (
                                <li key={itemIdx}>{renderInlineSegments(item)}</li>
                              ))}
                            </ul>
                          );
                        }
                        return <p key={idx}>{renderInlineSegments(block.text)}</p>;
                      })}
                    </div>
                  </div>
                ))
              )}

              {error && (
                <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-800 text-xs">
                  {error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-stone-200 bg-stone-50/70 shrink-0">
              {!installing && (
                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(false)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:bg-stone-200/70"
                >
                  Later
                </button>
              )}
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstall()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors"
              >
                {installing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {progressPct !== null ? `Upgrading… ${progressPct}%` : "Upgrading…"}
                    </span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Upgrade &amp; Restart</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
