import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { Download, Loader2, X } from "lucide-react";

interface UpdateBannerProps {
  isDesktop: boolean;
}

export function UpdateBanner({ isDesktop }: UpdateBannerProps) {
  const [update, setUpdate] = useState<Update | null>(null);
  const [dismissed, setDismissed] = useState(false);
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
          onClick={() => void handleInstall()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-700 text-white hover:bg-emerald-800 text-[11px] font-medium disabled:opacity-60 transition-colors"
        >
          {installing ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>
                {progressPct !== null ? `Updating… ${progressPct}%` : "Updating…"}
              </span>
            </>
          ) : (
            <span>Update &amp; Restart</span>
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
  );
}
