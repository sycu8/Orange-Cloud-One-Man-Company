import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import { loadCompanyArtifactsForDeploy } from './artifact-store.js';
import * as projectsDb from '../db/projects.js';
import { getWorkspaceCursorApiKey } from './cursor-keys.js';
import { getCloudflareApiToken } from './cloudflare-keys.js';

const PLANNING_ARTIFACT_TYPES = new Set(['mvp_scope', 'prd', 'product_brief']);

export interface DeployAllMvpsOptions {
  /** Skip companies with zero planning artifacts (default true). */
  requireArtifacts?: boolean;
  /** Require MVP scope or PRD before deploy (default true). */
  requirePlanningArtifacts?: boolean;
}

export interface DeployAllMvpsResult {
  queued: Array<{ projectId: string; name: string; artifactCount: number }>;
  skipped: Array<{ projectId: string; name: string; reason: string }>;
}

export async function queueDeployAllMvps(
  env: Env,
  options: DeployAllMvpsOptions = {},
): Promise<DeployAllMvpsResult> {
  const requireArtifacts = options.requireArtifacts !== false;
  const requirePlanningArtifacts = options.requirePlanningArtifacts !== false;

  const apiKey = await getWorkspaceCursorApiKey(env);
  if (!apiKey) {
    throw new AppError(
      'Connect Cursor API key in Settings before deploying company MVPs.',
      503,
      'missing_cursor_api_key',
    );
  }

  const workspaceId = await projectsDb.ensureDefaultWorkspace(env.DB);
  const cfToken = await getCloudflareApiToken(env, workspaceId);
  if (!cfToken) {
    throw new AppError(
      'Cloudflare API token required. Add it in Settings → Cloudflare.',
      503,
      'missing_cf_token',
    );
  }

  const projects = await projectsDb.listProjects(env.DB);
  const queued: DeployAllMvpsResult['queued'] = [];
  const skipped: DeployAllMvpsResult['skipped'] = [];

  for (const project of projects) {
    const company = await loadCompanyArtifactsForDeploy(env, project.id);
    const artifactCount = company.artifacts.length;

    if (requireArtifacts && artifactCount === 0) {
      skipped.push({
        projectId: project.id,
        name: project.name,
        reason: 'Run lean company planning first (no artifacts in company folder).',
      });
      continue;
    }

    if (
      requirePlanningArtifacts &&
      !company.artifacts.some((a) => PLANNING_ARTIFACT_TYPES.has(a.type))
    ) {
      skipped.push({
        projectId: project.id,
        name: project.name,
        reason: 'Missing MVP scope or PRD — run planning before deploy.',
      });
      continue;
    }

    await env.PLANNING_QUEUE.send({
      projectId: project.id,
      step: 'mvp_deploy',
    });

    queued.push({
      projectId: project.id,
      name: project.name,
      artifactCount,
    });
  }

  return { queued, skipped };
}
