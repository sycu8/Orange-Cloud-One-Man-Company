import type { Env } from '../env.js';
import { ensureDefaultWorkspace } from '../db/projects.js';

const kvKey = (workspaceId: string) => `openai:${workspaceId}`;
const metaKey = (workspaceId: string) => `openai_meta:${workspaceId}`;

export interface OpenAiKeyMeta {
  projectId?: string;
  organizationId?: string;
}

export async function getWorkspaceOpenAiKey(
  env: Env,
  workspaceId?: string,
): Promise<string | undefined> {
  const platform = env.OPENAI_API_KEY?.trim();
  if (platform) return platform;

  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  const stored = await env.CACHE.get(kvKey(wsId));
  if (stored) return stored;
  return undefined;
}

export async function getWorkspaceOpenAiMeta(
  env: Env,
  workspaceId?: string,
): Promise<OpenAiKeyMeta> {
  const fromEnv: OpenAiKeyMeta = {};
  if (env.OPENAI_ORGANIZATION_ID?.trim()) {
    fromEnv.organizationId = env.OPENAI_ORGANIZATION_ID.trim();
  }
  if (env.OPENAI_PROJECT_ID?.trim()) {
    fromEnv.projectId = env.OPENAI_PROJECT_ID.trim();
  }
  if (fromEnv.organizationId || fromEnv.projectId) {
    return fromEnv;
  }

  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  const raw = await env.CACHE.get(metaKey(wsId));
  if (!raw) return {};
  try {
    return JSON.parse(raw) as OpenAiKeyMeta;
  } catch {
    return {};
  }
}

export async function setWorkspaceOpenAiKey(
  env: Env,
  apiKey: string,
  workspaceId?: string,
  meta?: OpenAiKeyMeta,
): Promise<string> {
  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  await env.CACHE.put(kvKey(wsId), apiKey);
  if (meta && (meta.projectId || meta.organizationId)) {
    await env.CACHE.put(metaKey(wsId), JSON.stringify(meta));
  } else {
    await env.CACHE.delete(metaKey(wsId));
  }
  return wsId;
}

export async function clearWorkspaceOpenAiKey(
  env: Env,
  workspaceId?: string,
): Promise<void> {
  const wsId = workspaceId ?? (await ensureDefaultWorkspace(env.DB));
  await env.CACHE.delete(kvKey(wsId));
  await env.CACHE.delete(metaKey(wsId));
}

export async function hasWorkspaceOpenAiKey(env: Env, workspaceId?: string): Promise<boolean> {
  const key = await getWorkspaceOpenAiKey(env, workspaceId);
  return Boolean(key && key.length > 10);
}

export function hasPlatformOpenAiKey(env: Env): boolean {
  return Boolean(env.OPENAI_API_KEY?.trim());
}

/** Headers required for some sk-proj-* keys */
export function openAiRequestHeaders(
  apiKey: string,
  meta?: OpenAiKeyMeta,
  json = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
  };
  if (json) headers['Content-Type'] = 'application/json';
  if (meta?.organizationId?.trim()) {
    headers['OpenAI-Organization'] = meta.organizationId.trim();
  }
  if (meta?.projectId?.trim()) {
    headers['OpenAI-Project'] = meta.projectId.trim();
  }
  return headers;
}
