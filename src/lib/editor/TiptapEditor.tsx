import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, Extension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Typography from "@tiptap/extension-typography";
import { Markdown } from "tiptap-markdown";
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
  Undo2,
  Redo2,
} from "lucide-react";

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
  readOnly?: boolean;
  onChange: (markdown: string) => void;
  onHeadingChange?: (value: string) => void;
  onSubheadingChange?: (value: string) => void;
}

export function TiptapEditor({
  documentKey,
  markdown,
  heading = "",
  subheading = "",
  tabSize = 8,
  readOnly = false,
  onChange,
  onHeadingChange,
  onSubheadingChange,
}: TiptapEditorProps) {
  const isApplyingExternal = useRef(false);
  const lastDocKey = useRef<string>(documentKey);
  const subheadingRef = useRef<HTMLInputElement>(null);
  const pendingSubheadingFocusRef = useRef(false);
  const [revealSubheading, setRevealSubheading] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TabIndent,
      Typography,
      Placeholder.configure({
        placeholder: "Begin writing…",
      }),
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: "-",
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content: markdown,
    editable: !readOnly,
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
    if (revealSubheading && pendingSubheadingFocusRef.current) {
      pendingSubheadingFocusRef.current = false;
      subheadingRef.current?.focus();
    }
  }, [revealSubheading]);

  if (!editor) {
    return null;
  }

  const btnClass = (active: boolean) =>
    `p-1.5 rounded transition-colors ${
      active
        ? "bg-stone-200 text-stone-900"
        : "text-stone-500 hover:text-stone-900 hover:bg-stone-100"
    }`;

  return (
    <div className="flex flex-col h-full">
      {!readOnly && (
        <div className="flex items-center gap-0.5 px-6 py-2 border-b border-stone-200/80 bg-stone-50/90 backdrop-blur-sm sticky top-0 z-10">
          <button
            type="button"
            title="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={btnClass(editor.isActive("bold"))}
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={btnClass(editor.isActive("italic"))}
          >
            <Italic className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-stone-200 mx-1.5" />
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
          <div className="w-px h-4 bg-stone-200 mx-1.5" />
          <button
            type="button"
            title="Blockquote"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={btnClass(editor.isActive("blockquote"))}
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Bullet List"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={btnClass(editor.isActive("bulletList"))}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Numbered List"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={btnClass(editor.isActive("orderedList"))}
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Scene Break"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            className={btnClass(false)}
          >
            <Minus className="w-4 h-4" />
          </button>
          <div className="flex-1" />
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
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-10 py-10">
        <div className="max-w-4xl mx-auto">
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
                  className="w-full text-center font-serif text-3xl font-semibold tracking-tight text-stone-900 bg-transparent border-none outline-none focus:ring-0 placeholder:text-stone-300 placeholder:italic placeholder:font-normal"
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
        </div>
      </div>
    </div>
  );
}
