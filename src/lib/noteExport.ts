import caveatUrl from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import patrickUrl from '@fontsource/patrick-hand/files/patrick-hand-latin-400-normal.woff2?url';
import kalamUrl from '@fontsource/kalam/files/kalam-latin-400-normal.woff2?url';
import flowerUrl from '@fontsource/indie-flower/files/indie-flower-latin-400-normal.woff2?url';
import architectsUrl from '@fontsource/architects-daughter/files/architects-daughter-latin-400-normal.woff2?url';
import reenieUrl from '@fontsource/reenie-beanie/files/reenie-beanie-latin-400-normal.woff2?url';
import type { Note } from '../types';
import { formatDate, getFile } from './storage';
import { noteContentToHtml } from './text';
import { noteImageIds } from './noteImages';
import { renderCanvasSvg, CANVAS_LIGHT_PALETTE } from '../components/NoteCanvas';

/* Export flow: build a self-contained print document that mirrors the note
   (rich text, highlights, handwriting font, page style, embedded images and
   the drawing layer), render it in a hidden iframe until fonts and images
   are ready, then call print() — the browser's "Save as PDF" destination
   produces the file. No PDF encoder dependency is needed this way, and the
   output keeps the app's typography exactly. */

const HANDWRITING: Record<string, { family: string; url: string; size: string; lineHeight: string }> = {
  caveat: { family: 'Caveat', url: caveatUrl, size: '16.5pt', lineHeight: '1.25' },
  patrick: { family: 'Patrick Hand', url: patrickUrl, size: '13.5pt', lineHeight: '1.5' },
  kalam: { family: 'Kalam', url: kalamUrl, size: '14pt', lineHeight: '1.5' },
  flower: { family: 'Indie Flower', url: flowerUrl, size: '14pt', lineHeight: '1.5' },
  architects: { family: 'Architects Daughter', url: architectsUrl, size: '13.5pt', lineHeight: '1.55' },
  reenie: { family: 'Reenie Beanie', url: reenieUrl, size: '19pt', lineHeight: '1.15' },
};

/* Exports always use a light print palette, independent of the active app
   theme. Printing from Night ink used to snapshot dark tokens, which produced
   light-on-dark pages whose backgrounds most print pipelines drop, leaving
   near-invisible text — and highlight/rule colours tuned for dark paper. */

const PRINT_VARS: Record<string, string> = {
  '--paper': '#fffefa',
  '--surface': '#f8f6f0',
  '--surface-2': '#f1eee5',
  '--text': '#22231f',
  '--text-soft': '#565851',
  '--muted': '#8b8b82',
  '--border': '#d7d3c8',
  '--accent': '#2e3a34',
  '--hl-yellow': 'rgba(238, 193, 71, 0.45)',
  '--hl-green': 'rgba(126, 189, 138, 0.4)',
  '--hl-pink': 'rgba(228, 148, 163, 0.38)',
  '--hl-blue': 'rgba(132, 179, 224, 0.38)',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absolute(url: string): string {
  return new URL(url, document.baseURI).href;
}

/** Resolve every folio-img token referenced by note HTML to a live blob URL. */
async function collectImageUrls(htmls: string[]): Promise<Map<string, string>> {
  const tokens = new Set<string>();
  htmls.forEach((html) => noteImageIds(html).forEach((id) => tokens.add(`folio-img:${id}`)));
  const urls = new Map<string, string>();
  await Promise.all(
    [...tokens].map(async (token) => {
      const id = token.slice('folio-img:'.length);
      const blob = await getFile(`img:${id}`).catch(() => undefined);
      if (blob) urls.set(token, URL.createObjectURL(blob));
    }),
  );
  return urls;
}

function applyImages(html: string, urls: Map<string, string>): string {
  let out = html;
  urls.forEach((url, token) => {
    out = out.split(token).join(url);
  });
  return out;
}

/* Floating images are absolutely positioned inside the exported note body,
   which is narrower than the editor pane. Clamp them inside the printable
   width and make sure the body grows tall enough to contain the lowest one. */
function prepareFloats(html: string): { html: string; minHeight: number } {
  const parsed = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = parsed.body.querySelector('#root');
  if (!root) return { html, minHeight: 0 };
  const printableWidth = 620;
  let maxBottom = 0;
  root.querySelectorAll('img').forEach((img) => {
    const el = img as HTMLImageElement;
    const style = el.getAttribute('style') ?? '';
    if (!style.includes('position:absolute')) return;
    const left = parseFloat(el.style.left) || 0;
    const top = parseFloat(el.style.top) || 0;
    const width = parseFloat(el.style.width) || parseFloat(el.getAttribute('width') ?? '') || 320;
    el.style.left = `${Math.min(Math.max(0, left), printableWidth - Math.min(width, printableWidth))}px`;
    maxBottom = Math.max(maxBottom, top + width * 0.8);
  });
  return { html: root.innerHTML, minHeight: Math.ceil(maxBottom + 24) };
}

function fontFaceCss(): string {
  return Object.values(HANDWRITING)
    .map(
      (font) => `@font-face { font-family: '${font.family}'; src: url('${absolute(font.url)}') format('woff2'); font-weight: 400; font-display: block; }`,
    )
    .join('\n');
}

function sheetHtml(note: Note, urls: Map<string, string>): string {
  const { html: contentHtml, minHeight } = prepareFloats(applyImages(noteContentToHtml(note.content), urls));
  const bodyStyle = minHeight ? ` style="min-height:${minHeight}px"` : '';
  const tags = note.tags.length
    ? note.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join(' ')
    : '';
  const meta = [
    `Created ${formatDate(note.createdAt)}`,
    `Updated ${formatDate(note.updatedAt)}`,
    note.page ? `Reading page ${note.page}` : '',
  ].filter(Boolean).join(' · ');
  const drawing = note.canvas?.length
    ? `<div class="drawing">${renderCanvasSvg(note.canvas, CANVAS_LIGHT_PALETTE)}<p class="drawing-label">Drawing layer</p></div>`
    : '';

  /* Cover page */
  const coverColor = note.coverColor ?? '#3f4b44';
  const coverStyle = note.coverStyle ?? 'classic';
  const titleFont = note.coverTitleFont ?? 'Georgia, serif';
  const titleColor = note.coverTitleColor ?? '#f7f5ef';
  const titleSize = note.coverTitleSize ?? 28;
  const coverPatternStyle = (() => {
    if (coverStyle === 'stripes') return 'background-image:repeating-linear-gradient(135deg,rgba(255,255,255,0.08) 0 10px,transparent 10px 20px)';
    if (coverStyle === 'dots') return 'background-image:radial-gradient(rgba(255,255,255,0.18) 1px,transparent 1.4px);background-size:12px 12px';
    if (coverStyle === 'grid') return 'background-image:repeating-linear-gradient(to right,rgba(255,255,255,0.12) 0 1px,transparent 1px 14px),repeating-linear-gradient(to bottom,rgba(255,255,255,0.12) 0 1px,transparent 1px 14px)';
    return '';
  })();
  const frameStyle = coverStyle === 'frame'
    ? '<div style="position:absolute;inset:16px;border:1px solid rgba(255,255,255,0.42);border-radius:4px;pointer-events:none"></div>'
    : '';
  const coverImageHtml = note.coverImage && urls.has(note.coverImage)
    ? `<img src="${urls.get(note.coverImage)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;">`
    : '';
  const coverScrim = note.coverImage ? '<div style="position:absolute;inset:0;background:linear-gradient(to bottom,rgba(0,0,0,0.12) 40%,rgba(0,0,0,0.55))"></div>' : '';

  const coverPage = `
    <div class="cover-page" style="background:${coverColor};${coverPatternStyle}">
      ${coverImageHtml}${coverScrim}${frameStyle}
      <div class="cover-page-inner">
        <div style="font-size:9pt;letter-spacing:0.16em;opacity:0.7;font-weight:700;text-transform:uppercase;color:#f7f5ef">NOTE</div>
        <h1 style="font-family:${titleFont};font-size:${titleSize}pt;color:${titleColor};margin:16pt 0 10pt;line-height:1.15">${escapeHtml(note.title || 'Untitled note')}</h1>
        <p style="font-size:9pt;opacity:0.72;color:#f7f5ef">${escapeHtml(note.tags.join(', ') || '')}</p>
      </div>
      <div class="cover-page-foot" style="color:#f7f5ef">${escapeHtml(formatDate(note.createdAt))}</div>
    </div>`;

  return `
    <section class="sheet">
      ${coverPage}
      <header class="sheet-head">
        <h1>${escapeHtml(note.title || 'Untitled note')}</h1>
        <p class="meta">${escapeHtml(meta)}</p>
        ${tags ? `<p class="meta">${tags}</p>` : ''}
      </header>
      <div class="body note-font-${note.font ?? 'default'} note-paper-${note.pageStyle ?? 'lined'}"${bodyStyle}>${contentHtml}</div>
      ${drawing}
    </section>`;
}

function documentHtml(notes: Note[], urls: Map<string, string>): string {
  const vars = Object.entries(PRINT_VARS).map(([name, value]) => `${name}: ${value};`).join('\n');
  const fontVars = Object.entries(HANDWRITING)
    .map(([id, font]) => `.body.note-font-${id} { font-family: '${font.family}', cursive; font-size: ${font.size}; --note-line-height: ${font.lineHeight}; }`)
    .join('\n');
  const sheets = notes.map((note) => sheetHtml(note, urls)).join('\n');
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Folio notes</title>
<style>
@page { size: A4; margin: 16mm 14mm; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
:root {
  ${vars}
  --rule-color: color-mix(in srgb, var(--text) 24%, transparent);
  --cue-color: color-mix(in srgb, var(--accent) 55%, var(--text) 45%);
  --rule-gap: calc(var(--note-line-height, 1.8) * 1em);
  --cell: 22px;
  --cornell-margin: 84px;
  --cornell-split: 26%;
}
${fontFaceCss()}
html, body { margin: 0; }
body { background: var(--paper); color: var(--text); font-family: Georgia, 'Times New Roman', serif; }
.sheet { page-break-after: always; break-after: page; }
.sheet:last-child { page-break-after: auto; break-after: auto; }
.sheet-head h1 { font-size: 22pt; font-weight: 500; margin: 0 0 4pt; }
.sheet-head .meta { font-size: 9pt; color: var(--muted); margin: 0 0 14pt; }
.tag { display: inline-block; border: 1px solid var(--border); border-radius: 4px; padding: 1pt 5pt; font-size: 8pt; color: var(--text-soft); margin-right: 4pt; }
.body { font-size: 12pt; line-height: var(--note-line-height, 1.8); padding: 0 2px; position: relative; }
.body p { margin: 0 0 0.7em; }
.body h1 { font-size: 18pt; font-weight: 500; margin: 1em 0 0.35em; }
.body h2 { font-size: 15pt; font-weight: 500; margin: 1em 0 0.35em; }
.body h3 { font-size: 13pt; font-weight: 500; margin: 0.9em 0 0.3em; }
.body h4 { font-size: 11pt; font-weight: 600; margin: 0.9em 0 0.3em; }
.body ul, .body ol { padding-left: 22pt; margin: 0 0 0.8em; }
.body blockquote { border-left: 3pt solid var(--border); margin: 10pt 0; padding: 2pt 12pt; color: var(--text-soft); }
.body code { font-family: ui-monospace, monospace; font-size: 0.9em; background: var(--surface-2); padding: 1pt 3pt; border-radius: 3pt; }
.body pre { background: var(--surface-2); padding: 12pt; border-radius: 6pt; white-space: pre-wrap; }
.body img { max-width: 100%; height: auto; border-radius: 6pt; border: 1px solid var(--border); }
.body mark { background: var(--hl-yellow); color: inherit; border-radius: 2pt; padding: 0 1pt; }
.body a { color: var(--accent); }
${fontVars}
.body.note-paper-lined {
  background-image: repeating-linear-gradient(to bottom, var(--rule-color) 0 1px, transparent 1px var(--rule-gap));
  background-position: 0 0.9em;
}
.body.note-paper-grid {
  background-image:
    repeating-linear-gradient(to bottom, var(--rule-color) 0 1px, transparent 1px var(--cell)),
    repeating-linear-gradient(to right, var(--rule-color) 0 1px, transparent 1px var(--cell));
}
.body.note-paper-dots {
  background-image: radial-gradient(circle, var(--rule-color) 1.1px, transparent 1.5px);
  background-size: var(--cell) var(--cell);
}
.body.note-paper-cornell {
  background-image:
    repeating-linear-gradient(to bottom, var(--rule-color) 0 1px, transparent 1px var(--rule-gap)),
    linear-gradient(to right, transparent 0 var(--cornell-margin), var(--cue-color) var(--cornell-margin) calc(var(--cornell-margin) + 1px), transparent calc(var(--cornell-margin) + 1px)),
    linear-gradient(to bottom, transparent 0 var(--cornell-split), var(--cue-color) var(--cornell-split) calc(var(--cornell-split) + 1px), transparent calc(var(--cornell-split) + 1px));
  background-position: 0 0.9em;
}
.body.note-paper-isometric {
  background-image:
    repeating-linear-gradient(30deg, var(--rule-color) 0 1px, transparent 1px var(--cell)),
    repeating-linear-gradient(150deg, var(--rule-color) 0 1px, transparent 1px var(--cell)),
    repeating-linear-gradient(90deg, var(--rule-color) 0 1px, transparent 1px var(--cell));
}
.drawing { page-break-before: always; break-before: page; margin-top: 8pt; }
.drawing svg { width: 100%; height: auto; border: 1pt solid var(--border); border-radius: 6pt; background: var(--paper); }
.drawing-label { font-size: 9pt; color: var(--muted); margin: 3pt 0 0; }
.cover-page {
  page-break-after: always; break-after: page;
  position: relative; width: 100%; height: 100vh;
  display: flex; flex-direction: column; justify-content: flex-end;
  padding: 36pt 28pt 24pt; box-sizing: border-box; overflow: hidden;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.cover-page-inner { position: relative; z-index: 1; }
.cover-page-foot { position: relative; z-index: 1; font-size: 9pt; opacity: 0.6; margin-top: 20pt; letter-spacing: 0.08em; text-transform: uppercase; }
</style></head>
<body>${sheets}</body></html>`;
}

/** Export notes to PDF via the browser print pipeline. */
export async function exportNotesToPdf(notes: Note[]): Promise<void> {
  const exportable = notes.filter((note) => (note.content ?? '').trim() || note.canvas?.length);
  if (!exportable.length) throw new Error('Nothing to export');

  const htmls = exportable.map((note) => noteContentToHtml(note.content));
  const urls = await collectImageUrls(htmls);
  const html = documentHtml(exportable, urls);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', 'PDF export');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;border:0;';
  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    iframe.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
    throw new Error('Print document unavailable');
  }

  doc.open();
  doc.write(html);
  doc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.setTimeout(() => {
      iframe.remove();
      urls.forEach((url) => URL.revokeObjectURL(url));
    }, 500);
  };

  try {
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    try { await doc.fonts.ready; } catch { /* fonts API unavailable */ }
    await Promise.all(
      Array.from(doc.images).map((img) =>
        img.complete
          ? undefined
          : new Promise((resolve) => {
              img.onload = () => resolve(null);
              img.onerror = () => resolve(null);
            }),
      ),
    );
    win.addEventListener('afterprint', cleanup);
    win.focus();
    win.print();
    window.setTimeout(cleanup, 120_000);
  } catch (e) {
    cleanup();
    throw e;
  }
}
