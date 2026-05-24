import { AppError } from '../lib/errors.js';
import { getCloudflareApiToken } from './cloudflare-keys.js';
import type { Env } from '../env.js';

const DEFAULT_ACCOUNT_ID = 'REPLACE_WITH_CLOUDFLARE_ACCOUNT_ID';

export interface WorkerModuleUpload {
  name: string;
  content: string;
}

export interface DeployWorkerBundleInput {
  env: Env;
  workspaceId: string;
  scriptName: string;
  modules: WorkerModuleUpload[];
  mainModule?: string;
  accountId?: string;
}

export interface DeployWorkerBundleResult {
  scriptName: string;
  workersDevUrl: string;
  accountId: string;
}

export async function resolveWorkersDevUrl(
  accountId: string,
  script: string,
  token: string,
): Promise<string> {
  const subRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/subdomain`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (subRes.ok) {
    const data = (await subRes.json()) as { result?: { subdomain?: string } };
    if (data.result?.subdomain) {
      return `https://${script}.${data.result.subdomain}.workers.dev`;
    }
  }
  return `https://${script}.workers.dev`;
}

export async function deployWorkerBundle(
  input: DeployWorkerBundleInput,
): Promise<DeployWorkerBundleResult> {
  const token = await getCloudflareApiToken(input.env, input.workspaceId);
  if (!token) {
    throw new AppError(
      'Cloudflare API token not configured. Add it in Settings → Cloudflare.',
      503,
      'missing_cf_token',
    );
  }

  const accountId = input.accountId ?? input.env.CLOUDFLARE_ACCOUNT_ID ?? DEFAULT_ACCOUNT_ID;
  const mainModule = input.mainModule ?? 'index.js';

  const form = new FormData();
  form.append(
    'metadata',
    JSON.stringify({
      main_module: mainModule,
      compatibility_date: '2025-03-01',
    }),
  );

  for (const mod of input.modules) {
    form.append(
      mod.name,
      new Blob([mod.content], { type: 'application/javascript+module' }),
      mod.name,
    );
  }

  const uploadUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${input.scriptName}`;
  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new AppError(`Cloudflare deploy failed: ${uploadRes.status} ${errText}`, 502);
  }

  await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${input.scriptName}/subdomain`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    },
  ).catch(() => {});

  const workersDevUrl = await resolveWorkersDevUrl(accountId, input.scriptName, token);
  return { scriptName: input.scriptName, workersDevUrl, accountId };
}

export async function deleteWorkerScript(input: {
  env: Env;
  workspaceId: string;
  scriptName: string;
  accountId?: string;
}): Promise<{ deleted: boolean; error?: string }> {
  const token = await getCloudflareApiToken(input.env, input.workspaceId);
  if (!token) {
    return { deleted: false, error: 'missing_cf_token' };
  }

  const accountId = input.accountId ?? input.env.CLOUDFLARE_ACCOUNT_ID ?? DEFAULT_ACCOUNT_ID;
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${input.scriptName}`;

  try {
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok || res.status === 404) {
      return { deleted: res.ok };
    }
    const errText = await res.text();
    return { deleted: false, error: `${res.status} ${errText.slice(0, 200)}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'delete_failed';
    return { deleted: false, error: message };
  }
}
