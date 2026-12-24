import { AlertTriangle } from "lucide-react";

interface ConflictBannerProps {
  onReload: () => void;
  onKeepMine: () => void;
  onSaveAsNewDraft: () => void;
}

export function ConflictBanner({
  onReload,
  onKeepMine,
  onSaveAsNewDraft,
}: ConflictBannerProps) {
  return (
    <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          This draft was modified on disk (for example, by cloud sync) while you had unsaved edits.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onReload}
          className="px-2.5 py-1 rounded bg-white border border-amber-300 hover:bg-amber-100 font-medium"
        >
          Reload from disk
        </button>
        <button
          type="button"
          onClick={onSaveAsNewDraft}
          className="px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 font-medium"
        >
          Save mine as new draft
        </button>
        <button
          type="button"
          onClick={onKeepMine}
          className="px-2.5 py-1 rounded bg-stone-900 text-white hover:bg-stone-800 font-medium"
        >
          Keep mine (overwrite)
        </button>
      </div>
    </div>
  );
}
