/** Fallback Worker URL when not using same-origin /api (local dev only). Set VITE_API_BASE in .env. */
export const WORKER_API =
  (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ||
  'https://omc-api.your-subdomain.workers.dev';

/** Use same-origin /api when running in the browser (Pages, custom domain, or Vite). */
export function prefersSameOriginApi(): boolean {
  return typeof window !== 'undefined';
}

function getApiBase(): string {
  if (prefersSameOriginApi()) return '';
  const fromEnv = import.meta.env.VITE_API_BASE;
  if (fromEnv && typeof fromEnv === 'string') return fromEnv.replace(/\/$/, '');
  return WORKER_API;
}

/** Hosts where API must stay same-origin (ZTNA — no public workers.dev bypass). */
function isZtnaHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'your-custom-domain.example.com' || host.endsWith('.example.com');
}

/**
 * Same-origin /api on deployed hosts. workers.dev fallback only for local/dev Pages.
 */
function apiBases(): string[] {
  if (typeof window !== 'undefined') {
    if (isZtnaHost()) return [''];
    return ['', WORKER_API];
  }
  const fromEnv = import.meta.env.VITE_API_BASE;
  if (fromEnv && typeof fromEnv === 'string') {
    const base = fromEnv.replace(/\/$/, '');
    return [base, WORKER_API].filter((v, i, a) => a.indexOf(v) === i);
  }
  return [WORKER_API];
}

function isNetworkFailure(cause: unknown): boolean {
  if (cause instanceof TypeError) return true;
  if (cause instanceof DOMException && cause.name === 'NetworkError') return true;
  if (cause instanceof Error) {
    const m = cause.message.toLowerCase();
    return (
      m.includes('failed to fetch') ||
      m.includes('load failed') ||
      m.includes('networkerror') ||
      m.includes('network request failed') ||
      m.includes('fetch failed') ||
      m.includes('non-json')
    );
  }
  return false;
}

function isRetriableHttpStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function requestHeaders(init?: RequestInit): HeadersInit {
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  // Avoid CORS preflight on GET (Content-Type: application/json triggers OPTIONS).
  if (method !== 'GET' && method !== 'HEAD' && init?.body != null) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function fetchApi(
  path: string,
  init?: RequestInit,
  base = getApiBase(),
  timeoutMs = 120_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${base}${path}`, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
      mode: 'cors',
      headers: requestHeaders(init),
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const type = res.headers.get('content-type') ?? '';
  const text = await res.text();
  if (!type.includes('json')) {
    if (text.startsWith('<!') || text.includes('<html')) {
      throw new Error('non-json HTML response');
    }
    throw new Error('non-json response');
  }
  return JSON.parse(text) as T;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 120_000,
): Promise<T> {
  const bases = apiBases();
  let lastError: unknown;

  for (let i = 0; i < bases.length; i++) {
    const base = bases[i];
    const hasFallback = i < bases.length - 1;

    try {
      const res = await fetchApi(path, init, base, timeoutMs);

      if (!res.ok) {
        const text = await res.text();
        let message = res.statusText;
        try {
          const parsed = JSON.parse(text) as { error?: string };
          message = parsed.error ?? message;
        } catch {
          if (text && text.length < 200) message = text;
        }
        if (hasFallback && isRetriableHttpStatus(res.status)) {
          lastError = new Error(message);
          continue;
        }
        throw new Error(message || `Request failed (${res.status})`);
      }

      return await parseJsonResponse<T>(res);
    } catch (cause) {
      lastError = cause;
      if (cause instanceof Error && cause.name === 'AbortError') {
        throw new Error('Request timed out. Try again or use “Skip to simple form”.');
      }
      if (cause instanceof Error && !isNetworkFailure(cause)) {
        throw cause;
      }
    }
  }

  const hint = prefersSameOriginApi()
    ? ' Hard-refresh (Cmd+Shift+R). Test /api/health on this site. Local dev: cd worker && npx wrangler dev'
    : ` Check ${WORKER_API}/api/health in your browser.`;

  throw new Error(`Could not reach the API.${hint}`, { cause: lastError });
}

/** Quick connectivity check (used on app load). */
export async function pingApi(): Promise<boolean> {
  for (const base of apiBases()) {
    try {
      const res = await fetchApi('/api/health', undefined, base, 8_000);
      if (!res.ok) continue;
      const type = res.headers.get('content-type') ?? '';
      if (!type.includes('json')) continue;
      const data = (await res.json()) as { ok?: boolean };
      return data.ok === true;
    } catch {
      /* try next */
    }
  }
  return false;
}

export interface FounderInput {
  productIdea: string;
  targetCustomer: string;
  marketPositioning: string;
  productGoals: string;
  constraints?: string;
  preferredTechStack?: string;
  budgetTime?: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  status: string;
  founderInput: FounderInput;
  createdAt: string;
  updatedAt: string;
  artifactCount?: number;
  artifactFolder?: string;
  readyForMvpDeploy?: boolean;
  readyForProductionDeploy?: boolean;
  mvpUrl?: string | null;
  mvpDeployedAt?: string | null;
  productionUrl?: string | null;
  productionDeployedAt?: string | null;
  productionApiPaths?: string[] | null;
}

export interface DeployAllMvpsResult {
  ok: boolean;
  status: string;
  queuedCount: number;
  skippedCount: number;
  queued: Array<{ projectId: string; name: string; artifactCount: number }>;
  skipped: Array<{ projectId: string; name: string; reason: string }>;
}

export interface Artifact {
  id: string;
  type: string;
  title: string;
  contentMarkdown: string;
  version: number;
  createdAt: string;
}

export interface AgentRun {
  id: string;
  status: string;
  currentStep: string | null;
  error: string | null;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
}

export interface TeamFeedItem {
  id: string;
  role: string;
  label: string;
  excerpt: string;
  mode: string;
  phase?: string;
}

export interface ProjectSummary {
  headline: string;
  summary: string;
  nextActions: string[];
  sections: { label: string; excerpt: string }[];
}

export function getExportUrl(projectId: string): string {
  const base = prefersSameOriginApi() ? '' : getApiBase();
  return `${base}/api/projects/${projectId}/artifacts/export`;
}

export const api = {
  listProjects: () => request<{ projects: Project[] }>('/api/projects'),
  createProject: (body: { name: string; founderInput: FounderInput }) =>
    request<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getProject: (id: string) => request<{ project: Project }>(`/api/projects/${id}`),
  deleteProject: (id: string, confirmName: string) =>
    request<{
      ok: boolean;
      projectId: string;
      r2ObjectsDeleted: number;
      workersDeleted: string[];
      workerCleanupErrors: Array<{ scriptName: string; error: string }>;
    }>(`/api/projects/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmName }),
    }),
  startPlanning: (id: string, autoDeploy = false, deployEngine: 'llm' | 'cursor' = 'llm') =>
    request<{ runId: string; status: string; mode?: string; deployEngine?: string }>(
      `/api/projects/${id}/plan`,
      {
        method: 'POST',
        body: JSON.stringify({ autoDeploy, deployEngine }),
      },
    ),
  deployCursor: (projectId: string, mode: 'mvp' | 'production' = 'mvp') =>
    request<{
      ok: boolean;
      status: string;
      prompt: string;
      cliCommand: string;
      scriptName: string;
      callbackUrl: string;
      projectName: string;
      artifactCount: number;
      cursorAgentId?: string;
      cursorRunId?: string;
      cursorAgentUrl?: string;
    }>(`/api/projects/${projectId}/deploy-cursor`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),
  getCursorDeployStatus: (projectId: string) =>
    request<{
      projectId: string;
      projectName: string;
      status: string | null;
      mode: string | null;
      scriptName: string | null;
      preparedAt: string | null;
      cursorAgentId: string | null;
      cursorRunId: string | null;
      cursorAgentUrl: string | null;
      workersDevUrl: string | null;
      deployedAt: string | null;
      mvpUrl: string | null;
      mvpDeployedAt: string | null;
      productionUrl: string | null;
      productionDeployedAt: string | null;
    }>(`/api/projects/${projectId}/cursor-deploy`),
  deployMvp: (projectId: string) =>
    request<{
      ok: boolean;
      status: string;
      scriptName: string;
      workersDevUrl?: string;
      artifactCount?: number;
      buildSource?: string;
      cursorAgentId?: string;
      cursorRunId?: string;
      cursorAgentUrl?: string;
      deployedAt: string;
    }>(
      `/api/projects/${projectId}/deploy-mvp`,
      { method: 'POST' },
      90_000,
    ),
  deployAllMvps: (options?: { requireArtifacts?: boolean; requirePlanningArtifacts?: boolean }) =>
    request<DeployAllMvpsResult>('/api/projects/deploy-all-mvps', {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }),
  deployProduction: (projectId: string, queue = false) =>
    request<{
      ok: boolean;
      status?: string;
      workersDevUrl?: string;
      scriptName: string;
      fileCount?: number;
      apiPathCount?: number;
      artifactCount?: number;
      buildSource?: string;
      cursorAgentId?: string;
      cursorRunId?: string;
      cursorAgentUrl?: string;
      deployedAt?: string;
    }>(`/api/projects/${projectId}/deploy-production`, {
      method: 'POST',
      body: JSON.stringify({ queue }),
    }, queue ? 30_000 : 120_000),
  getTasks: (projectId: string) =>
    request<{ tasks: TaskItem[] }>(`/api/projects/${projectId}/tasks`),
  getTeamFeed: (projectId: string) =>
    request<{ feed: TeamFeedItem[] }>(`/api/projects/${projectId}/team-feed`),
  getRun: (projectId: string, runId: string) =>
    request<{ run: AgentRun }>(`/api/projects/${projectId}/runs/${runId}`),
  listArtifacts: (projectId: string) =>
    request<{ artifacts: Artifact[] }>(`/api/projects/${projectId}/artifacts`),
  exportMarkdown: (projectId: string) => getExportUrl(projectId),
  getLlmSettings: () =>
    request<{
      connected: boolean;
      keyValid?: boolean;
      model: string;
      provider: string;
      source: string;
      projectId?: string | null;
      organizationId?: string | null;
      aiGateway?: boolean;
      aiGatewayId?: string | null;
    }>('/api/settings/llm'),
  connectLlm: (opts: {
    apiKey: string;
    projectId?: string;
    organizationId?: string;
    skipVerify?: boolean;
  }) =>
    request<{
      connected: boolean;
      keyValid?: boolean;
      model: string;
      warning?: string;
      canSaveUnverified?: boolean;
      error?: string;
      code?: string;
    }>(
      '/api/settings/llm',
      {
        method: 'POST',
        body: JSON.stringify({
          apiKey: opts.apiKey.trim(),
          projectId: opts.projectId?.trim() || undefined,
          organizationId: opts.organizationId?.trim() || undefined,
          skipVerify: opts.skipVerify ?? false,
        }),
      },
      60_000,
    ),
  testLlm: () => request<{ ok: boolean; model: string }>('/api/settings/llm/test', { method: 'POST' }),
  disconnectLlm: () =>
    request<{ connected: boolean }>('/api/settings/llm', { method: 'DELETE' }),
  intakeChat: (message: string, templateId?: string) =>
    request<{ suggestedName: string; founderInput: FounderInput; modelUsed: string }>(
      '/api/intake/chat',
      { method: 'POST', body: JSON.stringify({ message, templateId }) },
      90_000,
    ),
  intakeQuick: (message: string, templateId?: string) =>
    request<{ suggestedName: string; founderInput: FounderInput; modelUsed: string }>(
      '/api/intake/quick',
      { method: 'POST', body: JSON.stringify({ message, templateId }) },
    ),
  getProjectSummary: (projectId: string) =>
    request<ProjectSummary>(`/api/projects/${projectId}/summary`),
  getCloudflareSettings: () =>
    request<{ connected: boolean; source?: string; accountId: string }>('/api/settings/cloudflare'),
  /** Redirect browser to OpenAI login (ChatGPT account → API key for agents). */
  startOpenAiLogin: (returnTo = '/settings') => {
    const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const q = new URLSearchParams({
      redirect: '1',
      siteUrl,
      returnTo,
    });
    const base = prefersSameOriginApi() ? '' : WORKER_API;
    window.location.href = `${base}/api/auth/openai/start?${q.toString()}`;
  },
  connectCloudflare: (apiToken: string) =>
    request<{ connected: boolean }>('/api/settings/cloudflare', {
      method: 'POST',
      body: JSON.stringify({ apiToken: apiToken.trim() }),
    }),
  getCursorSettings: () =>
    request<{ connected: boolean; keyValid?: boolean; source?: string }>('/api/settings/cursor'),
  connectCursor: (apiKey: string) =>
    request<{ connected: boolean; keyValid?: boolean }>('/api/settings/cursor', {
      method: 'POST',
      body: JSON.stringify({ apiKey: apiKey.trim() }),
    }),
  disconnectCursor: () =>
    request<{ connected: boolean; warning?: string }>('/api/settings/cursor', {
      method: 'DELETE',
    }),
};
