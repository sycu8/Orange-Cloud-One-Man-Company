import { z } from 'zod';
import type { AgentRole } from '@omc/shared';
import type { LlmProvider } from '../providers/llm/types.js';
import type { AgentContext } from './contracts.js';

const executionPlanSchema = z.object({
  mvpNorthStar: z.string(),
  shipInDays: z.number().int().positive(),
  teamConsensus: z.string(),
  tasks: z.array(
    z.object({
      title: z.string(),
      owner: z.string(),
      priority: z.enum(['low', 'medium', 'high', 'critical']),
      estimateDays: z.number().optional(),
      description: z.string().optional(),
    }),
  ),
  deploySteps: z.array(z.string()),
});

export type ExecutionPlan = z.infer<typeof executionPlanSchema>;

export async function runSynthesisStep(
  llm: LlmProvider,
  ctx: AgentContext,
): Promise<{
  role: AgentRole;
  content: string;
  plan: ExecutionPlan;
  model: string;
  provider: string;
}> {
  const bundle = Object.entries(ctx.priorOutputs)
    .map(([r, t]) => `## ${r}\n${t}`)
    .join('\n\n');

  const result = await llm.complete({
    messages: [
      {
        role: 'system',
        content: `You are Chief of Staff for a lean company. Output VALID JSON only:
{
  "mvpNorthStar": "one sentence",
  "shipInDays": 14,
  "teamConsensus": "2-3 sentences plain English",
  "tasks": [{"title":"...","owner":"dev|devops|cmo|ceo","priority":"high|medium|low|critical","estimateDays":2,"description":"..."}],
  "deploySteps": ["step 1", "step 2"]
}
Rules: max 12 tasks, all MVP-focused, prefer Cloudflare stack, ship fast.`,
      },
      {
        role: 'user',
        content: `Project: ${ctx.projectName}\n\n${bundle}`,
      },
    ],
    jsonMode: true,
    agentRole: 'orchestrator',
    taskKind: 'planning',
    temperature: 0.25,
    maxTokens: 3000,
  });

  let raw: unknown;
  try {
    const cleaned = result.content.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    raw = JSON.parse(cleaned);
  } catch {
    throw new Error('Orchestrator failed to produce execution JSON');
  }

  const plan = executionPlanSchema.parse(raw);

  const markdown = [
    `# Execution plan — ${ctx.projectName}`,
    '',
    `**North star:** ${plan.mvpNorthStar}`,
    '',
    `**Ship target:** ${plan.shipInDays} days`,
    '',
    `## Team consensus`,
    plan.teamConsensus,
    '',
    `## MVP tasks (${plan.tasks.length})`,
    ...plan.tasks.map(
      (t, i) =>
        `${i + 1}. **[${t.priority}]** ${t.title} _(${t.owner}, ~${t.estimateDays ?? '?'}d)_\n   ${t.description ?? ''}`,
    ),
    '',
    `## Cloudflare deploy steps`,
    ...plan.deploySteps.map((s, i) => `${i + 1}. ${s}`),
  ].join('\n');

  return {
    role: 'orchestrator',
    content: markdown,
    plan,
    model: result.model,
    provider: result.provider,
  };
}
