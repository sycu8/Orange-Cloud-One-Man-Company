import type { Env } from '../../env.js';
import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmProvider,
} from './types.js';
import { AppError } from '../../lib/errors.js';
import { isModelAccessError, openAiHttpError } from '../../lib/openai-errors.js';
import type { OpenAiKeyMeta } from '../../services/llm-keys.js';
import { openAiRequestHeaders } from '../../services/llm-keys.js';
import {
  gatewayChatCompletionsUrl,
  gatewayExtraHeaders,
  gatewayModelId,
  resolveAiGateway,
  type AiGatewayConfig,
} from '../../services/ai-gateway-config.js';

/** Tried in order when the primary model is unavailable on the user's project. */
const MODEL_FALLBACKS = ['gpt-3.5-turbo', 'gpt-4-turbo', 'gpt-4'] as const;

export class OpenAiProvider implements LlmProvider {
  readonly name: string;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly meta: OpenAiKeyMeta = {},
    private readonly gateway: AiGatewayConfig | null = null,
  ) {
    this.name = gateway ? 'openai_via_ai_gateway' : 'openai';
  }

  private completionsUrl(): string {
    if (this.gateway) {
      return gatewayChatCompletionsUrl(this.gateway);
    }
    return 'https://api.openai.com/v1/chat/completions';
  }

  private requestHeaders(json: boolean): Record<string, string> {
    const headers = openAiRequestHeaders(this.apiKey, this.meta, json);
    if (this.gateway) {
      return { ...headers, ...gatewayExtraHeaders(this.gateway) };
    }
    return headers;
  }

  private async completeWithModel(
    request: LlmCompletionRequest,
    modelId: string,
  ): Promise<LlmCompletionResult> {
    const bodyModel = this.gateway ? gatewayModelId(modelId) : modelId;

    const response = await fetch(this.completionsUrl(), {
      method: 'POST',
      headers: this.requestHeaders(true),
      body: JSON.stringify({
        model: bodyModel,
        messages: request.messages,
        temperature: request.temperature ?? 0.4,
        max_tokens: request.maxTokens ?? 4096,
        response_format: request.jsonMode ? { type: 'json_object' } : undefined,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw openAiHttpError(response.status, text);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      model?: string;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new AppError('OpenAI returned empty completion', 502, 'llm_empty');
    }

    return {
      content,
      model: data.model ?? modelId,
      provider: this.name,
      usage: {
        promptTokens: data.usage?.prompt_tokens,
        completionTokens: data.usage?.completion_tokens,
      },
    };
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    const primary = request.model ?? this.model;
    const candidates = [
      primary,
      ...MODEL_FALLBACKS.filter((m) => m !== primary),
    ];

    let lastError: unknown;
    for (const modelId of candidates) {
      try {
        return await this.completeWithModel(request, modelId);
      } catch (error) {
        lastError = error;
        if (!isModelAccessError(error)) {
          throw error;
        }
      }
    }
    throw lastError;
  }
}

export function createOpenAiProvider(
  env: Env,
  apiKeyOverride?: string,
  meta?: OpenAiKeyMeta,
): OpenAiProvider {
  const apiKey = apiKeyOverride ?? env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new AppError(
      'OpenAI is not connected. Add your API key in Settings or set OPENAI_API_KEY via wrangler secret.',
      503,
      'missing_openai_key',
    );
  }
  const gateway = resolveAiGateway(env);
  return new OpenAiProvider(apiKey, env.OPENAI_MODEL, meta ?? {}, gateway);
}
