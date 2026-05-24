import type { Env } from '../env.js';
import { newId, nowIso } from '../lib/ids.js';
import { deployWorkerBundle } from './cf-worker-deploy.js';
import {
  buildProductionWorkerModules,
  type StaticAsset,
} from './production-bundle.js';
import { saveDeploymentConfig, type DeploymentConfig } from '../db/deployments.js';
import { productionScriptName } from './deploy-script-names.js';

export interface DeployProductionResult {
  scriptName: string;
  workersDevUrl: string;
  accountId: string;
  deployedAt: string;
  buildSource?: 'llm' | 'fallback';
  model?: string;
  fileCount: number;
  apiPathCount: number;
}

export async function deployProductionAppToCloudflare(
  env: Env,
  input: {
    projectId: string;
    projectName: string;
    workspaceId: string;
    assets: StaticAsset[];
    apiPaths: string[];
    buildSource?: 'llm' | 'fallback';
    model?: string;
    accountId?: string;
  },
): Promise<DeployProductionResult> {
  const scriptName = productionScriptName(input.projectId);
  const modules = buildProductionWorkerModules(input.assets, input.apiPaths);

  const deployed = await deployWorkerBundle({
    env,
    workspaceId: input.workspaceId,
    scriptName,
    modules,
    mainModule: 'index.js',
    accountId: input.accountId,
  });

  const deployedAt = nowIso();
  const config: DeploymentConfig = {
    deployKind: 'production',
    scriptName: deployed.scriptName,
    workersDevUrl: deployed.workersDevUrl,
    accountId: deployed.accountId,
    deployedAt,
    buildSource: input.buildSource,
    model: input.model,
    fileCount: input.assets.length,
    apiPaths: input.apiPaths,
  };

  await saveDeploymentConfig(env.DB, input.projectId, 'production', config);

  return {
    scriptName: deployed.scriptName,
    workersDevUrl: deployed.workersDevUrl,
    accountId: deployed.accountId,
    deployedAt,
    buildSource: input.buildSource,
    model: input.model,
    fileCount: input.assets.length,
    apiPathCount: input.apiPaths.length,
  };
}
