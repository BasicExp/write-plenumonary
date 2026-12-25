import { useEffect, useState } from "react";
import { Info, WholeWord } from "lucide-react";
import type { WordGroup, WordGroupsFile } from "../lib/project/wordGroups";
import { WordGroupInfoCard } from "./WordGroupInfoCard";

interface WordGroupInspectorProps {
  group: WordGroup;
  wordGroups: WordGroupsFile;
  onSaveWordGroups: (next: WordGroupsFile) => Promise<void>;
}

export function WordGroupInspector({
  group,
  wordGroups,
  onSaveWordGroups,
}: WordGroupInspectorProps) {
  const [nameDraft, setNameDraft] = useState(group.name);
  const [descriptionDraft, setDescriptionDraft] = useState(group.description ?? "");

  useEffect(() => {
    setNameDraft(group.name);
    setDescriptionDraft(group.description ?? "");
  }, [group.id, group.name, group.description]);

  const commitName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameDraft(group.name);
      return;
    }
    if (trimmed === group.name) return;
    await onSaveWordGroups({
      ...wordGroups,
      groups: wordGroups.groups.map((g) => (g.id === group.id ? { ...g, name: trimmed } : g)),
    });
  };

  const commitDescription = async () => {
    const trimmed = descriptionDraft.trim();
    const current = group.description?.trim() ?? "";
    if (trimmed === current) return;
    await onSaveWordGroups({
      ...wordGroups,
      groups: wordGroups.groups.map((g) =>
        g.id === group.id
          ? trimmed
            ? { ...g, description: trimmed }
            : { id: g.id, name: g.name, words: g.words }
          : g
      ),
    });
  };

  return (
    <aside className="w-72 shrink-0 border-l border-stone-200 bg-stone-100/70 flex flex-col h-full overflow-y-auto">
      <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
        <div className="flex items-center gap-2">
          <WholeWord className="w-4 h-4 text-amber-700 shrink-0" />
          <span>Word Group</span>
        </div>
        <div className="relative group">
          <button
            type="button"
            aria-label="About Word Groups"
            className="p-0.5 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70 transition-colors"
          >
            <Info className="w-3.5 h-3.5" />
          </button>
          <div
            role="tooltip"
            className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute top-full right-0 mt-2 w-64 z-40"
          >
            <WordGroupInfoCard className="shadow-lg" />
          </div>
        </div>
      </div>

      <div className="px-4 py-3 border-b border-stone-200 space-y-1.5">
        <label
          htmlFor="wg-inspector-name"
          className="block text-[11px] font-semibold uppercase tracking-wider text-stone-500"
        >
          Name
        </label>
        <input
          id="wg-inspector-name"
          type="text"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => void commitName()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setNameDraft(group.name);
              e.currentTarget.blur();
            }
          }}
          placeholder="Group name"
          className="w-full px-2 py-1.5 text-sm font-semibold text-stone-900 bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none placeholder:text-stone-400 placeholder:font-normal"
        />
      </div>

      <div className="px-4 py-3 border-b border-stone-200 space-y-1.5">
        <label
          htmlFor="wg-inspector-description"
          className="block text-[11px] font-semibold uppercase tracking-wider text-stone-500"
        >
          Description
        </label>
        <textarea
          id="wg-inspector-description"
          value={descriptionDraft}
          onChange={(e) => setDescriptionDraft(e.target.value)}
          onBlur={() => void commitDescription()}
          rows={4}
          placeholder="Describe what these words represent…"
          className="w-full px-2 py-1.5 text-xs text-stone-700 bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none resize-y placeholder:text-stone-400 leading-relaxed"
        />
      </div>

      <div className="px-4 py-3 text-xs text-stone-500">
        {group.words.length} {group.words.length === 1 ? "word" : "words"} in this group
      </div>
    </aside>
  );
}
