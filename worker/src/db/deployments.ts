import { newId, nowIso } from '../lib/ids.js';

export type DeploymentEnvironment = 'dev' | 'staging' | 'production';

export interface DeploymentConfig {
  deployKind?: 'mvp' | 'production';
  scriptName?: string;
  workersDevUrl?: string;
  accountId?: string;
  deployedAt?: string;
  buildSource?: string;
  model?: string;
  fileCount?: number;
  apiPaths?: string[];
}

export async function getDeployment(
  db: D1Database,
  projectId: string,
  environment: DeploymentEnvironment,
): Promise<DeploymentConfig | null> {
  const row = await db
    .prepare(
      `SELECT config_json FROM deployment_configs
       WHERE project_id = ? AND environment = ?
       ORDER BY updated_at DESC LIMIT 1`,
    )
    .bind(projectId, environment)
    .first<{ config_json: string }>();

  if (!row?.config_json) return null;
  try {
    return JSON.parse(row.config_json) as DeploymentConfig;
  } catch {
    return null;
  }
}

/** MVP preview URL (staging slot, or legacy production row). */
export async function getMvpDeployment(
  db: D1Database,
  projectId: string,
): Promise<DeploymentConfig | null> {
  const staging = await getDeployment(db, projectId, 'staging');
  if (staging?.workersDevUrl) return staging;

  const legacy = await getDeployment(db, projectId, 'production');
  if (legacy && (!legacy.deployKind || legacy.deployKind === 'mvp')) {
    return legacy;
  }
  return null;
}

/** Production application URL. */
export async function getProductionAppDeployment(
  db: D1Database,
  projectId: string,
): Promise<DeploymentConfig | null> {
  const prod = await getDeployment(db, projectId, 'production');
  if (prod?.deployKind === 'production' && prod.workersDevUrl) return prod;
  return null;
}

export async function saveDeploymentConfig(
  db: D1Database,
  projectId: string,
  environment: DeploymentEnvironment,
  config: DeploymentConfig,
): Promise<void> {
  const configJson = JSON.stringify(config);
  const now = nowIso();

  await db
    .prepare('DELETE FROM deployment_configs WHERE project_id = ? AND environment = ?')
    .bind(projectId, environment)
    .run();

  await db
    .prepare(
      `INSERT INTO deployment_configs (id, project_id, environment, config_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(newId(), projectId, environment, configJson, now, now)
    .run();
}

export async function hasDeploymentConfigs(db: D1Database, projectId: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 FROM deployment_configs WHERE project_id = ? LIMIT 1')
    .bind(projectId)
    .first();
  return row != null;
}

export async function getDeploymentAccountId(
  db: D1Database,
  projectId: string,
): Promise<string | undefined> {
  for (const environment of ['staging', 'production', 'dev'] as const) {
    const config = await getDeployment(db, projectId, environment);
    if (config?.accountId) return config.accountId;
  }
  return undefined;
}

/** @deprecated use getMvpDeployment */
export async function getProductionDeployment(
  db: D1Database,
  projectId: string,
): Promise<DeploymentConfig | null> {
  return getMvpDeployment(db, projectId);
}
