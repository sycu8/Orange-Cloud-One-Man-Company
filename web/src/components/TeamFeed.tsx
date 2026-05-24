import { useEffect, useState } from 'react';
import { api, type TeamFeedItem } from '../api/client';
import { PixelCard } from './PixelCard';

interface TeamFeedProps {
  projectId: string;
  refreshKey?: number;
}

export function TeamFeed({ projectId, refreshKey = 0 }: TeamFeedProps) {
  const [feed, setFeed] = useState<TeamFeedItem[]>([]);

  useEffect(() => {
    api
      .getTeamFeed(projectId)
      .then((r) => setFeed(r.feed))
      .catch(() => setFeed([]));
  }, [projectId, refreshKey]);

  if (feed.length === 0) return null;

  return (
    <PixelCard title="War room feed">
      <ul className="team-feed">
        {feed.map((item) => (
          <li key={item.id} className={`team-feed__item team-feed__item--${item.mode}`}>
            <div className="team-feed__meta">
              <strong>{item.label}</strong>
              {item.mode === 'debate' && <span className="badge badge--planning">debate</span>}
              {item.phase && <span className="team-feed__phase">{item.phase}</span>}
            </div>
            <p>{item.excerpt}</p>
          </li>
        ))}
      </ul>
    </PixelCard>
  );
}
