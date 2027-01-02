import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock3,
  Eye,
  FileDown,
  FilePlus2,
  Grid2X2,
  List,
  MoreHorizontal,
  Palette,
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
import { deleteNoteImages, resolveNoteImages } from '../lib/noteImages';
import { exportNotesToPdf } from '../lib/noteExport';
import { NoteFontPicker } from './NoteFontPicker';
import { NotePageStylePicker } from './NotePageStylePicker';
import { NoteEditor } from './NoteEditor';
import { NoteCanvas } from './NoteCanvas';
import { NoteCoverEditor } from './NoteCoverEditor';

type NoteLayout = 'grid' | 'list';
type NoteSort = 'updated' | 'created' | 'title';

const DEFAULT_COVER_COLOR = '#3f4b44';

interface Props {
  notes: Note[];
  setNotes: React.Dispatch<React.SetStateAction<Note[]>>;
  docs: DocMeta[];
  onOpenDoc: (docId: string, page?: number) => void;
  onToast: (message: string) => void;
  initialSelectedId?: string;
}

function NoteCover({ note }: { note: Note }) {
  const ref = useRef<HTMLDivElement>(null);
  const color = note.coverColor ?? DEFAULT_COVER_COLOR;
  const style = note.coverStyle ?? 'classic';

  useEffect(() => {
    if (ref.current) resolveNoteImages(ref.current);
  }, [note.coverImage]);

  return (
    <div
      ref={ref}
      className={`note-cover cover-style-${style}${note.coverImage ? ' has-image' : ''}`}
      style={{ '--accent': color } as React.CSSProperties}
    >
      {note.coverImage && (
        <img className="cover-img" src={note.coverImage} alt="" aria-hidden="true" />
      )}
      <div className="cover-grain" />
      <span className="cover-rule" />
      {note.pinned && <span className="cover-pin" title="Pinned"><Pin size={12} fill="currentColor" /></span>}
      <div className="cover-text">
        <span className="cover-kicker">{note.canvas?.length ? 'NOTE + DRAWING' : 'NOTE'}</span>
        <h3 style={{
          fontFamily: note.coverTitleFont ?? 'Georgia, serif',
          fontSize: note.coverTitleSize ?? undefined,
          color: note.coverTitleColor ?? '#f7f5ef',
        }}>
          {note.title || 'Untitled note'}
        </h3>
        <p>{note.tags.join(', ') || formatDate(note.updatedAt)}</p>
      </div>
      <span className="cover-foot">{formatDate(note.createdAt)}</span>
    </div>
  );
}

export function NotesView({ notes, setNotes, docs, onOpenDoc, onToast, initialSelectedId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');
  const [layout, setLayout] = useState<NoteLayout>('grid');
  const [sort, setSort] = useState<NoteSort>('updated');
  const [preview, setPreview] = useState(false);
  const [mode, setMode] = useState<'write' | 'draw'>('write');
  const [mobileNoteOpen, setMobileNoteOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [coverEditorFor, setCoverEditorFor] = useState<string | null>(null);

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
      .sort((a, b) => {
        if (sort === 'title') return a.title.localeCompare(b.title);
        if (sort === 'created') return b.createdAt - a.createdAt;
        return Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt;
      });
  }, [notes, filter, query, sort]);

  const selected = notes.find((n) => n.id === selectedId) ?? null;
  const coverEditorNote = coverEditorFor ? notes.find((n) => n.id === coverEditorFor) ?? null : null;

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

  const updateNote = (id: string, patch: Partial<Note>) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
  };

  const remove = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (!note) return;
    void deleteNoteImages(note.content);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (selectedId === id) { setSelectedId(null); setMobileNoteOpen(false); }
    setMenuFor(null);
    onToast('Note deleted');
  };

  const exportPdf = async (list?: Note[]) => {
    const toExport = list ?? (selected ? [selected] : notes);
    if (!toExport.length) { onToast('No notes to export yet'); return; }
    onToast(`Preparing ${toExport.length === 1 ? 'note' : `${toExport.length} notes`} for PDF…`);
    try {
      await exportNotesToPdf(toExport);
      onToast('Print dialog opened — choose "Save as PDF"');
    } catch (e) {
      console.error(e);
      onToast('Could not export as PDF');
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
        {/* LEFT PANE — note shelf */}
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
            <div className="notes-shelf-controls">
              <select
                className="notes-sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as NoteSort)}
                aria-label="Sort notes"
              >
                <option value="updated">Last edited</option>
                <option value="created">Date created</option>
                <option value="title">Title A–Z</option>
              </select>
              <div className="layout-toggle">
                <button
                  className={layout === 'grid' ? 'active' : ''}
                  onClick={() => setLayout('grid')}
                  aria-label="Grid view"
                  title="Grid view"
                >
                  <Grid2X2 size={14} />
                </button>
                <button
                  className={layout === 'list' ? 'active' : ''}
                  onClick={() => setLayout('list')}
                  aria-label="List view"
                  title="List view"
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="notes-empty">
              <StickyNote size={28} strokeWidth={1.3} />
              <p>No notes yet.</p>
              <button className="btn subtle" onClick={createNote}>Write one</button>
            </div>
          ) : (
            <div className={`notes-collection ${layout}`}>
              {filtered.map((note) => (
                <article
                  key={note.id}
                  className={`note-card ${selectedId === note.id ? 'active' : ''}`}
                  onClick={() => { setSelectedId(note.id); setPreview(false); setMobileNoteOpen(true); setMenuFor(null); }}
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedId(note.id)}
                >
                  <NoteCover note={note} />
                  <div className="note-card-info">
                    <div className="note-card-title-row">
                      <h4 title={note.title}>{note.title || 'Untitled note'}</h4>
                      <div className="anchor-wrap">
                        <button
                          className={`icon-btn tiny ${menuFor === note.id ? 'active' : ''}`}
                          onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === note.id ? null : note.id); }}
                          aria-label="Note options"
                        >
                          <MoreHorizontal size={15} />
                        </button>
                        {menuFor === note.id && (
                          <div className="popover card-menu" onPointerDown={(e) => e.stopPropagation()}>
                            <button onClick={(e) => { e.stopPropagation(); setMenuFor(null); setCoverEditorFor(note.id); }}>
                              <Palette size={14} /> Customise cover
                            </button>
                            <button onClick={(e) => { e.stopPropagation(); updateNote(note.id, { pinned: !note.pinned }); setMenuFor(null); }}>
                              <Pin size={14} /> {note.pinned ? 'Unpin' : 'Pin to top'}
                            </button>
                            <button onClick={(e) => { e.stopPropagation(); void exportPdf([note]); setMenuFor(null); }}>
                              <FileDown size={14} /> Export as PDF
                            </button>
                            <button className="danger" onClick={(e) => { e.stopPropagation(); remove(note.id); }}>
                              <Trash2 size={14} /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <p className="note-card-excerpt">{noteExcerpt(note.content) || 'Empty note'}</p>
                    <span className="note-card-date">
                      <Clock3 size={10} /> {formatDate(note.updatedAt)}
                      {note.page ? ` · p.${note.page}` : ''}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </aside>

        {/* RIGHT PANE — editor */}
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
                  <button
                    className="icon-btn"
                    onClick={() => setCoverEditorFor(selected.id)}
                    title="Customise note cover"
                  >
                    <Palette size={16} />
                  </button>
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
                  <button className="icon-btn danger" onClick={() => remove(selected.id)} title="Delete note">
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

      {coverEditorNote && (
        <NoteCoverEditor
          note={coverEditorNote}
          onUpdate={(patch) => updateNote(coverEditorNote.id, patch)}
          onClose={() => setCoverEditorFor(null)}
        />
      )}
    </div>
  );
}
