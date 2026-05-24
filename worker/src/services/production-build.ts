import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import * as projectsDb from '../db/projects.js';
import {
  loadCompanyArtifactsForDeploy,
  saveArtifact,
} from './artifact-store.js';
import { createRoutedLlmProvider } from '../providers/llm/routed-provider.js';
import { getWorkspaceOpenAiKey, getWorkspaceOpenAiMeta } from './llm-keys.js';
import {
  coerceProductionAssets,
  generateProductionApp,
} from './production-generate.js';
import {
  deployProductionAppToCloudflare,
  type DeployProductionResult,
} from './production-deploy.js';
import { writeDeployRecord } from './project-folder.js';

export interface BuildAndDeployProductionResult extends DeployProductionResult {
  buildSource: 'llm' | 'fallback';
  model: string;
  artifactCount: number;
  artifactFolder: string;
}

export async function buildAndDeployProduction(
  env: Env,
  projectId: string,
  options?: { runId?: string },
): Promise<BuildAndDeployProductionResult> {
  const row = await projectsDb.getProject(env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const apiKey = await getWorkspaceOpenAiKey(env, row.workspace_id);
  if (!apiKey) {
    throw new AppError(
      'Connect GPT in Settings before deploying production.',
      503,
      'missing_openai_key',
    );
  }

  const company = await loadCompanyArtifactsForDeploy(env, projectId);
  if (company.artifacts.length === 0) {
    throw new AppError(
      'No artifacts in company folder. Run lean company planning first.',
      400,
      'missing_artifacts',
    );
  }

  const meta = await getWorkspaceOpenAiMeta(env, row.workspace_id);
  const llm = createRoutedLlmProvider(env, apiKey, meta);

  const generated = await generateProductionApp(llm, {
    projectName: company.projectName,
    founderInput: company.founderInput,
    artifacts: company.artifacts.map((a) => ({
      type: a.type,
      title: a.title,
      contentMarkdown: a.contentMarkdown,
    })),
  });

  const { assets, apiPaths } = coerceProductionAssets(generated.spec, company.projectName);

  const deployed = await deployProductionAppToCloudflare(env, {
    projectId,
    projectName: company.projectName,
    workspaceId: row.workspace_id,
    assets,
    apiPaths,
    buildSource: generated.source,
    model: generated.model,
  });

  const deployMd = [
    `# Production application deployed`,
    ``,
    `**URL:** ${deployed.workersDevUrl}`,
    `**Worker:** \`${deployed.scriptName}\``,
    `**Artifact folder:** \`${company.folder}\``,
    `**Files:** ${deployed.fileCount} static assets`,
    `**API routes:** ${apiPaths.join(', ')}`,
    `**Built with:** ${generated.source === 'llm' ? `GPT (${generated.model})` : 'product fallback'}`,
    ``,
    `## Artifacts from company folder (${company.artifacts.length})`,
    ...company.artifacts.map((a) => `- ${a.title} (\`${a.r2Key}\`)`),
  ].join('\n');

  await saveArtifact(env, {
    projectId,
    runId: options?.runId,
    type: 'deployment_plan',
    title: `${company.projectName} — Production deploy`,
    contentMarkdown: deployMd,
  });

  await writeDeployRecord(env, projectId, 'production', {
    workersDevUrl: deployed.workersDevUrl,
    scriptName: deployed.scriptName,
    buildSource: generated.source,
    model: generated.model,
    artifactFolder: company.folder,
    artifactCount: company.artifacts.length,
    fileCount: deployed.fileCount,
    apiPaths,
  });

  return {
    ...deployed,
    buildSource: generated.source,
    model: generated.model,
    artifactCount: company.artifacts.length,
    artifactFolder: company.folder,
  };
}
