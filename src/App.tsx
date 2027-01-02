import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  Cloud,
  FileText,
  LibraryBig,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from 'lucide-react';
import type { Bookmark as BookmarkType, DocMeta, Highlight, ImportInput, Note, Settings } from './types';
import { ACCENTS, DEFAULT_SETTINGS, THEMES } from './types';
import { deleteFile, formatDate, saveFile, uid, usePersistentState } from './lib/storage';
import { deleteImageToken } from './lib/noteImages';
import { SAMPLE_DOCS } from './lib/sampleDocs';
import { charsPerPageFor, cleanHighlightArtifacts, getExcerpt, paginateText } from './lib/text';
import { loadPdf } from './lib/pdf';
import { Library } from './components/Library';
import { NotesView } from './components/NotesView';
import { BookmarksView } from './components/BookmarksView';
import { DriveView } from './components/DriveView';
import { Reader } from './components/Reader';

type View = 'library' | 'notes' | 'bookmarks' | 'drive';

interface Toast {
  id: string;
  message: string;
}

export default function App() {
  const [docs, setDocs] = usePersistentState<DocMeta[]>('folio.docs', []);
  const [settings, setSettings] = usePersistentState<Settings>('folio.settings', DEFAULT_SETTINGS);
  const [bookmarks, setBookmarks] = usePersistentState<BookmarkType[]>('folio.bookmarks', []);
  const [notes, setNotes] = usePersistentState<Note[]>('folio.notes', []);
  const [highlights, setHighlights] = usePersistentState<Highlight[]>('folio.highlights', []);
  const [view, setView] = useState<View>('library');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [openPage, setOpenPage] = useState<number | undefined>(undefined);
  const [notesTarget, setNotesTarget] = useState<string | undefined>(undefined);
  const [mobileAppearanceOpen, setMobileAppearanceOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentState('folio.sidebarCollapsed', false);

  /* Repair notes saved before stray ==== highlight artifacts were prevented. */
  useEffect(() => {
    const repaired = notes.map((n) => ({ ...n, content: cleanHighlightArtifacts(n.content) }));
    if (repaired.some((n, i) => n.content !== notes[i].content)) setNotes(repaired);
    // Only needed once on startup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeDoc = docs.find((d) => d.id === activeDocId) ?? null;

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.font = settings.font;
    document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion);
  }, [settings.theme, settings.font, settings.reduceMotion]);

  /* Seed the shelf on first launch */
  useEffect(() => {
    if (localStorage.getItem('folio.seeded')) return;
    localStorage.setItem('folio.seeded', '1');
    const now = Date.now();
    setDocs((prev) => {
      if (prev.length) return prev;
      return SAMPLE_DOCS.map((sample, i) => ({
        id: sample.id,
        title: sample.title,
        author: sample.author,
        subtitle: sample.subtitle,
        type: 'text' as const,
        source: 'sample' as const,
        addedAt: now - (SAMPLE_DOCS.length - i) * 86_400_000,
        lastOpened: now - i * 3_600_000,
        currentPage: 1,
        pageCount: paginateText(sample.content, charsPerPageFor(DEFAULT_SETTINGS)).length,
        progress: 0,
        tags: sample.tags,
        pinned: i === 0,
        archived: false,
        accent: sample.accent,
        excerpt: getExcerpt(sample.content),
      }));
    });
  }, [setDocs]);

  const toast = useCallback((message: string) => {
    const id = uid();
    setToasts((prev) => [...prev, { id, message }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [setSettings],
  );

  const updateDoc = useCallback(
    (id: string, patch: Partial<DocMeta>) =>
      setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d))),
    [setDocs],
  );

  const openDoc = useCallback((docId: string, page?: number) => {
    setOpenPage(page);
    setActiveDocId(docId);
    updateDoc(docId, { lastOpened: Date.now() });
  }, [updateDoc]);

  const importFiles = useCallback(
    async (items: ImportInput[]) => {
      if (!items.length) return;
      toast(`Importing ${items.length} ${items.length === 1 ? 'file' : 'files'}…`);
      for (const item of items) {
        const file = item.blob instanceof File ? item.blob : new File([item.blob], item.name);
        const name = item.name || file.name;
        const id = uid();
        try {
          await saveFile(id, file);
          const isPdf = /\.pdf$/i.test(name);
          let pageCount = 1;
          let excerpt = '';
          if (isPdf) {
            try {
              const pdf = await loadPdf(file);
              pageCount = pdf.numPages;
            } catch {
              /* still add the file; reader will report any problem */
            }
          } else {
            const text = await file.text();
            excerpt = getExcerpt(text);
            pageCount = paginateText(text, charsPerPageFor(settings)).length;
          }
          const meta: DocMeta = {
            id,
            title: name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(),
            type: isPdf ? 'pdf' : 'text',
            source: item.driveFileId ? 'drive' : 'file',
            driveFileId: item.driveFileId,
            fileName: name,
            fileSize: file.size,
            addedAt: Date.now(),
            lastOpened: Date.now(),
            currentPage: 1,
            pageCount,
            progress: 0,
            tags: item.driveFileId ? ['google drive'] : [],
            pinned: false,
            archived: false,
            accent: ACCENTS[Math.floor(Math.random() * ACCENTS.length)],
            excerpt,
          };
          setDocs((prev) => [meta, ...prev]);
        } catch (e) {
          toast(`Could not import ${name}`);
          console.error(e);
        }
      }
      toast(`${items.length} ${items.length === 1 ? 'document' : 'documents'} added`);
    },
    [settings, setDocs, toast],
  );

  const deleteDoc = useCallback(
    async (id: string) => {
      const doc = docs.find((d) => d.id === id);
      if (!doc || !window.confirm(`Remove “${doc.title}” from your library?`)) return;
      await deleteFile(id).catch(() => undefined);
      if (doc.coverImage) void deleteImageToken(doc.coverImage);
      setDocs((prev) => prev.filter((d) => d.id !== id));
      setBookmarks((prev) => prev.filter((b) => b.docId !== id));
      setHighlights((prev) => prev.filter((h) => h.docId !== id));
      setNotes((prev) => prev.map((n) => (n.docId === id ? { ...n, docId: undefined, page: undefined, anchor: undefined } : n)));
      if (activeDocId === id) setActiveDocId(null);
      toast('Document removed');
    },
    [docs, activeDocId, setDocs, setBookmarks, setHighlights, setNotes, toast],
  );

  const togglePin = useCallback(
    (id: string) => setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, pinned: !d.pinned } : d))),
    [setDocs],
  );
  const toggleArchive = useCallback(
    (id: string) => setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, archived: !d.archived } : d))),
    [setDocs],
  );

  const recentDocs = useMemo(
    () => [...docs].filter((d) => !d.archived).sort((a, b) => b.lastOpened - a.lastOpened).slice(0, 4),
    [docs],
  );

  if (activeDoc) {
    return (
      <>
        <Reader
          key={`${activeDoc.id}-${openPage ?? 'resume'}`}
          doc={activeDoc}
          initialPage={openPage}
          settings={settings}
          setSettings={setSettings}
          bookmarks={bookmarks}
          setBookmarks={setBookmarks}
          notes={notes}
          setNotes={setNotes}
          highlights={highlights}
          setHighlights={setHighlights}
          onClose={() => { setActiveDocId(null); setOpenPage(undefined); setView('library'); }}
          onUpdateDoc={updateDoc}
          onToast={toast}
          onOpenNotes={(noteId) => {
            setNotesTarget(noteId);
            setActiveDocId(null);
            setView('notes');
          }}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="app-shell">
      <nav className={`sidebar${sidebarCollapsed ? ' collapsed' : ''}`}>
        <button
          className="sidebar-collapse-btn"
          onClick={() => setSidebarCollapsed((v) => !v)}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed
            ? <PanelLeftOpen size={15} />
            : <PanelLeftClose size={15} />}
        </button>
        <div className="brand">
          <div className="brand-mark"><BookOpen size={20} strokeWidth={1.6} /></div>
          <div className="brand-text">
            <strong>Leaf</strong>
            <span>E-Ink reader</span>
          </div>
        </div>

        <div className="nav-section-label">Workspace</div>
        <div className="nav-items">
          <button className={view === 'library' ? 'active' : ''} onClick={() => { setView('library'); setMobileAppearanceOpen(false); }} title="Library" aria-label="Library">
            <LibraryBig size={18} /> <span className="nav-label">Library</span> <span className="nav-count">{docs.filter((d) => !d.archived).length}</span>
          </button>
          <button className={view === 'notes' ? 'active' : ''} onClick={() => { setNotesTarget(undefined); setView('notes'); setMobileAppearanceOpen(false); }} title="Notes" aria-label="Notes">
            <NotebookPen size={18} /> <span className="nav-label">Notes</span> <span className="nav-count">{notes.length}</span>
          </button>
          <button className={view === 'bookmarks' ? 'active' : ''} onClick={() => { setView('bookmarks'); setMobileAppearanceOpen(false); }} title="Bookmarks" aria-label="Bookmarks">
            <Bookmark size={18} /> <span className="nav-label">Bookmarks</span> <span className="nav-count">{bookmarks.length}</span>
          </button>
          <button className={view === 'drive' ? 'active' : ''} onClick={() => { setView('drive'); setMobileAppearanceOpen(false); }} title="Google Drive" aria-label="Google Drive">
            <Cloud size={18} /> <span className="nav-label">Drive</span>
          </button>
        </div>

        <div className="nav-section-label recent-label">Continue reading</div>
        <div className="recent-list">
          {recentDocs.map((doc) => (
            <button key={doc.id} onClick={() => openDoc(doc.id)} title={doc.title}>
              <span className="recent-spine" style={{ background: doc.accent }} />
              <span className="recent-text">
                <strong>{doc.title}</strong>
                <small>{Math.round(doc.progress * 100)}% · {formatDate(doc.lastOpened)}</small>
              </span>
            </button>
          ))}
          {recentDocs.length === 0 && <p className="recent-empty">Nothing here yet.</p>}
        </div>

        <div className="sidebar-foot">
          <span className="foot-label">Appearance</span>
          <div className="theme-row">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`theme-dot ${settings.theme === t.id ? 'active' : ''}`}
                style={{ background: t.swatch }}
                title={t.name}
                onClick={() => updateSettings({ theme: t.id })}
              />
            ))}
          </div>
          <div className="foot-note">
            {settings.theme === 'ink' ? <Moon size={12} /> : <Sun size={12} />}
            <span>{THEMES.find((t) => t.id === settings.theme)?.name} theme</span>
          </div>
        </div>

        <div className="mobile-appearance">
          <button
            className={`icon-btn ${mobileAppearanceOpen ? 'active' : ''}`}
            onClick={() => setMobileAppearanceOpen((v) => !v)}
            title="Appearance"
            aria-label="Appearance"
          >
            {settings.theme === 'ink' ? <Moon size={19} /> : <Sun size={19} />}
          </button>
          {mobileAppearanceOpen && (
            <div className="popover mobile-theme-popover">
              <div className="popover-head">
                Appearance
                <button className="icon-btn tiny" onClick={() => setMobileAppearanceOpen(false)} aria-label="Close">
                  <X size={14} />
                </button>
              </div>
              <span className="field-label">Theme</span>
              <div className="theme-swatches">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    className={`theme-swatch ${settings.theme === t.id ? 'active' : ''}`}
                    style={{ background: t.swatch }}
                    title={t.name}
                    aria-label={t.name}
                    onClick={() => updateSettings({ theme: t.id })}
                  />
                ))}
              </div>
              <div className="theme-name">{THEMES.find((t) => t.id === settings.theme)?.name}</div>
            </div>
          )}
        </div>
      </nav>

      <main className="main-area">
        {view === 'library' && (
          <Library
            docs={docs}
            recentDocs={recentDocs}
            bookmarks={bookmarks}
            notes={notes}
            settings={settings}
            onOpen={(doc) => openDoc(doc.id)}
            onImport={(files) =>
              importFiles(Array.from(files).map((file) => ({ blob: file, name: file.name })))
            }
            onDelete={deleteDoc}
            onTogglePin={togglePin}
            onToggleArchive={toggleArchive}
            onUpdateDoc={updateDoc}
            onChangeSettings={updateSettings}
          />
        )}
        {view === 'notes' && (
          <NotesView
            notes={notes}
            setNotes={setNotes}
            docs={docs}
            onOpenDoc={openDoc}
            onToast={toast}
            initialSelectedId={notesTarget}
          />
        )}
        {view === 'bookmarks' && (
          <BookmarksView
            bookmarks={bookmarks}
            docs={docs}
            onOpen={openDoc}
            onRemove={(id) => setBookmarks((prev) => prev.filter((b) => b.id !== id))}
          />
        )}
        {view === 'drive' && (
          <DriveView
            docs={docs}
            onImport={importFiles}
            onOpenDoc={openDoc}
            onToast={toast}
          />
        )}
      </main>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: string) => void }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <CheckCircle2 size={16} /> {t.message}
          <button onClick={() => onDismiss(t.id)} aria-label="Dismiss"><X size={13} /></button>
        </div>
      ))}
    </div>
  );
}
