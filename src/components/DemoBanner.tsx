import { Info, LogOut } from "lucide-react";

interface DemoBannerProps {
  onExitDemo: () => void;
}

export function DemoBanner({ onExitDemo }: DemoBannerProps) {
  return (
    <div className="shrink-0 bg-amber-50 border-b border-amber-200/90 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
      <div className="flex items-center gap-2 min-w-0">
        <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>
          <strong>You Are Write · Demo Mode</strong> — Changes are saved only in your browser’s
          local storage.
        </span>
      </div>

      <button
        type="button"
        onClick={onExitDemo}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0"
      >
        <LogOut className="w-3 h-3 shrink-0" />
        <span>Exit Demo</span>
      </button>
    </div>
  );
}
