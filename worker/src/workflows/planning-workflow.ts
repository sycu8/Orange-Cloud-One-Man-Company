import { WorkflowEntrypoint, WorkflowStep } from 'cloudflare:workers';
import type { Env } from '../env.js';

export interface PlanningWorkflowParams {
  projectId: string;
  runId: string;
}

/** Workflow entry for durable multi-step planning (Phase 4+). Queue consumer runs MVP path today. */
export class PlanningWorkflow extends WorkflowEntrypoint<Env, PlanningWorkflowParams> {
  async run(event: WorkflowEvent<PlanningWorkflowParams>, step: WorkflowStep) {
    const { projectId, runId } = event.payload;
    await step.do('planning-placeholder', async () => {
      return { projectId, runId, status: 'deferred_to_queue' };
    });
  }
}
