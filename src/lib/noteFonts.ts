import type { NoteFontId } from '../types';

export interface NoteFont {
  id: NoteFontId;
  label: string;
  sample: string;
}

export const NOTE_FONTS: NoteFont[] = [
  { id: 'default', label: 'Book', sample: 'A clear, readable hand' },
  { id: 'caveat', label: 'Caveat', sample: 'a thoughtful scratch' },
  { id: 'patrick', label: 'Patrick Hand', sample: 'neat notebook writing' },
  { id: 'kalam', label: 'Kalam', sample: 'loose ballpoint' },
  { id: 'flower', label: 'Indie Flower', sample: 'playful and free' },
  { id: 'architects', label: 'Architects', sample: 'pencil on graph paper' },
  { id: 'reenie', label: 'Reenie Beanie', sample: 'tiny hurried scrawl' },
];

export function noteFontLabel(id?: NoteFontId): string {
  return NOTE_FONTS.find((f) => f.id === (id ?? 'default'))?.label ?? 'Book';
}
