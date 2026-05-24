import { OFFICE_AGENTS, type OfficeAgentId } from '../constants/office-agents';
import { PixelWorker } from './PixelWorker';

interface PixelOfficeProps {
  /** Agent role currently running (from API currentStep). */
  activeAgentId?: string | null;
  /** Show idle ambient animation when no run. */
  ambient?: boolean;
  compact?: boolean;
}

export function PixelOffice({ activeAgentId, ambient = true, compact }: PixelOfficeProps) {
  return (
    <div
      className={`pixel-office ${compact ? 'pixel-office--compact' : ''} ${ambient ? 'pixel-office--ambient' : ''}`}
      role="img"
      aria-label="Pixel office with AI team at computers"
    >
      <div className="pixel-office__wall">
        <div className="pixel-office__window pixel-office__window--left">
          <div className="pixel-office__cloud" />
          <div className="pixel-office__cloud pixel-office__cloud--2" />
        </div>
        <div className="pixel-office__window pixel-office__window--right">
          <div className="pixel-office__sun" />
        </div>
        <div className="pixel-office__clock">09:00</div>
      </div>

      <div className="pixel-office__floor">
        <div className="pixel-office__rug" />
        <div className="pixel-office__desks">
          {OFFICE_AGENTS.map((agent) => (
            <div key={agent.id} className="pixel-office__station">
              <PixelWorker
                hairColor={agent.color}
                label={agent.short}
                active={activeAgentId === agent.id}
              />
            </div>
          ))}
        </div>
        <div className="pixel-office__decor">
          <div className="pixel-office__plant" aria-hidden />
          <div className="pixel-office__coffee" aria-hidden />
        </div>
      </div>
    </div>
  );
}

export function agentLabel(id: string | null | undefined): string {
  if (!id) return '';
  const found = OFFICE_AGENTS.find((a) => a.id === id);
  return found?.label ?? id.replace(/_/g, ' ');
}

export function isOfficeAgent(id: string): id is OfficeAgentId {
  return OFFICE_AGENTS.some((a) => a.id === id);
}
