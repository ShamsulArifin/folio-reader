import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import Image from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { mergeAttributes } from '@tiptap/core';
import { Move, Type } from 'lucide-react';
import { resolveNoteImageElement } from '../lib/noteImages';

/* Two placement modes per note image:
   - inline ("clipped" into the text flow): occupies a caret slot, drags
     between paragraphs, resizes via corner handles — the previous behaviour.
   - floating ("anywhere"): rendered as an absolutely positioned sticker over
     the note paper; drag it to any x/y, resize with the same handles, and
     convert back to inline at any time. Mode and geometry persist in the
     node attributes, so they survive reloads and PDF export. */

type Corner = 'nw' | 'ne' | 'sw' | 'se';

interface ImageAttrs {
  src?: string;
  alt?: string;
  width?: number | null;
  float?: boolean;
  x?: number | null;
  y?: number | null;
}

function px(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : fallback;
}

/** The scrolling paper area that floating images are positioned against. */
function scrollHost(el: HTMLElement | null): HTMLElement | null {
  return el?.closest<HTMLElement>('.note-editor-scroll') ?? null;
}

function NoteImageView({ node, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as ImageAttrs;
  const src = String(attrs.src ?? '');
  const alt = typeof attrs.alt === 'string' ? attrs.alt : '';
  const isFloat = Boolean(attrs.float);
  const widthAttr = typeof attrs.width === 'number' ? attrs.width : null;
  const imgRef = useRef<HTMLImageElement>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [naturalWidth, setNaturalWidth] = useState<number | null>(null);

  /* Token sources point at IndexedDB; swap in the live object URL once. */
  useEffect(() => {
    if (imgRef.current) resolveNoteImageElement(imgRef.current);
  }, [src]);

  const startResize = (e: ReactPointerEvent<HTMLSpanElement>, corner: Corner) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = widthAttr ?? imgRef.current?.clientWidth ?? 320;
    const minWidth = 48;
    const maxWidth = Math.max(minWidth + 1, naturalWidth ?? startWidth);
    let latest = startWidth;
    const onMove = (ev: PointerEvent) => {
      const signed = corner.includes('e') ? ev.clientX - startX : startX - ev.clientX;
      latest = Math.round(Math.max(minWidth, Math.min(maxWidth, startWidth + signed)));
      if (imgRef.current) imgRef.current.style.width = `${latest}px`;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      updateAttributes({ width: latest });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  /* Floating images: drag the sticker anywhere over the note paper. */
  const startMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!isFloat) return;
    e.preventDefault();
    e.stopPropagation();
    const host = scrollHost(wrapRef.current);
    if (!host) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const baseX = px(attrs.x);
    const baseY = px(attrs.y);
    let left = baseX;
    let top = baseY;
    const onMove = (ev: PointerEvent) => {
      left = Math.max(0, Math.min(host.scrollWidth - 24, baseX + ev.clientX - startX));
      top = Math.max(0, Math.min(host.scrollHeight - 24, baseY + ev.clientY - startY));
      if (wrapRef.current) {
        wrapRef.current.style.left = `${left}px`;
        wrapRef.current.style.top = `${top}px`;
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      updateAttributes({ x: Math.round(left), y: Math.round(top) });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  /* Inline → floating: capture where the image currently sits on the paper so
     the sticker does not jump when the mode flips. */
  const toFloat = () => {
    const wrap = wrapRef.current;
    const host = scrollHost(wrap);
    if (!wrap || !host) {
      updateAttributes({ float: true, x: 24, y: 24 });
      return;
    }
    const r = wrap.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    updateAttributes({
      float: true,
      x: Math.round(r.left - h.left + host.scrollLeft),
      y: Math.round(r.top - h.top + host.scrollTop),
    });
  };

  const toInline = () => updateAttributes({ float: false });

  const wrapStyle = isFloat
    ? {
        left: `${px(attrs.x)}px`,
        top: `${px(attrs.y)}px`,
        ...(widthAttr ? { width: `${widthAttr}px` } : {}),
      }
    : undefined;

  return (
    <NodeViewWrapper as="span" className="note-img-slot" draggable={!isFloat}>
      <span
        ref={wrapRef}
        className={`note-img-wrap${isFloat ? ' floating' : ''}${selected ? ' selected' : ''}`}
        style={wrapStyle}
        {...(!isFloat ? { draggable: true, 'data-drag-handle': true } : {})}
        onPointerDown={startMove}
        title={isFloat
          ? 'Drag anywhere on the note · corner handles resize · chip icons switch placement'
          : 'Drag to reposition in the text · corner handles resize · chip icons switch placement'}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          style={widthAttr ? { width: `${widthAttr}px` } : undefined}
          onLoad={(e) => setNaturalWidth(e.currentTarget.naturalWidth)}
        />
        {selected && (['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
          <span
            key={corner}
            className={`img-handle handle-${corner}`}
            onPointerDown={(e) => startResize(e, corner)}
            onDragStart={(e) => e.preventDefault()}
            title="Drag to resize"
          />
        ))}
        {selected && (
          <span className="img-mode-chips" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={!isFloat ? 'active' : ''}
              onClick={toInline}
              title="Clip into the text flow"
              aria-label="Place image in the text"
            >
              <Type size={12} />
            </button>
            <button
              type="button"
              className={isFloat ? 'active' : ''}
              onClick={toFloat}
              title="Place anywhere on the note"
              aria-label="Place image anywhere"
            >
              <Move size={12} />
            </button>
          </span>
        )}
      </span>
    </NodeViewWrapper>
  );
}

export const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null as number | null,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('width');
          if (raw && /^\d+(?:\.\d+)?(?:px)?$/.test(raw.trim())) return Math.round(parseFloat(raw));
          const styleWidth = element.style?.width ?? '';
          const match = styleWidth.match(/^(\d+(?:\.\d+)?)px$/);
          return match ? Math.round(parseFloat(match[1])) : null;
        },
        renderHTML: () => ({}),
      },
      float: {
        default: false,
        parseHTML: (element: HTMLElement) =>
          element.style?.position === 'absolute' || element.getAttribute('data-float') === '1',
        renderHTML: () => ({}),
      },
      x: {
        default: 0,
        parseHTML: (element: HTMLElement) => parseFloat(element.style?.left ?? '') || 0,
        renderHTML: () => ({}),
      },
      y: {
        default: 0,
        parseHTML: (element: HTMLElement) => parseFloat(element.style?.top ?? '') || 0,
        renderHTML: () => ({}),
      },
    };
  },
  /* Serialise placement into a single img style so saved HTML, the editor's
     own re-parse, and the PDF exporter all round-trip it. */
  renderHTML({ node, HTMLAttributes }) {
    const attrs = { ...HTMLAttributes };
    const styles: string[] = [];
    const imageAttrs = node.attrs as ImageAttrs;
    if (typeof imageAttrs.width === 'number') attrs.width = imageAttrs.width;
    if (imageAttrs.float) {
      styles.push('position:absolute');
      styles.push(`left:${Math.round(px(imageAttrs.x))}px`);
      styles.push(`top:${Math.round(px(imageAttrs.y))}px`);
    }
    if (typeof imageAttrs.width === 'number') styles.push(`width:${imageAttrs.width}px`);
    if (styles.length) attrs.style = `${attrs.style ? `${attrs.style};` : ''}${styles.join(';')}`;
    return ['img', mergeAttributes(attrs)];
  },
  addNodeView() {
    return ReactNodeViewRenderer(NoteImageView);
  },
});
