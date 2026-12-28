import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditor, EditorContent, Extension, Mark, Node } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Typography from "@tiptap/extension-typography";
import { Markdown } from "tiptap-markdown";
import { ensureGoogleFontLoaded } from "../project/googleFonts";
import { buildWholeWordRegex, type WordGroup } from "../project/wordGroups";
import {
  DEFAULT_EDITOR_TOOLBAR,
  DEFAULT_PAGE_SIZE,
  DEFAULT_TYPOGRAPHY,
  FONT_PRESETS,
  PAGE_SIZE_PRESETS,
  getPageSizePreset,
  normalizePageSize,
  type EditorToolbarSettings,
  type PageSizeId,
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
  Maximize2,
  Minimize2,
  WholeWord,
  ArrowUpRight,
  Check,
  Copy,
  X,
} from "lucide-react";

const PAGE_SAMPLE_TEXT =
  "The quick brown fox jumps over the lazy dog. etaoin shrdlu cmfwyp vbgkqjxz 1234567890";

function measureAverageCharWidth(fontFamily: string, fontSizePx: number): number {
  const fallback = fontSizePx * 0.5;
  if (typeof document === "undefined") return fallback;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return fallback;
    ctx.font = `${fontSizePx}px ${fontFamily}`;
    const width = ctx.measureText(PAGE_SAMPLE_TEXT).width;
    return width > 0 ? width / PAGE_SAMPLE_TEXT.length : fallback;
  } catch {
    return fallback;
  }
}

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
  pageSize?: PageSizeId;
  typography?: TypographySettings;
  toolbar?: EditorToolbarSettings;
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  readOnly?: boolean;
  typewriterMode?: boolean;
  wordGroups?: WordGroup[];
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
  onPageSizeChange?: (pageSize: PageSizeId) => void;
  onOpenSettings?: () => void;
  onToggleTypewriterMode?: () => void;
  onOpenWordGroup?: (groupId: string) => void;
}

export function TiptapEditor({
  documentKey,
  markdown,
  heading = "",
  subheading = "",
  tabSize = 8,
  pageSize = DEFAULT_PAGE_SIZE,
  typography = DEFAULT_TYPOGRAPHY,
  toolbar = DEFAULT_EDITOR_TOOLBAR,
  fontFamilyOverride,
  fontSizeOverride,
  readOnly = false,
  typewriterMode = false,
  wordGroups = [],
  focusMatch = null,
  onChange,
  onHeadingChange,
  onSubheadingChange,
  onFontOverrideChange,
  onPageSizeChange,
  onOpenSettings,
  onToggleTypewriterMode,
  onOpenWordGroup,
}: TiptapEditorProps) {
  const isApplyingExternal = useRef(false);
  const lastDocKey = useRef<string>(documentKey);
  const lastMarkdownRef = useRef<string>(markdown);
  const contentContainerRef = useRef<HTMLDivElement>(null);
  const [autoPageBreaks, setAutoPageBreaks] = useState<Array<{ y: number; pageNumber: number }>>([]);
  const subheadingRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingSubheadingFocusRef = useRef(false);
  const [revealSubheading, setRevealSubheading] = useState(false);
  const [selectionTick, setSelectionTick] = useState(0);
  const [cursorWordGroupChip, setCursorWordGroupChip] = useState<{
    groups: WordGroup[];
    matchedTerm: string;
    top: number;
    left: number;
    placeBelow: boolean;
  } | null>(null);
  const [openChipPopoverGroupId, setOpenChipPopoverGroupId] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    left: number;
    placeBelow: boolean;
  } | null>(null);
  const [copiedChipTerm, setCopiedChipTerm] = useState<string | null>(null);
  const chipContainerRef = useRef<HTMLDivElement>(null);
  const popoverPortalRef = useRef<HTMLDivElement>(null);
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
    onCreate: ({ editor: instance }) => {
      const mdStorage = instance.storage.markdown as { getMarkdown: () => string } | undefined;
      if (mdStorage) {
        lastMarkdownRef.current = mdStorage.getMarkdown();
      }
    },
    onSelectionUpdate: () => {
      setSelectionTick((t) => t + 1);
    },
    onUpdate: ({ editor: instance }) => {
      if (isApplyingExternal.current) return;
      setCursorWordGroupChip(null);
      setOpenChipPopoverGroupId(null);
      const mdStorage = instance.storage.markdown as { getMarkdown: () => string } | undefined;
      const nextMd = mdStorage ? mdStorage.getMarkdown() : instance.getText();
      if (nextMd === lastMarkdownRef.current) return;
      lastMarkdownRef.current = nextMd;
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
      const mdStorage = editor.storage.markdown as { getMarkdown: () => string } | undefined;
      lastMarkdownRef.current = mdStorage ? mdStorage.getMarkdown() : markdown;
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
    if (!openChipPopoverGroupId) {
      setPopoverCoords(null);
      return;
    }

    const updatePosition = () => {
      const chipEl = chipContainerRef.current;
      if (!chipEl) return;
      const rect = chipEl.getBoundingClientRect();
      const popoverWidth = 256; // w-64
      const estimatedHeight = 220;
      const margin = 8;
      const left = Math.min(
        Math.max(margin, rect.left),
        Math.max(margin, window.innerWidth - popoverWidth - margin)
      );
      const hasSpaceBelow = window.innerHeight - rect.bottom >= estimatedHeight + margin;
      const hasSpaceAbove = rect.top >= estimatedHeight + margin;
      const placeBelow = hasSpaceBelow || !hasSpaceAbove;
      const top = placeBelow ? rect.bottom + 6 : rect.top - 6;
      setPopoverCoords({ top, left, placeBelow });
    };

    updatePosition();

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as globalThis.Node;
      if (chipContainerRef.current?.contains(target)) return;
      if (popoverPortalRef.current?.contains(target)) return;
      setOpenChipPopoverGroupId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenChipPopoverGroupId(null);
      }
    };
    const scrollEl = scrollContainerRef.current;
    const handleScrollOrResize = () => setOpenChipPopoverGroupId(null);

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    scrollEl?.addEventListener("scroll", handleScrollOrResize, { passive: true });
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      scrollEl?.removeEventListener("scroll", handleScrollOrResize);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [openChipPopoverGroupId]);

  // Typewriter mode: keep active cursor line scrolled comfortably above the bottom of the viewport
  useEffect(() => {
    if (!editor || !typewriterMode || readOnly) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const frame = window.requestAnimationFrame(() => {
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.head);
        const rect = container.getBoundingClientRect();
        const lineHeight = effectiveBodySize * 1.8;
        const bottomThreshold = Math.max(120, lineHeight * 4);
        const targetBottom = rect.bottom - bottomThreshold;
        if (coords.bottom > targetBottom) {
          container.scrollTop += coords.bottom - targetBottom;
        }
      } catch {
        // Ignore transient coordinate lookup errors
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [editor, typewriterMode, readOnly, selectionTick, markdown, effectiveBodySize]);

  useEffect(() => {
    if (!editor || wordGroups.length === 0) {
      setCursorWordGroupChip(null);
      return;
    }

    const timer = window.setTimeout(() => {
      const { selection } = editor.state;
      if (!selection.empty) {
        setCursorWordGroupChip(null);
        setOpenChipPopoverGroupId(null);
        return;
      }

      const { $from } = selection;
      if (!$from.parent.isTextblock) {
        setCursorWordGroupChip(null);
        return;
      }

      const blockText = $from.parent.textBetween(0, $from.parent.content.size, undefined, " ");
      const cursorOffset = $from.parentOffset;
      const matchedGroups: WordGroup[] = [];
      let bestMatchStart: number | null = null;
      let bestMatchedTerm = "";

      for (const group of wordGroups) {
        let groupMatched = false;
        for (const entry of group.words) {
          const term = entry.term.trim();
          if (!term) continue;
          const regex = buildWholeWordRegex(term);
          let match: RegExpExecArray | null;
          while ((match = regex.exec(blockText)) !== null) {
            const start = match.index;
            const end = match.index + match[0].length;
            if (cursorOffset >= start && cursorOffset <= end) {
              if (!groupMatched) {
                matchedGroups.push(group);
                groupMatched = true;
              }
              if (bestMatchStart === null || match[0].length > bestMatchedTerm.length) {
                bestMatchStart = start;
                bestMatchedTerm = match[0];
              }
              break;
            }
          }
        }
      }

      if (matchedGroups.length === 0 || bestMatchStart === null) {
        setCursorWordGroupChip(null);
        setOpenChipPopoverGroupId(null);
        return;
      }

      const container = contentContainerRef.current;
      if (!container) return;
      try {
        const coords = editor.view.coordsAtPos($from.start() + bestMatchStart);
        const containerRect = container.getBoundingClientRect();
        const scrollRect = scrollContainerRef.current?.getBoundingClientRect();
        const relativeTop = coords.top - containerRect.top;
        const relativeBottom = coords.bottom - containerRect.top;
        const placeBelow = scrollRect ? coords.top - scrollRect.top < 52 : relativeTop < 52;
        const maxLeft = Math.max(0, containerRect.width - 200);
        const relativeLeft = Math.min(maxLeft, Math.max(0, coords.left - containerRect.left));

        setCursorWordGroupChip({
          groups: matchedGroups,
          matchedTerm: bestMatchedTerm,
          top: placeBelow ? relativeBottom + 6 : relativeTop - 32,
          left: relativeLeft,
          placeBelow,
        });
      } catch {
        setCursorWordGroupChip(null);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [editor, selectionTick, wordGroups, documentKey]);

  useEffect(() => {
    const container = contentContainerRef.current;
    if (!container) return;

    const preset = getPageSizePreset(pageSize);

    const recalculate = () => {
      const containerRect = container.getBoundingClientRect();
      const proseMirror = container.querySelector<HTMLElement>(".ProseMirror");
      if (!proseMirror) {
        setAutoPageBreaks((prev) => (prev.length === 0 ? prev : []));
        return;
      }

      // Compute page capacity from the selected paper preset and actual rendered body font metrics.
      // Because this uses text length rather than rendered container width, page breaks stay anchored
      // to the exact same text regardless of window width, sidebar/inspector state, or Typewriter Mode.
      const avgCharWidth = measureAverageCharWidth(effectiveBodyFont, effectiveBodySize);
      const charsPerLine = Math.max(20, preset.widthPx / avgCharWidth);
      // Match `.tiptap` CSS (`line-height: 1.8`, `p { margin-bottom: 1.1em }`)
      const bodyLineHeightPx = effectiveBodySize * 1.8;
      const paragraphGapLines = 1.1 / 1.8;
      const linesPerPage = Math.max(5, preset.heightPx / bodyLineHeightPx);

      const guides: Array<{ y: number; pageNumber: number }> = [];
      let linesOnPage = 0;

      // Account for the printed section header (heading + subheading + bottom spacing) on Page 1
      const headerEl = container.querySelector<HTMLElement>("header");
      if (headerEl) {
        const headerStyle = window.getComputedStyle(headerEl);
        const headerMarginBottom = Number.parseFloat(headerStyle.marginBottom) || 0;
        const headerTotalPx = headerEl.getBoundingClientRect().height + headerMarginBottom;
        linesOnPage = headerTotalPx / bodyLineHeightPx;
      }

      let pageNumber = 1;
      let prevBlockBottom: number | null = null;
      let prevBlockEl: HTMLElement | null = null;

      const children = Array.from(proseMirror.children) as HTMLElement[];
      for (const el of children) {
        const isManualBreak = el.matches("div[data-page-break], div.page-break");
        const rect = el.getBoundingClientRect();
        const top = rect.top - containerRect.top;
        const bottom = rect.bottom - containerRect.top;

        if (isManualBreak) {
          pageNumber += 1;
          linesOnPage = 0;
          prevBlockBottom = bottom;
          prevBlockEl = el;
          continue;
        }

        const tag = el.tagName;
        const text = el.textContent ?? "";
        let blockLines: number;

        if (tag === "H1" || tag === "H2" || tag === "H3") {
          const headingStyle =
            tag === "H1" ? typography.h1 : tag === "H2" ? typography.h2 : typography.h3;
          const headingCharWidth = measureAverageCharWidth(
            headingStyle.fontFamily,
            headingStyle.fontSizePx
          );
          const headingCharsPerLine = Math.max(12, preset.widthPx / headingCharWidth);
          const rawLines = Math.max(1, Math.ceil(text.length / headingCharsPerLine));
          const headingLineHeightPx =
            headingStyle.fontSizePx * (tag === "H1" ? 1.25 : tag === "H2" ? 1.3 : 1.35);
          const headingMarginPx =
            headingStyle.fontSizePx * (tag === "H1" ? 2.0 : tag === "H2" ? 1.8 : 1.55);
          blockLines = (rawLines * headingLineHeightPx + headingMarginPx) / bodyLineHeightPx;
        } else if (tag === "HR") {
          blockLines = 64 / bodyLineHeightPx;
        } else {
          // Account for empty paragraphs as 1 blank line; include exact paragraph bottom margin
          const textLines = text.length > 0 ? Math.ceil(text.length / charsPerLine) : 1;
          blockLines = textLines + paragraphGapLines;
        }

        if (linesOnPage > 0 && linesOnPage + blockLines > linesPerPage) {
          pageNumber += 1;
          const gapY =
            prevBlockBottom !== null && prevBlockBottom <= top
              ? (prevBlockBottom + top) / 2
              : top - 4;
          guides.push({ y: gapY, pageNumber });
          linesOnPage = blockLines;
        } else {
          linesOnPage += blockLines;
        }

        // If a single block alone exceeds a full page, estimate intermediate breaks inside its span
        while (linesOnPage > linesPerPage && prevBlockEl !== el && bottom > top) {
          const fraction = linesPerPage / linesOnPage;
          const midY = top + (bottom - top) * Math.min(0.95, Math.max(0.05, fraction));
          pageNumber += 1;
          guides.push({ y: midY, pageNumber });
          linesOnPage -= linesPerPage;
        }

        prevBlockBottom = bottom;
        prevBlockEl = el;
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
  }, [editor, markdown, heading, subheading, typography, effectiveBodyFont, effectiveBodySize, tabSize, pageSize]);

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
  const showFontGroup = toolbar.fontFamily || toolbar.fontSize || toolbar.pageSize;

  return (
    <div className="flex flex-col h-full relative">
      {typewriterMode && onToggleTypewriterMode && (
        <button
          type="button"
          onClick={onToggleTypewriterMode}
          title="Exit Typewriter Mode (Esc)"
          aria-label="Exit Typewriter Mode"
          className="fixed top-4 right-5 z-40 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 backdrop-blur-sm border border-stone-200/90 text-stone-500 opacity-40 hover:opacity-100 hover:text-stone-900 hover:border-stone-300 shadow-sm text-[11px] font-medium transition-all"
        >
          <Minimize2 className="w-3 h-3 shrink-0" />
          <span>Exit Typewriter Mode</span>
        </button>
      )}

      {!typewriterMode && (!readOnly || onOpenSettings || onToggleTypewriterMode) && (
        <div className="flex items-center gap-0.5 px-4 py-2 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-sm sticky top-0 z-10 overflow-x-auto min-w-0">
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
              {toolbar.pageSize && (
                <select
                  aria-label="Page break size"
                  title="Paper size for automatic page breaks"
                  value={normalizePageSize(pageSize)}
                  onChange={(e) => onPageSizeChange?.(normalizePageSize(e.target.value))}
                  className="h-7 max-w-[140px] ml-1 px-2 text-xs bg-white border border-stone-200 rounded text-stone-700 focus:border-amber-500 outline-none"
                >
                  {PAGE_SIZE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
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

          {onToggleTypewriterMode && (
            <>
              {!readOnly && <div className="w-px h-4 bg-stone-200 mx-1.5" />}
              <button
                type="button"
                title="Typewriter Mode"
                aria-label="Typewriter Mode"
                onClick={onToggleTypewriterMode}
                className="p-1.5 rounded text-stone-500 hover:text-stone-900 hover:bg-stone-100"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </>
          )}

          {onOpenSettings && (
            <>
              {(!readOnly || onToggleTypewriterMode) && (
                <div className="w-px h-4 bg-stone-200 mx-1.5" />
              )}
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

      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto px-10 ${typewriterMode ? "pt-14 pb-[50vh]" : "py-10"}`}
      >
        <div
          ref={contentContainerRef}
          className="relative mx-auto w-full"
          style={
            {
              maxWidth: `${getPageSizePreset(pageSize).widthPx}px`,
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
          {cursorWordGroupChip && (
            <div
              ref={chipContainerRef}
              className="absolute z-30"
              style={{
                top: `${cursorWordGroupChip.top}px`,
                left: `${cursorWordGroupChip.left}px`,
              }}
            >
              <div className="flex items-center gap-1">
                {cursorWordGroupChip.groups.map((group) => {
                  const isOpen = openChipPopoverGroupId === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        setOpenChipPopoverGroupId((prev) => (prev === group.id ? null : group.id))
                      }
                      title={`Word Group: ${group.name}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-sans font-medium shadow-sm transition-colors ${
                        isOpen
                          ? "bg-amber-50 border-amber-300 text-amber-950"
                          : "bg-white/95 border-stone-200 text-stone-700 hover:border-amber-300 hover:bg-amber-50/70"
                      }`}
                    >
                      <WholeWord className="w-3 h-3 text-amber-600 shrink-0" />
                      <span className="max-w-[140px] truncate">{group.name}</span>
                      <ArrowUpRight className="w-3 h-3 text-stone-400 shrink-0" />
                    </button>
                  );
                })}
              </div>

              {openChipPopoverGroupId &&
                popoverCoords &&
                typeof document !== "undefined" &&
                (() => {
                  const activeGroup = cursorWordGroupChip.groups.find(
                    (g) => g.id === openChipPopoverGroupId
                  );
                  if (!activeGroup) return null;
                  return createPortal(
                    <div
                      ref={popoverPortalRef}
                      style={{
                        position: "fixed",
                        top: `${popoverCoords.top}px`,
                        left: `${popoverCoords.left}px`,
                        transform: popoverCoords.placeBelow ? undefined : "translateY(-100%)",
                      }}
                      className="z-50 w-64 rounded-lg bg-white border border-stone-200 shadow-lg p-3 text-xs font-sans text-stone-700 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <WholeWord className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="font-semibold text-stone-900 truncate">
                            {activeGroup.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setOpenChipPopoverGroupId(null)}
                          aria-label="Close word group preview"
                          className="p-0.5 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>

                      {activeGroup.description && (
                        <p className="text-[11px] text-stone-500 leading-relaxed">
                          {activeGroup.description}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                        {activeGroup.words.map((entry) => {
                          const isCopied = copiedChipTerm === entry.term;
                          return (
                            <button
                              key={entry.term}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                void navigator.clipboard.writeText(entry.term).then(() => {
                                  setCopiedChipTerm(entry.term);
                                  window.setTimeout(() => {
                                    setCopiedChipTerm((prev) =>
                                      prev === entry.term ? null : prev
                                    );
                                  }, 1100);
                                });
                              }}
                              title="Click to copy"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 hover:bg-amber-100/70 text-[11px] text-stone-800 transition-colors"
                            >
                              <span>{entry.term}</span>
                              {isCopied ? (
                                <Check className="w-2.5 h-2.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-2.5 h-2.5 text-stone-400" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {onOpenWordGroup && (
                        <div className="pt-2 border-t border-stone-100">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setOpenChipPopoverGroupId(null);
                              onOpenWordGroup(activeGroup.id);
                            }}
                            className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-stone-900 text-white hover:bg-stone-800 text-[11px] font-medium"
                          >
                            <span>Open Word Group</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>,
                    document.body
                  );
                })()}
            </div>
          )}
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
