import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, MouseEvent as ReactMouseEvent, SetStateAction, TouchEvent as ReactTouchEvent } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  Eraser,
  ChevronsRight,
  FileDown,
  Highlighter,
  List,
  Loader2,
  Maximize2,
  Minus,
  PanelRight,
  PenTool,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Bookmark as BookmarkType,
  DocMeta,
  Highlight,
  HighlightColor,
  Note,
  SearchHit,
  Settings,
  ToolId,
} from '../types';
import { getSample } from '../lib/sampleDocs';
import { getFile, uid } from '../lib/storage';
import { charsPerPageFor, getHeadings, noteExcerpt, paginateText, renderInline, searchPages, type Heading } from '../lib/text';
import { loadPdf, searchPdf, type PdfDocument } from '../lib/pdf';
import { deleteNoteImages } from '../lib/noteImages';
import { exportNotesToPdf } from '../lib/noteExport';
import { PdfPage } from './PdfPage';
import { AnnotationLayer, type Rect } from './AnnotationLayer';
import { ThemePanel } from './ThemePanel';
import { NoteFontPicker } from './NoteFontPicker';
import { NotePageStylePicker } from './NotePageStylePicker';
import { NoteEditor } from './NoteEditor';
import { applyTextHighlights, clearTextHighlights, selectionOffsets } from '../lib/highlights';
import { EInkLoading, EInkRefresh } from './EInkRefresh';

interface Props {
  doc: DocMeta;
  initialPage?: number;
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  bookmarks: BookmarkType[];
  setBookmarks: Dispatch<SetStateAction<BookmarkType[]>>;
  notes: Note[];
  setNotes: Dispatch<SetStateAction<Note[]>>;
  highlights: Highlight[];
  setHighlights: Dispatch<SetStateAction<Highlight[]>>;
  onClose: () => void;
  onUpdateDoc: (id: string, patch: Partial<DocMeta>) => void;
  onToast: (message: string) => void;
  onOpenNotes?: (noteId: string) => void;
}

type LeftTab = 'toc' | 'bookmarks' | 'marks';

interface SelectionMenu {
  page: number;
  start: number;
  end: number;
  text: string;
  x: number;
  y: number;
}

async function pdfOutline(pdf: PdfDocument): Promise<Heading[]> {
  try {
    const outline = (await pdf.getOutline()) as any[] | null;
    if (!outline) return [];
    const result: Heading[] = [];
    const walk = async (items: any[], depth: number) => {
      for (const item of items) {
        let page = 1;
        try {
          const dest = item.dest;
          if (typeof dest === 'string') {
            const resolved = await pdf.getDestination(dest);
            if (resolved) page = (await pdf.getPageIndex(resolved[0])) + 1;
          } else if (Array.isArray(dest)) {
            page = (await pdf.getPageIndex(dest[0])) + 1;
          } else if (item.title && result.length) {
            page = result[result.length - 1].page;
          }
        } catch {
          /* destination may be malformed; keep previous page */
        }
        result.push({ text: String(item.title ?? 'Untitled'), page, level: depth });
        if (Array.isArray(item.items)) await walk(item.items, depth + 1);
      }
    };
    await walk(outline, 1);
    return result;
  } catch {
    return [];
  }
}

export function Reader(props: Props) {
  const {
    doc,
    initialPage,
    settings,
    setSettings,
    bookmarks,
    setBookmarks,
    notes,
    setNotes,
    highlights,
    setHighlights,
    onClose,
    onUpdateDoc,
    onToast,
    onOpenNotes,
  } = props;

  const [page, setPage] = useState(() => Math.max(1, initialPage || doc.currentPage || 1));
  const [zoom, setZoom] = useState(1);
  const [autoFit, setAutoFit] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [tool, setTool] = useState<ToolId>('pan');
  const [color, setColor] = useState<HighlightColor>('yellow');
  const [leftTab, setLeftTab] = useState<LeftTab | null>(null);
  const [rightOpen, setRightOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [rawText, setRawText] = useState('');
  const [textPages, setTextPages] = useState<string[] | null>(null);
  const [pdf, setPdf] = useState<PdfDocument | null>(null);
  const [outline, setOutline] = useState<Heading[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [tocHighlight, setTocHighlight] = useState(0);
  const [selMenu, setSelMenu] = useState<SelectionMenu | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const updateDocRef = useRef(onUpdateDoc);
  updateDocRef.current = onUpdateDoc;

  /* Track reader width so pages fit small screens automatically. */
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const reducedMotion = settings.reduceMotion || prefersReducedMotion;

  const pageCount = doc.type === 'pdf'
    ? pdf?.numPages ?? doc.pageCount ?? 1
    : textPages?.length ?? doc.pageCount ?? 1;

  /* Load document content */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        if (doc.type === 'text') {
          const sample = getSample(doc.id);
          const text = sample?.content ?? (await (await getFile(doc.id))?.text() ?? '');
          if (!text.trim()) throw new Error('This document appears to be empty.');
          if (cancelled) return;
          setRawText(text);
          setTextPages(paginateText(text, charsPerPageFor(settings)));
        } else {
          const blob = await getFile(doc.id);
          if (!blob) throw new Error('The PDF file is missing from local storage. Try importing it again.');
          const loaded = await loadPdf(blob);
          if (cancelled) return;
          setPdf(loaded);
          const headings = await pdfOutline(loaded);
          if (!cancelled) setOutline(headings);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to open this document.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // settings intentionally excluded — pagination is handled by the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  /* Re-paginate text when typography changes */
  useEffect(() => {
    if (doc.type !== 'text' || !rawText) return;
    const pages = paginateText(rawText, charsPerPageFor(settings));
    setTextPages(pages);
    setPage((p) => Math.min(p, pages.length));
  }, [doc.type, rawText, settings.fontSize, settings.lineHeight, settings.pageWidth]);

  /* Keep metadata in sync with reading position */
  useEffect(() => {
    if (loading || pageCount < 1) return;
    if (page === doc.currentPage && Math.abs(doc.progress - page / pageCount) < 0.001) return;
    updateDocRef.current(doc.id, {
      currentPage: page,
      pageCount,
      progress: Math.min(1, page / pageCount),
      lastOpened: Date.now(),
    });
  }, [page, pageCount, loading, doc.id, doc.currentPage, doc.progress]);

  const goTo = useCallback((n: number) => {
    const next = Math.max(1, Math.min(pageCount, n));
    setPage(next);
    if (settings.viewMode === 'scroll') {
      requestAnimationFrame(() => {
        const el = pageRefs.current[next] ?? document.getElementById(`folio-page-${next}`);
        el?.scrollIntoView({ block: 'start', behavior: settings.reduceMotion ? 'auto' : 'smooth' });
      });
    } else {
      contentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [pageCount, settings.viewMode, settings.reduceMotion]);

  const step = useCallback((delta: number) => goTo(page + delta), [goTo, page]);

  /* Scroll spy in continuous mode */
  useEffect(() => {
    if (settings.viewMode !== 'scroll' || loading) return;
    const el = contentRef.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      setSelMenu(null);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = el.getBoundingClientRect().top + 140;
        let active = 1;
        for (let n = 1; n <= pageCount; n++) {
          const p = pageRefs.current[n];
          if (p && p.getBoundingClientRect().top <= top) active = n;
        }
        setPage((current) => (current === active ? current : active));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [settings.viewMode, pageCount, loading]);

  /* Paint saved text highlights onto the rendered pages */
  useEffect(() => {
    const root = contentRef.current;
    if (!root || loading) return;
    const paint = () => applyTextHighlights(root, highlights.filter((h) => h.docId === doc.id));
    paint();
    const supportsApi = Boolean(
      (window as unknown as { CSS?: { highlights?: unknown } }).CSS?.highlights,
    );
    if (!supportsApi) return;
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTextHighlights();
    };
  }, [highlights, doc.id, loading, page, settings.viewMode, pageCount]);

  /* Search */
  useEffect(() => {
    if (!searchOpen || query.trim().length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = doc.type === 'pdf' && pdf
          ? await searchPdf(pdf, query)
          : searchPages(textPages ?? [], query);
        if (!cancelled) setHits(result);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, searchOpen, pdf, textPages, doc.type]);

  /* Annotations */
  const docHighlights = useMemo(
    () => highlights.filter((h) => h.docId === doc.id && h.page === page),
    [highlights, doc.id, page],
  );
  const docNotes = useMemo(
    () => notes.filter((n) => n.docId === doc.id),
    [notes, doc.id],
  );
  const pageNotes = useMemo(() => docNotes.filter((n) => n.page === page), [docNotes, page]);

  const toggleBookmark = useCallback(() => {
    const existing = bookmarks.find((b) => b.docId === doc.id && b.page === page);
    if (existing) {
      setBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
      onToast('Bookmark removed');
    } else {
      setBookmarks((prev) => [
        ...prev,
        { id: uid(), docId: doc.id, page, label: `${doc.title} · p.${page}`, createdAt: Date.now() },
      ]);
      onToast(`Bookmarked page ${page}`);
    }
  }, [bookmarks, doc.id, doc.title, page, setBookmarks, onToast]);

  const addHighlight = (rect: Rect) => {
    setHighlights((prev) => [
      ...prev,
      { id: uid(), docId: doc.id, page, rect, color, createdAt: Date.now() },
    ]);
    setTool('pan');
    onToast('Highlight added');
  };

  const captureSelection = (e?: ReactMouseEvent | ReactTouchEvent) => {
    /* Tapping the floating palette must not dismiss the selection it acts on. */
    if ((e?.target as HTMLElement)?.closest?.('.selection-palette')) return;
    if (tool === 'highlight' || tool === 'note') {
      setSelMenu(null);
      return;
    }
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      setSelMenu(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const element = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) as HTMLElement | null;
    const pageEl = element?.closest<HTMLElement>('[data-highlight-page]');
    const content = contentRef.current;
    if (!pageEl || !content?.contains(pageEl)) {
      setSelMenu(null);
      return;
    }
    const info = selectionOffsets(pageEl, range);
    if (!info) {
      setSelMenu(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const host = content.getBoundingClientRect();
    const half = Math.min(120, Math.max(0, host.width / 2 - 8));
    const rawX = rect.left - host.left + rect.width / 2;
    setSelMenu({
      ...info,
      page: Number(pageEl.dataset.highlightPage),
      x: Math.max(half, Math.min(host.width - half, rawX)),
      y: Math.max(content.scrollTop + 48, rect.top - host.top + content.scrollTop - 8),
    });
  };

  const highlightSelection = (selectedColor: HighlightColor) => {
    if (!selMenu) return;
    setHighlights((prev) => [
      ...prev,
      {
        id: uid(),
        docId: doc.id,
        page: selMenu.page,
        offsets: { start: selMenu.start, end: selMenu.end },
        color: selectedColor,
        text: selMenu.text.slice(0, 160),
        createdAt: Date.now(),
      },
    ]);
    window.getSelection()?.removeAllRanges();
    setSelMenu(null);
    onToast('Text highlighted');
  };

  const eraseSelectionHighlights = () => {
    if (!selMenu) return;
    setHighlights((prev) => prev.filter((h) => !(
      h.docId === doc.id &&
      h.page === selMenu.page &&
      h.offsets &&
      h.offsets.start < selMenu.end &&
      h.offsets.end > selMenu.start
    )));
    window.getSelection()?.removeAllRanges();
    setSelMenu(null);
    onToast('Highlight removed');
  };

  const addNoteAt = (anchor: { x: number; y: number }) => {
    const now = Date.now();
    const note: Note = {
      id: uid(),
      docId: doc.id,
      page,
      anchor,
      title: `Note on page ${page}`,
      content: '',
      tags: [],
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
    setEditingNoteId(note.id);
    setRightOpen(true);
    setTool('pan');
  };

  const updateNote = (id: string, patch: Partial<Note>) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
  };

  const addSideNote = () => {
    const now = Date.now();
    const note: Note = {
      id: uid(),
      docId: doc.id,
      page,
      title: `Note on page ${page}`,
      content: '',
      tags: [],
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
    setEditingNoteId(note.id);
    setRightOpen(true);
  };

  /* Keyboard shortcuts */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) {
        if (e.key === 'Escape') target.blur();
        return;
      }
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
          e.preventDefault();
          step(1);
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
          e.preventDefault();
          step(-1);
          break;
        case 'b':
          toggleBookmark();
          break;
        case 'n':
          addSideNote();
          break;
        case 'h':
          setTool((t) => (t === 'highlight' ? 'pan' : 'highlight'));
          break;
        case 'f':
          fitWidth();
          break;
        case 'Escape':
          if (searchOpen) setSearchOpen(false);
          else if (showPrefs) setShowPrefs(false);
          else if (leftTab) setLeftTab(null);
          else if (rightOpen) setRightOpen(false);
          else if (tool !== 'pan') setTool('pan');
          else onClose();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, toggleBookmark, searchOpen, showPrefs, leftTab, rightOpen, tool, onClose]);

  const fitZoom = () => {
    const available = (contentRef.current?.clientWidth ?? 900) - (viewportWidth < 600 ? 24 : 64);
    return Math.max(0.35, Math.min(2.5, +(available / settings.pageWidth).toFixed(2)));
  };

  useEffect(() => {
    if (!autoFit || !viewportWidth) return;
    setZoom(fitZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFit, viewportWidth, settings.pageWidth]);

  const zoomBy = (delta: number) => {
    setAutoFit(false);
    setZoom((z) => Math.max(0.35, Math.min(2.5, +(z + delta).toFixed(2))));
  };

  const fitWidth = () => {
    setAutoFit(true);
    setZoom(fitZoom());
  };

  const paperWidth = Math.round(settings.pageWidth * zoom);
  const headings = doc.type === 'pdf' ? outline : textPages ? getHeadings(textPages) : [];
  const currentBookmarks = bookmarks.filter((b) => b.docId === doc.id);
  const allDocHighlights = highlights.filter((h) => h.docId === doc.id);
  const bookmarked = currentBookmarks.some((b) => b.page === page);
  const editNote = notes.find((n) => n.id === editingNoteId) ?? null;

  const pageSlots = settings.viewMode === 'scroll'
    ? Array.from({ length: pageCount }, (_, i) => i + 1)
    : [page];

  const changeSettings = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <div className="reader">
      <header className="reader-top">
        <div className="reader-top-left">
          <button className="icon-btn" onClick={onClose} title="Back to library (<Esc>)">
            <ArrowLeft size={18} />
          </button>
          <div className="reader-title">
            <strong title={doc.title}>{doc.title}</strong>
            <span>{doc.type === 'pdf' ? 'PDF' : 'Text'} · {pageCount} pages</span>
          </div>
        </div>

        <div className="page-nav">
          <button className="icon-btn" onClick={() => goTo(1)} title="First page"><ChevronsLeft size={17} /></button>
          <button className="icon-btn" onClick={() => step(-1)} disabled={page <= 1} title="Previous page (<)"><ChevronLeft size={19} /></button>
          <div className="page-indicator">
            <input
              type="number"
              min={1}
              max={pageCount}
              value={page}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (n >= 1 && n <= pageCount) setPage(n);
              }}
              onBlur={() => goTo(page)}
              aria-label="Page number"
            />
            <span>/ {pageCount}</span>
          </div>
          <button className="icon-btn" onClick={() => step(1)} disabled={page >= pageCount} title="Next page (>)"><ChevronRight size={19} /></button>
          <button className="icon-btn" onClick={() => goTo(pageCount)} title="Last page"><ChevronsRight size={17} /></button>
        </div>

        <div className="reader-tools">
          <div className="anchor-wrap">
            <button
              className={`icon-btn ${searchOpen ? 'active' : ''}`}
              onClick={() => setSearchOpen((v) => !v)}
              title="Search in document"
            >
              <Search size={17} />
            </button>
            {searchOpen && (
              <div className="popover search-popover" onPointerDown={(e) => e.stopPropagation()}>
                <div className="search-input-row">
                  <Search size={15} />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${doc.type === 'pdf' ? 'PDF text' : 'this document'}…`}
                  />
                  <button className="icon-btn tiny" onClick={() => setSearchOpen(false)}><X size={14} /></button>
                </div>
                <div className="search-results">
                  {searching && <div className="search-status"><Loader2 size={14} className="spin" /> Searching…</div>}
                  {!searching && query.length >= 2 && hits.length === 0 && <div className="search-status">No matches found.</div>}
                  {hits.map((hit, i) => (
                    <button
                      key={`${hit.page}-${hit.index}-${i}`}
                      onClick={() => { goTo(hit.page); setSearchOpen(false); }}
                    >
                      <span>Page {hit.page}</span>
                      <p>{hit.snippet}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            className={`icon-btn ${leftTab === 'toc' ? 'active' : ''}`}
            onClick={() => setLeftTab(leftTab === 'toc' ? null : 'toc')}
            title="Contents"
          >
            <List size={17} />
          </button>
          <div className="tool-divider" />
          <button
            className={`icon-btn ${tool === 'highlight' ? 'active' : ''}`}
            onClick={() => setTool(tool === 'highlight' ? 'pan' : 'highlight')}
            title="Highlight tool (H)"
          >
            <Highlighter size={17} />
          </button>
          {tool === 'highlight' && (
            <div className="color-dots">
              {(['yellow', 'green', 'pink', 'blue'] as HighlightColor[]).map((c) => (
                <button
                  key={c}
                  className={`dot dot-${c} ${color === c ? 'active' : ''}`}
                  onClick={() => setColor(c)}
                  title={c}
                />
              ))}
            </div>
          )}
          <button
            className={`icon-btn ${tool === 'note' ? 'active' : ''}`}
            onClick={() => setTool(tool === 'note' ? 'pan' : 'note')}
            title="Place a note on the page"
          >
            <StickyNote size={17} />
          </button>
          <button
            className={`icon-btn ${bookmarked ? 'active' : ''}`}
            onClick={toggleBookmark}
            title="Bookmark this page (B)"
          >
            <Bookmark size={17} fill={bookmarked ? 'currentColor' : 'none'} />
          </button>
          <button
            className={`icon-btn ${rightOpen ? 'active' : ''}`}
            onClick={() => setRightOpen((v) => !v)}
            title="Notes panel"
          >
            <PanelRight size={17} />
          </button>
          <div className="anchor-wrap">
            <button
              className={`icon-btn ${showPrefs ? 'active' : ''}`}
              onClick={() => setShowPrefs((v) => !v)}
              title="Reading preferences"
            >
              <SlidersHorizontal size={17} />
            </button>
            {showPrefs && (
              <ThemePanel settings={settings} onChange={changeSettings} onClose={() => setShowPrefs(false)} />
            )}
          </div>
        </div>
      </header>

      <div className="reader-body">
        {(leftTab || rightOpen) && (
          <button
            className="reader-scrim"
            aria-label="Close panel"
            onClick={() => { setLeftTab(null); setRightOpen(false); }}
          />
        )}
        {leftTab && (
          <aside className="reader-side left">
            <div className="side-tabs">
              {([
                ['toc', 'Contents'],
                ['bookmarks', 'Saved'],
                ['marks', 'Marks'],
              ] as [LeftTab, string][]).map(([id, label]) => (
                <button key={id} className={leftTab === id ? 'active' : ''} onClick={() => setLeftTab(id)}>
                  {label}
                </button>
              ))}
              <button className="side-close" onClick={() => setLeftTab(null)}><X size={14} /></button>
            </div>
            <div className="side-content">
              {leftTab === 'toc' && (
                headings.length === 0 ? (
                  <p className="side-empty">No chapter information in this document.</p>
                ) : (
                  <div className="toc-list">
                    {headings.map((h, i) => (
                      <button
                        key={i}
                        className={`toc-item level-${Math.min(h.level, 3)} ${page >= h.page && (i === headings.length - 1 || page < headings[i + 1].page) ? 'current' : ''}`}
                        onClick={() => { setTocHighlight(i); goTo(h.page); }}
                      >
                        <span>{h.text}</span><small>{h.page}</small>
                      </button>
                    ))}
                  </div>
                )
              )}
              {leftTab === 'bookmarks' && (
                currentBookmarks.length === 0 ? (
                  <p className="side-empty">No bookmarks in this document. Press <kbd>B</kbd> while reading.</p>
                ) : (
                  currentBookmarks.sort((a, b) => a.page - b.page).map((b) => (
                    <button key={b.id} className="side-row" onClick={() => goTo(b.page)}>
                      <Bookmark size={14} fill="currentColor" />
                      <span>Page {b.page}</span>
                      <small>{b.label?.split('·').pop()?.trim()}</small>
                      <X
                        size={13}
                        className="row-remove"
                        onClick={(e) => { e.stopPropagation(); setBookmarks((prev) => prev.filter((x) => x.id !== b.id)); }}
                      />
                    </button>
                  ))
                )
              )}
              {leftTab === 'marks' && (
                allDocHighlights.length === 0 ? (
                  <p className="side-empty">No highlights or notes yet. Use the highlighter tool or press <kbd>H</kbd>.</p>
                ) : (
                  <>
                    <div className="side-label">Highlights</div>
                    {allDocHighlights.map((h) => (
                      <button key={h.id} className="side-row" onClick={() => goTo(h.page)}>
                        <span className={`mini-swatch hl-${h.color}`} />
                        <span>{h.text ? `“${h.text.slice(0, 32)}”` : `Page ${h.page}`}</span>
                        <X
                          size={13}
                          className="row-remove"
                          onClick={(e) => { e.stopPropagation(); setHighlights((prev) => prev.filter((x) => x.id !== h.id)); }}
                        />
                      </button>
                    ))}
                    <div className="side-label">Notes</div>
                    {docNotes.length === 0 && <p className="side-empty small">No notes yet.</p>}
                    {docNotes.map((n) => (
                      <button key={n.id} className="side-row" onClick={() => { if (n.page) goTo(n.page); setEditingNoteId(n.id); setRightOpen(true); }}>
                        <StickyNote size={13} />
                        <span>{n.title || 'Untitled'}</span>
                        <small>p.{n.page ?? '—'}</small>
                      </button>
                    ))}
                  </>
                )
              )}
            </div>
          </aside>
        )}

        <main
          className={`reader-content ${settings.viewMode} ${tool !== 'pan' ? 'tool-active' : ''}`}
          ref={contentRef}
          onMouseUp={captureSelection}
          onTouchEnd={captureSelection}
        >
          {loading && <EInkLoading label="Refreshing display…" reducedMotion={reducedMotion} />}

          {!loading && !error && settings.viewMode === 'single' && (
            <EInkRefresh token={`${doc.id}-${page}`} reducedMotion={reducedMotion} />
          )}
          {!loading && error && (
            <div className="reader-error">
              <h2>Could not open this document</h2>
              <p>{error}</p>
              <button className="btn" onClick={onClose}>Back to library</button>
            </div>
          )}
          {!loading && !error && (
            <div className="page-stack">
              {pageSlots.map((n) => (
                <div
                  key={n}
                  id={`folio-page-${n}`}
                  className={`page-slot ${n === page ? 'current' : ''}`}
                  ref={(el) => { pageRefs.current[n] = el; }}
                >
                  <div
                    className={`paper ${doc.type === 'pdf' ? 'pdf-paper' : ''}`}
                    data-highlight-page={n}
                    style={{ width: paperWidth, ['--reading-font-size' as string]: `${settings.fontSize}px`, ['--reading-line-height' as string]: settings.lineHeight }}
                  >
                    {doc.type === 'pdf' && pdf && (
                      <PdfPage pdf={pdf} pageNumber={n} width={paperWidth - 2} reducedMotion={reducedMotion} />
                    )}
                    {doc.type === 'text' && textPages && (
                      <div className={`text-page font-${settings.font}`}>
                        {textPages[n - 1].split('\n\n').map((block, i) => {
                          const h2 = block.match(/^##\s+(.*)$/);
                          const h3 = block.match(/^###\s+(.*)$/);
                          if (h2) return <h2 key={i} dangerouslySetInnerHTML={{ __html: renderInline(h2[1]) }} />;
                          if (h3) return <h3 key={i} dangerouslySetInnerHTML={{ __html: renderInline(h3[1]) }} />;
                          if (n === 1 && i === 0 && block.startsWith('# ')) {
                            return <h1 key={i}>{block.slice(2)}</h1>;
                          }
                          return <p key={i} dangerouslySetInnerHTML={{ __html: renderInline(block) }} />;
                        })}
                        <div className="text-folio">{n}</div>
                      </div>
                    )}
                    <AnnotationLayer
                      tool={tool}
                      color={color}
                      highlights={docHighlights.filter((h) => h.page === n && h.rect)}
                      notes={docNotes.filter((note) => note.page === n)}
                      onCreateHighlight={addHighlight}
                      onCreateNote={addNoteAt}
                      onOpenNote={(id) => { setEditingNoteId(id); setRightOpen(true); }}
                      onDeleteHighlight={(id) => setHighlights((prev) => prev.filter((h) => h.id !== id))}
                    />
                  </div>
                  <div className="page-caption">{n}</div>
                </div>
              ))}
            </div>
          )}
          {selMenu && (
            <div className="selection-palette" style={{ left: selMenu.x, top: selMenu.y }}>
              <span>Highlight</span>
              {(['yellow', 'green', 'pink', 'blue'] as HighlightColor[]).map((c) => (
                <button
                  key={c}
                  className={`dot dot-${c}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => highlightSelection(c)}
                  title={`Highlight in ${c}`}
                  aria-label={`Highlight in ${c}`}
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
                onClick={() => { window.getSelection()?.removeAllRanges(); setSelMenu(null); }}
                title="Dismiss"
              >
                <X size={13} />
              </button>
            </div>
          )}
        </main>

        {rightOpen && (
          <aside className="reader-side right">
            <div className="side-head">
              <strong>Notes</strong>
              <div>
                <button className="icon-btn tiny" onClick={addSideNote} title="Add note"><Plus size={15} /></button>
                <button className="icon-btn tiny" onClick={() => setRightOpen(false)} title="Close"><X size={14} /></button>
              </div>
            </div>
            <div className="side-content">
              {editNote && (
                <div className="inline-note-editor">
                  <div className="inline-note-head">
                    <input
                      value={editNote.title}
                      onChange={(e) => updateNote(editNote.id, { title: e.target.value })}
                      placeholder="Note title"
                    />
                    {onOpenNotes && (
                      <button
                        className="icon-btn tiny"
                        onClick={() => onOpenNotes(editNote.id)}
                        title="Open drawing canvas in Notes"
                      >
                        <PenTool size={14} />
                      </button>
                    )}
                    <button
                      className="icon-btn tiny"
                      onClick={() => {
                        onToast('Preparing note for PDF…');
                        void exportNotesToPdf([editNote])
                          .then(() => onToast('Print dialog opened — choose “Save as PDF”'))
                          .catch(() => onToast('Could not export this note as PDF'));
                      }}
                      title="Export note as PDF"
                    >
                      <FileDown size={14} />
                    </button>
                    <NoteFontPicker
                      value={editNote.font}
                      onChange={(font) => updateNote(editNote.id, { font })}
                      compact
                    />
                    <NotePageStylePicker
                      value={editNote.pageStyle}
                      onChange={(pageStyle) => updateNote(editNote.id, { pageStyle })}
                      compact
                    />
                    <button
                      className={`icon-btn tiny ${editNote.pinned ? 'active' : ''}`}
                      onClick={() => updateNote(editNote.id, { pinned: !editNote.pinned })}
                      title="Pin"
                    >
                      <Pin size={14} fill={editNote.pinned ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      className="icon-btn tiny danger"
                      onClick={() => {
                        void deleteNoteImages(editNote.content);
                        setNotes((prev) => prev.filter((n) => n.id !== editNote.id));
                        setEditingNoteId(null);
                      }}
                      title="Delete note"
                    >
                      <Trash2 size={14} />
                    </button>
                    <button className="icon-btn tiny" onClick={() => setEditingNoteId(null)} title="Done"><X size={14} /></button>
                  </div>
                  <NoteEditor
                    key={editNote.id}
                    value={editNote.content}
                    onChange={(content) => updateNote(editNote.id, { content })}
                    font={editNote.font}
                    pageStyle={editNote.pageStyle}
                    compact
                    onToast={onToast}
                    placeholder="Write a thought…"
                  />
                  {editNote.page && <span className="inline-note-page">Page {editNote.page}</span>}
                </div>
              )}
              {docNotes.length === 0 && !editNote && (
                <p className="side-empty">No notes for this document yet. Use <Plus size={12} /> or press <kbd>N</kbd>.</p>
              )}
              {docNotes.map((n) => (
                <button
                  key={n.id}
                  className={`note-mini ${editingNoteId === n.id ? 'active' : ''}`}
                  onClick={() => setEditingNoteId(n.id)}
                >
                  <div>
                    <strong>{n.title || 'Untitled'}</strong>
                    {n.pinned && <Pin size={11} fill="currentColor" />}
                  </div>
                  <p>{noteExcerpt(n.content, 70) || 'Empty note'}</p>
                  <small>Page {n.page ?? '—'}</small>
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>

      <footer className="reader-bottom">
        {tool !== 'pan' && (
          <div className="tool-hint">
            {tool === 'highlight' ? 'Drag across the page to highlight' : 'Click on the page to place a note'}
            <span>Esc to cancel</span>
          </div>
        )}
        <div className="bottom-controls">
          <div className="zoom-group">
            <button className="icon-btn tiny" onClick={() => zoomBy(-0.15)} title="Zoom out"><Minus size={15} /></button>
            <span className="zoom-value">{Math.round(zoom * 100)}%</span>
            <button className="icon-btn tiny" onClick={() => zoomBy(0.15)} title="Zoom in"><Plus size={15} /></button>
            <button className="icon-btn tiny" onClick={fitWidth} title="Fit width"><Maximize2 size={14} /></button>
          </div>
          <div className="progress-group">
            <span className="progress-start">1</span>
            <input
              type="range"
              min={1}
              max={pageCount}
              value={page}
              onChange={(e) => setPage(Number(e.target.value))}
              onMouseUp={() => goTo(page)}
              onTouchEnd={() => goTo(page)}
              aria-label="Reading progress"
            />
            <span className="progress-end">{pageCount}</span>
          </div>
          <div className="bottom-right">
            <button
              className={`text-tool ${tool === 'highlight' ? 'active' : ''}`}
              onClick={() => setTool(tool === 'highlight' ? 'pan' : 'highlight')}
            >
              <Highlighter size={14} /> Highlight
            </button>
            <button
              className={`text-tool ${tool === 'note' ? 'active' : ''}`}
              onClick={() => setTool(tool === 'note' ? 'pan' : 'note')}
            >
              <StickyNote size={14} /> Note
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
