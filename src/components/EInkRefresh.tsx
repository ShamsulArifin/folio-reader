interface RefreshProps {
  /** Changing this value replays the refresh animation. */
  token: string | number;
  reducedMotion?: boolean;
}

/** Brief, stepped e-ink display refresh played over page changes. */
export function EInkRefresh({ token, reducedMotion = false }: RefreshProps) {
  if (reducedMotion) return null;
  return (
    <div key={token} className="eink-refresh" aria-hidden="true">
      <div className="eink-refresh__tint" />
      <div className="eink-refresh__wipe" />
    </div>
  );
}

interface LoadingProps {
  label?: string;
  reducedMotion?: boolean;
  compact?: boolean;
}

/** Paper-toned e-ink "waking display" placeholder while content renders. */
export function EInkLoading({ label, reducedMotion = false, compact = false }: LoadingProps) {
  return (
    <div
      className={`eink-loading ${compact ? 'eink-loading--compact' : ''} ${reducedMotion ? 'eink-loading--calm' : ''}`}
      role="status"
    >
      <div className="eink-loading__paper" aria-hidden="true">
        <span className="eink-loading__rule" />
        <span className="eink-loading__rule" />
        <span className="eink-loading__rule" />
        <span className="eink-loading__rule short" />
      </div>
      {label && <p className="eink-loading__label">{label}</p>}
    </div>
  );
}
