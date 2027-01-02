export type ThemeId = 'paper' | 'sepia' | 'newsprint' | 'ink' | 'green';
export type FontId = 'serif' | 'sans' | 'mono';
export type DocType = 'pdf' | 'text';
export type ViewMode = 'single' | 'scroll';
export type ToolId = 'pan' | 'highlight' | 'note';
export type HighlightColor = 'yellow' | 'green' | 'pink' | 'blue';
export type NoteFontId = 'default' | 'caveat' | 'patrick' | 'kalam' | 'flower' | 'architects' | 'reenie';
export type NotePageStyle = 'blank' | 'lined' | 'grid' | 'dots' | 'cornell' | 'isometric';

export interface Settings {
  theme: ThemeId;
  font: FontId;
  fontSize: number;
  lineHeight: number;
  pageWidth: number;
  viewMode: ViewMode;
  showProgress: boolean;
  reduceMotion: boolean;
}

export interface DocMeta {
  id: string;
  title: string;
  author?: string;
  subtitle?: string;
  type: DocType;
  source: 'sample' | 'file' | 'drive';
  driveFileId?: string;
  fileName?: string;
  fileSize?: number;
  addedAt: number;
  lastOpened: number;
  currentPage: number;
  pageCount: number;
  progress: number;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  accent: string;
  coverStyle?: 'classic' | 'stripes' | 'dots' | 'grid' | 'frame';
  /** Token URL (folio-img:…) of an uploaded cover picture, if any. */
  coverImage?: string;
  coverTitleFont?: string;
  coverTitleColor?: string;
  coverTitleSize?: number;
  excerpt?: string;
}

export interface Bookmark {
  id: string;
  docId: string;
  page: number;
  label: string;
  createdAt: number;
}

export interface Note {
  id: string;
  docId?: string;
  page?: number;
  anchor?: { x: number; y: number };
  title: string;
  content: string;
  font?: NoteFontId;
  pageStyle?: NotePageStyle;
  canvas?: CanvasObject[];
  tags: string[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  /* Cover customisation */
  coverColor?: string;
  coverStyle?: 'classic' | 'stripes' | 'dots' | 'grid' | 'frame';
  coverImage?: string;
  coverTitleFont?: string;
  coverTitleColor?: string;
  coverTitleSize?: number;
}

export interface Highlight {
  id: string;
  docId: string;
  page: number;
  rect?: { x: number; y: number; w: number; h: number };
  offsets?: { start: number; end: number };
  color: HighlightColor;
  text?: string;
  createdAt: number;
}

export type CanvasTool = 'select' | 'eraser' | 'pen' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'triangle' | 'star' | 'text';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasObject {
  id: string;
  type: Exclude<CanvasTool, 'select' | 'eraser'>;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  color: string;
  strokeWidth: number;
  points?: CanvasPoint[];
  text?: string;
}

export interface ImportInput {
  blob: Blob;
  name: string;
  driveFileId?: string;
}

export interface SearchHit {
  page: number;
  snippet: string;
  index: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'paper',
  font: 'serif',
  fontSize: 19,
  lineHeight: 1.75,
  pageWidth: 720,
  viewMode: 'single',
  showProgress: true,
  reduceMotion: false,
};

export const THEMES: { id: ThemeId; name: string; swatch: string }[] = [
  { id: 'paper', name: 'Paper', swatch: '#f7f5ef' },
  { id: 'sepia', name: 'Sepia', swatch: '#efe3cb' },
  { id: 'newsprint', name: 'Newsprint', swatch: '#deddd8' },
  { id: 'green', name: 'Slate green', swatch: '#dfe9df' },
  { id: 'ink', name: 'Night ink', swatch: '#22252a' },
];

export const ACCENTS = ['#3f4b44', '#7a5c3e', '#4a5568', '#6b4f5d', '#3c5a63', '#6a5b3a'];

/** Palette offered when changing a document's cover colour. */
export const COVER_COLORS = [
  '#3f4b44', '#7a5c3e', '#4a5568', '#6b4f5d', '#3c5a63',
  '#6a5b3a', '#85503f', '#54622f', '#6d5a76', '#2e3a4a',
];
