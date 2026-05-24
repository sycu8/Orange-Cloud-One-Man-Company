import { newId, nowIso } from '../lib/ids.js';
import type { ExecutionPlan } from '../agents/synthesize.js';

export interface TaskRow {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  estimate_points: number | null;
  sort_order: number;
}

export async function replaceProjectTasks(
  db: D1Database,
  projectId: string,
  plan: ExecutionPlan,
): Promise<number> {
  await db.prepare('DELETE FROM tasks WHERE project_id = ?').bind(projectId).run();

  let order = 0;
  for (const task of plan.tasks) {
    const now = nowIso();
    await db
      .prepare(
        `INSERT INTO tasks (id, project_id, title, description, status, priority, estimate_points, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?)`,
      )
      .bind(
        newId(),
        projectId,
        `[${task.owner}] ${task.title}`,
        task.description ?? null,
        task.priority,
        task.estimateDays ?? null,
        order++,
        now,
        now,
      )
      .run();
  }

  return plan.tasks.length;
}

export async function listTasks(db: D1Database, projectId: string): Promise<TaskRow[]> {
  const result = await db
    .prepare('SELECT * FROM tasks WHERE project_id = ? ORDER BY sort_order ASC')
    .bind(projectId)
    .all<TaskRow>();
  return result.results ?? [];
}
