import { useState } from 'react';
import { Check, LayoutTemplate } from 'lucide-react';
import type { NotePageStyle } from '../types';

interface Props {
  value: NotePageStyle | undefined;
  onChange: (style: NotePageStyle) => void;
  compact?: boolean;
}

const OPTIONS: { id: NotePageStyle; label: string; hint: string }[] = [
  { id: 'lined', label: 'Lined', hint: 'Ruled writing paper' },
  { id: 'blank', label: 'Blank', hint: 'Plain page' },
  { id: 'grid', label: 'Grid', hint: 'Graph squares' },
  { id: 'dots', label: 'Dot grid', hint: 'Dotted spacing' },
  { id: 'cornell', label: 'Cornell', hint: 'Cue column and rule' },
  { id: 'isometric', label: 'Isometric', hint: 'Tri-angle grid' },
];

export const DEFAULT_NOTE_PAGE_STYLE: NotePageStyle = 'lined';

export function NotePageStylePicker({ value, onChange, compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const current = value ?? DEFAULT_NOTE_PAGE_STYLE;

  return (
    <div className="anchor-wrap page-style-anchor">
      <button
        className={`icon-btn ${compact ? 'tiny' : ''} ${current !== 'blank' ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Page style"
        aria-label="Page style"
      >
        <LayoutTemplate size={compact ? 14 : 16} />
      </button>
      {open && (
        <div className="popover page-style-popover">
          <div className="popover-head">
            <span>Page style</span>
            <button className="icon-btn tiny" onClick={() => setOpen(false)} aria-label="Close">×</button>
          </div>
          <div className="page-style-options">
            {OPTIONS.map((option) => (
              <button
                key={option.id}
                className={`page-style-option ${current === option.id ? 'active' : ''}`}
                onClick={() => { onChange(option.id); setOpen(false); }}
                title={option.hint}
              >
                <span className={`page-style-thumb page-paper-${option.id}`} aria-hidden="true" />
                <span className="page-style-meta">
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
                {current === option.id && <Check size={13} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
