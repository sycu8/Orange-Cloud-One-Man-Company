import { Hono } from 'hono';
import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import * as artifactsDb from '../db/artifacts.js';
import * as projectsDb from '../db/projects.js';
import { getWorkspaceOpenAiKey, getWorkspaceOpenAiMeta } from '../services/llm-keys.js';
import { createRoutedLlmProvider } from '../providers/llm/routed-provider.js';

const FRIENDLY_SECTIONS: Record<string, string> = {
  product_brief: 'Big picture',
  prd: 'What to build',
  mvp_scope: 'Start small (MVP)',
  execution_plan: 'Your action plan',
  phased_roadmap: 'Roadmap',
  timeline: 'Timeline',
  backlog: 'Task list',
  sprint_plan: 'This sprint',
  launch_plan: 'Launch & marketing',
  deployment_plan: 'How to ship',
  cloudflare_checklist: 'Cloud checklist',
  risks_assumptions: 'Risks to watch',
  technical_architecture: 'Tech overview',
};

export const summaryRoutes = new Hono<{ Bindings: Env }>();

summaryRoutes.get('/:id/summary', async (c) => {
  const projectId = c.req.param('id');
  const project = await projectsDb.getProject(c.env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  const artifacts = await artifactsDb.listArtifacts(c.env.DB, projectId);

  if (artifacts.length === 0) {
    return c.json({
      headline: 'Your plan is being prepared',
      summary: 'Run AI planning to get a simple summary here.',
      nextActions: [] as string[],
      sections: [] as { label: string; excerpt: string }[],
    });
  }

  const apiKey = await getWorkspaceOpenAiKey(c.env, project.workspace_id);
  if (!apiKey) {
    const sections = artifacts.map((a) => ({
      label: FRIENDLY_SECTIONS[a.type] ?? a.title,
      excerpt: a.content_markdown.slice(0, 280) + (a.content_markdown.length > 280 ? '…' : ''),
    }));
    return c.json({
      headline: project.name,
      summary: sections[0]?.excerpt ?? 'Plan ready — connect GPT for a smarter summary.',
      nextActions: ['Review your roadmap', 'Pick 3 tasks for this week', 'Share with a co-founder'],
      sections,
    });
  }

  const bundle = artifacts
    .map((a) => `### ${FRIENDLY_SECTIONS[a.type] ?? a.type}\n${a.content_markdown.slice(0, 2500)}`)
    .join('\n\n');

  const sections = artifacts.map((a) => ({
    label: FRIENDLY_SECTIONS[a.type] ?? a.title,
    excerpt: a.content_markdown.slice(0, 200) + '…',
  }));

  let parsed: { headline: string; summary: string; nextActions: string[] };
  try {
    const meta = await getWorkspaceOpenAiMeta(c.env, project.workspace_id);
    const llm = createRoutedLlmProvider(c.env, apiKey, meta);
    const result = await llm.complete({
      messages: [
        {
          role: 'system',
          content: `You write for non-technical founders. Output JSON only:
{"headline":"one exciting line","summary":"2-3 short paragraphs plain English","nextActions":["3-5 concrete next steps"]}`,
        },
        { role: 'user', content: `Project: ${project.name}\n\n${bundle}` },
      ],
      jsonMode: true,
      taskKind: 'summary',
      temperature: 0.3,
      maxTokens: 900,
    });

    try {
      parsed = JSON.parse(result.content) as typeof parsed;
    } catch {
      parsed = {
        headline: project.name,
        summary: result.content.slice(0, 500),
        nextActions: ['Open each tab below', 'Export your plan', 'Start the first task'],
      };
    }
  } catch {
    return c.json({
      headline: project.name,
      summary:
        sections[0]?.excerpt ??
        'Your plan is ready. Reconnect GPT in Settings for a smarter summary.',
      nextActions: ['Review your roadmap', 'Pick 3 tasks for this week', 'Reconnect GPT in Settings'],
      sections,
    });
  }

  return c.json({ ...parsed, sections });
});
