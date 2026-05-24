interface PixelWorkerProps {
  hairColor: string;
  active?: boolean;
  label: string;
}

/** Pixel character seated at a desk with monitor. */
export function PixelWorker({ hairColor, active, label }: PixelWorkerProps) {
  return (
    <div className={`pixel-worker ${active ? 'pixel-worker--active' : ''}`} aria-label={label}>
      <div className="pixel-worker__monitor">
        <div className="pixel-worker__screen" />
        <div className="pixel-worker__stand" />
      </div>
      <div className="pixel-worker__desk" />
      <div className="pixel-worker__body">
        <div className="pixel-worker__head" style={{ backgroundColor: hairColor }} />
        <div className="pixel-worker__torso" />
        <div className="pixel-worker__arms">
          <span className="pixel-worker__arm pixel-worker__arm--left" />
          <span className="pixel-worker__arm pixel-worker__arm--right" />
        </div>
      </div>
      <span className="pixel-worker__tag">{label}</span>
      {active && <span className="pixel-worker__bubble">Working…</span>}
    </div>
  );
}
