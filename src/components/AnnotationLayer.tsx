import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { StickyNote, X } from 'lucide-react';
import type { Highlight, HighlightColor, Note, ToolId } from '../types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Props {
  tool: ToolId;
  color: HighlightColor;
  highlights: Highlight[];
  notes: Note[];
  onCreateHighlight: (rect: Rect) => void;
  onCreateNote: (point: { x: number; y: number }) => void;
  onOpenNote: (id: string) => void;
  onDeleteHighlight: (id: string) => void;
}

export function AnnotationLayer({
  tool,
  color,
  highlights,
  notes,
  onCreateHighlight,
  onCreateNote,
  onOpenNote,
  onDeleteHighlight,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const active = tool === 'highlight' || tool === 'note';

  const point = (e: ReactPointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)),
    };
  };

  const down = (e: ReactPointerEvent) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    const p = point(e);
    start.current = p;
    setDraft({ ...p, w: 0, h: 0 });
    try {
      ref.current?.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events may not have a real pointer to capture */
    }
  };

  const move = (e: ReactPointerEvent) => {
    if (!start.current || !active) return;
    const p = point(e);
    setDraft({
      x: Math.min(start.current.x, p.x),
      y: Math.min(start.current.y, p.y),
      w: Math.abs(p.x - start.current.x),
      h: Math.abs(p.y - start.current.y),
    });
  };

  const up = (e: ReactPointerEvent) => {
    if (!start.current || !active) return;
    const p = point(e);
    const rect: Rect = {
      x: Math.min(start.current.x, p.x),
      y: Math.min(start.current.y, p.y),
      w: Math.abs(p.x - start.current.x),
      h: Math.abs(p.y - start.current.y),
    };
    if (tool === 'highlight' && rect.w > 0.008 && rect.h > 0.003) {
      onCreateHighlight(rect);
    } else if (tool === 'note' && rect.w < 0.02 && rect.h < 0.02) {
      onCreateNote({ x: start.current.x, y: start.current.y });
    }
    start.current = null;
    setDraft(null);
  };

  const asStyle = (r: Rect) => ({
    left: `${r.x * 100}%`,
    top: `${r.y * 100}%`,
    width: `${r.w * 100}%`,
    height: `${r.h * 100}%`,
  });

  return (
    <div
      ref={ref}
      className={`annotation-layer ${active ? 'active' : ''} ${tool}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => { start.current = null; setDraft(null); }}
    >
      {highlights.filter((h) => h.rect).map((h) => (
        <div key={h.id} className={`highlight hl-${h.color}`} style={asStyle(h.rect!)}>
          <button
            className="highlight-remove"
            onClick={(e) => { e.stopPropagation(); onDeleteHighlight(h.id); }}
            title="Remove highlight"
          >
            <X size={10} />
          </button>
        </div>
      ))}
      {notes.map((n, i) => n.anchor && (
        <button
          key={n.id}
          className="note-pin"
          style={{ left: `${n.anchor.x * 100}%`, top: `${n.anchor.y * 100}%` }}
          onClick={(e) => { e.stopPropagation(); onOpenNote(n.id); }}
          title={n.title || 'Note'}
        >
          <StickyNote size={13} />
          <span>{i + 1}</span>
        </button>
      ))}
      {draft && (
        <div className={`draft-mark ${tool}`} style={asStyle(draft)} />
      )}
    </div>
  );
}
