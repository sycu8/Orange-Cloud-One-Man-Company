const CURSOR_API = 'https://api.cursor.com';

function authHeader(apiKey: string): string {
  return `Basic ${btoa(`${apiKey}:`)}`;
}

export async function verifyCursorApiKey(apiKey: string): Promise<boolean> {
  const res = await fetch(`${CURSOR_API}/v1/models`, {
    headers: { Authorization: authHeader(apiKey), Accept: 'application/json' },
  });
  return res.ok;
}

export interface CreateCloudAgentResult {
  agentId: string;
  runId: string;
  agentUrl?: string;
  runStatus?: string;
}

export async function createCloudAgent(
  apiKey: string,
  input: {
    prompt: string;
    name?: string;
    envVars?: Record<string, string>;
    modelId?: string;
  },
): Promise<CreateCloudAgentResult> {
  const body: Record<string, unknown> = {
    prompt: { text: input.prompt },
  };
  if (input.name) body.name = input.name.slice(0, 100);
  if (input.modelId) body.model = { id: input.modelId };
  if (input.envVars && Object.keys(input.envVars).length > 0) {
    body.envVars = input.envVars;
  }

  const res = await fetch(`${CURSOR_API}/v1/agents`, {
    method: 'POST',
    headers: {
      Authorization: authHeader(apiKey),
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Cursor API ${res.status}: ${text.slice(0, 400)}`);
  }

  const data = JSON.parse(text) as {
    agent?: { id?: string; url?: string };
    run?: { id?: string; status?: string };
  };

  const agentId = data.agent?.id;
  const runId = data.run?.id;
  if (!agentId || !runId) {
    throw new Error('Cursor API returned no agent/run id');
  }

  return {
    agentId,
    runId,
    agentUrl: data.agent?.url,
    runStatus: data.run?.status,
  };
}

export async function getCloudAgentRun(
  apiKey: string,
  agentId: string,
  runId: string,
): Promise<{ status: string; result?: string }> {
  const res = await fetch(`${CURSOR_API}/v1/agents/${agentId}/runs/${runId}`, {
    headers: { Authorization: authHeader(apiKey), Accept: 'application/json' },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Cursor run status ${res.status}: ${text.slice(0, 300)}`);
  }
  const data = (await res.json()) as { status?: string; result?: string };
  return { status: data.status ?? 'UNKNOWN', result: data.result };
}

const WORKERS_DEV_URL =
  /https:\/\/(?:[a-z0-9-]+\.)*[a-z0-9-]+\.workers\.dev(?:\/[^\s)"']*)?/gi;

export function extractWorkersDevUrl(text: string | undefined): string | null {
  if (!text) return null;
  const matches = text.match(WORKERS_DEV_URL);
  if (!matches?.length) return null;
  return matches[matches.length - 1]!.replace(/\/$/, '');
}

export function isTerminalRunStatus(status: string): boolean {
  return ['FINISHED', 'ERROR', 'CANCELLED', 'EXPIRED'].includes(status);
}
