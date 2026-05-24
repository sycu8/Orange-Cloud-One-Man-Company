import type { AgentRole } from '@omc/shared';
import type { LlmProvider } from '../providers/llm/types.js';
import type { AgentContext } from './contracts.js';
import { LEAN_AGENT_LABELS } from './company-pipeline.js';

const DEBATE_ROLES: AgentRole[] = ['cto', 'coo', 'developer_head', 'qa', 'finance'];

export function isDebateRole(role: AgentRole): boolean {
  return DEBATE_ROLES.includes(role);
}

function buildDebatePrompt(role: AgentRole, ctx: AgentContext): string {
  const positions = Object.entries(ctx.priorOutputs)
    .filter(([r]) => r !== role)
    .map(([r, text]) => `### ${LEAN_AGENT_LABELS[r as AgentRole] ?? r}\n${text}`)
    .join('\n\n');

  return [
    `# War room — ${LEAN_AGENT_LABELS[role]}`,
    `Project: ${ctx.projectName}`,
    '## Founder inputs',
    JSON.stringify(ctx.founderInput, null, 2),
    '## Team positions so far',
    positions || '(CEO brief only)',
    '## Your job (DEBATE mode)',
    'You are in a LEAN startup that ships MVP in weeks, not months.',
    '1. State your position (2-4 sentences)',
    '2. Challenge at least 2 other roles — be specific, constructive',
    '3. Propose what to CUT to ship faster',
    '4. One "must ship this week" recommendation',
    'Respond in markdown. Be direct. No fluff.',
  ].join('\n\n');
}

export async function runDebateStep(
  llm: LlmProvider,
  role: AgentRole,
  ctx: AgentContext,
): Promise<{ role: AgentRole; content: string; model: string; provider: string }> {
  const result = await llm.complete({
    messages: [
      {
        role: 'system',
        content: `You are the ${LEAN_AGENT_LABELS[role]} in a fast-moving one-person company. Debate to reach a shippable MVP on Cloudflare.`,
      },
      { role: 'user', content: buildDebatePrompt(role, ctx) },
    ],
    temperature: 0.45,
    agentRole: role,
    priorOutputCount: Object.keys(ctx.priorOutputs).length,
    taskKind: 'planning',
    maxTokens: 2500,
  });

  if (result.content.trim().length < 120) {
    throw new Error(`Debate output from ${role} too short`);
  }

  return {
    role,
    content: result.content,
    model: result.model,
    provider: result.provider,
  };
}
