import type { FounderInput } from '@omc/shared';
import type { Env } from '../env.js';
import { nowIso } from '../lib/ids.js';
import type { ArtifactRow } from '../db/artifacts.js';

export interface ProjectManifest {
  projectId: string;
  projectName: string;
  folder: string;
  updatedAt: string;
  artifacts: Array<{
    type: string;
    title: string;
    version: number;
    path: string;
    historyPath?: string;
    updatedAt: string;
  }>;
}

export interface DeployArtifact {
  type: string;
  title: string;
  contentMarkdown: string;
  version: number;
  r2Key: string;
}

/** R2 prefix: companies/{projectId}/ */
export function companyFolderPrefix(projectId: string): string {
  return `companies/${projectId}/`;
}

export function artifactLatestKey(projectId: string, type: string): string {
  return `${companyFolderPrefix(projectId)}artifacts/${type}.md`;
}

export function artifactHistoryKey(projectId: string, type: string, version: number): string {
  return `${companyFolderPrefix(projectId)}artifacts/history/${type}.v${version}.md`;
}

function manifestKey(projectId: string): string {
  return `${companyFolderPrefix(projectId)}manifest.json`;
}

function founderInputKey(projectId: string): string {
  return `${companyFolderPrefix(projectId)}founder-input.json`;
}

function projectMetaKey(projectId: string): string {
  return `${companyFolderPrefix(projectId)}project.json`;
}

export function deployRecordKey(projectId: string, kind: 'mvp' | 'production'): string {
  return `${companyFolderPrefix(projectId)}deploy/${kind}.json`;
}

export type CursorDeployMode = 'mvp' | 'production';

export function cursorPromptKey(projectId: string, mode: CursorDeployMode): string {
  return `${companyFolderPrefix(projectId)}cursor/${mode}-deploy.prompt.md`;
}

export function cursorRuleKey(projectId: string): string {
  return `${companyFolderPrefix(projectId)}cursor/rules/deploy.mdc`;
}

export function cursorStatusKey(projectId: string): string {
  return `${companyFolderPrefix(projectId)}cursor/status.json`;
}

async function putJson(env: Env, key: string, data: unknown): Promise<void> {
  await env.ARTIFACTS.put(key, JSON.stringify(data, null, 2), {
    httpMetadata: { contentType: 'application/json;charset=UTF-8' },
  });
}

async function putText(env: Env, key: string, text: string, contentType: string): Promise<void> {
  await env.ARTIFACTS.put(key, text, {
    httpMetadata: { contentType },
  });
}

export async function initCompanyFolder(
  env: Env,
  input: { projectId: string; projectName: string; founderInput: FounderInput },
): Promise<string> {
  const prefix = companyFolderPrefix(input.projectId);
  const now = nowIso();

  await putJson(env, projectMetaKey(input.projectId), {
    id: input.projectId,
    name: input.projectName,
    createdAt: now,
    updatedAt: now,
  });

  await putJson(env, founderInputKey(input.projectId), input.founderInput);

  const manifest: ProjectManifest = {
    projectId: input.projectId,
    projectName: input.projectName,
    folder: prefix,
    updatedAt: now,
    artifacts: [],
  };
  await putJson(env, manifestKey(input.projectId), manifest);
  return prefix;
}

export async function writeArtifactToFolder(
  env: Env,
  input: {
    projectId: string;
    projectName: string;
    type: string;
    title: string;
    contentMarkdown: string;
    version: number;
  },
): Promise<{ latestKey: string; historyKey: string }> {
  const latestKey = artifactLatestKey(input.projectId, input.type);
  const historyKey = artifactHistoryKey(input.projectId, input.type, input.version);
  const now = nowIso();

  const header = `# ${input.title}\n\n_type: ${input.type} | version: ${input.version} | updated: ${now}_\n\n`;
  const body = header + input.contentMarkdown;

  await putText(env, latestKey, body, 'text/markdown;charset=UTF-8');
  await putText(env, historyKey, body, 'text/markdown;charset=UTF-8');

  const manifest = (await readManifest(env, input.projectId)) ?? {
    projectId: input.projectId,
    projectName: input.projectName,
    folder: companyFolderPrefix(input.projectId),
    updatedAt: now,
    artifacts: [],
  };

  manifest.projectName = input.projectName;
  manifest.updatedAt = now;
  const others = manifest.artifacts.filter((a) => a.type !== input.type);
  manifest.artifacts = [
    ...others,
    {
      type: input.type,
      title: input.title,
      version: input.version,
      path: latestKey.replace(companyFolderPrefix(input.projectId), ''),
      historyPath: historyKey.replace(companyFolderPrefix(input.projectId), ''),
      updatedAt: now,
    },
  ].sort((a, b) => a.type.localeCompare(b.type));

  await putJson(env, manifestKey(input.projectId), manifest);
  return { latestKey, historyKey };
}

export async function readManifest(
  env: Env,
  projectId: string,
): Promise<ProjectManifest | null> {
  const obj = await env.ARTIFACTS.get(manifestKey(projectId));
  if (!obj) return null;
  try {
    return JSON.parse(await obj.text()) as ProjectManifest;
  } catch {
    return null;
  }
}

export async function loadArtifactsFromFolder(
  env: Env,
  projectId: string,
): Promise<DeployArtifact[]> {
  const manifest = await readManifest(env, projectId);
  if (!manifest || manifest.artifacts.length === 0) return [];

  const prefix = companyFolderPrefix(projectId);
  const loaded: DeployArtifact[] = [];

  for (const entry of manifest.artifacts) {
    const key = `${prefix}${entry.path}`;
    const obj = await env.ARTIFACTS.get(key);
    if (!obj) continue;
    const raw = await obj.text();
    const contentMarkdown = stripArtifactHeader(raw);
    loaded.push({
      type: entry.type,
      title: entry.title,
      contentMarkdown,
      version: entry.version,
      r2Key: key,
    });
  }

  return loaded.sort((a, b) => a.type.localeCompare(b.type));
}

function stripArtifactHeader(markdown: string): string {
  const match = markdown.match(/^# .+\n\n_type:[^\n]+\n\n([\s\S]*)$/);
  return match ? match[1]! : markdown;
}

export async function syncArtifactsFromDbToFolder(
  env: Env,
  projectId: string,
  projectName: string,
  rows: ArtifactRow[],
): Promise<void> {
  for (const row of rows) {
    await writeArtifactToFolder(env, {
      projectId,
      projectName,
      type: row.type,
      title: row.title,
      contentMarkdown: row.content_markdown,
      version: row.version,
    });
  }
}

export async function writeDeployRecord(
  env: Env,
  projectId: string,
  kind: 'mvp' | 'production',
  record: Record<string, unknown>,
): Promise<void> {
  await putJson(env, deployRecordKey(projectId, kind), {
    ...record,
    recordedAt: nowIso(),
  });
}

export async function writeCursorDeployFiles(
  env: Env,
  input: {
    projectId: string;
    mode: CursorDeployMode;
    prompt: string;
    rule: string;
    preparedAt: string;
    scriptName: string;
  },
): Promise<{ promptR2Key: string; ruleR2Key: string }> {
  const promptR2Key = cursorPromptKey(input.projectId, input.mode);
  const ruleR2Key = cursorRuleKey(input.projectId);

  await putText(env, promptR2Key, input.prompt, 'text/markdown;charset=UTF-8');
  await putText(env, ruleR2Key, input.rule, 'text/markdown;charset=UTF-8');
  await putJson(env, cursorStatusKey(input.projectId), {
    mode: input.mode,
    scriptName: input.scriptName,
    preparedAt: input.preparedAt,
    promptR2Key,
    ruleR2Key,
    status: 'prepared',
  });

  return { promptR2Key, ruleR2Key };
}

export interface CursorDeployStatusRecord {
  status: string | null;
  mode: CursorDeployMode | null;
  scriptName: string | null;
  preparedAt: string | null;
  promptR2Key: string | null;
  ruleR2Key: string | null;
  cursorAgentId: string | null;
  cursorRunId: string | null;
  cursorAgentUrl: string | null;
  workersDevUrl: string | null;
  deployedAt: string | null;
}

export async function updateCursorDeployStatus(
  env: Env,
  projectId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const current = await readCursorDeployStatus(env, projectId);
  await putJson(env, cursorStatusKey(projectId), {
    mode: current.mode,
    scriptName: current.scriptName,
    preparedAt: current.preparedAt,
    promptR2Key: current.promptR2Key,
    ruleR2Key: current.ruleR2Key,
    status: current.status,
    cursorAgentId: current.cursorAgentId,
    cursorRunId: current.cursorRunId,
    cursorAgentUrl: current.cursorAgentUrl,
    ...patch,
  });
}

export async function readCursorDeployStatus(
  env: Env,
  projectId: string,
): Promise<CursorDeployStatusRecord> {
  const empty: CursorDeployStatusRecord = {
    status: null,
    mode: null,
    scriptName: null,
    preparedAt: null,
    promptR2Key: null,
    ruleR2Key: null,
    cursorAgentId: null,
    cursorRunId: null,
    cursorAgentUrl: null,
    workersDevUrl: null,
    deployedAt: null,
  };
  const obj = await env.ARTIFACTS.get(cursorStatusKey(projectId));
  if (!obj) return empty;
  try {
    const data = JSON.parse(await obj.text()) as {
      status?: string;
      mode?: CursorDeployMode;
      scriptName?: string;
      preparedAt?: string;
      promptR2Key?: string;
      ruleR2Key?: string;
      cursorAgentId?: string;
      cursorRunId?: string;
      cursorAgentUrl?: string;
      workersDevUrl?: string;
      deployedAt?: string;
    };
    return {
      status: data.status ?? null,
      mode: data.mode ?? null,
      scriptName: data.scriptName ?? null,
      preparedAt: data.preparedAt ?? null,
      promptR2Key: data.promptR2Key ?? null,
      ruleR2Key: data.ruleR2Key ?? null,
      cursorAgentId: data.cursorAgentId ?? null,
      cursorRunId: data.cursorRunId ?? null,
      cursorAgentUrl: data.cursorAgentUrl ?? null,
      workersDevUrl: data.workersDevUrl ?? null,
      deployedAt: data.deployedAt ?? null,
    };
  } catch {
    return empty;
  }
}

export async function listCompanyFolderKeys(
  env: Env,
  projectId: string,
): Promise<string[]> {
  const listed = await env.ARTIFACTS.list({ prefix: companyFolderPrefix(projectId) });
  return listed.objects.map((o) => o.key);
}

export async function deleteCompanyFolder(env: Env, projectId: string): Promise<number> {
  const prefix = companyFolderPrefix(projectId);
  let deleted = 0;
  let cursor: string | undefined;

  do {
    const listed = await env.ARTIFACTS.list({ prefix, cursor });
    if (listed.objects.length > 0) {
      await Promise.all(listed.objects.map((o) => env.ARTIFACTS.delete(o.key)));
      deleted += listed.objects.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  return deleted;
}
