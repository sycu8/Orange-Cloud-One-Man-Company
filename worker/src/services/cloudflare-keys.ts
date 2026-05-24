import type { Env } from '../env.js';
import { ensureDefaultWorkspace } from '../db/projects.js';

const kvKey = (workspaceId: string) => `cloudflare_api:${workspaceId}`;

export async function getCloudflareApiToken(
  env: Env,
  workspaceId?: string,
): Promise<string | undefined> {
  const platform = env.CLOUDFLARE_API_TOKEN?.trim();
  if (platform) return platform;

  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  const stored = await env.CACHE.get(kvKey(wsId));
  if (stored) return stored;
  return undefined;
}

export function hasPlatformCloudflareToken(env: Env): boolean {
  return Boolean(env.CLOUDFLARE_API_TOKEN?.trim());
}

export async function setCloudflareApiToken(
  env: Env,
  token: string,
  workspaceId?: string,
): Promise<void> {
  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  await env.CACHE.put(kvKey(wsId), token);
}
