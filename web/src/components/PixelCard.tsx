interface PixelCardProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}

export function PixelCard({ title, children, className = '', actions }: PixelCardProps) {
  return (
    <section className={`pixel-card ${className}`.trim()}>
      {(title || actions) && (
        <header className="pixel-card__header">
          {title && <h2 className="pixel-card__title">{title}</h2>}
          {actions && <div className="pixel-card__actions">{actions}</div>}
        </header>
      )}
      <div className="pixel-card__body">{children}</div>
    </section>
  );
}
