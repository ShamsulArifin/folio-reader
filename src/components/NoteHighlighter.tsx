import type { RefObject } from 'react';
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
    const selected = value.slice(start, end);
    const marker = color === 'yellow' ? `==${selected}==` : `==${color}|${selected}==`;
    onChange(`${value.slice(0, start)}${marker}${value.slice(end)}`);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + marker.length, start + marker.length);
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
    </div>
  );
}
