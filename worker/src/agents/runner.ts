import type { AgentRole, FounderInput } from '@omc/shared';
import type { LlmProvider } from '../providers/llm/types.js';
import { AGENT_CONTRACTS } from './contracts.js';
import type { AgentContext } from './contracts.js';

function buildUserPrompt(ctx: AgentContext, role: AgentRole): string {
  const contract = AGENT_CONTRACTS[role];
  const prior = Object.entries(ctx.priorOutputs)
    .map(([r, content]) => `## ${r.toUpperCase()}\n${content}`)
    .join('\n\n');

  return [
    `# Project: ${ctx.projectName}`,
    '## Founder inputs',
    JSON.stringify(ctx.founderInput, null, 2),
    prior ? '## Prior agent outputs\n' + prior : '',
    `## Your task`,
    `Produce output for role: ${role}. Artifact types: ${contract.outputArtifactTypes.join(', ')}.`,
    'Respond in markdown only.',
  ].join('\n\n');
}

export async function runAgentStep(
  llm: LlmProvider,
  role: AgentRole,
  ctx: AgentContext,
): Promise<{ role: AgentRole; content: string; model: string; provider: string }> {
  const contract = AGENT_CONTRACTS[role];
  const userPrompt = buildUserPrompt(ctx, role);
  const priorCount = Object.keys(ctx.priorOutputs).length;

  const result = await llm.complete({
    messages: [
      { role: 'system', content: contract.systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.35,
    agentRole: role,
    priorOutputCount: priorCount,
    taskKind: 'planning',
  });

  const validation = contract.validate(result.content);
  if (!validation.ok) {
    throw new Error(`Agent ${role} validation failed: ${validation.reason}`);
  }

  return {
    role,
    content: result.content,
    model: result.model,
    provider: result.provider,
  };
}

export function buildAgentContext(
  projectName: string,
  founderInput: FounderInput,
  priorOutputs: Partial<Record<AgentRole, string>>,
): AgentContext {
  return { projectName, founderInput, priorOutputs };
}
