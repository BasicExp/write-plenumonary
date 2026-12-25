import { useState } from "react";
import {
  Folder,
  FolderPlus,
  FileText,
  Plus,
  ChevronRight,
  ChevronDown,
  Trash2,
  ArrowUp,
  ArrowDown,
  Pencil,
  Lock,
  WholeWord,
  Search,
  X,
} from "lucide-react";
import { normalizeSectionStatus, SECTION_STATUSES } from "../lib/project/projectSchema";
import { formatWordCount } from "../lib/project/wordCount";
import type { WordGroup } from "../lib/project/wordGroups";
import { STATUS_CHIP_STYLES } from "./StatusChipDropdown";
import type { FolderSummary } from "../lib/project/projectService";

interface SidebarProps {
  folders: FolderSummary[];
  activeSectionId: string | null;
  wordGroups: WordGroup[];
  activeWordGroupId: string | null;
  onSelectSection: (sectionId: string) => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (oldName: string, newName: string) => void;
  onDeleteFolder: (name: string) => void;
  onCreateSection: (folderName: string, title: string) => void;
  onDeleteSection: (folderName: string, slug: string) => void;
  onMoveSection: (folderName: string, slug: string, direction: "up" | "down") => void;
  onSelectWordGroup: (groupId: string) => void;
  onCreateWordGroup: (name: string) => void;
  onDeleteWordGroup: (group: WordGroup) => void;
}

export function Sidebar({
  folders,
  activeSectionId,
  wordGroups,
  activeWordGroupId,
  onSelectSection,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateSection,
  onDeleteSection,
  onMoveSection,
  onSelectWordGroup,
  onCreateWordGroup,
  onDeleteWordGroup,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [addingSectionIn, setAddingSectionIn] = useState<string | null>(null);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState("");
  const [addingWordGroup, setAddingWordGroup] = useState(false);
  const [newWordGroupName, setNewWordGroupName] = useState("");
  const [activeTab, setActiveTab] = useState<"folders" | "groups">("folders");
  const [searchQuery, setSearchQuery] = useState("");

  const toggleFolder = (name: string) => {
    setCollapsed((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const submitNewFolder = () => {
    const trimmed = newFolderName.trim();
    if (trimmed) {
      onCreateFolder(trimmed);
    }
    setNewFolderName("");
    setAddingFolder(false);
  };

  const submitNewSection = (folderName: string) => {
    const trimmed = newSectionTitle.trim();
    if (trimmed) {
      onCreateSection(folderName, trimmed);
    }
    setNewSectionTitle("");
    setAddingSectionIn(null);
  };

  const submitRenameFolder = (oldName: string) => {
    const trimmed = renameFolderValue.trim();
    if (trimmed && trimmed !== oldName) {
      onRenameFolder(oldName, trimmed);
    }
    setRenamingFolder(null);
  };

  const submitNewWordGroup = () => {
    const trimmed = newWordGroupName.trim();
    if (trimmed) {
      onCreateWordGroup(trimmed);
    }
    setNewWordGroupName("");
    setAddingWordGroup(false);
  };

  const query = searchQuery.trim().toLowerCase();
  const isSearching = query.length > 0;

  const sectionResults = isSearching
    ? folders.flatMap((folder) =>
        folder.sections
          .filter(
            (section) =>
              section.title.toLowerCase().includes(query) ||
              folder.name.toLowerCase().includes(query)
          )
          .map((section) => ({ folderName: folder.name, section }))
      )
    : [];

  const groupResults = isSearching
    ? wordGroups.flatMap((group) => {
        const matchedWord = group.words.find((w) => w.term.toLowerCase().includes(query));
        const matches =
          group.name.toLowerCase().includes(query) ||
          (group.description ?? "").toLowerCase().includes(query) ||
          Boolean(matchedWord);
        if (!matches) return [];
        return [{ group, matchedWord: matchedWord?.term }];
      })
    : [];

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Unified search */}
      <div className="px-2.5 pt-2.5 pb-1.5 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Search folders and word groups"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSearchQuery("");
            }}
            placeholder="Search folders & groups…"
            className="w-full pl-7 pr-7 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:border-amber-500 outline-none placeholder:text-stone-400"
          />
          {isSearching && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-100"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {isSearching ? (
        <div className="flex-1 overflow-y-auto px-2 pb-4 pt-1 space-y-1">
          {sectionResults.length === 0 && groupResults.length === 0 && (
            <div className="px-3 py-6 text-center text-xs text-stone-400">
              No matching folders or word groups.
            </div>
          )}

          {sectionResults.map(({ folderName, section }) => {
            const isActive = !activeWordGroupId && section.id === activeSectionId;
            const sectionStatus = normalizeSectionStatus(section.status);
            const statusStyle = STATUS_CHIP_STYLES[sectionStatus];
            const statusLabel =
              SECTION_STATUSES.find((s) => s.value === sectionStatus)?.label ?? "Draft";
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => {
                  onSelectSection(section.id);
                  setActiveTab("folders");
                  setSearchQuery("");
                }}
                className={`w-full text-left flex items-center gap-1.5 px-2 py-1.5 rounded-md transition-colors ${
                  isActive
                    ? "bg-amber-100/80 text-stone-900 font-medium"
                    : "text-stone-700 hover:bg-stone-200/60"
                }`}
              >
                <span
                  title={`Status: ${statusLabel}`}
                  aria-label={`Status: ${statusLabel}`}
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: statusStyle.dot }}
                />
                <FileText
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? "text-amber-700" : "text-stone-400"
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm truncate">
                    {section.title.trim() ? section.title : "No Heading"}
                  </div>
                  <div className="text-[11px] font-normal text-stone-400 truncate">
                    {folderName}
                  </div>
                </div>
              </button>
            );
          })}

          {groupResults.map(({ group, matchedWord }) => {
            const isSelected = group.id === activeWordGroupId;
            const subtitle = matchedWord
              ? `Contains "${matchedWord}"`
              : group.description?.trim()
                ? group.description.trim()
                : `${group.words.length} ${group.words.length === 1 ? "word" : "words"}`;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => {
                  onSelectWordGroup(group.id);
                  setActiveTab("groups");
                  setSearchQuery("");
                }}
                className={`w-full text-left flex items-center gap-1.5 px-2 py-1.5 rounded-md transition-colors ${
                  isSelected
                    ? "bg-amber-100/80 text-stone-900 font-medium"
                    : "text-stone-700 hover:bg-stone-200/60"
                }`}
              >
                <WholeWord
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected ? "text-amber-700" : "text-stone-400"
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm truncate">{group.name}</div>
                  <div className="text-[11px] font-normal text-stone-400 truncate">{subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {/* Segmented tabs */}
          <div className="px-2.5 pb-1.5 shrink-0">
            <div className="grid grid-cols-2 p-0.5 rounded-md bg-stone-200/70 border border-stone-200">
              <button
                type="button"
                onClick={() => setActiveTab("folders")}
                className={`py-1 rounded text-xs transition-colors ${
                  activeTab === "folders"
                    ? "bg-white text-stone-900 font-semibold shadow-sm"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Folders
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("groups")}
                className={`py-1 rounded text-xs transition-colors ${
                  activeTab === "groups"
                    ? "bg-white text-stone-900 font-semibold shadow-sm"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                Word Groups
              </button>
            </div>
          </div>

          {activeTab === "folders" ? (
            <>
              <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 shrink-0">
                <span>Folders</span>
                <button
                  type="button"
                  title="New folder"
                  aria-label="New folder"
                  onClick={() => setAddingFolder(true)}
                  className="p-1 rounded text-stone-500 hover:bg-stone-200/80 hover:text-stone-900"
                >
                  <FolderPlus className="w-4 h-4" />
                </button>
              </div>

              {addingFolder && (
                <div className="px-3 pb-2 shrink-0">
                  <input
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submitNewFolder();
                      if (e.key === "Escape") {
                        setAddingFolder(false);
                        setNewFolderName("");
                      }
                    }}
                    onBlur={submitNewFolder}
                    placeholder="Folder name…"
                    className="w-full px-2 py-1 text-sm bg-white border border-amber-400 rounded outline-none"
                  />
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-2">
                {folders.length === 0 && !addingFolder && (
                  <div className="px-3 py-6 text-center text-xs text-stone-400">
                    No folders yet. Click <strong>+ Folder</strong> to add one.
                  </div>
                )}

                {folders.map((folder) => {
          const isCollapsed = Boolean(collapsed[folder.name]);
          return (
            <div key={folder.name} className="select-none">
              <div className="group flex items-center gap-1 px-1.5 py-1 rounded hover:bg-stone-200/60">
                <button
                  type="button"
                  onClick={() => toggleFolder(folder.name)}
                  className="text-stone-400 hover:text-stone-700"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <Folder className="w-3.5 h-3.5 text-stone-500 shrink-0" />

                {renamingFolder === folder.name ? (
                  <input
                    autoFocus
                    value={renameFolderValue}
                    onChange={(e) => setRenameFolderValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submitRenameFolder(folder.name);
                      if (e.key === "Escape") setRenamingFolder(null);
                    }}
                    onBlur={() => submitRenameFolder(folder.name)}
                    className="flex-1 min-w-0 px-1 py-0.5 text-xs bg-white border border-amber-400 rounded outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleFolder(folder.name)}
                    className="flex-1 min-w-0 text-left text-xs font-semibold text-stone-700 truncate"
                  >
                    {folder.name}
                  </button>
                )}

                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    title="Add section"
                    onClick={() => {
                      setCollapsed((p) => ({ ...p, [folder.name]: false }));
                      setAddingSectionIn(folder.name);
                    }}
                    className="p-0.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-300/60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Rename folder"
                    onClick={() => {
                      setRenamingFolder(folder.name);
                      setRenameFolderValue(folder.name);
                    }}
                    className="p-0.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-300/60"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Delete folder"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete folder "${folder.name}" and all its sections & drafts?`
                        )
                      ) {
                        onDeleteFolder(folder.name);
                      }
                    }}
                    className="p-0.5 rounded text-stone-400 hover:text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="mt-0.5 pl-4 space-y-0.5">
                  {folder.sections.map((section, idx) => {
                    const isActive = !activeWordGroupId && section.id === activeSectionId;
                    const sectionStatus = normalizeSectionStatus(section.status);
                    const statusStyle = STATUS_CHIP_STYLES[sectionStatus];
                    const statusLabel =
                      SECTION_STATUSES.find((s) => s.value === sectionStatus)?.label ?? "Draft";
                    return (
                      <div
                        key={section.id}
                        className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors ${
                          isActive
                            ? "bg-amber-100/80 text-stone-900 font-medium"
                            : "text-stone-700 hover:bg-stone-200/60"
                        }`}
                        onClick={() => onSelectSection(section.id)}
                      >
                        <span
                          title={`Status: ${statusLabel}`}
                          aria-label={`Status: ${statusLabel}`}
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: statusStyle.dot }}
                        />
                        <FileText
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? "text-amber-700" : "text-stone-400"
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm truncate flex items-center gap-1.5">
                            {section.title.trim() ? (
                              <span className="truncate">{section.title}</span>
                            ) : (
                              <span className="truncate italic font-normal text-stone-400">
                                No Heading
                              </span>
                            )}
                            {normalizeSectionStatus(section.status) === "finished" && (
                              <Lock
                                className="w-3 h-3 text-emerald-600 shrink-0"
                                aria-label="Finished (locked)"
                              />
                            )}
                          </div>
                          <div className="text-[11px] text-stone-400 flex items-center gap-2">
                            <span>{formatWordCount(section.wordCount)} w</span>
                            <span>·</span>
                            <span>
                              {section.draftCount} {section.draftCount === 1 ? "draft" : "drafts"}
                            </span>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="Move up"
                            disabled={idx === 0}
                            onClick={() => onMoveSection(folder.name, section.slug, "up")}
                            className="p-0.5 rounded text-stone-400 hover:text-stone-800 disabled:opacity-20"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Move down"
                            disabled={idx === folder.sections.length - 1}
                            onClick={() => onMoveSection(folder.name, section.slug, "down")}
                            className="p-0.5 rounded text-stone-400 hover:text-stone-800 disabled:opacity-20"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Delete section"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete section "${section.title || "No Heading"}" and all its drafts?`
                                )
                              ) {
                                onDeleteSection(folder.name, section.slug);
                              }
                            }}
                            className="p-0.5 rounded text-stone-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {addingSectionIn === folder.name && (
                    <div className="pt-1 pr-1">
                      <input
                        autoFocus
                        value={newSectionTitle}
                        onChange={(e) => setNewSectionTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") submitNewSection(folder.name);
                          if (e.key === "Escape") {
                            setAddingSectionIn(null);
                            setNewSectionTitle("");
                          }
                        }}
                        onBlur={() => submitNewSection(folder.name)}
                        placeholder="Section title…"
                        className="w-full px-2 py-1 text-sm bg-white border border-amber-400 rounded outline-none"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 shrink-0">
                <span>Word Groups</span>
                <button
                  type="button"
                  title="New word group"
                  aria-label="New word group"
                  onClick={() => setAddingWordGroup(true)}
                  className="p-1 rounded text-stone-500 hover:bg-stone-200/80 hover:text-stone-900"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {addingWordGroup && (
                <div className="px-3 pb-2 shrink-0">
                  <input
                    autoFocus
                    value={newWordGroupName}
                    onChange={(e) => setNewWordGroupName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submitNewWordGroup();
                      if (e.key === "Escape") {
                        setAddingWordGroup(false);
                        setNewWordGroupName("");
                      }
                    }}
                    onBlur={submitNewWordGroup}
                    placeholder="Word group name…"
                    className="w-full px-2 py-1 text-sm bg-white border border-amber-400 rounded outline-none"
                  />
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
                {wordGroups.length === 0 && !addingWordGroup && (
                  <div className="px-3 py-6 text-center text-xs text-stone-400">
                    No word groups yet. Click <strong>+</strong> to add one.
                  </div>
                )}

                {wordGroups.map((group) => {
                  const isSelected = group.id === activeWordGroupId;
                  return (
                    <div
                      key={group.id}
                      onClick={() => onSelectWordGroup(group.id)}
                      className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-amber-100/80 text-stone-900 font-medium"
                          : "text-stone-700 hover:bg-stone-200/60"
                      }`}
                    >
                      <WholeWord
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? "text-amber-700" : "text-stone-400"
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm truncate">{group.name}</div>
                        <div className="text-[11px] font-normal text-stone-400 truncate">
                          {group.description?.trim()
                            ? group.description.trim()
                            : `${group.words.length} ${group.words.length === 1 ? "word" : "words"}`}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title="Delete word group"
                          onClick={() => onDeleteWordGroup(group)}
                          className="p-0.5 rounded text-stone-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      <div className="shrink-0 px-3 py-2.5 border-t border-stone-200/80 text-[11px] leading-snug text-stone-400">
        <span className="font-semibold text-stone-600">You Are Write</span>
        <span className="mx-1">·</span>
        <a
          href="https://plenumonary.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-amber-700 underline decoration-amber-700/40 underline-offset-2 hover:text-amber-800 hover:decoration-amber-800 transition-colors"
        >
          Plenumonary Studios
        </a>
      </div>
    </div>
  );
}
