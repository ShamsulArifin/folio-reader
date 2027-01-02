import { useEffect, useRef } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import type { DocMeta, Note } from '../types';
import { storeNoteImageFile, resolveNoteImages, deleteImageToken } from '../lib/noteImages';

export interface CoverTarget {
  title: string;
  kicker?: string;
  subline?: string;
  foot?: string;
  coverColor?: string;
  coverStyle?: 'classic' | 'stripes' | 'dots' | 'grid' | 'frame';
  coverImage?: string;
  coverTitleFont?: string;
  coverTitleColor?: string;
  coverTitleSize?: number;
}

export interface CoverEditorProps {
  target: CoverTarget;
  heading: string;
  onUpdate: (patch: Partial<CoverTarget>) => void;
  onClose: () => void;
}

/* ─── palettes ────────────────────────────────────────────────────────── */

const COVER_COLORS: { hex: string; name: string }[] = [
  { hex: '#3f4b44', name: 'Forest' },
  { hex: '#2e3a4a', name: 'Midnight' },
  { hex: '#4a5568', name: 'Slate' },
  { hex: '#3c5a63', name: 'Teal' },
  { hex: '#54622f', name: 'Olive' },
  { hex: '#7a5c3e', name: 'Caramel' },
  { hex: '#6a5b3a', name: 'Khaki' },
  { hex: '#85503f', name: 'Terracotta' },
  { hex: '#6b4f5d', name: 'Mauve' },
  { hex: '#6d5a76', name: 'Plum' },
  { hex: '#1e2d2b', name: 'Deep teal' },
  { hex: '#2c3060', name: 'Indigo' },
  { hex: '#5c2d2d', name: 'Burgundy' },
  { hex: '#4a3728', name: 'Espresso' },
  { hex: '#2a3d2e', name: 'Bottle green' },
  { hex: '#3d2c4a', name: 'Aubergine' },
  { hex: '#4c4c4c', name: 'Charcoal' },
  { hex: '#1a1a1a', name: 'Ink' },
];

const TITLE_COLORS: { hex: string; name: string }[] = [
  { hex: '#f7f5ef', name: 'Cream' },
  { hex: '#ffffff', name: 'White' },
  { hex: '#e8e4dc', name: 'Linen' },
  { hex: '#ffd97d', name: 'Amber' },
  { hex: '#f7c59f', name: 'Peach' },
  { hex: '#a8d8a8', name: 'Sage' },
  { hex: '#a8c8f0', name: 'Sky' },
  { hex: '#f7b2b2', name: 'Rose' },
  { hex: '#d4b8e0', name: 'Lavender' },
  { hex: '#b8d4c8', name: 'Mint' },
  { hex: '#f0d080', name: 'Gold' },
  { hex: '#c8e0b8', name: 'Pistachio' },
  { hex: '#252822', name: 'Near black' },
  { hex: '#2e3a34', name: 'Dark green' },
  { hex: '#4a5568', name: 'Steel' },
  { hex: '#7a6050', name: 'Mocha' },
  { hex: '#5c4a7a', name: 'Violet' },
  { hex: '#3a5a7c', name: 'Navy' },
];

const COVER_STYLES: { id: NonNullable<CoverTarget['coverStyle']>; label: string }[] = [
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
  { value: 'ui-monospace, monospace', label: 'Mono' },
];

/* ─── color card grid ─────────────────────────────────────────────────── */
interface ColorGridProps {
  colors: { hex: string; name: string }[];
  value: string;
  onChange: (hex: string) => void;
}

function ColorGrid({ colors, value, onChange }: ColorGridProps) {
  return (
    <div className="color-card-grid">
      {colors.map(({ hex, name }) => (
        <button
          key={hex}
          type="button"
          className={`color-card${value.toLowerCase() === hex.toLowerCase() ? ' active' : ''}`}
          style={{ background: hex }}
          onClick={() => onChange(hex)}
          title={name}
          aria-label={name}
          aria-pressed={value.toLowerCase() === hex.toLowerCase()}
        >
          {value.toLowerCase() === hex.toLowerCase() && (
            <span className="color-card-check" aria-hidden="true" />
          )}
        </button>
      ))}
    </div>
  );
}

/* ─── main component ──────────────────────────────────────────────────── */
export function CoverEditor({ target, heading, onUpdate, onClose }: CoverEditorProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const color = target.coverColor ?? '#3f4b44';
  const style = target.coverStyle ?? 'classic';
  const titleFont = target.coverTitleFont ?? 'Georgia, serif';
  const titleColor = target.coverTitleColor ?? '#f7f5ef';
  const titleSize = target.coverTitleSize ?? 22;

  useEffect(() => {
    if (previewRef.current) resolveNoteImages(previewRef.current);
  }, [target.coverImage]);

  const uploadImage = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const token = await storeNoteImageFile(file);
    if (target.coverImage) void deleteImageToken(target.coverImage);
    onUpdate({ coverImage: token });
  };

  const removeImage = () => {
    if (target.coverImage) void deleteImageToken(target.coverImage);
    onUpdate({ coverImage: undefined });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box cover-editor-modal" onClick={(e) => e.stopPropagation()}>

        <div className="modal-head">
          <h2>{heading}</h2>
          <button className="icon-btn tiny" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div className="cover-editor-body">

          {/* Live preview */}
          <div className="cover-editor-preview">
            <div
              ref={previewRef}
              className={`doc-cover cover-style-${style}${target.coverImage ? ' has-image' : ''}`}
              style={{ '--accent': color } as React.CSSProperties}
            >
              {target.coverImage && (
                <img className="cover-img" src={target.coverImage} alt="" aria-hidden="true" />
              )}
              <div className="cover-grain" />
              <span className="cover-rule" />
              <div className="cover-text">
                <span className="cover-kicker">{target.kicker ?? 'DOCUMENT'}</span>
                <h3 style={{ fontFamily: titleFont, fontSize: titleSize, color: titleColor }}>
                  {target.title || 'Untitled'}
                </h3>
                <p>{target.subline ?? ''}</p>
              </div>
              <span className="cover-foot">{target.foot ?? ''}</span>
            </div>
          </div>

          {/* Controls */}
          <div className="cover-editor-controls">

            <section className="cover-section">
              <h3>Cover colour</h3>
              <ColorGrid
                colors={COVER_COLORS}
                value={color}
                onChange={(c) => onUpdate({ coverColor: c })}
              />
            </section>

            <section className="cover-section">
              <h3>Pattern</h3>
              <div className="cover-styles">
                {COVER_STYLES.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    className={`cover-style-chip${style === id ? ' active' : ''}`}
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
                  type="button"
                  className="cover-style-chip"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={11} /> Upload photo
                </button>
                {target.coverImage && (
                  <button type="button" className="cover-style-chip" onClick={removeImage}>
                    <Trash2 size={11} /> Remove
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => { void uploadImage(e.target.files?.[0]); e.target.value = ''; }}
              />
            </section>

            <section className="cover-section">
              <h3>Title font</h3>
              <div className="font-card-grid">
                {TITLE_FONTS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    className={`font-card${titleFont === f.value ? ' active' : ''}`}
                    style={{ fontFamily: f.value }}
                    onClick={() => onUpdate({ coverTitleFont: f.value })}
                    title={f.label}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="cover-section">
              <h3>
                Title size
                <span className="field-value" style={{ marginLeft: 8 }}>{titleSize}px</span>
              </h3>
              <input
                type="range"
                min={14}
                max={36}
                value={titleSize}
                onChange={(e) => onUpdate({ coverTitleSize: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </section>

            <section className="cover-section">
              <h3>Title colour</h3>
              <ColorGrid
                colors={TITLE_COLORS}
                value={titleColor}
                onChange={(c) => onUpdate({ coverTitleColor: c })}
              />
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

/* ─── adapters ────────────────────────────────────────────────────────── */

export function noteToCoverTarget(note: Note): CoverTarget {
  return {
    title: note.title,
    kicker: note.canvas?.length ? 'NOTE + DRAWING' : 'NOTE',
    subline: note.tags.join(', ') || 'Personal',
    foot: new Date(note.createdAt).toLocaleDateString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
    }),
    coverColor: note.coverColor,
    coverStyle: note.coverStyle,
    coverImage: note.coverImage,
    coverTitleFont: note.coverTitleFont,
    coverTitleColor: note.coverTitleColor,
    coverTitleSize: note.coverTitleSize,
  };
}

export function docToCoverTarget(doc: DocMeta): CoverTarget {
  return {
    title: doc.title,
    kicker: doc.type === 'pdf' ? 'PDF DOCUMENT' : 'TEXT DOCUMENT',
    subline: doc.author ?? doc.fileName ?? '',
    foot: String(doc.pageCount ?? ''),
    coverColor: doc.accent,
    coverStyle: doc.coverStyle,
    coverImage: doc.coverImage,
    coverTitleFont: doc.coverTitleFont,
    coverTitleColor: doc.coverTitleColor,
    coverTitleSize: doc.coverTitleSize,
  };
}
