import type { Env } from '../../env.js';
import { AppError } from '../../lib/errors.js';
import { createOpenAiProvider } from './openai.js';
import { createWorkersAiProvider } from './workers-ai.js';
import type { LlmProvider } from './types.js';

export function createLlmProvider(env: Env, options?: { apiKey?: string }): LlmProvider {
  const provider = env.DEFAULT_LLM_PROVIDER?.toLowerCase() ?? 'openai';

  switch (provider) {
    case 'openai':
      return createOpenAiProvider(env, options?.apiKey);
    case 'workers_ai':
      return createWorkersAiProvider(env as Env & { AI?: Ai });
    default:
      throw new AppError(`Unknown LLM provider: ${provider}`, 500, 'invalid_provider');
  }
}
