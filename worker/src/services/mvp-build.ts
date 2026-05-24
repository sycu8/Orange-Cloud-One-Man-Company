import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import * as projectsDb from '../db/projects.js';
import {
  loadCompanyArtifactsForDeploy,
  saveArtifact,
} from './artifact-store.js';
import { createRoutedLlmProvider } from '../providers/llm/routed-provider.js';
import { getWorkspaceOpenAiKey, getWorkspaceOpenAiMeta } from './llm-keys.js';
import { generateMvpHtml } from './mvp-generate.js';
import { deployMvpToCloudflare, type DeployMvpResult } from './mvp-deploy.js';
import { writeDeployRecord } from './project-folder.js';

export interface BuildAndDeployMvpInput {
  projectId: string;
  projectName: string;
  workspaceId: string;
  accountId?: string;
  runId?: string;
}

export interface BuildAndDeployMvpResult extends DeployMvpResult {
  buildSource: 'llm' | 'fallback';
  model: string;
  artifactCount: number;
  artifactFolder: string;
}

export async function buildAndDeployMvp(
  env: Env,
  input: BuildAndDeployMvpInput,
): Promise<BuildAndDeployMvpResult> {
  const apiKey = await getWorkspaceOpenAiKey(env, input.workspaceId);
  if (!apiKey) {
    throw new AppError(
      'Connect GPT in Settings before deploying a live MVP.',
      503,
      'missing_openai_key',
    );
  }

  const company = await loadCompanyArtifactsForDeploy(env, input.projectId);
  const meta = await getWorkspaceOpenAiMeta(env, input.workspaceId);
  const llm = createRoutedLlmProvider(env, apiKey, meta);

  const generated = await generateMvpHtml(llm, {
    projectName: company.projectName,
    founderInput: company.founderInput,
    artifacts: company.artifacts.map((a) => ({
      type: a.type,
      title: a.title,
      contentMarkdown: a.contentMarkdown,
    })),
  });

  const deployed = await deployMvpToCloudflare(env, {
    projectId: input.projectId,
    projectName: company.projectName,
    workspaceId: input.workspaceId,
    accountId: input.accountId,
    html: generated.html,
    buildSource: generated.source,
    model: generated.model,
  });

  const deployMd = [
    `# Live MVP deployed`,
    ``,
    `**URL:** ${deployed.workersDevUrl}`,
    `**Script:** \`${deployed.scriptName}\``,
    `**Artifact folder:** \`${company.folder}\``,
    `**Built with:** ${generated.source === 'llm' ? `GPT (${generated.model})` : 'product fallback'}`,
    `**Artifacts used:** ${company.artifacts.length}`,
    ``,
    company.artifacts.map((a) => `- ${a.title} (\`${a.r2Key}\`)`).join('\n'),
  ].join('\n');

  await saveArtifact(env, {
    projectId: input.projectId,
    runId: input.runId,
    type: 'cloudflare_checklist',
    title: `${company.projectName} — Live MVP`,
    contentMarkdown: deployMd,
  });

  await writeDeployRecord(env, input.projectId, 'mvp', {
    workersDevUrl: deployed.workersDevUrl,
    scriptName: deployed.scriptName,
    buildSource: generated.source,
    model: generated.model,
    artifactFolder: company.folder,
    artifactCount: company.artifacts.length,
  });

  return {
    ...deployed,
    buildSource: generated.source,
    model: generated.model,
    artifactCount: company.artifacts.length,
    artifactFolder: company.folder,
  };
}

export async function buildAndDeployMvpForProject(
  env: Env,
  projectId: string,
  options?: { runId?: string },
): Promise<BuildAndDeployMvpResult> {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  return buildAndDeployMvp(env, {
    projectId,
    projectName: project.name,
    workspaceId: project.workspace_id,
    runId: options?.runId,
  });
}
