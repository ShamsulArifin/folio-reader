import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpDown,
  Bookmark,
  Check,
  FileText,
  Grid2X2,
  List,
  MoreHorizontal,
  Palette,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Bookmark as BookmarkType, DocMeta, Note, Settings } from '../types';
import { COVER_COLORS } from '../types';
import { formatBytes, formatDate } from '../lib/storage';
import { deleteImageToken, resolveNoteImages, storeNoteImageFile } from '../lib/noteImages';
import { ThemePanel } from './ThemePanel';

interface Props {
  docs: DocMeta[];
  recentDocs?: DocMeta[];
  bookmarks: BookmarkType[];
  notes: Note[];
  settings: Settings;
  onOpen: (doc: DocMeta) => void;
  onImport: (files: FileList | File[]) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onUpdateDoc: (id: string, patch: Partial<DocMeta>) => void;
  onChangeSettings: (patch: Partial<Settings>) => void;
}

type Filter = 'all' | 'pdf' | 'text' | 'pinned' | 'archived';
type Sort = 'recent' | 'title' | 'added' | 'progress';

const COVER_STYLES: [NonNullable<DocMeta['coverStyle']>, string][] = [
  ['classic', 'Classic'],
  ['stripes', 'Stripes'],
  ['dots', 'Dots'],
  ['grid', 'Grid'],
  ['frame', 'Framed'],
];

export function Library({
  docs,
  recentDocs = [],
  bookmarks,
  notes,
  settings,
  onOpen,
  onImport,
  onDelete,
  onTogglePin,
  onToggleArchive,
  onUpdateDoc,
  onChangeSettings,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const [coverUploadFor, setCoverUploadFor] = useState<string | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);

  /* Cover images are stored as blobs behind token URLs; swap live object URLs
     into the rendered <img> elements whenever the shelf repaints. */
  useEffect(() => {
    if (libraryRef.current) resolveNoteImages(libraryRef.current);
  }, [docs]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = docs.filter((d) => {
      if (filter === 'archived') return d.archived;
      if (d.archived) return false;
      if (filter === 'pdf' && d.type !== 'pdf') return false;
      if (filter === 'text' && d.type !== 'text') return false;
      if (filter === 'pinned' && !d.pinned) return false;
      return !q || `${d.title} ${d.author ?? ''} ${d.tags.join(' ')}`.toLowerCase().includes(q);
    });
    return list.sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title);
      if (sort === 'added') return b.addedAt - a.addedAt;
      if (sort === 'progress') return b.progress - a.progress;
      return b.lastOpened - a.lastOpened;
    });
  }, [docs, filter, query, sort]);

  const activeCount = docs.filter((d) => !d.archived).length;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (e.dataTransfer.files.length) onImport(e.dataTransfer.files);
  };

  const uploadCover = async (file: File | undefined) => {
    const docId = coverUploadFor;
    setCoverUploadFor(null);
    if (!file || !docId || !file.type.startsWith('image/')) return;
    const token = await storeNoteImageFile(file);
    const previous = docs.find((d) => d.id === docId)?.coverImage;
    if (previous && previous !== token) void deleteImageToken(previous);
    onUpdateDoc(docId, { coverImage: token });
  };

  return (
    <div
      ref={libraryRef}
      className={`library ${dragging ? 'dragging' : ''}`}
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <header className="page-head">
        <div>
          <h1>Library</h1>
          <p className="page-sub">
            {activeCount} {activeCount === 1 ? 'document' : 'documents'} · a quiet place for your reading
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Import
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.text"
            hidden
            onChange={(e) => {
              if (e.target.files) onImport(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {recentDocs.length > 0 && (
        <div className="mobile-recent">
          <div className="nav-section-label recent-label">Continue reading</div>
          <div className="mobile-recent-list">
            {recentDocs.map((doc) => (
              <button key={doc.id} onClick={() => onOpen(doc)}>
                <span className="recent-spine" style={{ background: doc.accent }} />
                <span className="recent-text">
                  <strong>{doc.title}</strong>
                  <small>{Math.round(doc.progress * 100)}% · {formatDate(doc.lastOpened)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="library-toolbar">
        <div className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your library…"
            aria-label="Search library"
          />
          {query && (
            <button className="icon-btn tiny" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </div>
        <div className="filter-tabs">
          {(
            [
              ['all', 'All'],
              ['pdf', 'PDF'],
              ['text', 'Text'],
              ['pinned', 'Pinned'],
              ['archived', 'Archive'],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <div className="sort-wrap">
            <ArrowUpDown size={14} />
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort documents">
              <option value="recent">Recently read</option>
              <option value="added">Date added</option>
              <option value="title">Title</option>
              <option value="progress">Progress</option>
            </select>
          </div>
          <div className="layout-toggle">
            <button className={layout === 'grid' ? 'active' : ''} onClick={() => setLayout('grid')} aria-label="Grid view">
              <Grid2X2 size={15} />
            </button>
            <button className={layout === 'list' ? 'active' : ''} onClick={() => setLayout('list')} aria-label="List view">
              <List size={15} />
            </button>
          </div>
          <div className="anchor-wrap">
            <button
              className={`icon-btn ${showPrefs ? 'active' : ''}`}
              onClick={() => setShowPrefs((v) => !v)}
              title="Reading preferences"
            >
              <SlidersHorizontal size={16} />
            </button>
            {showPrefs && (
              <ThemePanel
                settings={settings}
                onChange={onChangeSettings}
                onClose={() => setShowPrefs(false)}
              />
            )}
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="empty-state">
          <div className="empty-mark">
            <FileText size={38} strokeWidth={1.2} />
          </div>
          <h2>{query ? 'No matching documents' : 'Your shelf is empty'}</h2>
          <p>
            {query
              ? 'Try another search term or clear the filters.'
              : 'Import a PDF, TXT or Markdown file — or drop one anywhere on this page.'}
          </p>
          {!query && (
            <button className="btn primary" onClick={() => fileRef.current?.click()}>
              <Plus size={16} /> Add your first document
            </button>
          )}
        </div>
      ) : (
        <div className={`doc-collection ${layout}`}>
          {visible.map((doc) => {
            const bmCount = bookmarks.filter((b) => b.docId === doc.id).length;
            const noteCount = notes.filter((n) => n.docId === doc.id).length;
            return (
              <article
                key={doc.id}
                className="doc-card"
                onClick={() => onOpen(doc)}
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onOpen(doc)}
              >
                <div
                  className={`doc-cover cover-style-${doc.coverStyle ?? 'classic'}${doc.coverImage ? ' has-image' : ''}`}
                  style={{ ['--accent' as string]: doc.accent }}
                >
                  {doc.coverImage && (
                    <img className="cover-img" src={doc.coverImage} alt="" aria-hidden="true" />
                  )}
                  <div className="cover-grain" />
                  <span className="cover-rule" />
                  {doc.pinned && (
                    <span className="cover-pin" title="Pinned">
                      <Pin size={12} fill="currentColor" />
                    </span>
                  )}
                  <div className="cover-text">
                    <span className="cover-kicker">{doc.type === 'pdf' ? 'PDF DOCUMENT' : 'TEXT DOCUMENT'}</span>
                    <h3>{doc.title}</h3>
                    <p>{doc.author ?? doc.fileName ?? 'Imported document'}</p>
                  </div>
                  <span className="cover-foot">{doc.pageCount} pages</span>
                </div>
                <div className="doc-info">
                  <div className="doc-title-row">
                    <h4 title={doc.title}>{doc.title}</h4>
                    <div className="anchor-wrap">
                      <button
                        className={`icon-btn tiny ${menuFor === doc.id ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuFor(menuFor === doc.id ? null : doc.id);
                        }}
                        aria-label="Document options"
                      >
                        <MoreHorizontal size={16} />
                      </button>
                      {menuFor === doc.id && (
                        <div className="popover card-menu" onPointerDown={(e) => e.stopPropagation()}>
                          <button
                            onClick={(e) => { e.stopPropagation(); setMenuFor(null); setCoverFor(doc.id); }}
                          >
                            <Palette size={14} /> Change cover
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); onTogglePin(doc.id); setMenuFor(null); }}>
                            <Pin size={14} /> {doc.pinned ? 'Unpin' : 'Pin to top'}
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); onToggleArchive(doc.id); setMenuFor(null); }}>
                            <Archive size={14} /> {doc.archived ? 'Restore' : 'Archive'}
                          </button>
                          <button
                            className="danger"
                            onClick={(e) => { e.stopPropagation(); onDelete(doc.id); setMenuFor(null); }}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                      {coverFor === doc.id && (
                        <div className="popover card-menu cover-menu" onPointerDown={(e) => e.stopPropagation()}>
                          <div className="popover-head">
                            <span>Change cover</span>
                            <button className="icon-btn tiny" onClick={() => setCoverFor(null)} aria-label="Close">×</button>
                          </div>
                          <div className="cover-colors">
                            {COVER_COLORS.map((color) => (
                              <button
                                key={color}
                                className={`cover-color ${doc.accent === color ? 'active' : ''}`}
                                style={{ background: color }}
                                onClick={(e) => { e.stopPropagation(); onUpdateDoc(doc.id, { accent: color }); }}
                                title="Cover colour"
                                aria-label="Cover colour"
                              />
                            ))}
                          </div>
                          <span className="field-label cover-style-label">Cover style</span>
                          <div className="cover-styles">
                            {COVER_STYLES.map(([id, label]) => (
                              <button
                                key={id}
                                className={`cover-style-chip ${(doc.coverStyle ?? 'classic') === id ? 'active' : ''}`}
                                onClick={(e) => { e.stopPropagation(); onUpdateDoc(doc.id, { coverStyle: id }); }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <span className="field-label cover-style-label">Cover image</span>
                          <div className="cover-image-actions">
                            <button
                              className="cover-style-chip"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCoverUploadFor(doc.id);
                                coverFileRef.current?.click();
                              }}
                            >
                              <Upload size={11} /> Upload
                            </button>
                            {doc.coverImage && (
                              <button
                                className="cover-style-chip"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void deleteImageToken(doc.coverImage!);
                                  onUpdateDoc(doc.id, { coverImage: undefined });
                                }}
                              >
                                <Trash2 size={11} /> Remove
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="doc-meta">
                    {formatDate(doc.lastOpened)} · {formatBytes(doc.fileSize) || 'Built-in'}
                  </p>
                  <div className="doc-stats">
                    {bmCount > 0 && <span><Bookmark size={12} /> {bmCount}</span>}
                    {noteCount > 0 && <span><StickyNote size={12} /> {noteCount}</span>}
                    {doc.tags.slice(0, 2).map((t) => <span key={t} className="tag">{t}</span>)}
                  </div>
                  <div className="progress-track">
                    <div style={{ width: `${Math.round(doc.progress * 100)}%` }} />
                  </div>
                  <span className="progress-label">
                    {Math.round(doc.progress * 100)}% · page {doc.currentPage} of {doc.pageCount}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {dragging && (
        <div className="drop-overlay">
          <div>
            <Upload size={34} strokeWidth={1.3} />
            <h2>Drop to add to your library</h2>
            <p>PDF, TXT and Markdown files</p>
          </div>
        </div>
      )}

      <input
        ref={coverFileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void uploadCover(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
