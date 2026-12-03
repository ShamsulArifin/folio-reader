import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { SearchHit } from '../types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDocument = PDFDocumentProxy;

export async function loadPdf(blob: Blob): Promise<PdfDocument> {
  const data = await blob.arrayBuffer();
  return pdfjs.getDocument({ data }).promise;
}

export async function getPageText(pdf: PdfDocument, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  return content.items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchPdf(pdf: PdfDocument, query: string): Promise<SearchHit[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  const limit = Math.min(pdf.numPages, 300);
  for (let p = 1; p <= limit && hits.length < 150; p++) {
    const text = await getPageText(pdf, p);
    const lower = text.toLowerCase();
    let from = 0;
    while (hits.length < 150) {
      const idx = lower.indexOf(q, from);
      if (idx === -1) break;
      const start = Math.max(0, idx - 45);
      const end = Math.min(text.length, idx + q.length + 65);
      hits.push({
        page: p,
        index: idx,
        snippet: `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`,
      });
      from = idx + q.length;
    }
  }
  return hits;
}
