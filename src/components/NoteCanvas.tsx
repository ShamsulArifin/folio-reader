import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  ArrowUpRight,
  Circle,
  Eraser,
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
/* Objects store one of these tokens in `color`; rendering resolves the token
   against the theme's --draw-N variables. Older drawings saved literal hexes,
   so keep the legacy values around to map them onto the same tokens. */
const COLOR_TOKENS = ['draw-1', 'draw-2', 'draw-3', 'draw-4', 'draw-5', 'draw-6'] as const;
const LEGACY_COLORS = ['#252822', '#9a3f38', '#3f6a9b', '#3f7a55', '#a57424', '#6b4f8a'];
const WIDTHS = [2, 4, 7];

function readPalette(): string[] {
  if (typeof window === 'undefined') return [...LEGACY_COLORS];
  const style = getComputedStyle(document.documentElement);
  return COLOR_TOKENS.map(
    (token, i) => style.getPropertyValue(`--${token}`).trim() || LEGACY_COLORS[i],
  );
}

/** Token (or legacy hex) → colour that is visible on the current theme. */
function resolveColor(raw: string | undefined, palette: string[]): string {
  if (!raw) return palette[0];
  const tokenIndex = (COLOR_TOKENS as readonly string[]).indexOf(raw);
  if (tokenIndex >= 0) return palette[tokenIndex];
  const legacyIndex = LEGACY_COLORS.findIndex((c) => c.toLowerCase() === raw.toLowerCase());
  if (legacyIndex >= 0) return palette[legacyIndex];
  return raw;
}

function distanceToSegment(p: CanvasPoint, a: CanvasPoint, b: CanvasPoint): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lengthSq = vx * vx + vy * vy;
  const t = lengthSq === 0
    ? 0
    : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lengthSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

interface Props {
  objects: CanvasObject[];
  onChange: (objects: CanvasObject[]) => void;
}

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragState {
  mode: 'move' | 'resize' | 'rotate' | 'draw' | 'erase' | 'marquee';
  start: CanvasPoint;
  snapshot: CanvasObject[];
  originals: Map<string, CanvasObject>;
  handle?: Handle;
  /* Bounds of the selection at gesture start; resize/rotate are computed
     against this box so every selected object scales together. */
  startBounds?: Bounds;
  startAngle?: number;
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shapeElement(obj: CanvasObject, key: string, palette: string[], opacity = 1) {
  const common = {
    fill: 'none',
    stroke: resolveColor(obj.color, palette),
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
        <text x={0} y={Math.max(obj.h * 0.82, 12)} fontSize={obj.h} fill={resolveColor(obj.color, palette)} opacity={opacity}>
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

/** True when an eraser tip at p touches the object — along stroke paths for
    pen/line/arrow drawings, and via a padded box for shapes and text. */
function eraserHit(obj: CanvasObject, p: CanvasPoint): boolean {
  const radius = Math.max(14, obj.strokeWidth * 2.5);
  if ((obj.type === 'pen' || obj.type === 'line' || obj.type === 'arrow') && obj.points?.length) {
    const points = obj.points;
    return points.some((q, i) => {
      const a = { x: obj.x + q.x, y: obj.y + q.y };
      const next = points[i + 1];
      if (!next) return Math.hypot(p.x - a.x, p.y - a.y) <= radius;
      return distanceToSegment(p, a, { x: obj.x + next.x, y: obj.y + next.y }) <= radius;
    });
  }
  return p.x >= obj.x - radius && p.x <= obj.x + obj.w + radius
    && p.y >= obj.y - radius && p.y <= obj.y + obj.h + radius;
}

interface Bounds { x: number; y: number; w: number; h: number }

/** Static markup twin of shapeElement() for PDF export — no interactivity,
    same geometry, token colours resolved against the current theme. */
function canvasObjectMarkup(obj: CanvasObject, palette: string[]): string {
  const color = resolveColor(obj.color, palette);
  const common = `fill="none" stroke="${color}" stroke-width="${obj.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`;
  let inner = '';
  switch (obj.type) {
    case 'rect':
      inner = `<rect x="0" y="0" width="${obj.w}" height="${obj.h}" ${common}/>`;
      break;
    case 'ellipse':
      inner = `<ellipse cx="${obj.w / 2}" cy="${obj.h / 2}" rx="${obj.w / 2}" ry="${obj.h / 2}" ${common}/>`;
      break;
    case 'triangle':
      inner = `<polygon points="${obj.w / 2},0 ${obj.w},${obj.h} 0,${obj.h}" ${common}/>`;
      break;
    case 'star':
      inner = `<polygon points="${starPoints(obj.w, obj.h)}" ${common}/>`;
      break;
    case 'text':
      inner = `<text x="0" y="${Math.max(obj.h * 0.82, 12)}" font-size="${obj.h}" fill="${color}">${escapeXml(obj.text ?? '')}</text>`;
      break;
    case 'pen':
    case 'line':
    case 'arrow': {
      const points = obj.points ?? [];
      inner = `<polyline points="${pointsToString(points)}" ${common}/>`;
      if (obj.type === 'arrow' && points.length >= 2) {
        const last = points[points.length - 1];
        const prev = points[points.length - 2];
        const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
        const size = 12 + obj.strokeWidth * 2;
        inner += `<line x1="${last.x}" y1="${last.y}" x2="${last.x - size * Math.cos(angle - 0.5)}" y2="${last.y - size * Math.sin(angle - 0.5)}" ${common}/>`;
        inner += `<line x1="${last.x}" y1="${last.y}" x2="${last.x - size * Math.cos(angle + 0.5)}" y2="${last.y - size * Math.sin(angle + 0.5)}" ${common}/>`;
      }
      break;
    }
    default:
      inner = '';
  }
  return `<g transform="translate(${obj.x} ${obj.y}) rotate(${obj.rotation} ${obj.w / 2} ${obj.h / 2})">${inner}</g>`;
}

/** Serialize a note's drawing layer as standalone SVG for embedding in exports.
    Pass a palette to override the current theme — exports always render on
    light paper, so they pass the light palette regardless of app theme. */
export function renderCanvasSvg(objects: CanvasObject[], palette: string[] = readPalette()): string {
  const resolved = palette;
  const body = objects.map((obj) => canvasObjectMarkup(obj, resolved)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VB_W} ${VB_H}" role="img" aria-label="Note drawing">${body}</svg>`;
}

/** Light-theme drawing colours for PDF export (dark-mode strokes are tuned for
    dark paper and would wash out on a printed page). */
export const CANVAS_LIGHT_PALETTE: string[] = [...LEGACY_COLORS];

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
  const [color, setColor] = useState<string>(COLOR_TOKENS[0]);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<CanvasObject | null>(null);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const [textDraft, setTextDraft] = useState<CanvasPoint | null>(null);
  const [past, setPast] = useState<CanvasObject[][]>([]);
  const [future, setFuture] = useState<CanvasObject[][]>([]);

  const svgRef = useRef<SVGSVGElement>(null);
  const itemsRef = useRef(items);
  const draftRef = useRef<CanvasObject | null>(null);
  const dragRef = useRef<DragState | null>(null);
  itemsRef.current = items;

  /* Strokes are drawn with theme-resolved palette colours; re-read them when
     the app theme changes so dark mode repaints existing drawings too. */
  const [palette, setPalette] = useState<string[]>(readPalette);
  useEffect(() => {
    const update = () => setPalette(readPalette());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => setItems(objects), [objects]);

  const commit = useCallback((next: CanvasObject[], snapshot?: CanvasObject[]) => {
    setPast((prev) => [...prev, snapshot ?? itemsRef.current].slice(-60));
    setFuture([]);
    setItems(next);
    itemsRef.current = next;
    onChange(next);
  }, [onChange]);

  /* The SVG letterboxes its 1000×700 viewBox inside whatever box the layout
     gives it (preserveAspectRatio "xMidYMid meet"), so pointer coordinates
     must be mapped through the uniform scale plus the centred offsets — not
     stretched across the full bounding box, which skewed every gesture. */
  const viewBoxMetrics = () => {
    const box = svgRef.current?.getBoundingClientRect();
    const scale = box ? Math.min(box.width / VB_W, box.height / VB_H) || 1 : 1;
    return {
      box,
      scale,
      offsetX: box ? (box.width - VB_W * scale) / 2 : 0,
      offsetY: box ? (box.height - VB_H * scale) / 2 : 0,
    };
  };

  const toSvg = (e: ReactPointerEvent): CanvasPoint => {
    const { box, scale, offsetX, offsetY } = viewBoxMetrics();
    if (!box) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(VB_W, (e.clientX - box.left - offsetX) / scale)),
      y: Math.max(0, Math.min(VB_H, (e.clientY - box.top - offsetY) / scale)),
    };
  };

  /* Place overlays (the text tool input) at the on-screen point that matches a
     viewBox coordinate, using the same letterbox mapping. */
  const svgToContainerPx = (p: CanvasPoint): { left: string; top: string } => {
    const { box, scale, offsetX, offsetY } = viewBoxMetrics();
    if (!box) return { left: `${(p.x / VB_W) * 100}%`, top: `${(p.y / VB_H) * 100}%` };
    return { left: `${offsetX + p.x * scale}px`, top: `${offsetY + p.y * scale}px` };
  };

  const makeObject = (type: Exclude<CanvasTool, 'select' | 'text' | 'eraser'>, start: CanvasPoint, current: CanvasPoint): CanvasObject => {
    if (type === 'pen') {
      /* Points are stored relative to the object's x/y; the first point is
         always (0, 0) at the place where the pointer went down. */
      return {
        id: uid(), type, x: start.x, y: start.y, w: 0, h: 0,
        rotation: 0, color, strokeWidth, points: [{ x: 0, y: 0 }],
      };
    }
    const x = Math.min(start.x, current.x);
    const y = Math.min(start.y, current.y);
    return {
      id: uid(),
      type,
      x,
      y,
      w: Math.abs(current.x - start.x),
      h: Math.abs(current.y - start.y),
      rotation: 0,
      color,
      strokeWidth,
      points: type === 'line' || type === 'arrow'
        ? [{ x: start.x - x, y: start.y - y }, { x: current.x - x, y: current.y - y }]
        : undefined,
    };
  };

  /* Eraser: remove whatever the tip touches, remembering the pre-drag state
     so the whole sweep is a single undo step. */
  const eraseAt = (p: CanvasPoint) => {
    const survivors = itemsRef.current.filter((obj) => !eraserHit(obj, p));
    if (survivors.length === itemsRef.current.length) return;
    itemsRef.current = survivors;
    setItems(survivors);
    setSelected((prev) => prev.filter((id) => survivors.some((o) => o.id === id)));
  };

  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = toSvg(e);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (tool === 'text') {
      setTextDraft(p);
      return;
    }
    if (tool === 'eraser') {
      setSelected([]);
      dragRef.current = { mode: 'erase', start: p, snapshot: items, originals: new Map() };
      eraseAt(p);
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
    draftRef.current = obj;
    setDraft(obj);
    dragRef.current = { mode: 'draw', start: p, snapshot: items, originals: new Map() };
  };

  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = toSvg(e);
    if (drag.mode === 'draw') {
      const current = draftRef.current;
      if (!current) return;
      let next: CanvasObject;
      if (current.type === 'pen') {
        /* p is absolute in viewBox space; stored points are local to x/y. */
        const local = { x: p.x - current.x, y: p.y - current.y };
        const points = current.points ?? [];
        const last = points[points.length - 1];
        if (last && Math.hypot(local.x - last.x, local.y - last.y) < 3) return;
        const nextPoints = [...points, local];
        const minX = Math.min(...nextPoints.map((q) => q.x));
        const minY = Math.min(...nextPoints.map((q) => q.y));
        next = {
          ...current,
          points: nextPoints.map((q) => ({ x: q.x - minX, y: q.y - minY })),
          x: current.x + minX,
          y: current.y + minY,
          w: Math.max(...nextPoints.map((q) => q.x)) - minX,
          h: Math.max(...nextPoints.map((q) => q.y)) - minY,
        };
      } else {
        const x = Math.min(drag.start.x, p.x);
        const y = Math.min(drag.start.y, p.y);
        next = {
          ...current,
          x,
          y,
          w: Math.abs(p.x - drag.start.x),
          h: Math.abs(p.y - drag.start.y),
          points: current.type === 'line' || current.type === 'arrow'
            ? [{ x: drag.start.x - x, y: drag.start.y - y }, { x: p.x - x, y: p.y - y }]
            : current.points,
        };
      }
      draftRef.current = next;
      setDraft(next);
      return;
    }
    if (drag.mode === 'marquee') {
      setMarquee({
        x: Math.min(drag.start.x, p.x), y: Math.min(drag.start.y, p.y),
        w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y),
      });
      return;
    }
    if (drag.mode === 'erase') {
      eraseAt(p);
      return;
    }
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    if (drag.mode === 'move') {
      const next = itemsRef.current.map((obj) => {
        const original = drag.originals.get(obj.id);
        return original ? { ...obj, x: original.x + dx, y: original.y + dy } : obj;
      });
      itemsRef.current = next;
      setItems(next);
    } else if (drag.mode === 'rotate') {
      const sb = drag.startBounds;
      if (!sb) return;
      const cx = sb.x + sb.w / 2;
      const cy = sb.y + sb.h / 2;
      let angle = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      if (e.shiftKey) angle = Math.round(angle / 15) * 15;
      /* Rotate relative to the grip's starting angle so an object that was
         already rotated keeps its original orientation in the result. */
      const delta = angle - (drag.startAngle ?? angle);
      const next = itemsRef.current.map((obj) => {
        const original = drag.originals.get(obj.id);
        return original ? { ...obj, rotation: original.rotation + delta } : obj;
      });
      itemsRef.current = next;
      setItems(next);
    } else if (drag.mode === 'resize') {
      const handle = drag.handle!;
      const sb = drag.startBounds;
      if (!sb) return;
      /* With a single selected object, map pointer movement into that
         object's rotated space so its own handles track the pointer. */
      const single = drag.originals.size === 1 ? [...drag.originals.values()][0] : null;
      const rad = single ? (-single.rotation * Math.PI) / 180 : 0;
      const ldx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ldy = dx * Math.sin(rad) + dy * Math.cos(rad);
      let bx = sb.x;
      let by = sb.y;
      let bw = sb.w;
      let bh = sb.h;
      if (handle.includes('e')) bw = Math.max(10, sb.w + ldx);
      if (handle.includes('w')) { bx = sb.x + ldx; bw = Math.max(10, sb.w - ldx); }
      if (handle.includes('s')) bh = Math.max(10, sb.h + ldy);
      if (handle.includes('n')) { by = sb.y + ldy; bh = Math.max(10, sb.h - ldy); }
      const sx = bw / Math.max(1, sb.w);
      const sy = bh / Math.max(1, sb.h);
      /* Stroke weight must grow with the object, or resized drawings look
         thinner than what was originally drawn. */
      const strokeFactor = (Math.abs(sx) + Math.abs(sy)) / 2;
      /* Affine map from the old selection box to the new one: every selected
         object — not just one — scales and slides with the dragged handle. */
      const next = itemsRef.current.map((obj) => {
        const original = drag.originals.get(obj.id);
        if (!original) return obj;
        return {
          ...obj,
          x: bx + (original.x - sb.x) * sx,
          y: by + (original.y - sb.y) * sy,
          w: Math.max(1, original.w * sx),
          h: Math.max(1, original.h * sy),
          strokeWidth: original.type === 'text'
            ? original.strokeWidth
            : Math.max(1, +(original.strokeWidth * strokeFactor).toFixed(2)),
          points: original.points?.map((q) => ({ x: q.x * sx, y: q.y * sy })),
        };
      });
      itemsRef.current = next;
      setItems(next);
    }
  };

  const up = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (drag.mode === 'draw') {
      const finished = draftRef.current;
      if (finished) {
        const isStroke = finished.type === 'pen' || finished.type === 'line' || finished.type === 'arrow';
        const size = Math.max(finished.w, finished.h);
        /* A plain click (or a tap) must not leave an invisible zero-size object. */
        if (isStroke ? (finished.points?.length ?? 0) > 1 : size > 4) {
          commit([...itemsRef.current, finished], drag.snapshot);
          setSelected([finished.id]);
        }
      }
      draftRef.current = null;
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
      const current = itemsRef.current;
      /* A click that didn't change anything shouldn't add an undo step. */
      if (JSON.stringify(current) !== JSON.stringify(drag.snapshot)) commit(current, drag.snapshot);
    }
  };

  const startTransform = (e: ReactPointerEvent, mode: 'resize' | 'rotate', handle?: Handle) => {
    e.stopPropagation();
    try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    /* Capture every selected object, not just a lone one: resize handles are
       drawn around the whole selection and must scale the whole selection. */
    const targets = items.filter((o) => selected.includes(o.id));
    if (!targets.length) return;
    const sb = boundsOf(targets);
    if (!sb) return;
    const p = toSvg(e);
    dragRef.current = {
      mode,
      start: p,
      snapshot: items,
      originals: new Map(targets.map((o) => [o.id, { ...o }])),
      handle,
      startBounds: sb,
      startAngle: mode === 'rotate'
        ? (Math.atan2(p.y - (sb.y + sb.h / 2), p.x - (sb.x + sb.w / 2)) * 180) / Math.PI + 90
        : undefined,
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
  const selectionRotation = selected.length === 1
    ? (items.find((o) => o.id === selected[0])?.rotation ?? 0)
    : 0;
  /* Keep the rotate grip inside the viewBox even for objects at the top edge. */
  const rotateY = Math.max(16, (bounds?.y ?? 0) - 30);
  const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const handlePos = (h: Handle): CanvasPoint => ({
    x: h.includes('w') ? 0 : h.includes('e') ? bounds!.w : bounds!.w / 2,
    y: h.includes('n') ? 0 : h.includes('s') ? bounds!.h : bounds!.h / 2,
  });

  const tools: { id: CanvasTool; icon: ReactNode; label: string }[] = [
    { id: 'select', icon: <MousePointer2 size={16} />, label: 'Select' },
    { id: 'pen', icon: <PenLine size={16} />, label: 'Pen' },
    { id: 'eraser', icon: <Eraser size={16} />, label: 'Eraser' },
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
          {COLOR_TOKENS.map((token, i) => (
            <button
              key={token}
              className={`canvas-color ${color === token ? 'active' : ''}`}
              style={{ background: palette[i] }}
              onClick={() => setColor(token)}
              title={`Colour ${i + 1}`}
              aria-label={`Drawing colour ${i + 1}`}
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
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {items.map((obj) => shapeElement(obj, obj.id, palette))}
        {draft && shapeElement(draft, 'draft', palette, 0.75)}
        {marquee && (
          <rect
            className="canvas-marquee"
            x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h}
          />
        )}
        {bounds && (
          <g
            className="canvas-selection"
            transform={selectionRotation
              ? `rotate(${selectionRotation} ${bounds.x + bounds.w / 2} ${bounds.y + bounds.h / 2})`
              : undefined}
          >
            <rect x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h} />
            <line
              x1={bounds.x + bounds.w / 2} y1={bounds.y}
              x2={bounds.x + bounds.w / 2} y2={rotateY + 9}
            />
            <circle
              className="rotate-handle"
              cx={bounds.x + bounds.w / 2} cy={rotateY} r={9}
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
          style={svgToContainerPx(textDraft)}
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

      <div className="canvas-hint">Draw with the pen, erase mistakes with the eraser, then use Select to move, resize or rotate.</div>
    </div>
  );
}
