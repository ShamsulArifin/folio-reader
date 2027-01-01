import { deleteFile, getFile, saveFile, uid } from './storage';

/* Images embedded in notes are stored as blobs in IndexedDB (which tolerates
   large binary data) and referenced from note HTML through a token URL.
   localStorage, where the notes themselves live, only ever sees the token. */

const TOKEN_PREFIX = 'folio-img:';
const STORE_PREFIX = 'img:';
const MAX_EDGE = 1400;

export function noteImageTokenRegex(): RegExp {
  return /folio-img:([A-Za-z0-9-]+)/g;
}

function storeKeyFromToken(token: string): string {
  return STORE_PREFIX + token.slice(TOKEN_PREFIX.length);
}

/* Object URLs survive only for the current page load, so keep a cache per
   session and resolve token URLs again after every reload. */
const urlCache = new Map<string, string>();

async function normalizeImage(file: File): Promise<Blob> {
  try {
    if (!file.type.startsWith('image/')) throw new Error('not an image');
    /* Animated GIFs lose their frames when re-encoded; store them untouched. */
    if (file.type === 'image/gif' && file.size < 4 * 1024 * 1024) return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Persist an image file for a note and return the token URL to embed. */
export async function storeNoteImageFile(file: File): Promise<string> {
  const blob = await normalizeImage(file);
  const token = `${TOKEN_PREFIX}${uid()}`;
  await saveFile(storeKeyFromToken(token), blob);
  return token;
}

function hydrateImage(img: HTMLImageElement): void {
  const src = img.getAttribute('src') ?? '';
  if (!src.startsWith(TOKEN_PREFIX)) return;
  const cached = urlCache.get(src);
  if (cached) {
    if (img.src !== cached) img.src = cached;
    return;
  }
  const key = storeKeyFromToken(src);
  void getFile(key).then((blob) => {
    if (!blob) {
      img.alt = img.alt || 'Image missing from storage';
      return;
    }
    const url = URL.createObjectURL(blob);
    urlCache.set(src, url);
    img.src = url;
  });
}

/** Resolve a single token-src image element (used by editor node views). */
export function resolveNoteImageElement(img: HTMLImageElement): void {
  hydrateImage(img);
}

/** Replace every token src under a DOM subtree with a live object URL. */
export function resolveNoteImages(root: HTMLElement): void {
  root.querySelectorAll('img').forEach((img) => hydrateImage(img as HTMLImageElement));
}

/** Remove a stored blob for one token URL (note images and doc covers). */
export async function deleteImageToken(token: string): Promise<void> {
  if (!token.startsWith(TOKEN_PREFIX)) return;
  await deleteFile(storeKeyFromToken(token)).catch(() => undefined);
}

/** IDs of images referenced by a note's HTML content. */
export function noteImageIds(html: string): string[] {
  const ids: string[] = [];
  const pattern = noteImageTokenRegex();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) ids.push(match[1]);
  return ids;
}

/** Remove stored blobs for every image a note referenced. */
export async function deleteNoteImages(html: string): Promise<void> {
  await Promise.all(
    noteImageIds(html).map((id) => deleteFile(STORE_PREFIX + id).catch(() => undefined)),
  );
}
