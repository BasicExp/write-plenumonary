import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Copy, Info, Plus, Replace, Search, Trash2 } from "lucide-react";
import type { ProjectIndex, ProjectService } from "../lib/project/projectService";
import {
  findWordUsagesAcrossProject,
  replaceWordAcrossProject,
  replaceWordInText,
  type WordGroup,
  type WordGroupsFile,
  type WordUsageMatch,
} from "../lib/project/wordGroups";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedSnippet(
  snippet: string,
  term: string,
  highlightClassName: string
): React.ReactNode {
  const trimmed = term.trim();
  if (!trimmed) return snippet;
  const escaped = escapeRegExp(trimmed);
  const prefix = /^\w/.test(trimmed) ? "\\b" : "";
  const suffix = /\w$/.test(trimmed) ? "\\b" : "";
  const regex = new RegExp(`(${prefix}${escaped}${suffix})`, "gi");
  const parts = snippet.split(regex);
  if (parts.length === 1) return snippet;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className={`${highlightClassName} rounded px-0.5 font-medium`}>
        {part}
      </mark>
    ) : (
      part
    )
  );
}

interface WordGroupEditorProps {
  group: WordGroup;
  wordGroups: WordGroupsFile;
  projectIndex: ProjectIndex;
  service: ProjectService;
  autoFocusAddWord?: boolean;
  onAutoFocusConsumed?: () => void;
  onSaveWordGroups: (next: WordGroupsFile) => Promise<void>;
  onFlushPendingSave: () => Promise<void>;
  onAfterBulkReplace: (sectionsUpdated: number, totalReplacements: number) => Promise<void>;
  onJumpToUsage: (sectionId: string, term: string, occurrenceIndex: number) => void;
}

export function WordGroupEditor({
  group,
  wordGroups,
  projectIndex,
  service,
  autoFocusAddWord = false,
  onAutoFocusConsumed,
  onSaveWordGroups,
  onFlushPendingSave,
  onAfterBulkReplace,
  onJumpToUsage,
}: WordGroupEditorProps) {
  const addWordInputRef = useRef<HTMLInputElement>(null);
  const [newWordTerm, setNewWordTerm] = useState("");

  const [activeTerm, setActiveTerm] = useState<string | null>(null);
  const [usages, setUsages] = useState<WordUsageMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const [replacingTerm, setReplacingTerm] = useState<string | null>(null);
  const [replacementValue, setReplacementValue] = useState("");
  const [preserveCase, setPreserveCase] = useState(true);
  const [replacingBusy, setReplacingBusy] = useState(false);
  const [copiedTerm, setCopiedTerm] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setActiveTerm(null);
    setUsages([]);
    setReplacingTerm(null);
    setReplacementValue("");
    setStatusMessage(null);
  }, [group.id]);

  useEffect(() => {
    if (autoFocusAddWord) {
      addWordInputRef.current?.focus();
      onAutoFocusConsumed?.();
    }
  }, [autoFocusAddWord, group.id, onAutoFocusConsumed]);

  const updateGroups = async (nextGroups: WordGroup[]) => {
    await onSaveWordGroups({
      ...wordGroups,
      groups: nextGroups,
    });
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

  const loadUsages = async (term: string) => {
    setActiveTerm(term);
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

  const handleToggleUsages = async (term: string) => {
    if (activeTerm === term) {
      setActiveTerm(null);
      setUsages([]);
      return;
    }
    setReplacingTerm(null);
    await loadUsages(term);
  };

  const handleToggleReplace = async (term: string) => {
    if (replacingTerm === term) {
      setReplacingTerm(null);
      return;
    }
    setReplacingTerm(term);
    setReplacementValue(term);
    await loadUsages(term);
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
        projectIndex.manifest.autoDrafting,
        preserveCase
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
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-stone-100/80 border border-stone-200/80 text-xs leading-relaxed text-stone-600">
          <Info className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p>
              Word Groups can be used to keep related ideas together like characters and places.
              You check where they are used and update them everywhere at once.
            </p>
            <p>
              Usage matches only look for exact whole words/phrases and ignore capitalization.
            </p>
          </div>
        </div>

        {statusMessage && (
          <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {statusMessage}
          </div>
        )}

        <form onSubmit={(e) => void handleAddWord(e)} className="flex gap-2">
          <input
            ref={addWordInputRef}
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
                      aria-expanded={isShowingUsages}
                      title={isShowingUsages ? "Hide usages" : "Show usages across project"}
                      onClick={() => void handleToggleUsages(entry.term)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
                        isShowingUsages
                          ? "bg-amber-100 text-amber-900"
                          : "text-stone-600 hover:bg-stone-100"
                      }`}
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Usages</span>
                    </button>
                    <button
                      type="button"
                      title="Replace all usages across project"
                      onClick={() => void handleToggleReplace(entry.term)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
                        isReplacing
                          ? "bg-amber-100 text-amber-900"
                          : "text-stone-600 hover:bg-stone-100"
                      }`}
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
                  <div className="px-3.5 py-2.5 bg-amber-50/70 border-t border-amber-200/80 space-y-2">
                    <div className="flex items-center gap-2">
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
                    <label className="inline-flex items-center gap-2 text-xs text-amber-950 cursor-pointer select-none">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={preserveCase}
                        aria-label="Match capitalization"
                        onClick={() => setPreserveCase((v) => !v)}
                        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                          preserveCase ? "bg-amber-600" : "bg-stone-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                            preserveCase ? "translate-x-3.5" : "translate-x-0.5"
                          }`}
                        />
                      </button>
                      <span>
                        Match Usage Capitalization <em className="italic text-amber-900/80">(e.g. Lamp → Camp)</em>
                      </span>
                    </label>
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
                        <div key={u.sectionId} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onJumpToUsage(u.sectionId, entry.term, 0)}
                              className="text-xs font-semibold text-amber-800 hover:underline flex items-center gap-1.5"
                            >
                              <span>
                                {u.folderName} / {u.sectionTitle}
                              </span>
                              <span className="text-[11px] font-normal text-stone-400">
                                ({u.matchCount})
                              </span>
                            </button>
                          </div>
                          {u.snippets.map((s, idx) => {
                            const previewTerm = replacementValue.trim() || entry.term;
                            const { text: afterText } = isReplacing
                              ? replaceWordInText(s, entry.term, previewTerm, preserveCase)
                              : { text: s };
                            return isReplacing ? (
                              <div
                                key={idx}
                                className="flex flex-col sm:flex-row sm:items-center gap-2 pl-2.5 border-l-2 border-stone-200"
                              >
                                <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-white border border-stone-200 text-xs text-stone-700 font-serif break-words">
                                  {renderHighlightedSnippet(
                                    s,
                                    entry.term,
                                    "bg-rose-200/80 text-rose-950"
                                  )}
                                </div>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="w-3.5 h-3.5 text-stone-400 shrink-0 hidden sm:block"
                                />
                                <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-white border border-stone-200 text-xs text-stone-700 font-serif flex items-start justify-between gap-2">
                                  <span className="min-w-0 break-words">
                                    {renderHighlightedSnippet(
                                      afterText,
                                      previewTerm,
                                      "bg-emerald-200/80 text-emerald-950"
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    title="Jump to usage in section"
                                    aria-label="Jump to usage in section"
                                    onClick={() => onJumpToUsage(u.sectionId, entry.term, idx)}
                                    className="p-0.5 rounded text-stone-400 hover:text-amber-800 hover:bg-amber-100/70 shrink-0 transition-colors"
                                  >
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2 pl-2.5 border-l-2 border-stone-200"
                              >
                                <span className="text-xs text-stone-600 font-serif truncate">
                                  {renderHighlightedSnippet(
                                    s,
                                    entry.term,
                                    "bg-amber-200/70 text-stone-900"
                                  )}
                                </span>
                                <button
                                  type="button"
                                  title="Jump to usage in section"
                                  aria-label="Jump to usage in section"
                                  onClick={() => onJumpToUsage(u.sectionId, entry.term, idx)}
                                  className="p-1 rounded text-stone-400 hover:text-amber-800 hover:bg-amber-100/70 shrink-0 transition-colors"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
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
