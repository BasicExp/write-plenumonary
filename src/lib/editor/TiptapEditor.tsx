import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, Extension, Mark, Node } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Typography from "@tiptap/extension-typography";
import { Markdown } from "tiptap-markdown";
import { ensureGoogleFontLoaded } from "../project/googleFonts";
import { buildWholeWordRegex } from "../project/wordGroups";
import {
  DEFAULT_EDITOR_TOOLBAR,
  DEFAULT_TYPOGRAPHY,
  FONT_PRESETS,
  type EditorToolbarSettings,
  type TypographySettings,
} from "../project/projectSchema";
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Minus,
  SeparatorHorizontal,
  Undo2,
  Redo2,
  Settings,
} from "lucide-react";

const AUTO_PAGE_HEIGHT_PX = 883; // US Letter 11in - 2 * 0.9in print margins = 9.2in @ 96dpi

const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-page-break]" }, { tag: "div.page-break" }];
  },
  renderHTML() {
    return ["div", { "data-page-break": "", class: "page-break" }];
  },
  addStorage() {
    return {
      markdown: {
        serialize(state: { write: (s: string) => void; closeBlock: (n: unknown) => void }, node: unknown) {
          state.write('<div data-page-break="" class="page-break"></div>');
          state.closeBlock(node);
        },
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () =>
        this.editor
          .chain()
          .focus()
          .insertContent({ type: this.name })
          .run(),
    };
  },
});

const InlineTextStyle = Mark.create({
  name: "inlineTextStyle",
  addAttributes() {
    return {
      fontFamily: {
        default: null,
        parseHTML: (el) => {
          const val = el.style.fontFamily?.trim();
          if (!val || val.length > 200 || /url\s*\(|[<>{};\\`]/i.test(val)) return null;
          return /^[a-zA-Z0-9\s,"'-]+$/.test(val) ? val : null;
        },
        renderHTML: () => ({}),
      },
      fontSize: {
        default: null,
        parseHTML: (el) => {
          const m = el.style.fontSize?.trim().match(/^(\d{1,2})px$/i);
          if (!m) return null;
          const n = Number.parseInt(m[1], 10);
          return n >= 10 && n <= 72 ? `${n}px` : null;
        },
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: "span",
        getAttrs: (node) => {
          const el = node as HTMLElement;
          if (!el.style?.fontFamily && !el.style?.fontSize) return false;
          return {};
        },
      },
    ];
  },
  renderHTML({ mark }) {
    const parts: string[] = [];
    if (mark.attrs.fontFamily) parts.push(`font-family: ${mark.attrs.fontFamily}`);
    if (mark.attrs.fontSize) parts.push(`font-size: ${mark.attrs.fontSize}`);
    return parts.length > 0 ? ["span", { style: parts.join("; ") }, 0] : ["span", {}, 0];
  },
});

const TabIndent = Extension.create({
  name: "tabIndent",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive("listItem")) {
          this.editor.chain().focus().sinkListItem("listItem").run();
          return true;
        }
        const { state, dispatch } = this.editor.view;
        dispatch(state.tr.insertText("\t", state.selection.from, state.selection.to));
        return true;
      },
      "Shift-Tab": () => {
        if (this.editor.isActive("listItem")) {
          this.editor.chain().focus().liftListItem("listItem").run();
          return true;
        }
        const { state, dispatch } = this.editor.view;
        const { $from } = state.selection;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset);
        if (textBefore.endsWith("\t")) {
          dispatch(state.tr.delete($from.pos - 1, $from.pos));
          return true;
        }
        const leadingTabMatch = $from.parent.textContent.match(/^(\t| {1,4})/);
        if (leadingTabMatch) {
          const start = $from.start();
          dispatch(state.tr.delete(start, start + leadingTabMatch[0].length));
        }
        return true;
      },
    };
  },
});

interface TiptapEditorProps {
  /** Unique key representing the loaded document (e.g. sectionId + draftFile + reloadVersion) */
  documentKey: string;
  markdown: string;
  heading?: string;
  subheading?: string;
  tabSize?: number;
  typography?: TypographySettings;
  toolbar?: EditorToolbarSettings;
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  readOnly?: boolean;
  focusMatch?: {
    term: string;
    occurrenceIndex: number;
    nonce: number;
    matchSubstring?: boolean;
  } | null;
  onChange: (markdown: string) => void;
  onHeadingChange?: (value: string) => void;
  onSubheadingChange?: (value: string) => void;
  onFontOverrideChange?: (patch: { fontFamily?: string; fontSizePx?: number }) => void;
  onOpenSettings?: () => void;
}

export function TiptapEditor({
  documentKey,
  markdown,
  heading = "",
  subheading = "",
  tabSize = 8,
  typography = DEFAULT_TYPOGRAPHY,
  toolbar = DEFAULT_EDITOR_TOOLBAR,
  fontFamilyOverride,
  fontSizeOverride,
  readOnly = false,
  focusMatch = null,
  onChange,
  onHeadingChange,
  onSubheadingChange,
  onFontOverrideChange,
  onOpenSettings,
}: TiptapEditorProps) {
  const isApplyingExternal = useRef(false);
  const lastDocKey = useRef<string>(documentKey);
  const contentContainerRef = useRef<HTMLDivElement>(null);
  const [autoPageBreaks, setAutoPageBreaks] = useState<Array<{ y: number; pageNumber: number }>>([]);
  const subheadingRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingSubheadingFocusRef = useRef(false);
  const [revealSubheading, setRevealSubheading] = useState(false);
  const [, setSelectionTick] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      PageBreak,
      InlineTextStyle,
      TabIndent,
      Typography,
      Placeholder.configure({
        placeholder: "Begin writing…",
      }),
      Markdown.configure({
        html: true,
        tightLists: true,
        bulletListMarker: "-",
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content: markdown,
    editable: !readOnly,
    onSelectionUpdate: () => {
      setSelectionTick((t) => t + 1);
    },
    onUpdate: ({ editor: instance }) => {
      if (isApplyingExternal.current) return;
      const mdStorage = instance.storage.markdown as { getMarkdown: () => string } | undefined;
      const nextMd = mdStorage ? mdStorage.getMarkdown() : instance.getText();
      onChangeRef.current(nextMd);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  useEffect(() => {
    if (!editor) return;
    if (lastDocKey.current !== documentKey) {
      lastDocKey.current = documentKey;
      isApplyingExternal.current = true;
      editor.commands.setContent(markdown, false);
      isApplyingExternal.current = false;
      setRevealSubheading(false);
    }
  }, [editor, documentKey, markdown]);

  useEffect(() => {
    if (!editor || readOnly || focusMatch) return;
    window.requestAnimationFrame(() => {
      editor.chain().focus("end", { scrollIntoView: false }).run();
      const container = scrollContainerRef.current;
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    });
  }, [editor, documentKey, readOnly, focusMatch]);

  const effectiveBodyFont = fontFamilyOverride || typography.body.fontFamily;
  const effectiveBodySize =
    typeof fontSizeOverride === "number" && fontSizeOverride > 0
      ? fontSizeOverride
      : typography.body.fontSizePx;

  useEffect(() => {
    ensureGoogleFontLoaded(typography.h1.fontFamily);
    ensureGoogleFontLoaded(typography.h2.fontFamily);
    ensureGoogleFontLoaded(typography.h3.fontFamily);
    ensureGoogleFontLoaded(effectiveBodyFont);
  }, [typography, effectiveBodyFont]);

  useEffect(() => {
    if (revealSubheading && pendingSubheadingFocusRef.current) {
      pendingSubheadingFocusRef.current = false;
      subheadingRef.current?.focus();
    }
  }, [revealSubheading]);

  useEffect(() => {
    if (!editor || !focusMatch || !focusMatch.term.trim()) return;
    const regex = focusMatch.matchSubstring
      ? new RegExp(
          focusMatch.term
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
            .replace(/['’]/g, "['’]")
            .replace(/["“”]/g, '["“”]'),
          "gi"
        )
      : buildWholeWordRegex(focusMatch.term);

    let seen = 0;
    let foundFrom: number | null = null;
    let foundTo: number | null = null;

    editor.state.doc.descendants((node, pos) => {
      if (foundFrom !== null) return false;
      if (!node.isText || !node.text) return;
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(node.text)) !== null) {
        if (seen === focusMatch.occurrenceIndex) {
          foundFrom = pos + match.index;
          foundTo = pos + match.index + match[0].length;
          return false;
        }
        seen += 1;
      }
    });

    if (foundFrom !== null && foundTo !== null) {
      const targetFrom = foundFrom;
      const targetTo = foundTo;
      window.requestAnimationFrame(() => {
        editor.chain().setTextSelection({ from: targetFrom, to: targetTo }).focus(undefined, { scrollIntoView: false }).run();
        const container = scrollContainerRef.current;
        if (!container) return;
        try {
          const coords = editor.view.coordsAtPos(targetFrom);
          const containerRect = container.getBoundingClientRect();
          const targetTop =
            container.scrollTop + (coords.top - containerRect.top) - containerRect.height / 2;
          container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
        } catch {
          editor.commands.scrollIntoView();
        }
      });
    }
  }, [editor, documentKey, focusMatch]);

  useEffect(() => {
    const container = contentContainerRef.current;
    if (!container) return;

    const recalculate = () => {
      const containerRect = container.getBoundingClientRect();
      const totalHeight = container.scrollHeight;
      const manualEls = Array.from(
        container.querySelectorAll<HTMLElement>("div[data-page-break], div.page-break")
      );
      const manualPositions = manualEls
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            top: rect.top - containerRect.top,
            bottom: rect.bottom - containerRect.top,
          };
        })
        .sort((a, b) => a.top - b.top);

      const guides: Array<{ y: number; pageNumber: number }> = [];
      let segmentStart = 0;
      let pageNumber = 1;

      for (const brk of manualPositions) {
        let nextY = segmentStart + AUTO_PAGE_HEIGHT_PX;
        while (nextY < brk.top - 24) {
          pageNumber += 1;
          guides.push({ y: nextY, pageNumber });
          nextY += AUTO_PAGE_HEIGHT_PX;
        }
        segmentStart = brk.bottom;
        pageNumber += 1;
      }

      let nextY = segmentStart + AUTO_PAGE_HEIGHT_PX;
      while (nextY < totalHeight - 24) {
        pageNumber += 1;
        guides.push({ y: nextY, pageNumber });
        nextY += AUTO_PAGE_HEIGHT_PX;
      }

      setAutoPageBreaks((prev) => {
        if (
          prev.length === guides.length &&
          prev.every(
            (item, idx) =>
              Math.abs(item.y - guides[idx].y) < 1 && item.pageNumber === guides[idx].pageNumber
          )
        ) {
          return prev;
        }
        return guides;
      });
    };

    recalculate();
    const observer = new ResizeObserver(recalculate);
    observer.observe(container);
    return () => observer.disconnect();
  }, [editor, markdown, heading, subheading, typography, effectiveBodySize, tabSize]);

  if (!editor) {
    return null;
  }

  const activeInlineAttrs = editor.getAttributes("inlineTextStyle") as {
    fontFamily?: string | null;
    fontSize?: string | null;
  };
  const currentInlineFont = activeInlineAttrs.fontFamily ?? "";
  const currentInlineSize = activeInlineAttrs.fontSize
    ? activeInlineAttrs.fontSize.replace(/px$/i, "")
    : "";

  const applyInlineStyle = (
    patch: { fontFamily?: string | null; fontSize?: string | null },
    refocus = true
  ) => {
    const nextAttrs = {
      fontFamily:
        patch.fontFamily !== undefined ? patch.fontFamily : activeInlineAttrs.fontFamily ?? null,
      fontSize: patch.fontSize !== undefined ? patch.fontSize : activeInlineAttrs.fontSize ?? null,
    };
    const hasSelection = !editor.state.selection.empty;
    if (!nextAttrs.fontFamily && !nextAttrs.fontSize) {
      if (hasSelection) {
        if (refocus) {
          editor.chain().focus().unsetMark("inlineTextStyle").run();
        } else {
          editor.commands.unsetMark("inlineTextStyle");
        }
      } else if (refocus) {
        editor.chain().focus().unsetMark("inlineTextStyle", { extendEmptyMarkRange: true }).run();
      } else {
        editor.commands.unsetMark("inlineTextStyle", { extendEmptyMarkRange: true });
      }
      setSelectionTick((t) => t + 1);
      return;
    }
    if (nextAttrs.fontFamily) {
      ensureGoogleFontLoaded(nextAttrs.fontFamily);
    }
    if (refocus) {
      editor.chain().focus().setMark("inlineTextStyle", nextAttrs).run();
    } else {
      editor.commands.setMark("inlineTextStyle", nextAttrs);
    }
    setSelectionTick((t) => t + 1);
  };

  // Suppress unused-var lint for kept section-level prop
  void onFontOverrideChange;

  const btnClass = (active: boolean) =>
    `p-1.5 rounded transition-colors ${
      active
        ? "bg-stone-200 text-stone-900"
        : "text-stone-500 hover:text-stone-900 hover:bg-stone-100"
    }`;

  const showFormatGroup = toolbar.bold || toolbar.italic;
  const showHeadingGroup = toolbar.headings;
  const showBlockGroup =
    toolbar.blockquote ||
    toolbar.bulletList ||
    toolbar.orderedList ||
    toolbar.sceneBreak ||
    toolbar.pageBreak;
  const showFontGroup = toolbar.fontFamily || toolbar.fontSize;

  return (
    <div className="flex flex-col h-full">
      {(!readOnly || onOpenSettings) && (
        <div className="flex items-center gap-0.5 px-6 py-2 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-sm sticky top-0 z-10">
          {!readOnly && (
            <>
              {toolbar.bold && (
                <button
                  type="button"
                  title="Bold"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className={btnClass(editor.isActive("bold"))}
                >
                  <Bold className="w-4 h-4" />
                </button>
              )}
              {toolbar.italic && (
                <button
                  type="button"
                  title="Italic"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  className={btnClass(editor.isActive("italic"))}
                >
                  <Italic className="w-4 h-4" />
                </button>
              )}
              {showFormatGroup && showHeadingGroup && (
                <div className="w-px h-4 bg-stone-200 mx-1.5" />
              )}
              {toolbar.headings && (
                <>
                  <button
                    type="button"
                    title="Heading 1"
                    onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                    className={btnClass(editor.isActive("heading", { level: 1 }))}
                  >
                    <Heading1 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Heading 2"
                    onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                    className={btnClass(editor.isActive("heading", { level: 2 }))}
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Heading 3"
                    onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                    className={btnClass(editor.isActive("heading", { level: 3 }))}
                  >
                    <Heading3 className="w-4 h-4" />
                  </button>
                </>
              )}
              {(showFormatGroup || showHeadingGroup) && showBlockGroup && (
                <div className="w-px h-4 bg-stone-200 mx-1.5" />
              )}
              {toolbar.blockquote && (
                <button
                  type="button"
                  title="Blockquote"
                  onClick={() => editor.chain().focus().toggleBlockquote().run()}
                  className={btnClass(editor.isActive("blockquote"))}
                >
                  <Quote className="w-4 h-4" />
                </button>
              )}
              {toolbar.bulletList && (
                <button
                  type="button"
                  title="Bullet List"
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                  className={btnClass(editor.isActive("bulletList"))}
                >
                  <List className="w-4 h-4" />
                </button>
              )}
              {toolbar.orderedList && (
                <button
                  type="button"
                  title="Numbered List"
                  onClick={() => editor.chain().focus().toggleOrderedList().run()}
                  className={btnClass(editor.isActive("orderedList"))}
                >
                  <ListOrdered className="w-4 h-4" />
                </button>
              )}
              {toolbar.sceneBreak && (
                <button
                  type="button"
                  title="Scene Break"
                  onClick={() => editor.chain().focus().setHorizontalRule().run()}
                  className={btnClass(false)}
                >
                  <Minus className="w-4 h-4" />
                </button>
              )}
              {toolbar.pageBreak && (
                <button
                  type="button"
                  title="Page Break (Ctrl+Enter)"
                  onClick={() =>
                    editor.chain().focus().insertContent({ type: "pageBreak" }).run()
                  }
                  className={btnClass(false)}
                >
                  <SeparatorHorizontal className="w-4 h-4" />
                </button>
              )}
              {(showFormatGroup || showHeadingGroup || showBlockGroup) && showFontGroup && (
                <div className="w-px h-4 bg-stone-200 mx-1.5" />
              )}
              {toolbar.fontFamily && (
                <select
                  aria-label="Selection font family"
                  title="Set font for selected text"
                  value={currentInlineFont}
                  onChange={(e) => {
                    applyInlineStyle({ fontFamily: e.target.value || null });
                  }}
                  className="h-7 max-w-[140px] px-2 text-xs bg-white border border-stone-200 rounded text-stone-700 focus:border-amber-500 outline-none"
                >
                  <option value="">Default font</option>
                  <optgroup label="System Fonts">
                    {FONT_PRESETS.filter((p) => p.group === "System").map((preset) => (
                      <option key={preset.id} value={preset.stack}>
                        {preset.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Google Fonts">
                    {FONT_PRESETS.filter((p) => p.group === "Google Fonts").map((preset) => (
                      <option key={preset.id} value={preset.stack}>
                        {preset.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              )}
              {toolbar.fontSize && (
                <div className="relative w-16 ml-1">
                  <input
                    type="number"
                    aria-label="Selection font size"
                    title="Set font size for selected text (px)"
                    min={10}
                    max={72}
                    placeholder={String(effectiveBodySize)}
                    value={currentInlineSize}
                    onChange={(e) => {
                      if (!e.target.value) {
                        applyInlineStyle({ fontSize: null }, false);
                        return;
                      }
                      const n = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(n)) {
                        applyInlineStyle(
                          {
                            fontSize: `${Math.min(72, Math.max(10, n))}px`,
                          },
                          false
                        );
                      }
                    }}
                    className="w-full h-7 pl-2 pr-5 text-xs tabular-nums bg-white border border-stone-200 rounded text-stone-700 focus:border-amber-500 outline-none"
                  />
                  <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-stone-400">
                    px
                  </span>
                </div>
              )}
            </>
          )}

          <div className="flex-1" />

          {!readOnly && (
            <>
              <button
                type="button"
                title="Undo"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className="p-1.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Redo"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className="p-1.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-100 disabled:opacity-30"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </>
          )}

          {onOpenSettings && (
            <>
              {!readOnly && <div className="w-px h-4 bg-stone-200 mx-1.5" />}
              <button
                type="button"
                title="Settings"
                aria-label="Settings"
                onClick={onOpenSettings}
                className="p-1.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-100"
              >
                <Settings className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      )}

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-10 py-10">
        <div
          ref={contentContainerRef}
          className="relative max-w-4xl mx-auto"
          style={
            {
              "--editor-body-font": effectiveBodyFont,
              "--editor-body-size": `${effectiveBodySize}px`,
              "--editor-h1-font": typography.h1.fontFamily,
              "--editor-h1-size": `${typography.h1.fontSizePx}px`,
              "--editor-h2-font": typography.h2.fontFamily,
              "--editor-h2-size": `${typography.h2.fontSizePx}px`,
              "--editor-h3-font": typography.h3.fontFamily,
              "--editor-h3-size": `${typography.h3.fontSizePx}px`,
            } as React.CSSProperties
          }
        >
          {(heading.trim() || subheading.trim() || revealSubheading) && (
            <header className="text-center mb-10 pb-6 border-b border-stone-200/70">
              {heading.trim() && (
                <input
                  type="text"
                  aria-label="Section heading"
                  value={heading}
                  readOnly={readOnly}
                  onChange={(e) => onHeadingChange?.(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !readOnly) {
                      e.preventDefault();
                      if (subheading.trim() || revealSubheading) {
                        subheadingRef.current?.focus();
                      } else {
                        pendingSubheadingFocusRef.current = true;
                        setRevealSubheading(true);
                      }
                    }
                  }}
                  placeholder="Heading"
                  style={{
                    fontFamily: typography.h1.fontFamily,
                    fontSize: `${typography.h1.fontSizePx}px`,
                  }}
                  className="w-full text-center font-semibold tracking-tight text-stone-900 bg-transparent border-none outline-none focus:ring-0 placeholder:text-stone-300 placeholder:italic placeholder:font-normal"
                />
              )}
              {(subheading.trim() || revealSubheading) && (
                <input
                  ref={subheadingRef}
                  type="text"
                  aria-label="Section subheading"
                  value={subheading}
                  readOnly={readOnly}
                  onChange={(e) => onSubheadingChange?.(e.target.value)}
                  onBlur={() => {
                    if (!subheading.trim()) {
                      setRevealSubheading(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !readOnly) {
                      e.preventDefault();
                      if (!subheading.trim()) {
                        setRevealSubheading(false);
                      }
                      editor.chain().focus("start").run();
                    }
                  }}
                  placeholder="Subheading"
                  className="mt-2 w-full text-center font-serif text-base italic text-stone-500 bg-transparent border-none outline-none focus:ring-0 placeholder:text-stone-300"
                />
              )}
            </header>
          )}
          <div style={{ tabSize }}>
            <EditorContent editor={editor} />
          </div>
          {autoPageBreaks.map((guide) => (
            <div
              key={`${guide.pageNumber}-${Math.round(guide.y)}`}
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-x-0 border-t border-dashed border-stone-200"
              style={{ top: `${guide.y}px` }}
            >
              <span className="absolute right-0 -top-2.5 bg-[#fafaf9] pl-2 text-[10px] font-medium uppercase tracking-wider text-stone-400">
                Page {guide.pageNumber}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
