import { Hono } from 'hono';
import { createProjectSchema, founderInputSchema } from '@omc/shared';
import type { Env } from '../env.js';
import * as projectsDb from '../db/projects.js';
import * as artifactsDb from '../db/artifacts.js';
import * as artifactStore from '../services/artifact-store.js';
import { companyFolderPrefix, readManifest, initCompanyFolder } from '../services/project-folder.js';
import * as agentRunsDb from '../db/agent-runs.js';
import { startPlanningRun } from '../orchestration/planning-service.js';
import { queueDeployAllMvps } from '../services/deploy-all-mvps.js';
import * as deploymentsDb from '../db/deployments.js';
import * as tasksDb from '../db/tasks.js';
import { AppError } from '../lib/errors.js';
import { summaryRoutes } from './summary.js';
import { LEAN_AGENT_LABELS } from '../agents/company-pipeline.js';
import { deleteProjectResources } from '../services/delete-project.js';
import {
  completeCursorDeploy,
  getCursorDeployStatus,
  prepareCursorDeploy,
  launchCursorDeploy,
} from '../services/cursor-deploy.js';

export const projectRoutes = new Hono<{ Bindings: Env }>();
projectRoutes.route('/', summaryRoutes);

function mapProject(row: projectsDb.ProjectRow) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    status: row.status,
    founderInput: founderInputSchema.parse(JSON.parse(row.founder_input_json)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function enrichProject(
  db: D1Database,
  row: projectsDb.ProjectRow,
) {
  const base = mapProject(row);
  const artifacts = await artifactsDb.listArtifacts(db, row.id);
  const mvpDeployment = await deploymentsDb.getMvpDeployment(db, row.id);
  const prodDeployment = await deploymentsDb.getProductionAppDeployment(db, row.id);
  const readyForMvpDeploy = artifacts.some((a) =>
    ['mvp_scope', 'prd', 'product_brief'].includes(a.type),
  );
  const readyForProductionDeploy = artifacts.length > 0 && readyForMvpDeploy;
  return {
    ...base,
    artifactFolder: companyFolderPrefix(row.id),
    artifactCount: artifacts.length,
    readyForMvpDeploy,
    readyForProductionDeploy,
    mvpUrl: mvpDeployment?.workersDevUrl ?? null,
    mvpDeployedAt: mvpDeployment?.deployedAt ?? null,
    productionUrl: prodDeployment?.workersDevUrl ?? null,
    productionDeployedAt: prodDeployment?.deployedAt ?? null,
    productionApiPaths: prodDeployment?.apiPaths ?? null,
  };
}

projectRoutes.get('/', async (c) => {
  const rows = await projectsDb.listProjects(c.env.DB);
  const projects = await Promise.all(rows.map((row) => enrichProject(c.env.DB, row)));
  return c.json({ projects });
});

projectRoutes.post('/deploy-all-mvps', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    requireArtifacts?: boolean;
    requirePlanningArtifacts?: boolean;
  };
  const result = await queueDeployAllMvps(c.env, {
    requireArtifacts: body.requireArtifacts,
    requirePlanningArtifacts: body.requirePlanningArtifacts,
  });
  return c.json(
    {
      ok: true,
      status: 'queued',
      queuedCount: result.queued.length,
      skippedCount: result.skipped.length,
      ...result,
    },
    202,
  );
});

projectRoutes.post('/', async (c) => {
  const body = await c.req.json();
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(parsed.error.message, 400, 'validation_error');
  }

  const row = await projectsDb.createProject(c.env.DB, {
    workspaceId: parsed.data.workspaceId,
    name: parsed.data.name,
    founderInput: parsed.data.founderInput,
  });

  await initCompanyFolder(c.env, {
    projectId: row.id,
    projectName: row.name,
    founderInput: parsed.data.founderInput,
  });

  return c.json({ project: { ...mapProject(row), artifactFolder: companyFolderPrefix(row.id) } }, 201);
});

projectRoutes.get('/:id', async (c) => {
  const row = await projectsDb.getProject(c.env.DB, c.req.param('id'));
  if (!row) throw new AppError('Project not found', 404);
  return c.json({ project: await enrichProject(c.env.DB, row) });
});

projectRoutes.delete('/:id', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const body = (await c.req.json().catch(() => null)) as { confirmName?: unknown } | null;
  if (!body || typeof body.confirmName !== 'string') {
    throw new AppError('confirmName is required', 400, 'validation_error');
  }
  if (body.confirmName.trim() !== row.name.trim()) {
    throw new AppError('Company name does not match', 400, 'name_mismatch');
  }

  const result = await deleteProjectResources(c.env, row);
  return c.json({ ok: true, ...result });
});

projectRoutes.get('/:id/artifacts', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const artifacts = await artifactsDb.listArtifacts(c.env.DB, projectId);
  return c.json({
    artifacts: artifacts.map((a) => ({
      id: a.id,
      projectId: a.project_id,
      runId: a.run_id,
      type: a.type,
      title: a.title,
      contentMarkdown: a.content_markdown,
      version: a.version,
      createdAt: a.created_at,
    })),
  });
});

projectRoutes.get('/:id/artifacts/export', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const artifacts = await artifactsDb.listArtifacts(c.env.DB, projectId);
  const markdown = [
    `# ${row.name} — Export`,
    '',
    ...artifacts.flatMap((a) => [
      `---`,
      `## ${a.title}`,
      '',
      a.content_markdown,
      '',
    ]),
  ].join('\n');

  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${row.name.replace(/\s+/g, '-')}-export.md"`,
    },
  });
});

projectRoutes.post('/:id/sync-folder', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const result = await artifactStore.syncCompanyFolderFromDatabase(c.env, projectId);
  const manifest = await readManifest(c.env, projectId);
  return c.json({ ok: true, ...result, manifest });
});

projectRoutes.get('/:id/folder', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  await artifactStore.ensureCompanyFolder(c.env, projectId);
  const manifest = await readManifest(c.env, projectId);
  const artifacts = await artifactStore.loadCompanyArtifactsForDeploy(c.env, projectId);

  return c.json({
    folder: companyFolderPrefix(projectId),
    manifest,
    artifactCount: artifacts.artifacts.length,
    artifacts: artifacts.artifacts.map((a) => ({
      type: a.type,
      title: a.title,
      version: a.version,
      r2Key: a.r2Key,
    })),
  });
});

projectRoutes.post('/:id/plan', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    autoDeploy?: boolean;
    deployEngine?: 'llm' | 'cursor';
  };
  const runId = await startPlanningRun(
    c.env,
    projectId,
    Boolean(body.autoDeploy),
    body.deployEngine === 'cursor' ? 'cursor' : 'llm',
  );
  return c.json(
    {
      runId,
      status: 'queued',
      mode: 'company_run',
      deployEngine: body.deployEngine === 'cursor' ? 'cursor' : 'llm',
    },
    202,
  );
});

projectRoutes.get('/:id/cursor-deploy', async (c) => {
  const projectId = c.req.param('id');
  const status = await getCursorDeployStatus(c.env, projectId);
  return c.json(status);
});

projectRoutes.post('/:id/cursor-deploy/prepare', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const body = (await c.req.json().catch(() => ({}))) as { mode?: 'mvp' | 'production' };
  const origin = c.req.header('Origin');
  const apiBase =
    origin && origin.startsWith('http') ? origin.replace(/\/$/, '') : undefined;

  const result = await prepareCursorDeploy(c.env, projectId, {
    mode: body.mode ?? 'mvp',
    apiBase,
  });
  return c.json({ ok: true, ...result });
});

projectRoutes.post('/:id/deploy-cursor', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    mode?: 'mvp' | 'production';
    queue?: boolean;
    runAgent?: boolean;
  };
  const mode = body.mode ?? 'mvp';

  if (body.queue) {
    await c.env.PLANNING_QUEUE.send({
      projectId,
      step: 'cursor_deploy',
      cursorMode: mode,
    });
    return c.json({ ok: true, status: 'queued', projectId, mode }, 202);
  }

  const origin = c.req.header('Origin');
  const apiBase =
    origin && origin.startsWith('http') ? origin.replace(/\/$/, '') : undefined;
  const result = await launchCursorDeploy(c.env, projectId, { mode, apiBase });
  return c.json({ ok: true, ...result, runAgent: true });
});

projectRoutes.post('/:id/cursor-deploy/complete', async (c) => {
  const projectId = c.req.param('id');
  const body = (await c.req.json()) as {
    mode?: 'mvp' | 'production';
    scriptName?: string;
    workersDevUrl?: string;
    accountId?: string;
    cursorAgentId?: string;
    buildSource?: string;
  };

  if (!body.mode || !body.scriptName || !body.workersDevUrl) {
    throw new AppError('mode, scriptName, and workersDevUrl are required', 400, 'validation_error');
  }

  const result = await completeCursorDeploy(c.env, projectId, {
    mode: body.mode,
    scriptName: body.scriptName,
    workersDevUrl: body.workersDevUrl,
    accountId: body.accountId,
    cursorAgentId: body.cursorAgentId,
    buildSource: body.buildSource,
  });
  return c.json(result);
});

projectRoutes.post('/:id/deploy-mvp', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const origin = c.req.header('Origin');
  const apiBase =
    origin && origin.startsWith('http') ? origin.replace(/\/$/, '') : undefined;
  const result = await launchCursorDeploy(c.env, projectId, { mode: 'mvp', apiBase });

  return c.json({
    ok: true,
    status: result.status,
    scriptName: result.scriptName,
    artifactCount: result.artifactCount,
    buildSource: 'cursor',
    cursorAgentId: result.cursorAgentId,
    cursorRunId: result.cursorRunId,
    cursorAgentUrl: result.cursorAgentUrl,
    deployedAt: result.preparedAt,
  });
});

projectRoutes.post('/:id/deploy-production', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const body = (await c.req.json().catch(() => ({}))) as { queue?: boolean };
  if (body.queue) {
    await c.env.PLANNING_QUEUE.send({ projectId, step: 'production_deploy' });
    return c.json({ ok: true, status: 'queued', projectId }, 202);
  }

  const origin = c.req.header('Origin');
  const apiBase =
    origin && origin.startsWith('http') ? origin.replace(/\/$/, '') : undefined;
  const result = await launchCursorDeploy(c.env, projectId, { mode: 'production', apiBase });

  return c.json({
    ok: true,
    status: result.status,
    scriptName: result.scriptName,
    artifactCount: result.artifactCount,
    buildSource: 'cursor',
    cursorAgentId: result.cursorAgentId,
    cursorRunId: result.cursorRunId,
    cursorAgentUrl: result.cursorAgentUrl,
    deployedAt: result.preparedAt,
  });
});

projectRoutes.get('/:id/tasks', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const tasks = await tasksDb.listTasks(c.env.DB, projectId);
  return c.json({
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      estimatePoints: t.estimate_points,
      sortOrder: t.sort_order,
    })),
  });
});

projectRoutes.get('/:id/team-feed', async (c) => {
  const projectId = c.req.param('id');
  const row = await projectsDb.getProject(c.env.DB, projectId);
  if (!row) throw new AppError('Project not found', 404);

  const messages = await agentRunsDb.listMessagesForProject(c.env.DB, projectId, 40);
  return c.json({
    feed: messages.reverse().map((m) => {
      let meta: Record<string, unknown> = {};
      if (m.metadata_json) {
        try {
          meta = JSON.parse(m.metadata_json);
        } catch {
          /* ignore */
        }
      }
      const excerpt = m.content.slice(0, 280) + (m.content.length > 280 ? '…' : '');
      return {
        id: m.id,
        role: m.role,
        label: LEAN_AGENT_LABELS[m.role as keyof typeof LEAN_AGENT_LABELS] ?? m.role,
        excerpt,
        mode: meta.mode ?? 'produce',
        phase: meta.phase,
        createdAt: m.created_at,
      };
    }),
  });
});

projectRoutes.get('/:id/runs/:runId', async (c) => {
  const run = await agentRunsDb.getAgentRun(c.env.DB, c.req.param('runId'));
  if (!run || run.project_id !== c.req.param('id')) {
    throw new AppError('Run not found', 404);
  }
  return c.json({
    run: {
      id: run.id,
      projectId: run.project_id,
      status: run.status,
      currentStep: run.current_step,
      error: run.error,
      startedAt: run.started_at,
      completedAt: run.completed_at,
      createdAt: run.created_at,
    },
  });
});
