import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import Image from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { resolveNoteImageElement } from '../lib/noteImages';

/* Extends the stock image node with a persisted pixel width and a React node
   view. When the node is selected, corner handles resize it (width-driven,
   the browser keeps the aspect ratio via height:auto) and the whole image is
   a ProseMirror drag handle, so it can be repositioned anywhere in the note
   by dragging, including across paragraphs. */

type Corner = 'nw' | 'ne' | 'sw' | 'se';

function NoteImageView({ node, updateAttributes, selected }: NodeViewProps) {
  const src = String(node.attrs.src ?? '');
  const alt = typeof node.attrs.alt === 'string' ? node.attrs.alt : '';
  const widthAttr = typeof node.attrs.width === 'number' ? node.attrs.width : null;
  const imgRef = useRef<HTMLImageElement>(null);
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
      /* Handles on the west edge grow the image leftwards. */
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

  return (
    <NodeViewWrapper
      as="span"
      className={`note-img-wrap${selected ? ' selected' : ''}`}
      draggable
      data-drag-handle
      title="Drag to reposition · use a corner handle to resize"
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
        renderHTML: (attributes: Record<string, unknown>) =>
          typeof attributes.width === 'number' ? { width: attributes.width } : {},
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(NoteImageView);
  },
});
