import { useEffect, useState } from "react";
import { Check, Copy, Plus, Replace, Search, Tags, Trash2 } from "lucide-react";
import type { ProjectIndex, ProjectService } from "../lib/project/projectService";
import {
  findWordUsagesAcrossProject,
  replaceWordAcrossProject,
  type WordGroup,
  type WordGroupsFile,
  type WordUsageMatch,
} from "../lib/project/wordGroups";

interface WordGroupEditorProps {
  group: WordGroup;
  wordGroups: WordGroupsFile;
  projectIndex: ProjectIndex;
  service: ProjectService;
  onSaveWordGroups: (next: WordGroupsFile) => Promise<void>;
  onDeleteGroup: (group: WordGroup) => Promise<void>;
  onFlushPendingSave: () => Promise<void>;
  onAfterBulkReplace: (sectionsUpdated: number, totalReplacements: number) => Promise<void>;
  onJumpToSection: (sectionId: string) => void;
}

export function WordGroupEditor({
  group,
  wordGroups,
  projectIndex,
  service,
  onSaveWordGroups,
  onDeleteGroup,
  onFlushPendingSave,
  onAfterBulkReplace,
  onJumpToSection,
}: WordGroupEditorProps) {
  const [nameDraft, setNameDraft] = useState(group.name);
  const [descriptionDraft, setDescriptionDraft] = useState(group.description ?? "");
  const [newWordTerm, setNewWordTerm] = useState("");

  const [activeTerm, setActiveTerm] = useState<string | null>(null);
  const [usages, setUsages] = useState<WordUsageMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const [replacingTerm, setReplacingTerm] = useState<string | null>(null);
  const [replacementValue, setReplacementValue] = useState("");
  const [replacingBusy, setReplacingBusy] = useState(false);
  const [copiedTerm, setCopiedTerm] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(group.name);
    setDescriptionDraft(group.description ?? "");
    setActiveTerm(null);
    setUsages([]);
    setReplacingTerm(null);
    setReplacementValue("");
    setStatusMessage(null);
  }, [group.id]);

  useEffect(() => {
    setNameDraft(group.name);
  }, [group.name]);

  useEffect(() => {
    setDescriptionDraft(group.description ?? "");
  }, [group.description]);

  const updateGroups = async (nextGroups: WordGroup[]) => {
    await onSaveWordGroups({
      ...wordGroups,
      groups: nextGroups,
    });
  };

  const commitName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameDraft(group.name);
      return;
    }
    if (trimmed === group.name) return;
    const next = wordGroups.groups.map((g) => (g.id === group.id ? { ...g, name: trimmed } : g));
    await updateGroups(next);
  };

  const commitDescription = async () => {
    const trimmed = descriptionDraft.trim();
    const current = group.description?.trim() ?? "";
    if (trimmed === current) return;
    const next = wordGroups.groups.map((g) =>
      g.id === group.id
        ? trimmed
          ? { ...g, description: trimmed }
          : { id: g.id, name: g.name, words: g.words }
        : g
    );
    await updateGroups(next);
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = newWordTerm.trim();
    if (!term) return;
    const alreadyExists = group.words.some((w) => w.term.toLowerCase() === term.toLowerCase());
    if (alreadyExists) {
      setStatusMessage(`"${term}" is already in this group.`);
      return;
    }
    const next = wordGroups.groups.map((g) =>
      g.id === group.id ? { ...g, words: [...g.words, { term }] } : g
    );
    await updateGroups(next);
    setNewWordTerm("");
    setStatusMessage(null);
  };

  const handleRemoveWord = async (term: string) => {
    const next = wordGroups.groups.map((g) =>
      g.id === group.id ? { ...g, words: g.words.filter((w) => w.term !== term) } : g
    );
    await updateGroups(next);
    if (activeTerm === term) {
      setActiveTerm(null);
      setUsages([]);
    }
  };

  const handleCopyTerm = async (term: string) => {
    try {
      await navigator.clipboard.writeText(term);
      setCopiedTerm(term);
      window.setTimeout(() => {
        setCopiedTerm((prev) => (prev === term ? null : prev));
      }, 1200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleFindUsages = async (term: string) => {
    setActiveTerm(term);
    setReplacingTerm(null);
    setSearching(true);
    setStatusMessage(null);
    try {
      await onFlushPendingSave();
      const found = await findWordUsagesAcrossProject(service, projectIndex, term);
      setUsages(found);
    } finally {
      setSearching(false);
    }
  };

  const handleConfirmReplace = async (oldTerm: string) => {
    const nextTerm = replacementValue.trim();
    if (!nextTerm || nextTerm === oldTerm) return;

    setReplacingBusy(true);
    setStatusMessage(null);
    try {
      await onFlushPendingSave();
      const { sectionsUpdated, totalReplacements } = await replaceWordAcrossProject(
        service,
        projectIndex,
        oldTerm,
        nextTerm,
        projectIndex.manifest.autoDrafting
      );

      const nextGroups = wordGroups.groups.map((g) =>
        g.id === group.id
          ? {
              ...g,
              words: g.words.map((w) => (w.term === oldTerm ? { ...w, term: nextTerm } : w)),
            }
          : g
      );
      await updateGroups(nextGroups);
      await onAfterBulkReplace(sectionsUpdated, totalReplacements);

      setReplacingTerm(null);
      setReplacementValue("");
      setActiveTerm(nextTerm);
      setUsages(await findWordUsagesAcrossProject(service, projectIndex, nextTerm));
      setStatusMessage(
        `Replaced ${totalReplacements} ${totalReplacements === 1 ? "usage" : "usages"} across ${sectionsUpdated} ${sectionsUpdated === 1 ? "section" : "sections"}.`
      );
    } finally {
      setReplacingBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-10 py-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="space-y-3 pb-5 border-b border-stone-200/80">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                <Tags className="w-3.5 h-3.5" />
                <span>Word Group</span>
              </div>
              <input
                type="text"
                aria-label="Word group name"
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
                className="w-full text-2xl font-semibold tracking-tight text-stone-900 bg-transparent border-b border-transparent hover:border-stone-200 focus:border-amber-500 outline-none py-0.5 transition-colors"
              />
            </div>
            <button
              type="button"
              title="Delete word group"
              onClick={() => void onDeleteGroup(group)}
              className="mt-5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-stone-500 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>

          <textarea
            aria-label="Word group description"
            value={descriptionDraft}
            onChange={(e) => setDescriptionDraft(e.target.value)}
            onBlur={() => void commitDescription()}
            rows={2}
            placeholder="Add a description for this word group…"
            className="w-full px-3 py-2 text-sm text-stone-700 bg-white/80 border border-stone-200 rounded-lg focus:border-amber-500 focus:bg-white outline-none resize-y placeholder:text-stone-400"
          />
        </header>

        {statusMessage && (
          <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {statusMessage}
          </div>
        )}

        <form onSubmit={(e) => void handleAddWord(e)} className="flex gap-2">
          <input
            type="text"
            value={newWordTerm}
            onChange={(e) => setNewWordTerm(e.target.value)}
            placeholder="Add word or phrase…"
            className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:border-amber-500 outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-stone-900 text-white hover:bg-stone-800 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>

        <div className="space-y-2">
          {group.words.length === 0 && (
            <div className="py-10 text-center text-sm text-stone-400 border border-dashed border-stone-200 rounded-xl">
              No words added yet. Add related names, places, or terms above.
            </div>
          )}

          {group.words.map((entry) => {
            const isReplacing = replacingTerm === entry.term;
            const isShowingUsages = activeTerm === entry.term;
            return (
              <div
                key={entry.term}
                className="rounded-lg border border-stone-200 bg-white overflow-hidden"
              >
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-stone-900 min-w-0 truncate">
                    {entry.term}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="Copy term"
                      onClick={() => void handleCopyTerm(entry.term)}
                      className="p-1.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-100"
                    >
                      {copiedTerm === entry.term ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Find usages across project"
                      onClick={() => void handleFindUsages(entry.term)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
                        isShowingUsages
                          ? "bg-amber-100 text-amber-900"
                          : "text-stone-600 hover:bg-stone-100"
                      }`}
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Find</span>
                    </button>
                    <button
                      type="button"
                      title="Replace all usages across project"
                      onClick={() => {
                        setReplacingTerm(isReplacing ? null : entry.term);
                        setReplacementValue(entry.term);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-stone-600 hover:bg-stone-100"
                    >
                      <Replace className="w-3.5 h-3.5" />
                      <span>Replace</span>
                    </button>
                    <button
                      type="button"
                      title="Remove word from group"
                      onClick={() => void handleRemoveWord(entry.term)}
                      className="p-1.5 rounded text-stone-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isReplacing && (
                  <div className="px-3.5 py-2.5 bg-amber-50/70 border-t border-amber-200/80 flex items-center gap-2">
                    <span className="text-xs text-amber-950 shrink-0">Replace with:</span>
                    <input
                      type="text"
                      autoFocus
                      value={replacementValue}
                      onChange={(e) => setReplacementValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void handleConfirmReplace(entry.term);
                        }
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-amber-300 rounded outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        replacingBusy ||
                        !replacementValue.trim() ||
                        replacementValue.trim() === entry.term
                      }
                      onClick={() => void handleConfirmReplace(entry.term)}
                      className="px-3 py-1 text-xs font-medium rounded bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                    >
                      {replacingBusy ? "Updating…" : "Update All"}
                    </button>
                  </div>
                )}

                {isShowingUsages && (
                  <div className="px-3.5 py-2.5 bg-stone-50/70 border-t border-stone-200/80 space-y-2.5">
                    {searching ? (
                      <div className="text-xs text-stone-400">Searching project…</div>
                    ) : usages.length === 0 ? (
                      <div className="text-xs text-stone-400">
                        No usages found in active drafts.
                      </div>
                    ) : (
                      usages.map((u) => (
                        <div key={u.sectionId} className="space-y-1">
                          <button
                            type="button"
                            onClick={() => onJumpToSection(u.sectionId)}
                            className="text-xs font-semibold text-amber-800 hover:underline flex items-center gap-1.5"
                          >
                            <span>
                              {u.folderName} / {u.sectionTitle}
                            </span>
                            <span className="text-[11px] font-normal text-stone-400">
                              ({u.matchCount})
                            </span>
                          </button>
                          {u.snippets.map((s, idx) => (
                            <div
                              key={idx}
                              className="text-xs text-stone-600 pl-2.5 border-l-2 border-stone-200 font-serif"
                            >
                              {s}
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
