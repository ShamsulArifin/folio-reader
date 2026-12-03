import { Bookmark, BookOpen, Trash2 } from 'lucide-react';
import type { Bookmark as BookmarkType, DocMeta } from '../types';
import { formatDate } from '../lib/storage';

interface Props {
  bookmarks: BookmarkType[];
  docs: DocMeta[];
  onOpen: (docId: string, page: number) => void;
  onRemove: (id: string) => void;
}

export function BookmarksView({ bookmarks, docs, onOpen, onRemove }: Props) {
  const sorted = [...bookmarks].sort((a, b) => b.createdAt - a.createdAt);
  return (
    <div className="bookmarks-view">
      <header className="page-head">
        <div>
          <h1>Bookmarks</h1>
          <p className="page-sub">Places you wanted to return to</p>
        </div>
      </header>
      {sorted.length === 0 ? (
        <div className="empty-state">
          <div className="empty-mark"><Bookmark size={36} strokeWidth={1.2} /></div>
          <h2>No bookmarks yet</h2>
          <p>Press <kbd>B</kbd> while reading, or use the bookmark button in the toolbar.</p>
        </div>
      ) : (
        <div className="bookmark-list">
          {sorted.map((bm) => {
            const doc = docs.find((d) => d.id === bm.docId);
            if (!doc) return null;
            return (
              <div key={bm.id} className="bookmark-row">
                <button className="bookmark-open" onClick={() => onOpen(bm.docId, bm.page)}>
                  <span className="bookmark-glyph" style={{ ['--accent' as string]: doc.accent }}>
                    <Bookmark size={16} fill="currentColor" />
                  </span>
                  <span className="bookmark-text">
                    <strong>{bm.label || doc.title}</strong>
                    <small>{doc.title} · page {bm.page} · {formatDate(bm.createdAt)}</small>
                  </span>
                  <BookOpen size={16} className="bookmark-arrow" />
                </button>
                <button className="icon-btn danger" onClick={() => onRemove(bm.id)} title="Remove bookmark">
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
