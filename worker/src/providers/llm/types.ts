export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

import type { AgentRole } from '@omc/shared';

export interface LlmCompletionRequest {
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  /** Override auto-routing */
  model?: string;
  agentRole?: AgentRole;
  priorOutputCount?: number;
  taskKind?: 'planning' | 'intake' | 'summary' | 'mvp_codegen' | 'production_codegen';
}

export interface LlmCompletionResult {
  content: string;
  model: string;
  provider: string;
  selectionReason?: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
  };
}

export interface LlmProvider {
  readonly name: string;
  complete(request: LlmCompletionRequest): Promise<LlmCompletionResult>;
}
