import { z } from 'zod';
import { founderInputSchema } from './founder-input.js';

export const projectStatusSchema = z.enum([
  'draft',
  'planning',
  'completed',
  'failed',
]);

export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const createProjectSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  name: z.string().min(3).max(200),
  founderInput: founderInputSchema,
});

export const projectSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  name: z.string(),
  status: projectStatusSchema,
  founderInput: founderInputSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type CreateProjectRequest = z.infer<typeof createProjectSchema>;
export type Project = z.infer<typeof projectSchema>;
