import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import {
  clearWorkspaceOpenAiKey,
  getWorkspaceOpenAiKey,
  getWorkspaceOpenAiMeta,
  hasPlatformOpenAiKey,
  hasWorkspaceOpenAiKey,
  setWorkspaceOpenAiKey,
  type OpenAiKeyMeta,
} from '../services/llm-keys.js';
import { createOpenAiProvider } from '../providers/llm/openai.js';
import { isVerificationOptionalError, verifyOpenAiKey } from '../services/verify-openai.js';
import {
  getCloudflareApiToken,
  hasPlatformCloudflareToken,
  setCloudflareApiToken,
} from '../services/cloudflare-keys.js';
import {
  clearWorkspaceCursorApiKey,
  getWorkspaceCursorApiKey,
  hasPlatformCursorApiKey,
  hasWorkspaceCursorApiKey,
  setWorkspaceCursorApiKey,
} from '../services/cursor-keys.js';
import { verifyCursorApiKey } from '../services/cursor-agent.js';
import { resolveAiGateway } from '../services/ai-gateway-config.js';

const connectSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(20, 'API key looks too short')
    .refine(
      (k) => k.startsWith('sk-'),
      'Key must start with sk- (from platform.openai.com/api-keys)',
    ),
  projectId: z.string().trim().optional(),
  organizationId: z.string().trim().optional(),
  skipVerify: z.boolean().optional(),
});

function llmErrorResponse(
  c: { json: (data: unknown, status?: number) => Response },
  error: unknown,
  extra?: Record<string, unknown>,
) {
  if (error instanceof AppError) {
    const payload: Record<string, unknown> = {
      error: error.message,
      code: error.code,
      ...extra,
    };
    if (isVerificationOptionalError(error)) {
      payload.canSaveUnverified = true;
    }
    return c.json(payload, error.status);
  }
  console.error('LLM settings error', error);
  return c.json({ error: 'Could not save GPT settings. Try again.' }, 500);
}

function metaFromBody(data: {
  projectId?: string;
  organizationId?: string;
}): OpenAiKeyMeta | undefined {
  const projectId = data.projectId?.trim();
  const organizationId = data.organizationId?.trim();
  if (!projectId && !organizationId) return undefined;
  return { projectId, organizationId };
}

export const settingsRoutes = new Hono<{ Bindings: Env }>();

settingsRoutes.get('/llm', async (c) => {
  const wsId = await import('../db/projects.js').then((m) => m.ensureDefaultWorkspace(c.env.DB));
  const kvKey = await c.env.CACHE.get(`openai:${wsId}`);
  const connected = await hasWorkspaceOpenAiKey(c.env);
  const source = hasPlatformOpenAiKey(c.env)
    ? 'platform'
    : kvKey
      ? 'workspace'
      : 'none';
  const meta = await getWorkspaceOpenAiMeta(c.env, wsId);

  let keyValid = false;
  if (connected) {
    const key = await getWorkspaceOpenAiKey(c.env, wsId);
    if (key) {
      try {
        await verifyOpenAiKey(key, meta, c.env);
        keyValid = true;
      } catch {
        keyValid = false;
      }
    }
  }

  const gateway = resolveAiGateway(c.env);
  return c.json({
    provider: c.env.DEFAULT_LLM_PROVIDER,
    model: c.env.OPENAI_MODEL,
    connected,
    keyValid,
    source,
    projectId: meta.projectId ?? null,
    organizationId: meta.organizationId ?? null,
    aiGateway: Boolean(gateway),
    aiGatewayId: gateway?.gatewayId ?? null,
  });
});

settingsRoutes.post('/llm', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  const parsed = connectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid API key format' },
      400,
    );
  }

  const meta = metaFromBody(parsed.data);

  if (parsed.data.skipVerify) {
    await setWorkspaceOpenAiKey(c.env, parsed.data.apiKey, undefined, meta);
    return c.json({
      connected: true,
      keyValid: false,
      model: c.env.OPENAI_MODEL,
      warning:
        'Key saved without OpenAI test. Use Test below, or add Project ID if you use a project-scoped key (sk-proj-…).',
    });
  }

  try {
    await verifyOpenAiKey(parsed.data.apiKey, meta, c.env);
    await setWorkspaceOpenAiKey(c.env, parsed.data.apiKey, undefined, meta);
    return c.json({ connected: true, keyValid: true, model: c.env.OPENAI_MODEL });
  } catch (e) {
    return llmErrorResponse(c, e);
  }
});

settingsRoutes.post('/llm/test', async (c) => {
  const wsId = await import('../db/projects.js').then((m) => m.ensureDefaultWorkspace(c.env.DB));
  const key = await getWorkspaceOpenAiKey(c.env, wsId);
  if (!key) {
    return c.json({ error: 'No OpenAI key configured', code: 'missing_openai_key' }, 400);
  }
  const meta = await getWorkspaceOpenAiMeta(c.env, wsId);
  try {
    const provider = createOpenAiProvider(c.env, key, meta);
    const result = await provider.complete({
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      maxTokens: 8,
      temperature: 0,
      model: c.env.OPENAI_MODEL,
    });
    return c.json({ ok: true, model: result.model });
  } catch (e) {
    return llmErrorResponse(c, e);
  }
});

settingsRoutes.delete('/llm', async (c) => {
  await clearWorkspaceOpenAiKey(c.env);
  const stillConnected = await hasWorkspaceOpenAiKey(c.env);
  return c.json({
    connected: stillConnected,
    ...(hasPlatformOpenAiKey(c.env)
      ? {
          warning:
            'Worker secret OPENAI_API_KEY remains active (platform). Cleared UI/KV override only.',
        }
      : {}),
  });
});

const cfSchema = z.object({
  apiToken: z.string().trim().min(20),
  accountId: z.string().optional(),
});

settingsRoutes.get('/cloudflare', async (c) => {
  const token = await getCloudflareApiToken(c.env);
  return c.json({
    connected: Boolean(token),
    source: hasPlatformCloudflareToken(c.env) ? 'platform' : token ? 'workspace' : 'none',
    accountId: c.env.CLOUDFLARE_ACCOUNT_ID ?? 'REPLACE_WITH_CLOUDFLARE_ACCOUNT_ID',
  });
});

settingsRoutes.post('/cloudflare', async (c) => {
  const body = await c.req.json();
  const parsed = cfSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('Invalid Cloudflare API token', 400);
  }

  const verify = await fetch('https://api.cloudflare.com/client/v4/user/tokens/verify', {
    headers: { Authorization: `Bearer ${parsed.data.apiToken}` },
  });
  if (!verify.ok) {
    throw new AppError('Cloudflare rejected this token', 401);
  }

  await setCloudflareApiToken(c.env, parsed.data.apiToken);
  return c.json({ connected: true });
});

const cursorSchema = z.object({
  apiKey: z.string().trim().min(20, 'API key looks too short'),
});

settingsRoutes.get('/cursor', async (c) => {
  const wsId = await import('../db/projects.js').then((m) => m.ensureDefaultWorkspace(c.env.DB));
  const kvKey = await c.env.CACHE.get(`cursor:${wsId}`);
  const connected = await hasWorkspaceCursorApiKey(c.env);
  const source = hasPlatformCursorApiKey(c.env) ? 'platform' : kvKey ? 'workspace' : 'none';

  let keyValid = false;
  if (connected) {
    const key = await getWorkspaceCursorApiKey(c.env, wsId);
    if (key) {
      try {
        keyValid = await verifyCursorApiKey(key);
      } catch {
        keyValid = false;
      }
    }
  }

  return c.json({ connected, keyValid, source });
});

settingsRoutes.post('/cursor', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  const parsed = cursorSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid API key format' },
      400,
    );
  }

  const keyValid = await verifyCursorApiKey(parsed.data.apiKey);
  if (!keyValid) {
    return c.json(
      { error: 'Cursor rejected this API key', code: 'cursor_key_invalid' },
      401,
    );
  }

  await setWorkspaceCursorApiKey(c.env, parsed.data.apiKey);
  return c.json({ connected: true, keyValid: true });
});

settingsRoutes.delete('/cursor', async (c) => {
  await clearWorkspaceCursorApiKey(c.env);
  const stillConnected = await hasWorkspaceCursorApiKey(c.env);
  return c.json({
    connected: stillConnected,
    ...(hasPlatformCursorApiKey(c.env)
      ? {
          warning:
            'Worker secret CURSOR_API_KEY remains active (platform). Cleared UI/KV override only.',
        }
      : {}),
  });
});
