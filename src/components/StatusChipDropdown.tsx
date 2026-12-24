import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { SECTION_STATUSES, type SectionStatus } from "../lib/project/projectSchema";

export const STATUS_CHIP_STYLES: Record<
  SectionStatus,
  { dot: string; bg: string; border: string; text: string }
> = {
  concept: {
    dot: "#78716c",
    bg: "rgba(120, 113, 108, 0.14)",
    border: "rgba(120, 113, 108, 0.34)",
    text: "#57534e",
  },
  outline: {
    dot: "#64748b",
    bg: "rgba(100, 116, 139, 0.14)",
    border: "rgba(100, 116, 139, 0.34)",
    text: "#334155",
  },
  draft: {
    dot: "#2563eb",
    bg: "rgba(37, 99, 235, 0.13)",
    border: "rgba(37, 99, 235, 0.32)",
    text: "#1d4ed8",
  },
  revision: {
    dot: "#0d9488",
    bg: "rgba(13, 148, 136, 0.13)",
    border: "rgba(13, 148, 136, 0.34)",
    text: "#0f766e",
  },
  finished: {
    dot: "#16a34a",
    bg: "rgba(22, 163, 74, 0.18)",
    border: "rgba(22, 163, 74, 0.42)",
    text: "#15803d",
  },
};

interface StatusChipDropdownProps {
  value: SectionStatus;
  disabled?: boolean;
  onChange: (next: SectionStatus) => void;
}

export function StatusChipDropdown({
  value,
  disabled = false,
  onChange,
}: StatusChipDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const currentMeta =
    SECTION_STATUSES.find((s) => s.value === value) ?? SECTION_STATUSES[2];
  const currentStyle = STATUS_CHIP_STYLES[value] ?? STATUS_CHIP_STYLES.draft;

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button
        type="button"
        aria-label="Status"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        style={{
          backgroundColor: currentStyle.bg,
          borderColor: currentStyle.border,
          color: currentStyle.text,
        }}
        className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: currentStyle.dot }}
        />
        <span>{currentMeta.label}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
      </button>

      {open && !disabled && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 z-30 w-40 rounded-lg border border-stone-200 bg-white shadow-lg py-1"
        >
          {SECTION_STATUSES.map((opt) => {
            const optStyle = STATUS_CHIP_STYLES[opt.value];
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-stone-700 hover:bg-stone-100 transition-colors ${
                  isSelected ? "font-semibold text-stone-900" : ""
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: optStyle.dot }}
                  />
                  <span>{opt.label}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-stone-600 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
