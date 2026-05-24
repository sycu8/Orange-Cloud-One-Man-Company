import { z } from 'zod';

export const artifactTypeSchema = z.enum([
  'product_brief',
  'prd',
  'mvp_scope',
  'technical_architecture',
  'database_schema',
  'sprint_plan',
  'timeline',
  'phased_roadmap',
  'backlog',
  'deployment_plan',
  'launch_plan',
  'risks_assumptions',
  'execution_plan',
  'cloudflare_checklist',
]);

export type ArtifactType = z.infer<typeof artifactTypeSchema>;

export const artifactSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  runId: z.string().uuid().nullable(),
  type: artifactTypeSchema,
  title: z.string(),
  contentMarkdown: z.string(),
  version: z.number().int().positive(),
  createdAt: z.string().datetime(),
});

export type Artifact = z.infer<typeof artifactSchema>;
