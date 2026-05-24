import type { FounderInput, ProjectStatus } from '@omc/shared';
import { newId, nowIso } from '../lib/ids.js';

export interface ProjectRow {
  id: string;
  workspace_id: string;
  name: string;
  status: ProjectStatus;
  founder_input_json: string;
  created_at: string;
  updated_at: string;
}

export async function ensureDefaultWorkspace(db: D1Database): Promise<string> {
  const existing = await db
    .prepare('SELECT id FROM workspaces LIMIT 1')
    .first<{ id: string }>();

  if (existing?.id) return existing.id;

  const id = newId();
  const now = nowIso();
  await db
    .prepare(
      'INSERT INTO workspaces (id, name, owner_external_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(id, 'Default Workspace', null, now, now)
    .run();
  return id;
}

export async function createProject(
  db: D1Database,
  input: {
    workspaceId?: string;
    name: string;
    founderInput: FounderInput;
  },
): Promise<ProjectRow> {
  const workspaceId = input.workspaceId ?? (await ensureDefaultWorkspace(db));
  const id = newId();
  const now = nowIso();

  await db
    .prepare(
      `INSERT INTO projects (id, workspace_id, name, status, founder_input_json, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?)`,
    )
    .bind(id, workspaceId, input.name, JSON.stringify(input.founderInput), now, now)
    .run();

  return {
    id,
    workspace_id: workspaceId,
    name: input.name,
    status: 'draft',
    founder_input_json: JSON.stringify(input.founderInput),
    created_at: now,
    updated_at: now,
  };
}

export async function listProjects(db: D1Database, workspaceId?: string): Promise<ProjectRow[]> {
  const ws = workspaceId ?? (await ensureDefaultWorkspace(db));
  const result = await db
    .prepare(
      'SELECT * FROM projects WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 100',
    )
    .bind(ws)
    .all<ProjectRow>();
  return result.results ?? [];
}

export async function getProject(db: D1Database, id: string): Promise<ProjectRow | null> {
  return db.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first<ProjectRow>();
}

export async function updateProjectStatus(
  db: D1Database,
  id: string,
  status: ProjectStatus,
): Promise<void> {
  await db
    .prepare('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?')
    .bind(status, nowIso(), id)
    .run();
}

export async function deleteProject(db: D1Database, id: string): Promise<boolean> {
  const result = await db.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  return (result.meta.changes ?? 0) > 0;
}
