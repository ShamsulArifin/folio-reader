import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PdfDocument } from '../lib/pdf';
import { EInkLoading } from './EInkRefresh';

interface Props {
  pdf: PdfDocument;
  pageNumber: number;
  width: number;
  reducedMotion?: boolean;
}

export function PdfPage({ pdf, pageNumber, width, reducedMotion = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    let cancelled = false;
    let task: { promise: Promise<unknown>; cancel: () => void } | undefined;
    let textLayer: pdfjs.TextLayer | undefined;
    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const base = page.getViewport({ scale: 1 });
        const scale = width / base.width;
        const cssViewport = page.getViewport({ scale });
        const viewport = page.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
        if (!ctx) return;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${Math.round(cssViewport.height)}px`;
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
        if (cancelled) return;

        const layer = textLayerRef.current;
        if (layer) {
          layer.innerHTML = '';
          layer.style.width = `${cssViewport.width}px`;
          layer.style.height = `${cssViewport.height}px`;
          layer.style.setProperty('--scale-factor', String(cssViewport.scale));
          const content = await page.getTextContent();
          if (cancelled) return;
          textLayer = new pdfjs.TextLayer({
            textContentSource: content,
            container: layer,
            viewport: cssViewport,
          });
          await textLayer.render();
        }
        if (!cancelled) setReady(true);
      } catch (e) {
        if (!cancelled) console.error('Page render failed', e);
      }
    })();
    return () => {
      cancelled = true;
      try {
        task?.cancel();
        textLayer?.cancel();
      } catch {
        /* render task may already be complete */
      }
    };
  }, [pdf, pageNumber, width, visible]);

  return (
    <div ref={wrapRef} className={`pdf-page ${ready ? 'ready' : ''}`}>
      <canvas ref={canvasRef} />
      <div ref={textLayerRef} className="textLayer" aria-hidden="false" />
      {!ready && <div className="page-loading"><EInkLoading compact reducedMotion={reducedMotion} /></div>}
    </div>
  );
}
