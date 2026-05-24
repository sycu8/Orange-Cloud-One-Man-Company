const STATUS_STYLES: Record<string, string> = {
  draft: 'badge--draft',
  planning: 'badge--planning',
  completed: 'badge--completed',
  failed: 'badge--failed',
  pending: 'badge--draft',
  running: 'badge--planning',
  queued: 'badge--planning',
};

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const cls = STATUS_STYLES[status] ?? 'badge--draft';
  return <span className={`badge ${cls}`}>{status.replace(/_/g, ' ')}</span>;
}
