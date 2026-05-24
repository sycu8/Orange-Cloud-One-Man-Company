import * as agentRunsDb from '../db/agent-runs.js';
import * as projectsDb from '../db/projects.js';
import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import { executeCompanyRun } from './company-run.js';

export async function executePlanningRun(
  env: Env,
  projectId: string,
  runId: string,
  autoDeploy = false,
  deployEngine: 'llm' | 'cursor' = 'llm',
): Promise<void> {
  return executeCompanyRun(env, projectId, runId, { autoDeploy, deployEngine });
}

export async function startPlanningRun(
  env: Env,
  projectId: string,
  autoDeploy = false,
  deployEngine: 'llm' | 'cursor' = 'llm',
): Promise<string> {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  const run = await agentRunsDb.createAgentRun(env.DB, projectId);

  await env.PLANNING_QUEUE.send({
    runId: run.id,
    projectId,
    step: 'company_run' as const,
    autoDeploy,
    deployEngine,
  });

  return run.id;
}
