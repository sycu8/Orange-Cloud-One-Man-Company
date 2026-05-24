import type { Env } from '../env.js';
import { deployWorkerBundle } from './cf-worker-deploy.js';
import { saveDeploymentConfig, type DeploymentConfig } from '../db/deployments.js';
import { nowIso } from '../lib/ids.js';
import { AppError } from '../lib/errors.js';
import { mvpScriptName } from './deploy-script-names.js';

function encodeBase64Utf8(html: string): string {
  const bytes = new TextEncoder().encode(html);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function mvpWorkerScript(htmlBase64: string): string {
  return `export default {
  async fetch() {
    const html = decodeBase64Utf8(${JSON.stringify(htmlBase64)});
    return new Response(html, {
      headers: {
        'content-type': 'text/html;charset=UTF-8',
        'cache-control': 'no-cache',
      },
    });
  }
};

function decodeBase64Utf8(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}`;
}

export interface DeployMvpResult {
  scriptName: string;
  workersDevUrl: string;
  accountId: string;
  deployedAt: string;
  buildSource?: 'llm' | 'fallback';
  model?: string;
}

export async function deployMvpToCloudflare(
  env: Env,
  input: {
    projectId: string;
    projectName: string;
    workspaceId: string;
    accountId?: string;
    html: string;
    buildSource?: 'llm' | 'fallback';
    model?: string;
  },
): Promise<DeployMvpResult> {
  if (!input.html || input.html.length < 100) {
    throw new AppError('MVP HTML is empty or invalid', 502, 'mvp_html_empty');
  }

  const scriptName = mvpScriptName(input.projectId);
  const htmlBase64 = encodeBase64Utf8(input.html);
  const script = mvpWorkerScript(htmlBase64);

  const deployed = await deployWorkerBundle({
    env,
    workspaceId: input.workspaceId,
    scriptName,
    modules: [{ name: 'index.js', content: script }],
    mainModule: 'index.js',
    accountId: input.accountId,
  });

  const deployedAt = nowIso();
  const config: DeploymentConfig = {
    deployKind: 'mvp',
    scriptName: deployed.scriptName,
    workersDevUrl: deployed.workersDevUrl,
    accountId: deployed.accountId,
    deployedAt,
    buildSource: input.buildSource,
    model: input.model,
  };

  await saveDeploymentConfig(env.DB, input.projectId, 'staging', config);

  return {
    scriptName: deployed.scriptName,
    workersDevUrl: deployed.workersDevUrl,
    accountId: deployed.accountId,
    deployedAt,
    buildSource: input.buildSource,
    model: input.model,
  };
}
