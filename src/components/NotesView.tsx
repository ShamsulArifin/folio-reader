import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock3,
  Eye,
  FileDown,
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
import { noteExcerpt } from '../lib/text';
import { deleteNoteImages } from '../lib/noteImages';
import { exportNotesToPdf } from '../lib/noteExport';
import { NoteFontPicker } from './NoteFontPicker';
import { NotePageStylePicker } from './NotePageStylePicker';
import { NoteEditor } from './NoteEditor';
import { NoteCanvas } from './NoteCanvas';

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

  useEffect(() => setPreview(false), [selectedId, mode]);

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
      .filter((n) => !q || `${n.title} ${noteExcerpt(n.content, 400)} ${n.tags.join(' ')}`.toLowerCase().includes(q))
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
    setMode('write');
    setMobileNoteOpen(true);
    onToast('New note created');
  };

  const update = (patch: Partial<Note>) => {
    if (!selected) return;
    setNotes((prev) => prev.map((n) => (n.id === selected.id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
  };

  const remove = () => {
    if (!selected) return;
    /* Images embedded only in this note are dropped with it. */
    void deleteNoteImages(selected.content);
    setNotes((prev) => prev.filter((n) => n.id !== selected.id));
    setSelectedId(null);
    setMobileNoteOpen(false);
    onToast('Note deleted');
  };

  /* Export the open note, or every note when none is selected. The browser's
     print dialog produces the PDF file (destination "Save as PDF"). */
  const exportPdf = async () => {
    const list = selected ? [selected] : notes;
    if (!list.length) {
      onToast('No notes to export yet');
      return;
    }
    onToast(`Preparing ${list.length === 1 ? 'note' : `${list.length} notes`} for PDF…`);
    try {
      await exportNotesToPdf(list);
      onToast('Print dialog opened — choose “Save as PDF”');
    } catch (e) {
      console.error(e);
      onToast('Could not export this note as PDF');
    }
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
          <button className="btn subtle" onClick={() => void exportPdf()} disabled={!notes.length}>
            <FileDown size={16} /> Export PDF
          </button>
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
                <p>{noteExcerpt(note.content) || 'Empty note'}</p>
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
                  {mode === 'write' && (
                    <NotePageStylePicker
                      value={selected.pageStyle}
                      onChange={(pageStyle) => update({ pageStyle })}
                      compact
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
              ) : (
                <NoteEditor
                  key={selected.id}
                  value={selected.content}
                  onChange={(content) => update({ content })}
                  font={selected.font}
                  pageStyle={selected.pageStyle}
                  readOnly={preview}
                  onToast={onToast}
                />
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
