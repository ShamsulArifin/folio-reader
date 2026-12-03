import type { Highlight, HighlightColor } from '../types';

const COLORS: HighlightColor[] = ['yellow', 'green', 'pink', 'blue'];
const NAME_PREFIX = 'folio-';

type CssHighlights = {
  set(name: string, value: unknown): void;
  delete(name: string): void;
};

function cssHighlights(): CssHighlights | null {
  const css = (window as unknown as { CSS?: { highlights?: CssHighlights } }).CSS;
  return css?.highlights ?? null;
}

export interface SelectionInfo {
  start: number;
  end: number;
  text: string;
}

/** Convert a DOM selection into character offsets inside a page container. */
export function selectionOffsets(container: HTMLElement, range: Range): SelectionInfo | null {
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return null;
  const text = range.toString();
  if (!text.trim()) return null;
  const pre = document.createRange();
  pre.selectNodeContents(container);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;
  pre.detach();
  return { start, end: start + text.length, text };
}

function textNodes(container: HTMLElement): Text[] {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const parent = (node as Text).parentElement;
    if (parent?.closest('.text-folio')) continue;
    nodes.push(node as Text);
  }
  return nodes;
}

/** Rebuild a DOM Range from saved character offsets. */
export function rangeFromOffsets(container: HTMLElement, start: number, end: number): Range | null {
  const nodes = textNodes(container);
  let cursor = 0;
  let startNode: Text | undefined;
  let startOffset = 0;
  let endNode: Text | undefined;
  let endOffset = 0;

  for (const node of nodes) {
    const length = node.data.length;
    if (!startNode && start <= cursor + length) {
      startNode = node;
      startOffset = Math.max(0, start - cursor);
    }
    if (!endNode && end <= cursor + length) {
      endNode = node;
      endOffset = Math.max(0, end - cursor);
      break;
    }
    cursor += length;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  try {
    range.setStart(startNode, Math.min(startOffset, startNode.data.length));
    range.setEnd(endNode, Math.min(endOffset, endNode.data.length));
    return range;
  } catch {
    return null;
  }
}

/** Paint text highlights on the currently rendered pages. */
export function applyTextHighlights(root: HTMLElement, highlights: Highlight[]): void {
  const store = cssHighlights();
  const groups = new Map<HighlightColor, Range[]>();
  for (const color of COLORS) groups.set(color, []);

  for (const highlight of highlights) {
    if (!highlight.offsets || highlight.rect) continue;
    const container = root.querySelector<HTMLElement>(`[data-highlight-page="${highlight.page}"]`);
    if (!container) continue;
    const range = rangeFromOffsets(container, highlight.offsets.start, highlight.offsets.end);
    if (range) groups.get(highlight.color)?.push(range);
  }

  if (store && typeof (window as unknown as { Highlight?: unknown }).Highlight === 'function') {
    const HighlightCtor = (window as unknown as { Highlight: new (...ranges: Range[]) => unknown }).Highlight;
    for (const color of COLORS) {
      const name = `${NAME_PREFIX}${color}`;
      const ranges = groups.get(color) ?? [];
      if (ranges.length) store.set(name, new HighlightCtor(...ranges));
      else store.delete(name);
    }
    return;
  }

  /* Fallback for browsers without the CSS Highlight API: wrap text in <mark>. */
  root.querySelectorAll('mark.folio-text-hl').forEach((mark) => {
    mark.replaceWith(document.createTextNode(mark.textContent ?? ''));
  });
  for (const color of COLORS) {
    for (const range of groups.get(color) ?? []) {
      try {
        const mark = document.createElement('mark');
        mark.className = `folio-text-hl note-mark mark-${color}`;
        range.surroundContents(mark);
      } catch {
        /* ranges spanning multiple elements cannot be wrapped safely */
      }
    }
  }
}

export function clearTextHighlights(): void {
  const store = cssHighlights();
  if (!store) return;
  for (const color of COLORS) store.delete(`${NAME_PREFIX}${color}`);
}
