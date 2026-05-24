import type { ArtifactType } from '@omc/shared';
import { newId, nowIso } from '../lib/ids.js';

export interface ArtifactRow {
  id: string;
  project_id: string;
  run_id: string | null;
  type: string;
  title: string;
  content_markdown: string;
  version: number;
  r2_key: string | null;
  created_at: string;
}

export async function upsertArtifact(
  db: D1Database,
  input: {
    projectId: string;
    runId?: string;
    type: ArtifactType;
    title: string;
    contentMarkdown: string;
  },
): Promise<ArtifactRow> {
  const existing = await db
    .prepare('SELECT * FROM artifacts WHERE project_id = ? AND type = ? ORDER BY version DESC LIMIT 1')
    .bind(input.projectId, input.type)
    .first<ArtifactRow>();

  const version = (existing?.version ?? 0) + 1;
  const id = newId();
  const now = nowIso();

  await db
    .prepare(
      `INSERT INTO artifacts (id, project_id, run_id, type, title, content_markdown, version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.projectId,
      input.runId ?? null,
      input.type,
      input.title,
      input.contentMarkdown,
      version,
      now,
    )
    .run();

  return {
    id,
    project_id: input.projectId,
    run_id: input.runId ?? null,
    type: input.type,
    title: input.title,
    content_markdown: input.contentMarkdown,
    version,
    r2_key: null,
    created_at: now,
  };
}

export async function listArtifacts(
  db: D1Database,
  projectId: string,
): Promise<ArtifactRow[]> {
  const result = await db
    .prepare(
      `SELECT a.* FROM artifacts a
       INNER JOIN (
         SELECT type, MAX(version) AS max_version
         FROM artifacts WHERE project_id = ?
         GROUP BY type
       ) latest ON a.type = latest.type AND a.version = latest.max_version
       WHERE a.project_id = ?
       ORDER BY a.created_at ASC`,
    )
    .bind(projectId, projectId)
    .all<ArtifactRow>();
  return result.results ?? [];
}
