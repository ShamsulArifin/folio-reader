import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  ArrowUpRight,
  Circle,
  Minus,
  MousePointer2,
  PenLine,
  Redo2,
  RotateCw,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Undo2,
} from 'lucide-react';
import type { CanvasObject, CanvasPoint, CanvasTool } from '../types';
import { uid } from '../lib/storage';

const VB_W = 1000;
const VB_H = 700;
const COLORS = ['#252822', '#9a3f38', '#3f6a9b', '#3f7a55', '#a57424', '#6b4f8a'];
const WIDTHS = [2, 4, 7];

interface Props {
  objects: CanvasObject[];
  onChange: (objects: CanvasObject[]) => void;
}

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragState {
  mode: 'move' | 'resize' | 'rotate' | 'draw' | 'marquee';
  start: CanvasPoint;
  snapshot: CanvasObject[];
  originals: Map<string, CanvasObject>;
  handle?: Handle;
  activeId?: string;
}

function starPoints(w: number, h: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const outer = Math.min(w, h) / 2;
  const inner = outer * 0.45;
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? inner : outer;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(`${cx + radius * Math.cos(angle)},${cy + radius * Math.sin(angle)}`);
  }
  return points.join(' ');
}

function pointsToString(points: CanvasPoint[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

function shapeElement(obj: CanvasObject, key: string, opacity = 1) {
  const common = {
    key,
    fill: 'none',
    stroke: obj.color,
    strokeWidth: obj.strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    opacity,
  };
  let inner: ReactNode;
  switch (obj.type) {
    case 'rect':
      inner = <rect x={0} y={0} width={obj.w} height={obj.h} {...common} />;
      break;
    case 'ellipse':
      inner = <ellipse cx={obj.w / 2} cy={obj.h / 2} rx={obj.w / 2} ry={obj.h / 2} {...common} />;
      break;
    case 'triangle':
      inner = <polygon points={`${obj.w / 2},0 ${obj.w},${obj.h} 0,${obj.h}`} {...common} />;
      break;
    case 'star':
      inner = <polygon points={starPoints(obj.w, obj.h)} {...common} />;
      break;
    case 'text':
      inner = (
        <text x={0} y={Math.max(obj.h * 0.82, 12)} fontSize={obj.h} fill={obj.color} opacity={opacity}>
          {obj.text}
        </text>
      );
      break;
    case 'pen':
    case 'line':
    case 'arrow': {
      const points = obj.points ?? [];
      inner = <polyline points={pointsToString(points)} {...common} />;
      if (obj.type === 'arrow' && points.length >= 2) {
        const last = points[points.length - 1];
        const prev = points[points.length - 2];
        const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
        const size = 12 + obj.strokeWidth * 2;
        inner = (
          <g>
            {inner}
            <line
              x1={last.x}
              y1={last.y}
              x2={last.x - size * Math.cos(angle - 0.5)}
              y2={last.y - size * Math.sin(angle - 0.5)}
              {...common}
            />
            <line
              x1={last.x}
              y1={last.y}
              x2={last.x - size * Math.cos(angle + 0.5)}
              y2={last.y - size * Math.sin(angle + 0.5)}
              {...common}
            />
          </g>
        );
      }
      break;
    }
    default:
      inner = null;
  }
  return (
    <g key={key} transform={`translate(${obj.x} ${obj.y}) rotate(${obj.rotation} ${obj.w / 2} ${obj.h / 2})`}>
      {inner}
    </g>
  );
}

function hitObject(obj: CanvasObject, p: CanvasPoint): boolean {
  const cx = obj.x + obj.w / 2;
  const cy = obj.y + obj.h / 2;
  const rad = (-obj.rotation * Math.PI) / 180;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const lx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
  const pad = Math.max(8, obj.strokeWidth * 3);
  return lx >= obj.x - pad && lx <= obj.x + obj.w + pad && ly >= obj.y - pad && ly <= obj.y + obj.h + pad;
}

interface Bounds { x: number; y: number; w: number; h: number }

function boundsOf(objects: CanvasObject[]): Bounds | null {
  if (!objects.length) return null;
  const x = Math.min(...objects.map((o) => o.x));
  const y = Math.min(...objects.map((o) => o.y));
  const x2 = Math.max(...objects.map((o) => o.x + o.w));
  const y2 = Math.max(...objects.map((o) => o.y + o.h));
  return { x, y, w: x2 - x, h: y2 - y };
}

export function NoteCanvas({ objects, onChange }: Props) {
  const [items, setItems] = useState<CanvasObject[]>(objects);
  const [tool, setTool] = useState<CanvasTool>('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<CanvasObject | null>(null);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const [textDraft, setTextDraft] = useState<CanvasPoint | null>(null);
  const [past, setPast] = useState<CanvasObject[][]>([]);
  const [future, setFuture] = useState<CanvasObject[][]>([]);

  const svgRef = useRef<SVGSVGElement>(null);
  const itemsRef = useRef(items);
  const dragRef = useRef<DragState | null>(null);
  itemsRef.current = items;

  useEffect(() => setItems(objects), [objects]);

  const commit = useCallback((next: CanvasObject[], snapshot?: CanvasObject[]) => {
    setPast((prev) => [...prev, snapshot ?? itemsRef.current].slice(-60));
    setFuture([]);
    setItems(next);
    itemsRef.current = next;
    onChange(next);
  }, [onChange]);

  const toSvg = (e: ReactPointerEvent): CanvasPoint => {
    const box = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - box.left) / box.width) * VB_W,
      y: ((e.clientY - box.top) / box.height) * VB_H,
    };
  };

  const makeObject = (type: Exclude<CanvasTool, 'select' | 'text'>, start: CanvasPoint, current: CanvasPoint): CanvasObject => {
    if (type === 'pen') {
      const points = [start];
      const obj: CanvasObject = {
        id: uid(), type, x: 0, y: 0, w: 0, h: 0, rotation: 0, color, strokeWidth, points,
      };
      return obj;
    }
    return {
      id: uid(),
      type,
      x: Math.min(start.x, current.x),
      y: Math.min(start.y, current.y),
      w: Math.abs(current.x - start.x),
      h: Math.abs(current.y - start.y),
      rotation: 0,
      color,
      strokeWidth,
      points: type === 'line' || type === 'arrow' ? [start, current] : undefined,
    };
  };

  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = toSvg(e);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (tool === 'text') {
      setTextDraft(p);
      return;
    }
    if (tool === 'select') {
      const hit = [...items].reverse().find((obj) => hitObject(obj, p));
      if (hit) {
        const next = e.shiftKey
          ? selected.includes(hit.id) ? selected.filter((id) => id !== hit.id) : [...selected, hit.id]
          : selected.includes(hit.id) ? selected : [hit.id];
        setSelected(next);
        dragRef.current = {
          mode: 'move', start: p, snapshot: items,
          originals: new Map(items.filter((o) => next.includes(o.id)).map((o) => [o.id, { ...o }])),
        };
      } else {
        if (!e.shiftKey) setSelected([]);
        dragRef.current = { mode: 'marquee', start: p, snapshot: items, originals: new Map() };
        setMarquee({ x: p.x, y: p.y, w: 0, h: 0 });
      }
      return;
    }

    const obj = makeObject(tool, p, p);
    setDraft(obj);
    dragRef.current = { mode: 'draw', start: p, snapshot: items, originals: new Map(), activeId: obj.id };
  };

  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = toSvg(e);
    if (drag.mode === 'draw') {
      setDraft((current) => {
        if (!current) return current;
        if (current.type === 'pen') {
          const points = current.points ?? [];
          const last = points[points.length - 1];
          if (last && Math.hypot(p.x - last.x, p.y - last.y) < 3) return current;
          const nextPoints = [...points, p];
          const xs = nextPoints.map((q) => q.x);
          const ys = nextPoints.map((q) => q.y);
          const minX = Math.min(...xs);
          const minY = Math.min(...ys);
          return {
            ...current,
            points: nextPoints.map((q) => ({ x: q.x - minX, y: q.y - minY })),
            x: minX, y: minY,
            w: Math.max(...xs) - minX, h: Math.max(...ys) - minY,
          };
        }
        return {
          ...current,
          x: Math.min(drag.start.x, p.x),
          y: Math.min(drag.start.y, p.y),
          w: Math.abs(p.x - drag.start.x),
          h: Math.abs(p.y - drag.start.y),
          points: current.type === 'line' || current.type === 'arrow' ? [drag.start, p] : current.points,
        };
      });
      return;
    }
    if (drag.mode === 'marquee') {
      setMarquee({
        x: Math.min(drag.start.x, p.x), y: Math.min(drag.start.y, p.y),
        w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y),
      });
      return;
    }
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    if (drag.mode === 'move') {
      setItems(items.map((obj) => {
        const original = drag.originals.get(obj.id);
        return original ? { ...obj, x: original.x + dx, y: original.y + dy } : obj;
      }));
    } else if (drag.mode === 'rotate') {
      const original = drag.originals.get(drag.activeId!);
      if (!original) return;
      const cx = original.x + original.w / 2;
      const cy = original.y + original.h / 2;
      let angle = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      if (e.shiftKey) angle = Math.round(angle / 15) * 15;
      setItems(items.map((obj) => obj.id === original.id ? { ...obj, rotation: angle } : obj));
    } else if (drag.mode === 'resize') {
      const handle = drag.handle!;
      const original = drag.originals.get(drag.activeId!);
      if (!original) return;
      let { x, y, w, h } = original;
      if (handle.includes('e')) w = Math.max(10, original.w + dx);
      if (handle.includes('w')) { x = original.x + dx; w = Math.max(10, original.w - dx); }
      if (handle.includes('s')) h = Math.max(10, original.h + dy);
      if (handle.includes('n')) { y = original.y + dy; h = Math.max(10, original.h - dy); }
      const sx = w / Math.max(1, original.w);
      const sy = h / Math.max(1, original.h);
      setItems(items.map((obj) => {
        if (obj.id !== original.id) return obj;
        return {
          ...obj, x, y, w, h,
          points: obj.points?.map((q) => ({ x: q.x * sx, y: q.y * sy })),
        };
      }));
    }
  };

  const up = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (drag.mode === 'draw') {
      if (draft) {
        const size = Math.max(draft.w, draft.h);
        if (size > 4 || draft.points?.length) {
          commit([...items, draft], drag.snapshot);
          setSelected([draft.id]);
        }
      }
      setDraft(null);
    } else if (drag.mode === 'marquee') {
      if (marquee) {
        const ids = items.filter((o) => {
          const ox = o.x + o.w / 2;
          const oy = o.y + o.h / 2;
          return ox >= marquee.x && ox <= marquee.x + marquee.w && oy >= marquee.y && oy <= marquee.y + marquee.h;
        }).map((o) => o.id);
        setSelected((prev) => [...new Set([...prev, ...ids])]);
      }
      setMarquee(null);
    } else {
      commit(items, drag.snapshot);
    }
  };

  const startTransform = (e: ReactPointerEvent, mode: 'resize' | 'rotate', handle?: Handle) => {
    e.stopPropagation();
    try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const target = selected.length === 1 ? items.find((o) => o.id === selected[0]) : null;
    dragRef.current = {
      mode,
      start: toSvg(e),
      snapshot: items,
      originals: new Map(target ? [[target.id, { ...target }]] : []),
      handle,
      activeId: target?.id,
    };
  };

  const deleteSelected = useCallback(() => {
    if (!selected.length) return;
    commit(items.filter((o) => !selected.includes(o.id)));
    setSelected([]);
  }, [selected, items, commit]);

  const undo = () => {
    if (!past.length) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [items, ...f]);
    setItems(previous);
    onChange(previous);
    setSelected([]);
  };

  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, items]);
    setItems(next);
    onChange(next);
    setSelected([]);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'Escape') setSelected([]);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    } else if (selected.length && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      const dx = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0;
      const dy = e.key === 'ArrowUp' ? -2 : e.key === 'ArrowDown' ? 2 : 0;
      commit(items.map((o) => selected.includes(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o));
    }
  };

  const bounds = useMemo(() => boundsOf(items.filter((o) => selected.includes(o.id))), [items, selected]);
  const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const handlePos = (h: Handle): CanvasPoint => ({
    x: h.includes('w') ? 0 : h.includes('e') ? bounds!.w : bounds!.w / 2,
    y: h.includes('n') ? 0 : h.includes('s') ? bounds!.h : bounds!.h / 2,
  });

  const tools: { id: CanvasTool; icon: ReactNode; label: string }[] = [
    { id: 'select', icon: <MousePointer2 size={16} />, label: 'Select' },
    { id: 'pen', icon: <PenLine size={16} />, label: 'Pen' },
    { id: 'line', icon: <Minus size={16} />, label: 'Line' },
    { id: 'arrow', icon: <ArrowUpRight size={16} />, label: 'Arrow' },
    { id: 'rect', icon: <Square size={16} />, label: 'Rectangle' },
    { id: 'ellipse', icon: <Circle size={16} />, label: 'Ellipse' },
    { id: 'triangle', icon: <Triangle size={16} />, label: 'Triangle' },
    { id: 'star', icon: <Star size={16} />, label: 'Star' },
    { id: 'text', icon: <Type size={16} />, label: 'Text' },
  ];

  return (
    <div
      className="note-canvas"
      tabIndex={0}
      onKeyDown={onKeyDown}
      role="application"
      aria-label="Drawing canvas"
    >
      <div className="canvas-toolbar top">
        <div className="canvas-colors">
          {COLORS.map((c) => (
            <button
              key={c}
              className={`canvas-color ${color === c ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              title={`Colour ${c}`}
            />
          ))}
        </div>
        <div className="canvas-widths">
          {WIDTHS.map((width) => (
            <button
              key={width}
              className={strokeWidth === width ? 'active' : ''}
              onClick={() => setStrokeWidth(width)}
              title={`Stroke ${width}`}
            >
              <span style={{ height: width }} />
            </button>
          ))}
        </div>
        <div className="canvas-sep" />
        <button className="icon-btn tiny" onClick={undo} disabled={!past.length} title="Undo"><Undo2 size={15} /></button>
        <button className="icon-btn tiny" onClick={redo} disabled={!future.length} title="Redo"><Redo2 size={15} /></button>
        <button className="icon-btn tiny" onClick={deleteSelected} disabled={!selected.length} title="Delete selected"><Trash2 size={15} /></button>
        <button
          className="icon-btn tiny"
          onClick={() => commit([])}
          disabled={!items.length}
          title="Clear canvas"
        >
          <RotateCw size={15} />
        </button>
        <span className="canvas-count">{items.length} objects</span>
      </div>

      <div className="canvas-toolbar side">
        {tools.map((t) => (
          <button
            key={t.id}
            className={tool === t.id ? 'active' : ''}
            onClick={() => { setTool(t.id); setSelected([]); }}
            title={t.label}
            aria-label={t.label}
          >
            {t.icon}
          </button>
        ))}
      </div>

      <svg
        ref={svgRef}
        className={`canvas-svg tool-${tool}`}
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {items.map((obj) => shapeElement(obj, obj.id))}
        {draft && shapeElement(draft, 'draft', 0.75)}
        {marquee && (
          <rect
            className="canvas-marquee"
            x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h}
          />
        )}
        {bounds && (
          <g className="canvas-selection">
            <rect x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h} />
            <line
              x1={bounds.x + bounds.w / 2} y1={bounds.y}
              x2={bounds.x + bounds.w / 2} y2={bounds.y - 26}
            />
            <circle
              className="rotate-handle"
              cx={bounds.x + bounds.w / 2} cy={bounds.y - 30} r={9}
              onPointerDown={(e) => startTransform(e, 'rotate')}
            />
            {handles.map((h) => {
              const pos = handlePos(h);
              return (
                <rect
                  key={h}
                  className={`resize-handle handle-${h}`}
                  x={bounds.x + pos.x - 5}
                  y={bounds.y + pos.y - 5}
                  width={10}
                  height={10}
                  onPointerDown={(e) => startTransform(e, 'resize', h)}
                />
              );
            })}
          </g>
        )}
      </svg>

      {textDraft && (
        <input
          className="canvas-text-input"
          autoFocus
          style={{ left: `${(textDraft.x / VB_W) * 100}%`, top: `${(textDraft.y / VB_H) * 100}%` }}
          placeholder="Type and press Enter"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setTextDraft(null); return; }
            if (e.key !== 'Enter') return;
            const value = (e.target as HTMLInputElement).value.trim();
            if (value) {
              const obj: CanvasObject = {
                id: uid(), type: 'text', x: textDraft.x, y: textDraft.y,
                w: Math.max(60, value.length * 22), h: 30, rotation: 0,
                color, strokeWidth, text: value,
              };
              commit([...items, obj]);
            }
            setTextDraft(null);
          }}
          onBlur={() => setTextDraft(null)}
        />
      )}

      <div className="canvas-hint">Draw with the pen, add a shape, then use Select to move, resize or rotate.</div>
    </div>
  );
}
