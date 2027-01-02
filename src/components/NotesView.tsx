import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** Close a popover when the user clicks or taps outside of it.
 *  Pass the ref of the element that contains the trigger + popover,
 *  and a callback to run when an outside click is detected. */
function useOutsideClick(ref: React.RefObject<HTMLElement | null>, onOutside: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [active, ref, onOutside]);
}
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
import { CoverEditor, noteToCoverTarget } from './CoverEditor';
import type { CoverTarget } from './CoverEditor';

type NoteLayout = 'grid' | 'list';
type NoteSort = 'updated' | 'created' | 'title';
type NoteView = 'shelf' | 'editor';

const DEFAULT_COVER_COLOR = '#3f4b44';

interface Props {
  notes: Note[];
  setNotes: React.Dispatch<React.SetStateAction<Note[]>>;
  docs: DocMeta[];
  onOpenDoc: (docId: string, page?: number) => void;
  onToast: (message: string) => void;
  initialSelectedId?: string;
}

/** Renders a note cover card — same geometry as doc-cover. */
function NoteCover({ note }: { note: Note }) {
  const ref = useRef<HTMLDivElement>(null);
  const color = note.coverColor ?? DEFAULT_COVER_COLOR;
  const style = note.coverStyle ?? 'classic';
  const titleFont = note.coverTitleFont ?? 'Georgia, serif';
  const titleColor = note.coverTitleColor ?? '#f7f5ef';
  const titleSize = note.coverTitleSize ?? undefined;

  useEffect(() => {
    if (ref.current) resolveNoteImages(ref.current);
  }, [note.coverImage]);

  return (
    <div
      ref={ref}
      className={`doc-cover note-cover cover-style-${style}${note.coverImage ? ' has-image' : ''}`}
      style={{ '--accent': color } as React.CSSProperties}
    >
      {note.coverImage && <img className="cover-img" src={note.coverImage} alt="" aria-hidden="true" />}
      <div className="cover-grain" />
      <span className="cover-rule" />
      {note.pinned && <span className="cover-pin"><Pin size={12} fill="currentColor" /></span>}
      <div className="cover-text">
        <span className="cover-kicker">{note.canvas?.length ? 'NOTE + DRAWING' : 'NOTE'}</span>
        <h3 style={{ fontFamily: titleFont, fontSize: titleSize, color: titleColor }}>
          {note.title || 'Untitled note'}
        </h3>
        <p>{note.tags.join(', ') || formatDate(note.updatedAt)}</p>
      </div>
      <span className="cover-foot">{formatDate(note.createdAt)}</span>
    </div>
  );
}

export function NotesView({ notes, setNotes, docs, onOpenDoc, onToast, initialSelectedId }: Props) {
  const [view, setView] = useState<NoteView>('shelf');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');
  const [layout, setLayout] = useState<NoteLayout>('grid');
  const [sort, setSort] = useState<NoteSort>('updated');
  const [preview, setPreview] = useState(false);
  const [mode, setMode] = useState<'write' | 'draw'>('write');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [coverEditorFor, setCoverEditorFor] = useState<string | null>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenuFor(null), []);
  useOutsideClick(shelfRef, closeMenu, menuFor !== null);

  useEffect(() => setPreview(false), [selectedId, mode]);

  useEffect(() => {
    if (shelfRef.current) resolveNoteImages(shelfRef.current);
  }, [notes]);

  useEffect(() => {
    if (!initialSelectedId) return;
    setSelectedId(initialSelectedId);
    setMode('draw');
    setView('editor');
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

  const openNote = (id: string) => {
    setSelectedId(id);
    setPreview(false);
    setMode('write');
    setMenuFor(null);
    setView('editor');
  };

  const createNote = () => {
    const now = Date.now();
    const note: Note = { id: uid(), title: 'Untitled note', content: '', tags: [], pinned: false, createdAt: now, updatedAt: now };
    setNotes((prev) => [note, ...prev]);
    openNote(note.id);
    onToast('New note created');
  };

  const update = (patch: Partial<Note>) => {
    if (!selected) return;
    setNotes((prev) => prev.map((n) => (n.id === selected.id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
  };

  const updateNote = (id: string, patch: Partial<Note>) =>
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)));

  const applyFromCoverTarget = (id: string, patch: Partial<CoverTarget>) => {
    const mapped: Partial<Note> = {};
    if ('coverColor' in patch) mapped.coverColor = patch.coverColor;
    if ('coverStyle' in patch) mapped.coverStyle = patch.coverStyle;
    if ('coverImage' in patch) mapped.coverImage = patch.coverImage;
    if ('coverTitleFont' in patch) mapped.coverTitleFont = patch.coverTitleFont;
    if ('coverTitleColor' in patch) mapped.coverTitleColor = patch.coverTitleColor;
    if ('coverTitleSize' in patch) mapped.coverTitleSize = patch.coverTitleSize;
    updateNote(id, mapped);
  };

  const removeNote = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (!note) return;
    void deleteNoteImages(note.content);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (selectedId === id) { setSelectedId(null); setView('shelf'); }
    setMenuFor(null);
    onToast('Note deleted');
  };

  const exportPdf = async (list?: Note[]) => {
    const toExport = list ?? (selected ? [selected] : notes);
    if (!toExport.length) { onToast('No notes to export yet'); return; }
    onToast(`Preparing ${toExport.length === 1 ? 'note' : `${toExport.length} notes`} for PDF…`);
    try { await exportNotesToPdf(toExport); onToast('Print dialog opened — choose "Save as PDF"'); }
    catch (e) { console.error(e); onToast('Could not export as PDF'); }
  };

  const linkedDoc = selected?.docId ? docs.find((d) => d.id === selected.docId) : undefined;

  /* ─── SHELF view ─────────────────────────────────────────────── */
  if (view === 'shelf') {
    return (
      <div className="notes-view" ref={shelfRef}>
        <header className="page-head">
          <div>
            <h1>Notes</h1>
            <p className="page-sub">{notes.length} {notes.length === 1 ? 'note' : 'notes'} · loose thoughts and margin annotations</p>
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

        <div className="library-toolbar">
          <div className="search-field">
            <Search size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes…" aria-label="Search notes" />
            {query && <button className="icon-btn tiny" onClick={() => setQuery('')} aria-label="Clear"><X size={13} /></button>}
          </div>
          <div className="filter-tabs">
            <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All</button>
            <button className={filter === 'pinned' ? 'active' : ''} onClick={() => setFilter('pinned')}>Pinned</button>
          </div>
          <div className="toolbar-right">
            <div className="sort-wrap">
              <select value={sort} onChange={(e) => setSort(e.target.value as NoteSort)} aria-label="Sort notes">
                <option value="updated">Last edited</option>
                <option value="created">Date created</option>
                <option value="title">Title A–Z</option>
              </select>
            </div>
            <div className="layout-toggle">
              <button className={layout === 'grid' ? 'active' : ''} onClick={() => setLayout('grid')} aria-label="Grid view"><Grid2X2 size={15} /></button>
              <button className={layout === 'list' ? 'active' : ''} onClick={() => setLayout('list')} aria-label="List view"><List size={15} /></button>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-mark"><StickyNote size={38} strokeWidth={1.2} /></div>
            <h2>{query ? 'No matching notes' : 'No notes yet'}</h2>
            <p>{query ? 'Try a different search term.' : 'Create your first note to get started.'}</p>
            {!query && <button className="btn primary" onClick={createNote}><FilePlus2 size={16} /> New note</button>}
          </div>
        ) : (
          <div className={`doc-collection notes-shelf ${layout}`}>
            {filtered.map((note) => (
              <article
                key={note.id}
                className="doc-card"
                onClick={() => openNote(note.id)}
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && openNote(note.id)}
              >
                <NoteCover note={note} />
                <div className="doc-info">
                  <div className="doc-title-row">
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
                          <button className="danger" onClick={(e) => { e.stopPropagation(); removeNote(note.id); }}>
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="doc-meta">
                    <Clock3 size={10} /> {formatDate(note.updatedAt)}
                    {note.page ? ` · p.${note.page}` : ''}
                  </p>
                  <div className="doc-stats">
                    {note.canvas?.length ? <span><PenTool size={11} /> Drawing</span> : null}
                    {note.tags.slice(0, 2).map((t) => <span key={t} className="tag">{t}</span>)}
                  </div>
                  <p className="note-shelf-excerpt">{noteExcerpt(note.content) || 'Empty note'}</p>
                </div>
              </article>
            ))}
          </div>
        )}

        {coverEditorNote && (
          <CoverEditor
            target={noteToCoverTarget(coverEditorNote)}
            heading="Customise note cover"
            onUpdate={(patch) => applyFromCoverTarget(coverEditorNote.id, patch)}
            onClose={() => setCoverEditorFor(null)}
          />
        )}
      </div>
    );
  }

  /* ─── EDITOR view ────────────────────────────────────────────── */
  return (
    <div className="notes-view notes-editor-view">
      <div className="note-editor-pane">
        {!selected ? (
          <div className="editor-empty">
            <StickyNote size={42} strokeWidth={1.1} />
            <h2>Select a note</h2>
            <button className="btn primary" onClick={createNote}><FilePlus2 size={16} /> New note</button>
          </div>
        ) : (
          <>
            <div className="note-editor-head">
              <button className="icon-btn" onClick={() => setView('shelf')} title="Back to notes" aria-label="Back to notes">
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
                  <NotePageStylePicker value={selected.pageStyle} onChange={(pageStyle) => update({ pageStyle })} compact />
                )}
                {mode === 'write' && (
                  <NoteFontPicker value={selected.font} onChange={(font) => update({ font })} compact />
                )}
                <button className="icon-btn" onClick={() => setCoverEditorFor(selected.id)} title="Customise cover">
                  <Palette size={16} />
                </button>
                {mode === 'write' && (
                  <button className={`icon-btn ${preview ? 'active' : ''}`} onClick={() => setPreview((v) => !v)} title={preview ? 'Edit' : 'Preview'}>
                    {preview ? <Pencil size={16} /> : <Eye size={16} />}
                  </button>
                )}
                <button className={`icon-btn ${selected.pinned ? 'active' : ''}`} onClick={() => update({ pinned: !selected.pinned })} title="Pin note">
                  <Pin size={16} fill={selected.pinned ? 'currentColor' : 'none'} />
                </button>
                <button className="icon-btn" onClick={() => void exportPdf([selected])} title="Export as PDF">
                  <FileDown size={16} />
                </button>
                <button className="icon-btn danger" onClick={() => removeNote(selected.id)} title="Delete note">
                  <Trash2 size={16} />
                </button>
                <button className="icon-btn" onClick={() => setView('shelf')} title="Close note">
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="note-editor-meta">
              {linkedDoc && (
                <button className="note-link" onClick={() => onOpenDoc(linkedDoc.id, selected.page)}>
                  <BookOpen size={13} /> {linkedDoc.title}{selected.page ? ` · page ${selected.page}` : ''}
                </button>
              )}
              <span>Created {formatDate(selected.createdAt)}</span>
            </div>

            {mode === 'draw' ? (
              <NoteCanvas objects={selected.canvas ?? []} onChange={(canvas) => update({ canvas })} />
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
                onChange={(e) => update({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
                placeholder="ideas, reading, todo"
                aria-label="Note tags"
              />
            </div>
          </>
        )}
      </div>

      {coverEditorFor && coverEditorNote && (
        <CoverEditor
          target={noteToCoverTarget(coverEditorNote)}
          heading="Customise note cover"
          onUpdate={(patch) => applyFromCoverTarget(coverEditorFor, patch)}
          onClose={() => setCoverEditorFor(null)}
        />
      )}
    </div>
  );
}
