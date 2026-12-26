import { Check, Type } from 'lucide-react';
import type { FontId, Settings, ThemeId, ViewMode } from '../types';
import { THEMES } from '../types';

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

export function ThemePanel({ settings, onChange, onClose }: Props) {
  const fonts: { id: FontId; label: string }[] = [
    { id: 'serif', label: 'Serif' },
    { id: 'sans', label: 'Sans' },
    { id: 'mono', label: 'Mono' },
  ];
  const views: { id: ViewMode; label: string }[] = [
    { id: 'single', label: 'Single' },
    { id: 'scroll', label: 'Scroll' },
  ];
  return (
    <div className="popover theme-popover" onPointerDown={(e) => e.stopPropagation()}>
      <div className="popover-head">
        <span>Reading preferences</span>
        <button className="icon-btn tiny" onClick={onClose} aria-label="Close preferences">
          <XIcon />
        </button>
      </div>
      <div className="theme-section">
        <label className="field-label">Appearance</label>
        <div className="theme-swatches">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={`theme-swatch ${settings.theme === t.id ? 'active' : ''}`}
              style={{ background: t.swatch }}
              onClick={() => onChange({ theme: t.id as ThemeId })}
              title={t.name}
            >
              {settings.theme === t.id && <Check size={14} strokeWidth={2.5} />}
            </button>
          ))}
        </div>
        <div className="theme-name">{THEMES.find((t) => t.id === settings.theme)?.name}</div>
      </div>
      <div className="theme-section">
        <label className="field-label">Typeface</label>
        <div className="segmented">
          {fonts.map((f) => (
            <button
              key={f.id}
              className={settings.font === f.id ? 'active' : ''}
              onClick={() => onChange({ font: f.id })}
            >
              <Type size={13} /> {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="theme-section">
        <label className="field-label">
          Text size <span className="field-value">{settings.fontSize}px</span>
        </label>
        <input
          type="range"
          min="14"
          max="28"
          value={settings.fontSize}
          onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
        />
      </div>
      <div className="theme-section">
        <label className="field-label">
          Line spacing <span className="field-value">{settings.lineHeight.toFixed(2)}</span>
        </label>
        <input
          type="range"
          min="1.3"
          max="2.3"
          step="0.05"
          value={settings.lineHeight}
          onChange={(e) => onChange({ lineHeight: Number(e.target.value) })}
        />
      </div>
      <div className="theme-section">
        <label className="field-label">
          Page width <span className="field-value">{settings.pageWidth}px</span>
        </label>
        <input
          type="range"
          min="520"
          max="980"
          step="20"
          value={settings.pageWidth}
          onChange={(e) => onChange({ pageWidth: Number(e.target.value) })}
        />
      </div>
      <div className="theme-section">
        <label className="field-label">Page flow</label>
        <div className="segmented">
          {views.map((v) => (
            <button
              key={v.id}
              className={settings.viewMode === v.id ? 'active' : ''}
              onClick={() => onChange({ viewMode: v.id })}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="theme-section motion-row">
        <label className="field-label" htmlFor="reduce-motion-toggle">Reduce motion</label>
        <button
          id="reduce-motion-toggle"
          role="switch"
          aria-checked={settings.reduceMotion}
          className={`switch ${settings.reduceMotion ? 'on' : ''}`}
          onClick={() => onChange({ reduceMotion: !settings.reduceMotion })}
        >
          <span />
        </button>
      </div>
    </div>
  );
}

function XIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
