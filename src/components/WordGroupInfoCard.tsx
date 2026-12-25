import { WholeWord, X } from "lucide-react";

interface WordGroupInfoCardProps {
  onDismiss?: () => void;
  className?: string;
}

export function WordGroupInfoCard({ onDismiss, className = "" }: WordGroupInfoCardProps) {
  return (
    <div
      className={`px-3.5 py-3 rounded-lg bg-white border border-stone-200 shadow-sm text-xs text-stone-600 leading-relaxed normal-case tracking-normal font-normal ${className}`}
    >
      <div className="flex items-start gap-2">
        <WholeWord className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
        <div className="flex-1 min-w-0">
          <strong>Word Groups</strong> can be used to keep related ideas together like characters
          and places. You check where they are used and update them everywhere at once.
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss Word Groups info"
            title="Dismiss"
            className="p-0.5 -mt-0.5 -mr-1 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="mt-2 pt-2 border-t border-stone-100 text-[11px] text-stone-400">
        Usage matches only look for exact whole words/phrases and ignore capitalization.
      </div>
    </div>
  );
}
