import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock3,
  Eraser,
  Eye,
  FilePlus2,
  Pencil,
  PenTool,
  Pin,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { DocMeta, Note } from '../types';
import { formatDate, uid } from '../lib/storage';
import { applyNoteHighlight, removeHighlightMarkers, removeHighlightsInRange, renderHighlightedText, renderMarkdown } from '../lib/text';
import { NoteFontPicker } from './NoteFontPicker';
import { NoteHighlighter } from './NoteHighlighter';
import { NoteCanvas } from './NoteCanvas';

/** Approximate the on-screen position of a character inside a textarea. */
function caretPosition(el: HTMLTextAreaElement, position: number) {
  const mirror = document.createElement('div');
  const style = getComputedStyle(el);
  for (const prop of [
    'box-sizing', 'width', 'font-family', 'font-size', 'font-weight', 'font-style',
    'letter-spacing', 'line-height', 'text-transform', 'text-indent', 'text-align',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'white-space', 'word-wrap', 'overflow-wrap', 'tab-size',
  ]) {
    mirror.style.setProperty(prop, style.getPropertyValue(prop));
  }
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordWrap = 'break-word';
  mirror.textContent = el.value.slice(0, position);
  const marker = document.createElement('span');
  marker.textContent = el.value.slice(position) || '.';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const top = marker.offsetTop - el.scrollTop;
  const left = marker.offsetLeft - el.scrollLeft;
  mirror.remove();
  return { top, left };
}

interface Props {
  notes: Note[];
  setNotes: React.Dispatch<React.SetStateAction<Note[]>>;
  docs: DocMeta[];
  onOpenDoc: (docId: string, page?: number) => void;
  onToast: (message: string) => void;
  initialSelectedId?: string;
}

export function NotesView({ notes, setNotes, docs, onOpenDoc, onToast, initialSelectedId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(() => notes[0]?.id ?? null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');
  const [preview, setPreview] = useState(false);
  const [mode, setMode] = useState<'write' | 'draw'>('write');
  const [mobileNoteOpen, setMobileNoteOpen] = useState(false);
  const [selMenu, setSelMenu] = useState<{ start: number; end: number; x: number; y: number } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSelMenu(null), [selectedId, mode, preview]);

  useEffect(() => {
    if (!initialSelectedId) return;
    setSelectedId(initialSelectedId);
    setPreview(false);
    setMode('draw');
    setMobileNoteOpen(true);
  }, [initialSelectedId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => (filter === 'pinned' ? n.pinned : true))
      .filter((n) => !q || `${n.title} ${n.content} ${n.tags.join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, filter, query]);

  const selected = notes.find((n) => n.id === selectedId) ?? null;

  const createNote = () => {
    const now = Date.now();
    const note: Note = {
      id: uid(),
      title: 'Untitled note',
      content: '',
      tags: [],
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
    setSelectedId(note.id);
    setPreview(false);
    setMobileNoteOpen(true);
    onToast('New note created');
  };

  const update = (patch: Partial<Note>) => {
    if (!selected) return;
    setNotes((prev) => prev.map((n) => (n.id === selected.id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
  };

  const captureSelection = () => {
    const ta = textareaRef.current;
    if (!ta || mode !== 'write' || preview) {
      setSelMenu(null);
      return;
    }
    const { selectionStart: start, selectionEnd: end } = ta;
    if (start === end) {
      setSelMenu(null);
      return;
    }
    const caret = caretPosition(ta, end);
    const box = ta.getBoundingClientRect();
    setSelMenu({
      start,
      end,
      x: Math.max(60, Math.min(window.innerWidth - 60, box.left + caret.left)),
      y: Math.max(40, box.top + caret.top - 8),
    });
  };

  const highlightSelection = (color: 'yellow' | 'green' | 'pink' | 'blue') => {
    if (!selMenu || !selected) return;
    const { start, end } = selMenu;
    const result = applyNoteHighlight(selected.content, start, end, color);
    if (!result) return;
    update({ content: result.content });
    setSelMenu(null);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      ta?.focus();
      ta?.setSelectionRange(result.cursor, result.cursor);
    });
  };

  const eraseSelectionHighlights = () => {
    if (!selMenu || !selected) return;
    const content = removeHighlightsInRange(selected.content, selMenu.start, selMenu.end);
    if (content !== selected.content) update({ content });
    setSelMenu(null);
  };

  const remove = () => {
    if (!selected) return;
    setNotes((prev) => prev.filter((n) => n.id !== selected.id));
    setSelectedId(null);
    setMobileNoteOpen(false);
    onToast('Note deleted');
  };

  const linkedDoc = selected?.docId ? docs.find((d) => d.id === selected.docId) : undefined;

  return (
    <div className="notes-view">
      <header className="page-head">
        <div>
          <h1>Notes</h1>
          <p className="page-sub">Loose thoughts, margin annotations, and everything in between</p>
        </div>
        <div className="head-actions">
          <button className="btn primary" onClick={createNote}>
            <FilePlus2 size={16} /> New note
          </button>
        </div>
      </header>

      <div className={`notes-workspace ${mobileNoteOpen ? 'mobile-note-open' : ''}`}>
        <aside className="notes-list-pane">
          <div className="notes-list-tools">
            <div className="search-field compact">
              <Search size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes…" />
            </div>
            <div className="filter-tabs small">
              <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All</button>
              <button className={filter === 'pinned' ? 'active' : ''} onClick={() => setFilter('pinned')}>Pinned</button>
            </div>
          </div>
          <div className="notes-list">
            {filtered.length === 0 && (
              <div className="notes-empty">
                <StickyNote size={28} strokeWidth={1.3} />
                <p>No notes yet.</p>
                <button className="btn subtle" onClick={createNote}>Write one</button>
              </div>
            )}
            {filtered.map((note) => (
              <button
                key={note.id}
                className={`note-list-item ${selectedId === note.id ? 'active' : ''}`}
                onClick={() => { setSelectedId(note.id); setPreview(false); setMobileNoteOpen(true); }}
              >
                <div className="note-list-top">
                  <strong>{note.title || 'Untitled note'}</strong>
                  <span className="note-list-icons">
                    {note.canvas?.length ? <PenTool size={12} /> : null}
                    {note.pinned && <Pin size={12} fill="currentColor" />}
                  </span>
                </div>
                <p>{note.content.replace(/==(?:\w+\|)?/g, '').replace(/[#*`>\n]/g, ' ').trim().slice(0, 90) || 'Empty note'}</p>
                <span className="note-list-date">
                  <Clock3 size={11} /> {formatDate(note.updatedAt)}
                  {note.page ? ` · p.${note.page}` : ''}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="note-editor-pane">
          {!selected ? (
            <div className="editor-empty">
              <StickyNote size={42} strokeWidth={1.1} />
              <h2>Select a note</h2>
              <p>Or create a new one to begin writing.</p>
              <button className="btn primary" onClick={createNote}><FilePlus2 size={16} /> New note</button>
            </div>
          ) : (
            <>
              <div className="note-editor-head">
                <button
                  className="icon-btn mobile-note-back"
                  onClick={() => setMobileNoteOpen(false)}
                  title="Back to notes"
                  aria-label="Back to notes"
                >
                  <ArrowLeft size={18} />
                </button>
                <input
                  className="note-title-input"
                  value={selected.title}
                  onChange={(e) => update({ title: e.target.value })}
                  placeholder="Untitled note"
                  aria-label="Note title"
                />
                <div className="note-mode-toggle">
                  <button className={mode === 'write' ? 'active' : ''} onClick={() => setMode('write')}>
                    <Pencil size={13} /> Write
                  </button>
                  <button className={mode === 'draw' ? 'active' : ''} onClick={() => setMode('draw')}>
                    <PenTool size={13} /> Draw
                  </button>
                </div>
                <div className="note-editor-actions">
                  {mode === 'write' && !preview && (
                    <NoteHighlighter
                      textareaRef={textareaRef}
                      value={selected.content}
                      onChange={(content) => update({ content })}
                      onToast={onToast}
                    />
                  )}
                  {mode === 'write' && (
                    <NoteFontPicker
                      value={selected.font}
                      onChange={(font) => update({ font })}
                      compact
                    />
                  )}
                  {mode === 'write' && (
                    <button
                      className={`icon-btn ${preview ? 'active' : ''}`}
                      onClick={() => setPreview((v) => !v)}
                      title={preview ? 'Edit' : 'Preview'}
                    >
                      {preview ? <Pencil size={16} /> : <Eye size={16} />}
                    </button>
                  )}
                  <button
                    className={`icon-btn ${selected.pinned ? 'active' : ''}`}
                    onClick={() => update({ pinned: !selected.pinned })}
                    title="Pin note"
                  >
                    <Pin size={16} fill={selected.pinned ? 'currentColor' : 'none'} />
                  </button>
                  <button className="icon-btn danger" onClick={remove} title="Delete note">
                    <Trash2 size={16} />
                  </button>
                  <button className="icon-btn" onClick={() => { setSelectedId(null); setMobileNoteOpen(false); }} title="Close note">
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="note-editor-meta">
                {linkedDoc && (
                  <button className="note-link" onClick={() => onOpenDoc(linkedDoc.id, selected.page)}>
                    <BookOpen size={13} /> {linkedDoc.title}
                    {selected.page ? ` · page ${selected.page}` : ''}
                  </button>
                )}
                <span>Created {formatDate(selected.createdAt)}</span>
              </div>

              {mode === 'draw' ? (
                <NoteCanvas
                  objects={selected.canvas ?? []}
                  onChange={(canvas) => update({ canvas })}
                />
              ) : preview ? (
                <div
                  className={`note-preview markdown-body note-font-${selected.font ?? 'default'}`}
                  title="Click a highlighted passage to remove that highlight"
                  onClick={(e) => {
                    const mark = (e.target as HTMLElement).closest('mark.note-mark');
                    if (!mark) return;
                    const text = mark.textContent ?? '';
                    update({ content: removeHighlightMarkers(selected.content, (body) => body === text) });
                  }}
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(selected.content) }}
                />
              ) : (
                <div className="note-editor-surface">
                  <div
                    ref={mirrorRef}
                    aria-hidden="true"
                    className={`note-highlight-mirror note-font-${selected.font ?? 'default'}`}
                    dangerouslySetInnerHTML={{ __html: renderHighlightedText(selected.content) }}
                  />
                  <textarea
                    ref={textareaRef}
                    className={`note-content-input note-font-${selected.font ?? 'default'}`}
                    value={selected.content}
                    onChange={(e) => update({ content: e.target.value })}
                    placeholder={'Write freely…\n\n## A heading\n- a list item\n**bold** and *italic*'}
                    spellCheck={false}
                    onScroll={(e) => {
                      if (mirrorRef.current) mirrorRef.current.scrollTop = e.currentTarget.scrollTop;
                    }}
                    onMouseUp={captureSelection}
                    onKeyUp={captureSelection}
                    onSelect={captureSelection}
                  />
                </div>
              )}

              {selMenu && mode === 'write' && !preview && (
                <div className="selection-palette" style={{ position: 'fixed', left: selMenu.x, top: selMenu.y }}>
                  <span>Highlight</span>
                  {(['yellow', 'green', 'pink', 'blue'] as const).map((color) => (
                    <button
                      key={color}
                      className={`dot dot-${color}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => highlightSelection(color)}
                      title={`Highlight in ${color}`}
                      aria-label={`Highlight selection in ${color}`}
                    />
                  ))}
                  <button
                    className="icon-btn tiny"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={eraseSelectionHighlights}
                    title="Remove highlight from this selection"
                    aria-label="Remove highlight from this selection"
                  >
                    <Eraser size={13} />
                  </button>
                  <button
                    className="icon-btn tiny"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSelMenu(null)}
                    title="Dismiss"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              <div className="note-tags-row">
                <span className="field-label">Tags</span>
                <input
                  value={selected.tags.join(', ')}
                  onChange={(e) =>
                    update({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })
                  }
                  placeholder="ideas, reading, todo"
                  aria-label="Note tags"
                />
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
