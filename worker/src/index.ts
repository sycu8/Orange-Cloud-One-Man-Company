import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env, PlanningQueueMessage } from './env.js';
import { healthRoutes } from './routes/health.js';
import { projectRoutes } from './routes/projects.js';
import { settingsRoutes } from './routes/settings.js';
import { intakeRoutes } from './routes/intake.js';
import { openaiAuthRoutes } from './routes/openai-auth.js';
import { toErrorResponse } from './lib/errors.js';
import { accessAuthMiddleware } from './middleware/access-auth.js';
import { executePlanningRun } from './orchestration/planning-service.js';
import { launchCursorDeploy } from './services/cursor-deploy.js';
import { PlanningCoordinator } from './durable-objects/planning-coordinator.js';
export { PlanningCoordinator };

const app = new Hono<{ Bindings: Env }>();

app.onError((err) => toErrorResponse(err));

app.use('*', async (c, next) => {
  try {
    await next();
  } catch (error) {
    return toErrorResponse(error);
  }
});

function isAllowedOrigin(origin: string | undefined, fallback: string, extra?: string): string {
  if (!origin) return fallback;
  if (origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173') return origin;
  if (
    origin.endsWith('.one-man-company.pages.dev') ||
    origin === 'https://one-man-company.pages.dev' ||
    origin.endsWith('.pages.dev')
  ) {
    return origin;
  }
  if (origin === 'https://your-custom-domain.example.com' || origin.endsWith('.example.com')) {
    return origin;
  }
  if (extra) {
    for (const allowed of extra.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (origin === allowed || origin.endsWith(allowed.replace(/^\*\./, '.'))) return origin;
    }
  }
  if (origin === fallback) return origin;
  return fallback;
}

app.use(
  '/api/*',
  cors({
    origin: (origin, c) =>
      isAllowedOrigin(origin, c.env.CORS_ORIGIN, c.env.CORS_EXTRA_ORIGINS),
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'Cf-Access-Jwt-Assertion',
      'CF-Access-Client-Id',
      'CF-Access-Client-Secret',
    ],
    maxAge: 86400,
  }),
);

app.use('/api/*', accessAuthMiddleware);

app.route('/api', healthRoutes);
app.route('/api/projects', projectRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/intake', intakeRoutes);
app.route('/api/auth', openaiAuthRoutes);

export default {
  fetch: app.fetch,

  async queue(
    batch: MessageBatch<PlanningQueueMessage>,
    env: Env,
  ): Promise<void> {
    for (const message of batch.messages) {
      try {
        const { projectId, runId, autoDeploy, deployEngine, step, cursorMode } = message.body;
        if (step === 'mvp_deploy') {
          await launchCursorDeploy(env, projectId, { mode: 'mvp' });
          message.ack();
          continue;
        }
        if (step === 'production_deploy') {
          await launchCursorDeploy(env, projectId, { mode: 'production' });
          message.ack();
          continue;
        }
        if (step === 'cursor_deploy') {
          await launchCursorDeploy(env, projectId, { mode: cursorMode ?? 'mvp' });
          message.ack();
          continue;
        }
        if (!runId) {
          console.error('Planning queue: missing runId for company_run', projectId);
          message.ack();
          continue;
        }
        await executePlanningRun(
          env,
          projectId,
          runId,
          Boolean(autoDeploy),
          deployEngine ?? 'llm',
        );
        message.ack();
      } catch (error) {
        console.error('Planning queue error', error);
        message.retry();
      }
    }
  },
};
