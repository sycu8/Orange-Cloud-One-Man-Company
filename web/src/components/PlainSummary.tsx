import { useEffect, useState } from 'react';
import { api, type ProjectSummary } from '../api/client';
import { PixelCard } from './PixelCard';

interface PlainSummaryProps {
  projectId: string;
}

export function PlainSummary({ projectId }: PlainSummaryProps) {
  const [data, setData] = useState<ProjectSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getProjectSummary(projectId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [projectId]);

  if (loading) {
    return (
      <PixelCard title="Your plan in plain English">
        <p className="loading-dots">Summarizing for you</p>
      </PixelCard>
    );
  }

  if (!data) return null;

  return (
    <PixelCard title="Your plan in plain English">
      <h3 className="plain-summary__headline">{data.headline}</h3>
      <p className="plain-summary__body">{data.summary}</p>
      {data.nextActions.length > 0 && (
        <>
          <h4 className="plain-summary__sub">Do these next</h4>
          <ul className="next-actions">
            {data.nextActions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ul>
        </>
      )}
    </PixelCard>
  );
}
