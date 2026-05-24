import { AppError } from '../lib/errors.js';
import { openAiHttpError } from '../lib/openai-errors.js';
import type { OpenAiKeyMeta } from './llm-keys.js';
import { openAiRequestHeaders } from './llm-keys.js';
import {
  gatewayChatCompletionsUrl,
  gatewayExtraHeaders,
  gatewayModelId,
  resolveAiGateway,
  type AiGatewayConfig,
} from './ai-gateway-config.js';
import type { Env } from '../env.js';

const VERIFY_MODELS = ['gpt-3.5-turbo', 'gpt-4-turbo', 'gpt-4'] as const;

export interface VerifyOpenAiResult {
  ok: boolean;
  method?: string;
}

async function tryChat(
  apiKey: string,
  meta: OpenAiKeyMeta,
  gateway: AiGatewayConfig | null,
  model: string,
): Promise<boolean> {
  const url = gateway
    ? gatewayChatCompletionsUrl(gateway)
    : 'https://api.openai.com/v1/chat/completions';
  const bodyModel = gateway ? gatewayModelId(model) : model;

  const headers = {
    ...openAiRequestHeaders(apiKey, meta, true),
    ...(gateway ? gatewayExtraHeaders(gateway) : {}),
  };

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: bodyModel,
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      max_tokens: 5,
      temperature: 0,
    }),
  });

  return res.ok;
}

export async function verifyOpenAiKey(
  apiKey: string,
  meta?: OpenAiKeyMeta,
  env?: Env,
): Promise<VerifyOpenAiResult> {
  const gateway = env ? resolveAiGateway(env) : null;

  // When using AI Gateway, verify via chat only (avoids direct api.openai.com).
  if (gateway) {
    for (const model of VERIFY_MODELS) {
      if (await tryChat(apiKey, meta ?? {}, gateway, model)) {
        return { ok: true, method: `ai_gateway:chat:${model}` };
      }
    }
    const res = await fetch(gatewayChatCompletionsUrl(gateway), {
      method: 'POST',
      headers: {
        ...openAiRequestHeaders(apiKey, meta ?? {}, true),
        ...gatewayExtraHeaders(gateway),
      },
      body: JSON.stringify({
        model: gatewayModelId('gpt-3.5-turbo'),
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
        max_tokens: 5,
        temperature: 0,
      }),
    });
    const body = await res.text();
    throw openAiHttpError(res.status, body);
  }

  const headers = openAiRequestHeaders(apiKey, meta, false);
  const modelsRes = await fetch('https://api.openai.com/v1/models', { headers });
  if (modelsRes.ok) {
    return { ok: true, method: 'models' };
  }

  const modelsBody = await modelsRes.text();
  if (modelsRes.status === 401) {
    throw openAiHttpError(401, modelsBody);
  }

  for (const model of VERIFY_MODELS) {
    if (await tryChat(apiKey, meta ?? {}, null, model)) {
      return { ok: true, method: `chat:${model}` };
    }
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: openAiRequestHeaders(apiKey, meta ?? {}, true),
    body: JSON.stringify({
      model: 'gpt-3.5-turbo',
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      max_tokens: 5,
      temperature: 0,
    }),
  });
  const body = await res.text();
  throw openAiHttpError(res.status, body);
}

export function isVerificationOptionalError(error: unknown): boolean {
  if (!(error instanceof AppError)) return false;
  return error.status === 403 || error.code === 'openai_forbidden' || error.code === 'openai_billing';
}
