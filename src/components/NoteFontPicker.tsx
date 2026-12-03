import { useState } from 'react';
import { Check, PenLine } from 'lucide-react';
import type { NoteFontId } from '../types';
import { NOTE_FONTS, noteFontLabel } from '../lib/noteFonts';

interface Props {
  value: NoteFontId | undefined;
  onChange: (font: NoteFontId) => void;
  compact?: boolean;
}

export function NoteFontPicker({ value, onChange, compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const current = value ?? 'default';

  return (
    <div className="anchor-wrap note-font-anchor">
      <button
        className={`icon-btn ${compact ? 'tiny' : ''} ${current !== 'default' ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Handwriting style"
      >
        <PenLine size={compact ? 14 : 16} />
        {!compact && <span className="note-font-current">{noteFontLabel(current)}</span>}
      </button>
      {open && (
        <div className="popover note-font-popover" onPointerDown={(e) => e.stopPropagation()}>
          <div className="popover-head">
            <span>Handwriting style</span>
            <button className="icon-btn tiny" onClick={() => setOpen(false)} aria-label="Close">×</button>
          </div>
          <div className="note-font-options">
            {NOTE_FONTS.map((font) => (
              <button
                key={font.id}
                className={`note-font-option note-font-${font.id} ${current === font.id ? 'active' : ''}`}
                onClick={() => { onChange(font.id); setOpen(false); }}
              >
                <span className="note-font-sample">{font.sample}</span>
                <span className="note-font-label">
                  {font.label}
                  {current === font.id && <Check size={12} />}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
