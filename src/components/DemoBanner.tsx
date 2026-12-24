import { Download, Info } from "lucide-react";
import { DOWNLOAD_URL } from "../lib/env";

export function DemoBanner() {
  return (
    <div className="shrink-0 bg-amber-50 border-b border-amber-200/90 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
      <div className="flex items-center gap-2 min-w-0">
        <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>
          <strong>You Are Write · Web Demo</strong> — Nothing is saved outside your browser. All
          changes are reset when you refresh or close the tab.
        </span>
      </div>

      <a
        href={DOWNLOAD_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-600 text-white hover:bg-amber-700 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3 h-3 shrink-0" />
        <span>Download Free Desktop App</span>
      </a>
    </div>
  );
}
