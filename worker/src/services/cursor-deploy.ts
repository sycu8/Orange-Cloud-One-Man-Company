import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import * as projectsDb from '../db/projects.js';
import { loadCompanyArtifactsForDeploy, saveArtifact } from './artifact-store.js';
import {
  companyFolderPrefix,
  writeCursorDeployFiles,
  readCursorDeployStatus,
  updateCursorDeployStatus,
  type CursorDeployMode,
} from './project-folder.js';
import { getWorkspaceCursorApiKey } from './cursor-keys.js';
import { createCloudAgent } from './cursor-agent.js';
import { getCloudflareApiToken } from './cloudflare-keys.js';
import { buildCursorDeployPrompt, buildCursorDeployRule } from './cursor-deploy-payload.js';
import { mvpScriptName, productionScriptName } from './deploy-script-names.js';
import { saveDeploymentConfig, type DeploymentConfig } from '../db/deployments.js';
import { nowIso } from '../lib/ids.js';
import { writeDeployRecord } from './project-folder.js';

export interface PrepareCursorDeployResult {
  projectId: string;
  projectName: string;
  mode: CursorDeployMode;
  artifactFolder: string;
  artifactCount: number;
  scriptName: string;
  prompt: string;
  promptR2Key: string;
  ruleR2Key: string;
  cliCommand: string;
  callbackUrl: string;
  apiBase: string;
  status: 'prepared' | 'agent_running';
  preparedAt: string;
  cursorAgentId?: string;
  cursorRunId?: string;
  cursorAgentUrl?: string;
}

export interface CompleteCursorDeployInput {
  mode: CursorDeployMode;
  scriptName: string;
  workersDevUrl: string;
  accountId?: string;
  cursorAgentId?: string;
  buildSource?: string;
}

function defaultApiBase(env: Env): string {
  const fromEnv = env.CORS_ORIGIN?.trim();
  if (fromEnv && fromEnv.startsWith('http')) {
    return fromEnv.replace(/\/$/, '');
  }
  return 'https://omc-api.your-subdomain.workers.dev';
}

export async function prepareCursorDeploy(
  env: Env,
  projectId: string,
  options?: { mode?: CursorDeployMode; runId?: string; apiBase?: string },
): Promise<PrepareCursorDeployResult> {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  const mode = options?.mode ?? 'mvp';
  const company = await loadCompanyArtifactsForDeploy(env, projectId);
  if (company.artifacts.length === 0) {
    throw new AppError('Run planning first — no artifacts to deploy from.', 400, 'no_artifacts');
  }

  const apiBase = (options?.apiBase ?? defaultApiBase(env)).replace(/\/$/, '');
  const prompt = buildCursorDeployPrompt({
    projectId,
    projectName: company.projectName,
    founderInput: company.founderInput,
    artifacts: company.artifacts,
    mode,
    apiBase,
  });
  const rule = buildCursorDeployRule(projectId, company.projectName, mode);
  const scriptName = mode === 'mvp' ? mvpScriptName(projectId) : productionScriptName(projectId);
  const preparedAt = nowIso();

  const { promptR2Key, ruleR2Key } = await writeCursorDeployFiles(env, {
    projectId,
    mode,
    prompt,
    rule,
    preparedAt,
    scriptName,
  });

  const cliCommand = `npm run cursor:deploy -- --project-id=${projectId} --mode=${mode} --api-base=${apiBase}`;

  return {
    projectId,
    projectName: company.projectName,
    mode,
    artifactFolder: company.folder,
    artifactCount: company.artifacts.length,
    scriptName,
    prompt,
    promptR2Key,
    ruleR2Key,
    cliCommand,
    callbackUrl: `${apiBase}/api/projects/${projectId}/cursor-deploy/complete`,
    apiBase,
    status: 'prepared',
    preparedAt,
  };
}

/** Prepare artifacts prompt and launch a Cursor Cloud Agent using the workspace API key. */
export async function launchCursorDeploy(
  env: Env,
  projectId: string,
  options?: { mode?: CursorDeployMode; runId?: string; apiBase?: string },
): Promise<PrepareCursorDeployResult> {
  const prepared = await prepareCursorDeploy(env, projectId, options);
  const apiKey = await getWorkspaceCursorApiKey(env);
  if (!apiKey) {
    throw new AppError(
      'Connect your Cursor API key in Settings before deploying.',
      503,
      'missing_cursor_api_key',
    );
  }

  const cfToken = await getCloudflareApiToken(env);
  const envVars: Record<string, string> = {};
  if (cfToken) envVars.CLOUDFLARE_API_TOKEN = cfToken;
  if (env.CLOUDFLARE_ACCOUNT_ID?.trim()) {
    envVars.CLOUDFLARE_ACCOUNT_ID = env.CLOUDFLARE_ACCOUNT_ID.trim();
  }

  try {
    const launched = await createCloudAgent(apiKey, {
      prompt: prepared.prompt,
      name: `${prepared.projectName} ${prepared.mode}`,
      envVars: Object.keys(envVars).length > 0 ? envVars : undefined,
      modelId: 'composer-2.5',
    });

    await updateCursorDeployStatus(env, projectId, {
      status: 'agent_running',
      mode: prepared.mode,
      scriptName: prepared.scriptName,
      preparedAt: prepared.preparedAt,
      promptR2Key: prepared.promptR2Key,
      ruleR2Key: prepared.ruleR2Key,
      cursorAgentId: launched.agentId,
      cursorRunId: launched.runId,
      cursorAgentUrl: launched.agentUrl ?? null,
    });

    return {
      ...prepared,
      status: 'agent_running',
      cursorAgentId: launched.agentId,
      cursorRunId: launched.runId,
      cursorAgentUrl: launched.agentUrl,
    };
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Cursor agent launch failed',
      502,
      'cursor_launch_failed',
    );
  }
}

export async function getCursorDeployStatus(env: Env, projectId: string) {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  const record = await readCursorDeployStatus(env, projectId);
  return {
    projectId,
    projectName: project.name,
    folder: companyFolderPrefix(projectId),
    ...record,
    cliCommand: `npm run cursor:deploy -- --project-id=${projectId} --mode=${record.mode ?? 'mvp'}`,
  };
}

export async function completeCursorDeploy(
  env: Env,
  projectId: string,
  input: CompleteCursorDeployInput,
): Promise<{ ok: true; workersDevUrl: string; scriptName: string }> {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  if (!input.workersDevUrl?.startsWith('https://')) {
    throw new AppError('workersDevUrl must be a valid https URL', 400, 'validation_error');
  }

  const expectedScript =
    input.mode === 'mvp' ? mvpScriptName(projectId) : productionScriptName(projectId);
  if (input.scriptName !== expectedScript) {
    throw new AppError(
      `scriptName must be ${expectedScript}`,
      400,
      'script_name_mismatch',
    );
  }

  const deployedAt = nowIso();
  const config: DeploymentConfig = {
    deployKind: input.mode === 'mvp' ? 'mvp' : 'production',
    scriptName: input.scriptName,
    workersDevUrl: input.workersDevUrl,
    accountId: input.accountId ?? env.CLOUDFLARE_ACCOUNT_ID,
    deployedAt,
    buildSource: input.buildSource ?? 'cursor',
    model: input.cursorAgentId ? `cursor:${input.cursorAgentId}` : 'cursor',
  };

  const environment = input.mode === 'mvp' ? 'staging' : 'production';
  await saveDeploymentConfig(env.DB, projectId, environment, config);

  await writeDeployRecord(env, projectId, input.mode === 'mvp' ? 'mvp' : 'production', {
    ...config,
    engine: 'cursor',
    cursorAgentId: input.cursorAgentId,
  });

  await updateCursorDeployStatus(env, projectId, {
    status: 'completed',
    mode: input.mode,
    scriptName: input.scriptName,
  });

  await saveArtifact(env, {
    projectId,
    type: 'cloudflare_checklist',
    title: `${project.name} — Cursor deploy (${input.mode})`,
    contentMarkdown: [
      `# Cursor deploy complete (${input.mode})`,
      '',
      `**URL:** ${input.workersDevUrl}`,
      `**Script:** \`${input.scriptName}\``,
      `**Engine:** Cursor SDK`,
      input.cursorAgentId ? `**Agent ID:** \`${input.cursorAgentId}\`` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  return { ok: true, workersDevUrl: input.workersDevUrl, scriptName: input.scriptName };
}
