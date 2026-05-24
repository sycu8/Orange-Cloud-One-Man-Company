import type { ArtifactType } from '@omc/shared';
import type { Env } from '../env.js';
import * as artifactsDb from '../db/artifacts.js';
import * as projectsDb from '../db/projects.js';
import { founderInputSchema, type FounderInput } from '@omc/shared';
import {
  initCompanyFolder,
  loadArtifactsFromFolder,
  syncArtifactsFromDbToFolder,
  writeArtifactToFolder,
  companyFolderPrefix,
  type DeployArtifact,
} from './project-folder.js';

export type { DeployArtifact };

export async function ensureCompanyFolder(
  env: Env,
  projectId: string,
): Promise<{ folder: string; projectName: string; founderInput: FounderInput }> {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new Error('Project not found');

  const founderInput = founderInputSchema.parse(JSON.parse(project.founder_input_json));
  const folder = companyFolderPrefix(projectId);

  const existing = await env.ARTIFACTS.head(`${folder}manifest.json`);
  if (!existing) {
    await initCompanyFolder(env, {
      projectId,
      projectName: project.name,
      founderInput,
    });
  }

  return { folder, projectName: project.name, founderInput };
}

export async function saveArtifact(
  env: Env,
  input: {
    projectId: string;
    runId?: string;
    type: ArtifactType;
    title: string;
    contentMarkdown: string;
  },
): Promise<artifactsDb.ArtifactRow> {
  const project = await projectsDb.getProject(env.DB, input.projectId);
  if (!project) throw new Error('Project not found');

  await ensureCompanyFolder(env, input.projectId);

  const row = await artifactsDb.upsertArtifact(env.DB, input);

  const { latestKey } = await writeArtifactToFolder(env, {
    projectId: input.projectId,
    projectName: project.name,
    type: input.type,
    title: input.title,
    contentMarkdown: input.contentMarkdown,
    version: row.version,
  });

  await env.DB.prepare('UPDATE artifacts SET r2_key = ? WHERE id = ?')
    .bind(latestKey, row.id)
    .run();

  return { ...row, r2_key: latestKey };
}

/** Load artifacts for MVP/production deploy — company folder first, D1 backfill if needed. */
export async function loadCompanyArtifactsForDeploy(
  env: Env,
  projectId: string,
): Promise<{
  folder: string;
  projectName: string;
  founderInput: FounderInput;
  artifacts: DeployArtifact[];
}> {
  const { folder, projectName, founderInput } = await ensureCompanyFolder(env, projectId);

  let artifacts = await loadArtifactsFromFolder(env, projectId);

  if (artifacts.length === 0) {
    const dbRows = await artifactsDb.listArtifacts(env.DB, projectId);
    if (dbRows.length > 0) {
      await syncArtifactsFromDbToFolder(env, projectId, projectName, dbRows);
      artifacts = await loadArtifactsFromFolder(env, projectId);
    }
  }

  return { folder, projectName, founderInput, artifacts };
}

export async function syncCompanyFolderFromDatabase(
  env: Env,
  projectId: string,
): Promise<{ folder: string; synced: number }> {
  const { folder, projectName } = await ensureCompanyFolder(env, projectId);
  const dbRows = await artifactsDb.listArtifacts(env.DB, projectId);
  await syncArtifactsFromDbToFolder(env, projectId, projectName, dbRows);
  return { folder, synced: dbRows.length };
}
