import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Eraser,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Maximize2,
  Minus,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react';
import type { NoteFontId, NotePageStyle } from '../types';
import { noteContentToHtml } from '../lib/text';
import { resolveNoteImages, storeNoteImageFile } from '../lib/noteImages';
import { ResizableImage } from './NoteImageResizable';

const HL_COLORS: { id: 'yellow' | 'green' | 'pink' | 'blue'; value: string }[] = [
  { id: 'yellow', value: 'var(--hl-yellow)' },
  { id: 'green', value: 'var(--hl-green)' },
  { id: 'pink', value: 'var(--hl-pink)' },
  { id: 'blue', value: 'var(--hl-blue)' },
];

/** Put a node selection on the image with the given src, if present. */
function selectImageNode(editor: Editor, src: string): void {
  let target: number | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (target !== null) return false;
    if (node.type.name === 'image' && node.attrs.src === src) {
      target = pos;
      return false;
    }
    return true;
  });
  if (target !== null) editor.commands.setNodeSelection(target);
}

interface Props {
  value: string;
  onChange: (html: string) => void;
  font?: NoteFontId;
  pageStyle?: NotePageStyle;
  readOnly?: boolean;
  compact?: boolean;
  onToast?: (message: string) => void;
  placeholder?: string;
}

export function NoteEditor({ value, onChange, font, pageStyle, readOnly = false, compact = false, onToast, placeholder }: Props) {
  const [initialHtml] = useState(() => noteContentToHtml(value));
  const lastHtml = useRef(initialHtml);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const onChangeRef = useRef(onChange);
  const onToastRef = useRef(onToast);
  onChangeRef.current = onChange;
  onToastRef.current = onToast;

  const ZOOM_STEP = 10;
  const ZOOM_MIN = 60;
  const ZOOM_MAX = 200;

  const zoomIn  = () => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP));
  const zoomOut = () => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP));
  const zoomReset = () => setZoom(100);

  const insertImageFiles = async (files: File[], at?: number) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    try {
      const tokens = await Promise.all(images.map((file) => storeNoteImageFile(file)));
      const editor = editorRef.current;
      if (!editor) return;
      const position = at ?? editor.state.selection.from;
      for (let i = 0; i < tokens.length; i++) {
        const alt = images[i].name.replace(/\.[^.]+$/, '') || 'note image';
        editor
          .chain()
          .focus()
          .insertContentAt(position + i, { type: 'image', attrs: { src: tokens[i], alt } })
          .run();
      }
      /* Select the last inserted image so its resize/reposition handles show. */
      selectImageNode(editor, tokens[tokens.length - 1]);
      resolveNoteImages(editor.view.dom);
      onToastRef.current?.(images.length === 1 ? 'Image added' : `${images.length} images added`);
    } catch (e) {
      console.error(e);
      onToastRef.current?.('Could not add that image');
    }
  };
  const insertRef = useRef(insertImageFiles);
  insertRef.current = insertImageFiles;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      Highlight.configure({ multicolor: true }),
      ResizableImage.configure({ inline: true }),
      Placeholder.configure({ placeholder: placeholder ?? 'Write freely… select text to format, highlight, or add images' }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: initialHtml,
    editable: !readOnly,
    /* Toolbar buttons read editor.isActive(...), so rerender on selection. */
    shouldRerenderOnTransaction: true,
    editorProps: {
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (!files.some((f) => f.type.startsWith('image/'))) return false;
        event.preventDefault();
        void insertRef.current(files);
        return true;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.some((f) => f.type.startsWith('image/'))) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertRef.current(files, pos);
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      const html = current.getHTML();
      lastHtml.current = html;
      onChangeRef.current(html);
      resolveNoteImages(current.view.dom);
    },
  });

  editorRef.current = editor;

  /* Migrate legacy marker content once, and adopt externally changed HTML. */
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const html = noteContentToHtml(value);
    if (html !== value) {
      lastHtml.current = html;
      onChangeRef.current(html);
    }
    if (html !== lastHtml.current) {
      lastHtml.current = html;
      editor.commands.setContent(html, { emitUpdate: false });
    }
    resolveNoteImages(editor.view.dom);
  }, [value, editor]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  useEffect(() => {
    if (editor) resolveNoteImages(editor.view.dom);
  }, [editor]);

  const chain = () => editor!.chain().focus();

  const pickImages = () => fileInputRef.current?.click();

  const toggleLink = () => {
    if (!editor) return;
    const previous = (editor.getAttributes('link').href as string | undefined) ?? '';
    const url = window.prompt('Link URL — leave empty to remove', previous || 'https://');
    if (url === null) return;
    if (!url.trim()) editor.chain().focus().unsetLink().run();
    else editor.chain().focus().setLink({ href: url.trim() }).run();
  };

  if (!editor) {
    return <div className="note-editor-surface" aria-busy="true" />;
  }

  const Btn = ({
    onClick, title, active = false, disabled = false, children,
  }: {
    onClick: () => void;
    title: string;
    active?: boolean;
    disabled?: boolean;
    children: ReactNode;
  }) => (
    <button
      type="button"
      className={`tb-btn ${active ? 'active' : ''}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
    >
      {children}
    </button>
  );

  const Sep = () => <span className="tb-sep" />;

  return (
    <div className={`note-editor-surface ${readOnly ? 'readonly' : ''}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void insertImageFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {!readOnly && (
        <div className="note-toolbar" role="toolbar" aria-label="Format note text">
          <Btn onClick={() => chain().undo().run()} disabled={!editor.can().undo()} title="Undo"><Undo2 size={14} /></Btn>
          <Btn onClick={() => chain().redo().run()} disabled={!editor.can().redo()} title="Redo"><Redo2 size={14} /></Btn>
          <Sep />
          <Btn onClick={() => chain().toggleBold().run()} active={editor.isActive('bold')} title="Bold (Ctrl+B)"><Bold size={14} /></Btn>
          <Btn onClick={() => chain().toggleItalic().run()} active={editor.isActive('italic')} title="Italic (Ctrl+I)"><Italic size={14} /></Btn>
          <Btn onClick={() => chain().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline (Ctrl+U)"><Underline size={14} /></Btn>
          <Btn onClick={() => chain().toggleStrike().run()} active={editor.isActive('strike')} title="Strikethrough"><Strikethrough size={14} /></Btn>
          {!compact && (
            <>
              <Sep />
              <Btn onClick={() => chain().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title="Heading"><Heading2 size={14} /></Btn>
              <Btn onClick={() => chain().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title="Subheading"><Heading3 size={14} /></Btn>
              <Btn onClick={() => chain().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Bulleted list"><List size={14} /></Btn>
              <Btn onClick={() => chain().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Numbered list"><ListOrdered size={14} /></Btn>
              <Btn onClick={() => chain().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="Quote"><Quote size={14} /></Btn>
              <Btn onClick={() => chain().toggleCode().run()} active={editor.isActive('code')} title="Inline code"><Code2 size={14} /></Btn>
            </>
          )}
          <Sep />
          {HL_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`dot dot-${c.id} ${editor.isActive('highlight', { color: c.value }) ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => chain().toggleHighlight({ color: c.value }).run()}
              title={`Highlight in ${c.id}`}
              aria-label={`Highlight in ${c.id}`}
            />
          ))}
          <Btn onClick={() => chain().unsetHighlight().run()} title="Remove highlight"><Eraser size={13} /></Btn>
          <Btn onClick={() => chain().toggleHighlight({ color: 'var(--hl-yellow)' }).run()} active={editor.isActive('highlight')} title="Highlighter"><Highlighter size={14} /></Btn>
          <Sep />
          {editor.isActive('link') ? (
            <Btn onClick={() => chain().unsetLink().run()} title="Remove link"><Link2Off size={14} /></Btn>
          ) : (
            <Btn onClick={toggleLink} title="Add link"><Link2 size={14} /></Btn>
          )}
          <Btn onClick={pickImages} title="Insert image"><ImagePlus size={14} /></Btn>
          {!compact && (
            <>
              <Sep />
              <Btn onClick={() => chain().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="Align left"><AlignLeft size={14} /></Btn>
              <Btn onClick={() => chain().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="Align center"><AlignCenter size={14} /></Btn>
              <Btn onClick={() => chain().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} title="Align right"><AlignRight size={14} /></Btn>
              <Btn onClick={() => chain().unsetAllMarks().clearNodes().run()} title="Clear formatting"><RemoveFormatting size={14} /></Btn>
            </>
          )}
          {!compact && (
            <>
              <Sep />
              <div className="zoom-strip" role="group" aria-label="Zoom">
                <Btn onClick={zoomOut} disabled={zoom <= ZOOM_MIN} title="Zoom out"><Minus size={13} /></Btn>
                <button
                  type="button"
                  className="zoom-label"
                  onClick={zoomReset}
                  title="Reset zoom to 100%"
                  aria-label="Reset zoom"
                >
                  {zoom}%
                </button>
                <Btn onClick={zoomIn} disabled={zoom >= ZOOM_MAX} title="Zoom in"><Plus size={13} /></Btn>
                <Btn onClick={zoomReset} disabled={zoom === 100} title="Fit (reset zoom)"><Maximize2 size={13} /></Btn>
              </div>
            </>
          )}
        </div>
      )}
      <div className="note-editor-scroll" ref={scrollRef}>
        <EditorContent
          editor={editor}
          className={`note-editor note-paper-${pageStyle ?? 'lined'} note-font-${font ?? 'default'} ${compact ? 'compact' : ''}`}
          style={zoom !== 100 ? { zoom: zoom / 100 } : undefined}
        />
      </div>
    </div>
  );
}
