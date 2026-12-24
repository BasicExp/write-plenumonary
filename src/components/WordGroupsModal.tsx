import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Plus,
  Replace,
  Search,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import type { ProjectIndex, ProjectService } from "../lib/project/projectService";
import {
  createWordGroupId,
  findWordUsagesAcrossProject,
  replaceWordAcrossProject,
  type WordGroup,
  type WordGroupsFile,
  type WordUsageMatch,
} from "../lib/project/wordGroups";

interface WordGroupsModalProps {
  wordGroups: WordGroupsFile;
  projectIndex: ProjectIndex;
  service: ProjectService;
  onSaveWordGroups: (next: WordGroupsFile) => Promise<void>;
  onFlushPendingSave: () => Promise<void>;
  onAfterBulkReplace: (sectionsUpdated: number, totalReplacements: number) => Promise<void>;
  onJumpToSection: (sectionId: string) => void;
  onClose: () => void;
}

export function WordGroupsModal({
  wordGroups,
  projectIndex,
  service,
  onSaveWordGroups,
  onFlushPendingSave,
  onAfterBulkReplace,
  onJumpToSection,
  onClose,
}: WordGroupsModalProps) {
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    wordGroups.groups[0]?.id ?? null
  );
  const [newGroupName, setNewGroupName] = useState("");
  const [newWordTerm, setNewWordTerm] = useState("");
  const [newWordNote, setNewWordNote] = useState("");

  const [activeTerm, setActiveTerm] = useState<string | null>(null);
  const [usages, setUsages] = useState<WordUsageMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const [replacingTerm, setReplacingTerm] = useState<string | null>(null);
  const [replacementValue, setReplacementValue] = useState("");
  const [replacingBusy, setReplacingBusy] = useState(false);
  const [copiedTerm, setCopiedTerm] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const activeGroup: WordGroup | undefined = wordGroups.groups.find(
    (g) => g.id === selectedGroupId
  );

  const updateGroups = async (nextGroups: WordGroup[]) => {
    await onSaveWordGroups({
      ...wordGroups,
      groups: nextGroups,
    });
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newGroupName.trim();
    if (!name) return;
    const created: WordGroup = { id: createWordGroupId(name), name, words: [] };
    await updateGroups([...wordGroups.groups, created]);
    setSelectedGroupId(created.id);
    setNewGroupName("");
  };

  const handleDeleteGroup = async (group: WordGroup) => {
    if (!window.confirm(`Delete word group "${group.name}"? This does not edit your prose.`)) {
      return;
    }
    const next = wordGroups.groups.filter((g) => g.id !== group.id);
    await updateGroups(next);
    if (selectedGroupId === group.id) {
      setSelectedGroupId(next[0]?.id ?? null);
      setActiveTerm(null);
      setUsages([]);
    }
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const term = newWordTerm.trim();
    if (!term) return;
    const note = newWordNote.trim() || undefined;
    const alreadyExists = activeGroup.words.some(
      (w) => w.term.toLowerCase() === term.toLowerCase()
    );
    if (alreadyExists) {
      setStatusMessage(`"${term}" is already in this group.`);
      return;
    }
    const next = wordGroups.groups.map((g) =>
      g.id === activeGroup.id
        ? { ...g, words: [...g.words, { term, ...(note ? { note } : {}) }] }
        : g
    );
    await updateGroups(next);
    setNewWordTerm("");
    setNewWordNote("");
    setStatusMessage(null);
  };

  const handleRemoveWord = async (term: string) => {
    if (!activeGroup) return;
    const next = wordGroups.groups.map((g) =>
      g.id === activeGroup.id
        ? { ...g, words: g.words.filter((w) => w.term !== term) }
        : g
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
    if (!activeGroup) return;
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

      // Update the word inside the group as well
      const nextGroups = wordGroups.groups.map((g) =>
        g.id === activeGroup.id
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden flex flex-col h-[76vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50 shrink-0">
          <div className="flex items-center gap-2">
            <Tags className="w-4 h-4 text-amber-700" />
            <h2 className="text-sm font-semibold text-stone-900">Word Groups</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close word groups"
            className="p-1 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* Left: groups list */}
          <aside className="w-56 shrink-0 border-r border-stone-200 bg-stone-50/70 flex flex-col">
            <form onSubmit={(e) => void handleCreateGroup(e)} className="p-2.5 border-b border-stone-200/80 flex gap-1.5">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="New group…"
                className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
              />
              <button
                type="submit"
                title="Add word group"
                className="p-1 rounded-md bg-stone-900 text-white hover:bg-stone-800 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {wordGroups.groups.length === 0 && (
                <div className="px-2 py-6 text-center text-xs text-stone-400">
                  No word groups yet. Create one for characters, places, or terms.
                </div>
              )}
              {wordGroups.groups.map((group) => {
                const isSelected = group.id === selectedGroupId;
                return (
                  <div
                    key={group.id}
                    onClick={() => {
                      setSelectedGroupId(group.id);
                      setActiveTerm(null);
                      setUsages([]);
                      setReplacingTerm(null);
                      setStatusMessage(null);
                    }}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-md cursor-pointer text-xs transition-colors ${
                      isSelected
                        ? "bg-amber-100/80 text-stone-900 font-semibold"
                        : "text-stone-700 hover:bg-stone-200/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{group.name}</div>
                      <div className="text-[11px] font-normal text-stone-400">
                        {group.words.length} {group.words.length === 1 ? "word" : "words"}
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Delete group"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteGroup(group);
                      }}
                      className="p-1 rounded text-stone-400 opacity-0 group-hover:opacity-100 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right: words & usages */}
          <div className="flex-1 flex flex-col min-w-0 p-5 overflow-y-auto space-y-4">
            {!activeGroup ? (
              <div className="flex-1 flex items-center justify-center text-xs text-stone-400">
                Select or create a word group to manage related terms.
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-stone-900">{activeGroup.name}</h3>
                  {activeGroup.description && (
                    <p className="text-xs text-stone-500">{activeGroup.description}</p>
                  )}
                </div>

                {statusMessage && (
                  <div className="px-3 py-2 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    {statusMessage}
                  </div>
                )}

                <form onSubmit={(e) => void handleAddWord(e)} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newWordTerm}
                    onChange={(e) => setNewWordTerm(e.target.value)}
                    placeholder="Add word or phrase…"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                  />
                  <input
                    type="text"
                    value={newWordNote}
                    onChange={(e) => setNewWordNote(e.target.value)}
                    placeholder="Optional note…"
                    className="w-40 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="space-y-1.5">
                  {activeGroup.words.length === 0 && (
                    <div className="py-6 text-center text-xs text-stone-400 border border-dashed border-stone-200 rounded-lg">
                      No words added yet.
                    </div>
                  )}

                  {activeGroup.words.map((entry) => {
                    const isReplacing = replacingTerm === entry.term;
                    const isShowingUsages = activeTerm === entry.term;
                    return (
                      <div
                        key={entry.term}
                        className="rounded-lg border border-stone-200 bg-stone-50/60 overflow-hidden"
                      >
                        <div className="px-3 py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-medium text-stone-900">{entry.term}</span>
                            {entry.note && (
                              <span className="ml-2 text-xs text-stone-400">{entry.note}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="Copy term"
                              onClick={() => void handleCopyTerm(entry.term)}
                              className="p-1 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-200/70"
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
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                                isShowingUsages
                                  ? "bg-amber-100 text-amber-900"
                                  : "text-stone-600 hover:bg-stone-200/70"
                              }`}
                            >
                              <Search className="w-3 h-3" />
                              <span>Find</span>
                            </button>
                            <button
                              type="button"
                              title="Replace all usages across project"
                              onClick={() => {
                                setReplacingTerm(isReplacing ? null : entry.term);
                                setReplacementValue(entry.term);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-stone-600 hover:bg-stone-200/70"
                            >
                              <Replace className="w-3 h-3" />
                              <span>Replace</span>
                            </button>
                            <button
                              type="button"
                              title="Remove word from group"
                              onClick={() => void handleRemoveWord(entry.term)}
                              className="p-1 rounded text-stone-400 hover:text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isReplacing && (
                          <div className="px-3 py-2 bg-amber-50/70 border-t border-amber-200/80 flex items-center gap-2">
                            <span className="text-[11px] text-amber-950 shrink-0">Replace with:</span>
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
                              className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-amber-300 rounded outline-none"
                            />
                            <button
                              type="button"
                              disabled={replacingBusy || !replacementValue.trim() || replacementValue.trim() === entry.term}
                              onClick={() => void handleConfirmReplace(entry.term)}
                              className="px-2.5 py-1 text-[11px] font-medium rounded bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                            >
                              {replacingBusy ? "Updating…" : "Update All"}
                            </button>
                          </div>
                        )}

                        {isShowingUsages && (
                          <div className="px-3 py-2 bg-white border-t border-stone-200/80 space-y-2">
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
                                    onClick={() => {
                                      onJumpToSection(u.sectionId);
                                      onClose();
                                    }}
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
                                      className="text-[11px] text-stone-600 pl-2 border-l-2 border-stone-200 font-serif"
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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
