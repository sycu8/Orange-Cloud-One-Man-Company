import type { Env } from '../../env.js';
import type {
  LlmCompletionRequest,
  LlmCompletionResult,
  LlmProvider,
} from './types.js';
import { AppError } from '../../lib/errors.js';

const DEFAULT_MODEL = '@cf/meta/llama-3.1-8b-instruct';

export class WorkersAiProvider implements LlmProvider {
  readonly name = 'workers_ai';

  constructor(private readonly ai: Ai) {}

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    const prompt = request.messages
      .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
      .join('\n\n');

    const result = await this.ai.run(DEFAULT_MODEL, {
      prompt,
      max_tokens: request.maxTokens ?? 2048,
      temperature: request.temperature ?? 0.4,
    });

    const content =
      typeof result === 'object' && result !== null && 'response' in result
        ? String((result as { response?: string }).response ?? '')
        : String(result);

    if (!content.trim()) {
      throw new AppError('Workers AI returned empty completion', 502, 'llm_empty');
    }

    return {
      content,
      model: DEFAULT_MODEL,
      provider: this.name,
    };
  }
}

export function createWorkersAiProvider(env: Env & { AI?: Ai }): WorkersAiProvider {
  if (!env.AI) {
    throw new AppError('Workers AI binding is not configured', 503, 'missing_ai_binding');
  }
  return new WorkersAiProvider(env.AI);
}
