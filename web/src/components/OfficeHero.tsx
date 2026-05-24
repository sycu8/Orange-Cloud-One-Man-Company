import { PixelOffice, agentLabel } from './PixelOffice';

interface OfficeHeroProps {
  activeAgentId?: string | null;
  status?: string;
}

/** Office scene with optional status caption (used on project workspace). */
export function OfficeHero({ activeAgentId, status }: OfficeHeroProps) {
  const planning = status === 'planning' || status === 'running' || status === 'queued';

  return (
    <div className="office-hero-wrap">
      <PixelOffice activeAgentId={planning ? activeAgentId : null} compact={false} />
      {planning && activeAgentId && (
        <p className="office-hero-wrap__status">
          <span className="loading-dots">{agentLabel(activeAgentId)} is at their desk</span>
        </p>
      )}
      {!planning && status === 'completed' && (
        <p className="office-hero-wrap__status office-hero-wrap__status--done">
          Team sync complete — review artifacts below
        </p>
      )}
    </div>
  );
}
