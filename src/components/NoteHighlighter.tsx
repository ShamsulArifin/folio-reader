import type { RefObject } from 'react';
import { Eraser } from 'lucide-react';
import { applyNoteHighlight, hasHighlights, removeHighlightMarkers } from '../lib/text';
import type { HighlightColor } from '../types';

interface Props {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onToast?: (message: string) => void;
}

const COLORS: HighlightColor[] = ['yellow', 'green', 'pink', 'blue'];

export function NoteHighlighter({ textareaRef, value, onChange, onToast }: Props) {
  const wrap = (color: HighlightColor) => {
    const el = textareaRef.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    if (start === end) {
      onToast?.('Select some text in the note first');
      return;
    }
    const result = applyNoteHighlight(value, start, end, color);
    if (!result) {
      onToast?.('Select some text in the note first');
      return;
    }
    onChange(result.content);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(result.cursor, result.cursor);
    });
  };

  return (
    <div className="note-hl-tools" title="Highlight selected text">
      {COLORS.map((color) => (
        <button
          key={color}
          className={`dot dot-${color}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrap(color)}
          title={`Highlight selection · ${color}`}
          aria-label={`Highlight selection in ${color}`}
        />
      ))}
      {hasHighlights(value) && (
        <button
          className="icon-btn tiny"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(removeHighlightMarkers(value))}
          title="Remove all highlights in this note"
          aria-label="Remove all highlights in this note"
        >
          <Eraser size={13} />
        </button>
      )}
    </div>
  );
}
