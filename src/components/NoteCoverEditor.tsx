import { useEffect, useRef } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import type { Note } from '../types';
import { COVER_COLORS } from '../types';
import { storeNoteImageFile, resolveNoteImages, deleteImageToken } from '../lib/noteImages';

/* Palette of cover tones (same source as doc covers) */
const COVER_STYLES: { id: NonNullable<Note['coverStyle']>; label: string }[] = [
  { id: 'classic', label: 'Classic' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'frame', label: 'Framed' },
];

const TITLE_FONTS = [
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: "'Caveat', cursive", label: 'Caveat' },
  { value: "'Patrick Hand', cursive", label: 'Patrick Hand' },
  { value: "'Kalam', cursive", label: 'Kalam' },
  { value: "'Indie Flower', cursive", label: 'Indie Flower' },
  { value: "'Architects Daughter', cursive", label: 'Architects' },
  { value: "'Reenie Beanie', cursive", label: 'Reenie Beanie' },
  { value: 'ui-monospace, monospace', label: 'Monospace' },
];

const TITLE_COLORS = [
  '#f7f5ef', '#e8e4dc', '#ffffff',
  '#ffd97d', '#a8d8a8', '#f7b2b2', '#a8c8f0',
  '#252822', '#2e3a34', '#4a5568',
];

const DEFAULT_COLOR = '#3f4b44';

interface Props {
  note: Note;
  onUpdate: (patch: Partial<Note>) => void;
  onClose: () => void;
}

export function NoteCoverEditor({ note, onUpdate, onClose }: Props) {
  const previewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const color = note.coverColor ?? DEFAULT_COLOR;
  const style = note.coverStyle ?? 'classic';
  const titleFont = note.coverTitleFont ?? 'Georgia, serif';
  const titleColor = note.coverTitleColor ?? '#f7f5ef';
  const titleSize = note.coverTitleSize ?? 22;

  /* Hydrate token image src in the preview */
  useEffect(() => {
    if (previewRef.current) resolveNoteImages(previewRef.current);
  }, [note.coverImage]);

  const uploadImage = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const token = await storeNoteImageFile(file);
    if (note.coverImage) void deleteImageToken(note.coverImage);
    onUpdate({ coverImage: token });
  };

  const removeImage = () => {
    if (note.coverImage) void deleteImageToken(note.coverImage);
    onUpdate({ coverImage: undefined });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box cover-editor-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Customise note cover</h2>
          <button className="icon-btn tiny" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div className="cover-editor-body">
          {/* Live preview */}
          <div className="cover-editor-preview">
            <div
              ref={previewRef}
              className={`note-cover cover-style-${style}${note.coverImage ? ' has-image' : ''}`}
              style={{ '--accent': color } as React.CSSProperties}
            >
              {note.coverImage && (
                <img className="cover-img" src={note.coverImage} alt="" aria-hidden="true" />
              )}
              <div className="cover-grain" />
              <span className="cover-rule" />
              <div className="cover-text">
                <span className="cover-kicker">NOTE</span>
                <h3 style={{ fontFamily: titleFont, fontSize: titleSize, color: titleColor }}>
                  {note.title || 'Untitled note'}
                </h3>
                <p>{note.tags.join(', ') || 'Personal'}</p>
              </div>
              <span className="cover-foot">{new Date(note.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
            </div>
          </div>

          {/* Controls */}
          <div className="cover-editor-controls">

            <section className="cover-section">
              <h3>Cover colour</h3>
              <div className="cover-colors">
                {COVER_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`cover-color ${color === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => onUpdate({ coverColor: c })}
                    title={c}
                    aria-label={`Cover colour ${c}`}
                  />
                ))}
              </div>
            </section>

            <section className="cover-section">
              <h3>Pattern</h3>
              <div className="cover-styles">
                {COVER_STYLES.map(({ id, label }) => (
                  <button
                    key={id}
                    className={`cover-style-chip ${style === id ? 'active' : ''}`}
                    onClick={() => onUpdate({ coverStyle: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            <section className="cover-section">
              <h3>Cover image</h3>
              <div className="cover-image-actions">
                <button
                  className="cover-style-chip"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={11} /> Upload
                </button>
                {note.coverImage && (
                  <button className="cover-style-chip" onClick={removeImage}>
                    <Trash2 size={11} /> Remove
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  void uploadImage(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </section>

            <section className="cover-section">
              <h3>Title typography</h3>
              <div className="cover-typo-grid">
                <label className="cover-typo-label">
                  Font
                  <select
                    value={titleFont}
                    onChange={(e) => onUpdate({ coverTitleFont: e.target.value })}
                  >
                    {TITLE_FONTS.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </label>
                <label className="cover-typo-label">
                  Size&nbsp;
                  <span className="field-value">{titleSize}px</span>
                  <input
                    type="range" min={14} max={36} value={titleSize}
                    onChange={(e) => onUpdate({ coverTitleSize: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div className="cover-section-sub">
                <span className="field-label">Title colour</span>
                <div className="cover-title-colors">
                  {TITLE_COLORS.map((c) => (
                    <button
                      key={c}
                      className={`cover-color ${titleColor === c ? 'active' : ''}`}
                      style={{ background: c }}
                      onClick={() => onUpdate({ coverTitleColor: c })}
                      title={c}
                      aria-label={`Title colour ${c}`}
                    />
                  ))}
                </div>
              </div>
            </section>

          </div>
        </div>

        <div className="modal-foot">
          <button className="btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
