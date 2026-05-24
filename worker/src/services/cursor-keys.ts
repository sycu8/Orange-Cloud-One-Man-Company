import type { Env } from '../env.js';
import { ensureDefaultWorkspace } from '../db/projects.js';

const kvKey = (workspaceId: string) => `cursor:${workspaceId}`;

export async function getWorkspaceCursorApiKey(
  env: Env,
  workspaceId?: string,
): Promise<string | undefined> {
  const platform = env.CURSOR_API_KEY?.trim();
  if (platform) return platform;

  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  const stored = await env.CACHE.get(kvKey(wsId));
  if (stored) return stored;
  return undefined;
}

export async function setWorkspaceCursorApiKey(
  env: Env,
  apiKey: string,
  workspaceId?: string,
): Promise<string> {
  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  await env.CACHE.put(kvKey(wsId), apiKey);
  return wsId;
}

export async function clearWorkspaceCursorApiKey(
  env: Env,
  workspaceId?: string,
): Promise<void> {
  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  await env.CACHE.delete(kvKey(wsId));
}

export async function hasWorkspaceCursorApiKey(env: Env, workspaceId?: string): Promise<boolean> {
  const key = await getWorkspaceCursorApiKey(env, workspaceId);
  return Boolean(key && key.length > 10);
}

export function hasPlatformCursorApiKey(env: Env): boolean {
  return Boolean(env.CURSOR_API_KEY?.trim());
}
