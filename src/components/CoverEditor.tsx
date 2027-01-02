import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import type { DocMeta, Note } from '../types';
import { storeNoteImageFile, resolveNoteImages, deleteImageToken } from '../lib/noteImages';

/* Shared cover-customisation modal used by both Library (DocMeta) and Notes (Note).
   Callers pass a CoverTarget which is a subset of fields common to both types. */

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
  /** Called with only the changed fields; merge into your state externally. */
  onUpdate: (patch: Partial<CoverTarget>) => void;
  onClose: () => void;
}

/* ─── colour palettes ─────────────────────────────────────────────────── */
const COVER_COLORS = [
  '#3f4b44', '#7a5c3e', '#4a5568', '#6b4f5d', '#3c5a63',
  '#6a5b3a', '#85503f', '#54622f', '#6d5a76', '#2e3a4a',
];

const TITLE_COLORS = [
  '#f7f5ef', '#e8e4dc', '#ffffff',
  '#ffd97d', '#a8d8a8', '#f7b2b2', '#a8c8f0',
  '#252822', '#2e3a34', '#4a5568',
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
  { value: 'ui-monospace, monospace', label: 'Monospace' },
];

/* ─── small reusable ColorSwatch row ──────────────────────────────────── */
interface SwatchRowProps {
  colors: string[];
  value: string;
  onChange: (color: string) => void;
  label: string;
}

function ColorSwatchRow({ colors, value, onChange, label }: SwatchRowProps) {
  const customRef = useRef<HTMLInputElement>(null);
  const isCustom = !colors.includes(value);

  return (
    <div className="swatch-row">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          className={`cover-color${value === c ? ' active' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          title={c}
          aria-label={`${label} ${c}`}
        />
      ))}
      {/* Custom colour slot */}
      <label
        className={`cover-color custom-color-slot${isCustom ? ' active' : ''}`}
        title="Custom colour"
        style={{ background: isCustom ? value : undefined }}
      >
        {!isCustom && <span className="custom-color-plus">+</span>}
        <input
          ref={customRef}
          type="color"
          value={isCustom ? value : '#888888'}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`Custom ${label}`}
        />
      </label>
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

          {/* ── Live preview ── */}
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

          {/* ── Controls ── */}
          <div className="cover-editor-controls">

            <section className="cover-section">
              <h3>Cover colour</h3>
              <ColorSwatchRow
                colors={COVER_COLORS}
                value={color}
                onChange={(c) => onUpdate({ coverColor: c })}
                label="cover colour"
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
                <button type="button" className="cover-style-chip" onClick={() => fileRef.current?.click()}>
                  <Upload size={11} /> Upload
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
              <h3>Title typography</h3>
              <div className="cover-typo-grid">
                <label className="cover-typo-label">
                  Font
                  <select value={titleFont} onChange={(e) => onUpdate({ coverTitleFont: e.target.value })}>
                    {TITLE_FONTS.map((f) => (
                      <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                    ))}
                  </select>
                </label>
                <label className="cover-typo-label">
                  Size&thinsp;<span className="field-value">{titleSize}px</span>
                  <input
                    type="range" min={14} max={36} value={titleSize}
                    onChange={(e) => onUpdate({ coverTitleSize: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div className="cover-section-sub">
                <span className="field-label" style={{ display: 'block', marginBottom: 8 }}>Title colour</span>
                <ColorSwatchRow
                  colors={TITLE_COLORS}
                  value={titleColor}
                  onChange={(c) => onUpdate({ coverTitleColor: c })}
                  label="title colour"
                />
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

/* ─── convenience adapters ────────────────────────────────────────────── */

/** Build a CoverTarget from a Note. */
export function noteToCoverTarget(note: Note): CoverTarget {
  return {
    title: note.title,
    kicker: note.canvas?.length ? 'NOTE + DRAWING' : 'NOTE',
    subline: note.tags.join(', ') || 'Personal',
    foot: new Date(note.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
    coverColor: note.coverColor,
    coverStyle: note.coverStyle,
    coverImage: note.coverImage,
    coverTitleFont: note.coverTitleFont,
    coverTitleColor: note.coverTitleColor,
    coverTitleSize: note.coverTitleSize,
  };
}

/** Build a CoverTarget from a DocMeta. */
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
