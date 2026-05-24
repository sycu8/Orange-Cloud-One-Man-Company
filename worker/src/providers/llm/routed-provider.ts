import type { AgentRole } from '@omc/shared';
import type { Env } from '../../env.js';
import type { OpenAiKeyMeta } from '../../services/llm-keys.js';
import { createOpenAiProvider } from './openai.js';
import { selectModel, type SelectionInput } from './model-registry.js';
import type { LlmCompletionRequest, LlmCompletionResult, LlmProvider } from './types.js';

export interface RoutedProviderOptions {
  apiKey: string;
  env: Env;
  meta?: OpenAiKeyMeta;
}

/**
 * Picks OpenAI model per request from agent role + prompt complexity (performance/price).
 * Phase 10: branch to AiGatewayProvider using same ModelSpec.id.
 */
export class RoutedLlmProvider implements LlmProvider {
  readonly name = 'routed';

  private readonly openai: ReturnType<typeof createOpenAiProvider>;

  constructor(private readonly options: RoutedProviderOptions) {
    this.openai = createOpenAiProvider(options.env, options.apiKey, options.meta);
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletionResult> {
    const promptText = request.messages.map((m) => m.content).join('\n');
    const selection = selectModel({
      agentRole: request.agentRole,
      promptText,
      priorOutputCount: request.priorOutputCount,
      taskKind: request.taskKind,
    });

    const result = await this.openai.complete({
      ...request,
      model: selection.spec.id,
      maxTokens: request.maxTokens ?? selection.spec.maxTokensDefault,
    });

    return {
      ...result,
      model: selection.spec.id,
      provider: `openai/${selection.tier}`,
      selectionReason: selection.reason,
    };
  }
}

export function createRoutedLlmProvider(
  env: Env,
  apiKey: string,
  meta?: OpenAiKeyMeta,
): RoutedLlmProvider {
  return new RoutedLlmProvider({ apiKey, env, meta });
}

export function selectModelForAgent(
  role: AgentRole,
  promptText: string,
  priorOutputCount: number,
) {
  return selectModel({ agentRole: role, promptText, priorOutputCount, taskKind: 'planning' });
}
