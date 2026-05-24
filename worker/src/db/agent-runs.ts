import type { AgentRole } from '@omc/shared';
import { newId, nowIso } from '../lib/ids.js';

export interface AgentRunRow {
  id: string;
  project_id: string;
  status: string;
  current_step: string | null;
  error: string | null;
  workflow_instance_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export async function createAgentRun(
  db: D1Database,
  projectId: string,
): Promise<AgentRunRow> {
  const id = newId();
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO agent_runs (id, project_id, status, current_step, created_at)
       VALUES (?, ?, 'pending', NULL, ?)`,
    )
    .bind(id, projectId, now)
    .run();

  return {
    id,
    project_id: projectId,
    status: 'pending',
    current_step: null,
    error: null,
    workflow_instance_id: null,
    started_at: null,
    completed_at: null,
    created_at: now,
  };
}

export async function getAgentRun(db: D1Database, id: string): Promise<AgentRunRow | null> {
  return db.prepare('SELECT * FROM agent_runs WHERE id = ?').bind(id).first<AgentRunRow>();
}

export async function updateAgentRun(
  db: D1Database,
  id: string,
  patch: Partial<{
    status: string;
    current_step: AgentRole | null;
    error: string | null;
    started_at: string | null;
    completed_at: string | null;
  }>,
): Promise<void> {
  const run = await getAgentRun(db, id);
  if (!run) return;

  await db
    .prepare(
      `UPDATE agent_runs SET
        status = ?,
        current_step = ?,
        error = ?,
        started_at = ?,
        completed_at = ?
       WHERE id = ?`,
    )
    .bind(
      patch.status ?? run.status,
      patch.current_step !== undefined ? patch.current_step : run.current_step,
      patch.error !== undefined ? patch.error : run.error,
      patch.started_at !== undefined ? patch.started_at : run.started_at,
      patch.completed_at !== undefined ? patch.completed_at : run.completed_at,
      id,
    )
    .run();
}

export async function listAgentMessages(
  db: D1Database,
  runId: string,
): Promise<
  Array<{
    id: string;
    role: string;
    direction: string;
    content: string;
    metadata_json: string | null;
    created_at: string;
  }>
> {
  const result = await db
    .prepare(
      'SELECT id, role, direction, content, metadata_json, created_at FROM agent_messages WHERE run_id = ? ORDER BY created_at ASC',
    )
    .bind(runId)
    .all();
  return (result.results ?? []) as Array<{
    id: string;
    role: string;
    direction: string;
    content: string;
    metadata_json: string | null;
    created_at: string;
  }>;
}

export async function listMessagesForProject(
  db: D1Database,
  projectId: string,
  limit = 50,
): Promise<
  Array<{
    id: string;
    run_id: string;
    role: string;
    content: string;
    metadata_json: string | null;
    created_at: string;
  }>
> {
  const result = await db
    .prepare(
      `SELECT m.id, m.run_id, m.role, m.content, m.metadata_json, m.created_at
       FROM agent_messages m
       INNER JOIN agent_runs r ON r.id = m.run_id
       WHERE r.project_id = ?
       ORDER BY m.created_at DESC
       LIMIT ?`,
    )
    .bind(projectId, limit)
    .all();
  return (result.results ?? []) as Array<{
    id: string;
    run_id: string;
    role: string;
    content: string;
    metadata_json: string | null;
    created_at: string;
  }>;
}

export async function insertAgentMessage(
  db: D1Database,
  input: {
    runId: string;
    role: string;
    direction: 'system' | 'assistant' | 'tool';
    content: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO agent_messages (id, run_id, role, direction, content, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      newId(),
      input.runId,
      input.role,
      input.direction,
      input.content,
      input.metadata ? JSON.stringify(input.metadata) : null,
      nowIso(),
    )
    .run();
}
