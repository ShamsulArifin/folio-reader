import type { SearchHit, Settings } from '../types';

function splitLongBlock(block: string, limit: number): string[] {
  const words = block.split(/\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= limit) {
      current += ` ${word}`;
    } else {
      chunks.push(current);
      current = word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function paginateText(content: string, charsPerPage: number): string[] {
  const blocks = content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const pages: string[] = [];
  let current: string[] = [];
  let count = 0;
  const flush = () => {
    if (current.length) {
      pages.push(current.join('\n\n'));
      current = [];
      count = 0;
    }
  };
  for (const block of blocks) {
    if (count > 0 && count + block.length > charsPerPage) flush();
    if (block.length > charsPerPage) {
      for (const chunk of splitLongBlock(block, charsPerPage)) {
        if (count > 0 && count + chunk.length > charsPerPage) flush();
        current.push(chunk);
        count += chunk.length;
        if (count >= charsPerPage) flush();
      }
    } else {
      current.push(block);
      count += block.length;
      if (count >= charsPerPage) flush();
    }
  }
  flush();
  return pages.length ? pages : [''];
}

export function charsPerPageFor(settings: Settings): number {
  const height = settings.pageWidth * 1.42;
  const perLine = settings.pageWidth / (settings.fontSize * 0.52);
  const lines = height / (settings.fontSize * settings.lineHeight);
  return Math.max(700, Math.min(6000, Math.round(perLine * lines * 0.92)));
}

export interface Heading {
  text: string;
  page: number;
  level: number;
}

export function getHeadings(pages: string[]): Heading[] {
  const out: Heading[] = [];
  pages.forEach((page, index) => {
    for (const line of page.split('\n')) {
      const match = line.match(/^(#{2,3})\s+(.+)$/);
      if (match) {
        out.push({ level: match[1].length, text: match[2].trim(), page: index + 1 });
      }
    }
  });
  return out;
}

export function searchPages(pages: string[], query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (let p = 0; p < pages.length; p++) {
    const text = pages[p].toLowerCase();
    let from = 0;
    while (hits.length < 150) {
      const idx = text.indexOf(q, from);
      if (idx === -1) break;
      const start = Math.max(0, idx - 45);
      const end = Math.min(pages[p].length, idx + q.length + 65);
      hits.push({
        page: p + 1,
        index: idx,
        snippet: `${start > 0 ? '…' : ''}${pages[p].slice(start, end).replace(/\s+/g, ' ').trim()}${end < pages[p].length ? '…' : ''}`,
      });
      from = idx + q.length;
    }
    if (hits.length >= 150) break;
  }
  return hits;
}

export function getExcerpt(content: string, max = 180): string {
  const clean = content.replace(/^#{1,6}\s+/gm, '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

export function renderInline(text: string): string {
  const escape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escape(text)
    .replace(/==(?:(\w+)\|)?((?:(?!==)[^\n])+?)==/g, (_match, rawColor: string | undefined, body: string) => {
      const color = ['yellow', 'green', 'pink', 'blue'].includes(rawColor ?? '') ? rawColor! : 'yellow';
      return `<mark class="note-mark mark-${color}" title="Click to remove highlight">${body}</mark>`;
    })
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/_(.+?)_/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

/** Remove stray ==== left by the old marker-based highlighter. */
export function cleanHighlightArtifacts(content: string): string {
  return content.replace(/={4,}/g, '');
}

/* ---------- note content migration ----------
   Notes written before the rich editor stored markdown-ish text with
   ==highlight== markers. Notes now store rich HTML produced by the editor.
   These helpers convert legacy content once and derive plain-text excerpts
   for lists and search regardless of the stored format. */

function looksLikeNoteHtml(content: string): boolean {
  return /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|pre|code|strong|em|u|s|mark|br|img|div)\b/i.test(content);
}

/** Legacy highlight marks carry their colour in a class; the rich editor's
    highlight mark reads and writes a data-colour attribute plus an inline
    background-colour style. Emit both so migrated marks round-trip. */
function marksToInlineStyles(html: string): string {
  return html.replace(
    /<mark([^>]*)>/g,
    (_open: string, attrs: string) => {
      const color = attrs.match(/mark-(yellow|green|pink|blue)/)?.[1] ?? 'yellow';
      return `<mark data-color="var(--hl-${color})" style="background-color: var(--hl-${color})">`;
    },
  );
}

/** Normalise any stored note content into editor-ready HTML. */
export function noteContentToHtml(content: string): string {
  const cleaned = cleanHighlightArtifacts(content ?? '');
  if (!cleaned.trim()) return '';
  if (looksLikeNoteHtml(cleaned)) return cleaned;
  return marksToInlineStyles(renderMarkdown(cleaned));
}

/** Plain-text excerpt of a note for lists, previews and search. */
export function noteExcerpt(content: string, max = 90): string {
  const text = cleanHighlightArtifacts(content ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#\d+;/g, ' ')
    .replace(/[#*`>_|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inList = false;
  let inCode = false;
  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };
  for (const line of lines) {
    if (/^```/.test(line.trim())) {
      closeList();
      html.push(inCode ? '</pre>' : '<pre><code>');
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      html.push(line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.*)$/);
    if (bullet || numbered) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${renderInline((bullet || numbered)![1])}</li>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      closeList();
      html.push(`<blockquote>${renderInline(line.replace(/^>\s?/, ''))}</blockquote>`);
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    closeList();
    html.push(`<p>${renderInline(line)}</p>`);
  }
  closeList();
  if (inCode) html.push('</pre>');
  return html.join('\n');
}
