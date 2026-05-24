import { DurableObject } from 'cloudflare:workers';

/** Reserved for real-time run status, WebSocket fan-out, and step locking (Phase 2+). */
export class PlanningCoordinator extends DurableObject {
  async getStatus(): Promise<{ ok: true }> {
    return { ok: true };
  }
}
