import { Download, FolderOpen, Info } from "lucide-react";
import { DOWNLOAD_URL } from "../lib/env";

interface DemoBannerProps {
  isDesktop: boolean;
  canChooseFolder: boolean;
  onChooseFolder: () => void;
}

export function DemoBanner({ isDesktop, canChooseFolder, onChooseFolder }: DemoBannerProps) {
  return (
    <div className="shrink-0 bg-amber-50 border-b border-amber-200/90 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
      <div className="flex items-center gap-2 min-w-0">
        <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>
          <strong>You Are Write · Demo Mode</strong> — Changes are saved only in your browser’s
          local storage. Choose a folder to save Markdown files you own.
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onChooseFolder}
          disabled={!canChooseFolder}
          title={
            canChooseFolder
              ? "Open a local or cloud-synced folder (iCloud, OneDrive, Google Drive)"
              : "Folder access in the browser requires Chrome, Edge, Brave, or Arc on desktop"
          }
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed text-[11px] font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3 h-3 shrink-0" />
          <span>Choose Folder</span>
        </button>

        {!isDesktop && (
          <a
            href={DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-600 text-white hover:bg-amber-700 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3 h-3 shrink-0" />
            <span>Download Desktop App</span>
          </a>
        )}
      </div>
    </div>
  );
}
