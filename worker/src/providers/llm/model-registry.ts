import type { AgentRole } from '@omc/shared';

export type ModelTier = 'premium' | 'standard' | 'economy';
export type LlmBackend = 'openai' | 'ai_gateway' | 'workers_ai';

export interface ModelSpec {
  id: string;
  backend: LlmBackend;
  tier: ModelTier;
  /** Relative cost 1–10 (higher = more expensive). */
  costScore: number;
  /** Relative quality 1–10. */
  qualityScore: number;
  maxTokensDefault: number;
}

/** Models with wide API access (no gpt-4o / gpt-4o-mini). Routed via AI Gateway as openai/{id}. */
export const OPENAI_MODELS: Record<ModelTier, ModelSpec> = {
  premium: {
    id: 'gpt-4-turbo',
    backend: 'openai',
    tier: 'premium',
    costScore: 8,
    qualityScore: 9,
    maxTokensDefault: 4096,
  },
  standard: {
    id: 'gpt-3.5-turbo',
    backend: 'openai',
    tier: 'standard',
    costScore: 3,
    qualityScore: 7,
    maxTokensDefault: 4096,
  },
  economy: {
    id: 'gpt-3.5-turbo',
    backend: 'openai',
    tier: 'economy',
    costScore: 2,
    qualityScore: 6,
    maxTokensDefault: 2048,
  },
};

/** Base tier per agent — balances quality vs cost. */
export const AGENT_BASE_TIER: Record<AgentRole, ModelTier> = {
  ceo: 'premium',
  orchestrator: 'premium',
  cto: 'premium',
  qa: 'premium',
  developer_head: 'standard',
  coo: 'standard',
  devops_head: 'standard',
  cmo: 'economy',
  marketing_team: 'economy',
  finance: 'economy',
};

export interface SelectionInput {
  agentRole?: AgentRole;
  promptText: string;
  priorOutputCount?: number;
  taskKind?: 'planning' | 'intake' | 'summary' | 'mvp_codegen' | 'production_codegen';
}

export interface SelectedModel {
  spec: ModelSpec;
  tier: ModelTier;
  reason: string;
}

/** Score 0–100 — higher means use a stronger model. */
export function computeComplexityScore(input: SelectionInput): number {
  const len = input.promptText.length;
  let score = 0;

  if (len > 12_000) score += 35;
  else if (len > 6_000) score += 22;
  else if (len > 2_500) score += 10;

  const priors = input.priorOutputCount ?? 0;
  if (priors >= 6) score += 20;
  else if (priors >= 3) score += 12;

  if (input.taskKind === 'intake') score = Math.min(score, 15);
  if (input.taskKind === 'summary') score = Math.min(score + 5, 40);

  if (input.agentRole) {
    const base = AGENT_BASE_TIER[input.agentRole];
    if (base === 'premium') score += 25;
    else if (base === 'standard') score += 12;
  }

  return Math.min(100, score);
}

function tierFromScore(score: number, baseTier: ModelTier): ModelTier {
  if (score >= 55 && baseTier !== 'premium') return 'premium';
  if (score >= 30 && baseTier === 'economy') return 'standard';
  if (score <= 12 && baseTier === 'premium') return 'standard';
  return baseTier;
}

export function selectModel(input: SelectionInput): SelectedModel {
  if (input.taskKind === 'mvp_codegen' || input.taskKind === 'production_codegen') {
    const spec = OPENAI_MODELS.premium;
    return {
      spec,
      tier: 'premium',
      reason: `${input.taskKind} → ${spec.id}`,
    };
  }

  const baseTier = input.agentRole
    ? AGENT_BASE_TIER[input.agentRole]
    : input.taskKind === 'intake'
      ? 'economy'
      : 'standard';

  const complexity = computeComplexityScore(input);
  const tier = tierFromScore(complexity, baseTier);
  const spec = OPENAI_MODELS[tier];

  const reason = input.agentRole
    ? `${input.agentRole}: base ${baseTier}, complexity ${complexity} → ${tier} (${spec.id})`
    : `${input.taskKind ?? 'task'}: complexity ${complexity} → ${tier} (${spec.id})`;

  return { spec, tier, reason };
}
