import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  EyeOff,
  Highlighter,
  MessageSquarePlus,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import {
  getHighlightColorPreset,
  normalizeHighlightComments,
  type HighlightRegion,
} from "../lib/project/highlights";
import type { DraftFrontmatter } from "../lib/project/projectSchema";

interface RevisionsPanelProps {
  mode: "inspector" | "typewriter";
  frontmatter: DraftFrontmatter;
  isViewingHistorical: boolean;
  isFinished: boolean;
  highlights: HighlightRegion[];
  activeHighlightId: string | null;
  commentFocusRequest: { highlightId: string; nonce: number } | null;
  onFocusHighlight: (highlightId: string) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onSaveHighlightComment: (highlightId: string, text: string) => void;
  onDeleteHighlightComment: (highlightId: string) => void;
  onBack?: () => void;
  onHideRevisions?: () => void;
}

export function RevisionsPanel({
  mode,
  frontmatter,
  isViewingHistorical,
  isFinished,
  highlights,
  activeHighlightId,
  commentFocusRequest,
  onFocusHighlight,
  onRemoveHighlight,
  onSaveHighlightComment,
  onDeleteHighlightComment,
  onBack,
  onHideRevisions,
}: RevisionsPanelProps) {
  const [editingHighlightId, setEditingHighlightId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const fieldsLocked = isViewingHistorical || isFinished;
  const allComments = normalizeHighlightComments(frontmatter.highlightComments);

  useEffect(() => {
    if (!activeHighlightId) return;
    const frame = window.requestAnimationFrame(() => {
      cardRefs.current[activeHighlightId]?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeHighlightId]);

  useEffect(() => {
    if (!commentFocusRequest) return;
    const existing = normalizeHighlightComments(frontmatter.highlightComments).find(
      (c) => c.highlightId === commentFocusRequest.highlightId
    );
    setEditingHighlightId(commentFocusRequest.highlightId);
    setCommentDraft(existing?.text ?? "");
    const frame = window.requestAnimationFrame(() => {
      cardRefs.current[commentFocusRequest.highlightId]?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
      commentInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [commentFocusRequest, frontmatter.highlightComments]);

  useEffect(() => {
    if (!editingHighlightId) return;
    const frame = window.requestAnimationFrame(() => {
      commentInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingHighlightId]);

  const submitComment = (highlightId: string) => {
    const trimmed = commentDraft.trim();
    if (!trimmed) {
      onDeleteHighlightComment(highlightId);
    } else {
      onSaveHighlightComment(highlightId, trimmed);
    }
    setEditingHighlightId(null);
    setCommentDraft("");
  };

  return (
    <aside className="w-72 shrink-0 border-l border-stone-200 bg-stone-100/70 flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {mode === "inspector" && onBack && (
            <button
              type="button"
              onClick={onBack}
              title="Back to section details"
              aria-label="Back to section details"
              className="p-1 -ml-1 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <Highlighter className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-600 truncate">
            Revisions ({highlights.length})
          </span>
        </div>

        {mode === "typewriter" && onHideRevisions && (
          <button
            type="button"
            onClick={onHideRevisions}
            title="Hide Revisions"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition-colors shrink-0"
          >
            <EyeOff className="w-3 h-3" />
            <span>Hide Revisions</span>
          </button>
        )}
      </div>

      {/* Full-height scrollable list of revisions */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
        {highlights.length === 0 ? (
          <p className="text-xs text-stone-400 leading-relaxed">
            No revisions yet. Select text and click Highlight in the toolbar to add a revision.
          </p>
        ) : (
          highlights.map((hl) => {
            const isActive = hl.id === activeHighlightId;
            const comment = allComments.find((c) => c.highlightId === hl.id) ?? null;
            const isEditing = editingHighlightId === hl.id;
            const colorPreset = getHighlightColorPreset(hl.color);
            return (
              <div
                key={hl.id}
                ref={(el) => {
                  cardRefs.current[hl.id] = el;
                }}
                className={`group rounded-lg border p-2.5 space-y-2 transition-colors ${
                  isActive
                    ? "bg-amber-50/90 border-amber-300"
                    : "bg-white/85 border-stone-200/90 hover:border-stone-300"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onFocusHighlight(hl.id)}
                    title="Jump to highlight"
                    style={{ borderLeftColor: colorPreset.accent }}
                    className="flex-1 min-w-0 text-left border-l-2 pl-2 text-xs font-serif text-stone-800 hover:text-stone-950 line-clamp-3 break-words cursor-pointer"
                  >
                    {hl.text || "Highlighted passage"}
                  </button>
                  {!fieldsLocked && (
                    <button
                      type="button"
                      title="Remove highlight"
                      aria-label="Remove highlight"
                      onClick={() => onRemoveHighlight(hl.id)}
                      className={`p-0.5 rounded text-stone-400 hover:text-red-600 hover:bg-red-50 shrink-0 transition-opacity ${
                        isActive ? "opacity-80 hover:opacity-100" : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {isEditing && !fieldsLocked ? (
                  <div className="space-y-1.5 pt-1 border-t border-stone-200/60">
                    <textarea
                      ref={commentInputRef}
                      rows={2}
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          submitComment(hl.id);
                        } else if (e.key === "Escape") {
                          setEditingHighlightId(null);
                          setCommentDraft("");
                        }
                      }}
                      placeholder="Write a comment…"
                      className="w-full px-2 py-1.5 text-xs text-stone-800 bg-white border border-amber-300 rounded-md focus:border-amber-500 outline-none resize-none placeholder:text-stone-400"
                    />
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingHighlightId(null);
                          setCommentDraft("");
                        }}
                        className="px-2 py-0.5 text-[11px] rounded text-stone-500 hover:bg-stone-200/70"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => submitComment(hl.id)}
                        className="px-2.5 py-0.5 text-[11px] font-medium rounded bg-stone-900 text-white hover:bg-stone-800"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : comment ? (
                  <div className="pt-1 border-t border-stone-200/60">
                    <div className="group/comment rounded bg-stone-50/90 border border-stone-200/70 px-2 py-1.5 flex items-start justify-between gap-1.5">
                      <p className="text-xs text-stone-700 leading-relaxed whitespace-pre-wrap break-words min-w-0 flex-1">
                        {comment.text}
                      </p>
                      {!fieldsLocked && (
                        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover/comment:opacity-100 transition-opacity">
                          <button
                            type="button"
                            title="Edit comment"
                            aria-label="Edit comment"
                            onClick={() => {
                              setEditingHighlightId(hl.id);
                              setCommentDraft(comment.text);
                            }}
                            className="p-0.5 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete comment"
                            aria-label="Delete comment"
                            onClick={() => onDeleteHighlightComment(hl.id)}
                            className="p-0.5 rounded text-stone-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  !fieldsLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHighlightId(hl.id);
                        setCommentDraft("");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-amber-800 transition-colors"
                    >
                      <MessageSquarePlus className="w-3 h-3" />
                      <span>Add comment</span>
                    </button>
                  )
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
