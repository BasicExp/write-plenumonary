import { useEffect, useState } from "react";
import { AlertCircle, FolderPlus, X } from "lucide-react";
import { MAX_PROJECT_NAME_LENGTH, validateProjectName } from "../lib/project/projectSchema";

interface NewProjectModalProps {
  canChooseFolder?: boolean;
  onCreate: (title: string) => void;
  onClose: () => void;
}

export function NewProjectModal({
  canChooseFolder = true,
  onCreate,
  onClose,
}: NewProjectModalProps) {
  const [title, setTitle] = useState("");
  const titleError = title.length > 0 ? validateProjectName(title) : null;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || validateProjectName(trimmed)) return;
    onCreate(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-project-modal-title"
        className="w-full max-w-md bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-amber-700" />
            <h2 id="new-project-modal-title" className="text-sm font-semibold text-stone-900">
              Create New Project
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="new-project-title-input"
              className="block text-xs font-medium text-stone-700"
            >
              Project title
            </label>
            <input
              id="new-project-title-input"
              type="text"
              autoFocus
              maxLength={MAX_PROJECT_NAME_LENGTH + 20}
              aria-invalid={Boolean(titleError)}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. The Fog at Harbor's Edge"
              className={`w-full px-3 py-2 text-sm bg-white border rounded-lg outline-none placeholder:text-stone-400 ${
                titleError
                  ? "border-red-400 focus:border-red-500"
                  : "border-stone-300 focus:border-amber-500"
              }`}
            />
            {titleError ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 text-[11px] text-red-600 leading-relaxed pt-0.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{titleError}</span>
              </p>
            ) : (
              canChooseFolder && (
                <p className="text-[11px] text-stone-500 leading-relaxed pt-0.5">
                  Next, you’ll choose where to save this project. A new folder named{" "}
                  <strong className="text-stone-700">
                    {title.trim() || "your project title"}
                  </strong>{" "}
                  will be created automatically inside the folder you select.
                </p>
              )
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim() || Boolean(titleError)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
            >
              Create Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
