import type { Env } from '../env.js';
import type { ProjectRow } from '../db/projects.js';
import * as projectsDb from '../db/projects.js';
import * as deploymentsDb from '../db/deployments.js';
import { deleteCompanyFolder } from './project-folder.js';
import { deleteWorkerScript } from './cf-worker-deploy.js';
import { mvpScriptName, productionScriptName } from './deploy-script-names.js';

export interface DeleteProjectResult {
  projectId: string;
  r2ObjectsDeleted: number;
  workersDeleted: string[];
  workerCleanupErrors: Array<{ scriptName: string; error: string }>;
}

export async function deleteProjectResources(
  env: Env,
  project: ProjectRow,
): Promise<DeleteProjectResult> {
  const workersDeleted: string[] = [];
  const workerCleanupErrors: Array<{ scriptName: string; error: string }> = [];

  const hasDeployments = await deploymentsDb.hasDeploymentConfigs(env.DB, project.id);
  if (hasDeployments) {
    const accountId = await deploymentsDb.getDeploymentAccountId(env.DB, project.id);
    for (const scriptName of [mvpScriptName(project.id), productionScriptName(project.id)]) {
      const result = await deleteWorkerScript({
        env,
        workspaceId: project.workspace_id,
        scriptName,
        accountId,
      });
      if (result.deleted) {
        workersDeleted.push(scriptName);
      } else if (result.error && result.error !== 'missing_cf_token') {
        workerCleanupErrors.push({ scriptName, error: result.error });
      }
    }
  }

  const r2ObjectsDeleted = await deleteCompanyFolder(env, project.id);
  await projectsDb.deleteProject(env.DB, project.id);

  return {
    projectId: project.id,
    r2ObjectsDeleted,
    workersDeleted,
    workerCleanupErrors,
  };
}
