import { z } from 'zod';
import { AGENT_ROLES } from '../constants/agents.js';

export const agentRoleSchema = z.enum(AGENT_ROLES);

export const agentRunStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'failed',
]);

export const agentMessageSchema = z.object({
  id: z.string().uuid(),
  runId: z.string().uuid(),
  role: agentRoleSchema,
  direction: z.enum(['system', 'assistant', 'tool']),
  content: z.string(),
  metadata: z.record(z.unknown()).optional(),
  createdAt: z.string().datetime(),
});

export const agentRunSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  status: agentRunStatusSchema,
  currentStep: agentRoleSchema.nullable(),
  error: z.string().nullable(),
  startedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export type AgentRun = z.infer<typeof agentRunSchema>;
export type AgentMessage = z.infer<typeof agentMessageSchema>;
