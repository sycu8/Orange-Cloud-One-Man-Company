#!/usr/bin/env node
/**
 * Run a Cursor agent to build + deploy a company app from OMC planning artifacts.
 *
 * Usage:
 *   CURSOR_API_KEY=... npm run cursor:deploy -- --project-id=<uuid> [--mode=mvp|production]
 *
 * Requires: @cursor/sdk (optional devDependency), Cloudflare creds via scripts/load-cf-env.sh
 */
import { parseArgs } from 'node:util';

const DEFAULT_API = process.env.OMC_API_BASE ?? 'https://omc-api.your-subdomain.workers.dev';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  return JSON.parse(text) as T;
}

async function main() {
  const { values } = parseArgs({
    options: {
      'project-id': { type: 'string' },
      mode: { type: 'string', default: 'mvp' },
      'api-base': { type: 'string', default: DEFAULT_API },
      'dry-run': { type: 'boolean', default: false },
    },
  });

  const projectId = values['project-id'];
  const mode = values.mode === 'production' ? 'production' : 'mvp';
  const apiBase = (values['api-base'] ?? DEFAULT_API).replace(/\/$/, '');

  if (!projectId) {
    console.error('Usage: npm run cursor:deploy -- --project-id=<uuid> [--mode=mvp|production]');
    process.exit(1);
  }

  const apiKey = process.env.CURSOR_API_KEY;
  if (!apiKey && !values['dry-run']) {
    console.error('Set CURSOR_API_KEY (https://cursor.com/settings) or pass --dry-run to print the prompt only.');
    process.exit(1);
  }

  console.log(`Preparing Cursor deploy for ${projectId} (${mode})…`);
  const prepared = await fetchJson<{
    prompt: string;
    cliCommand: string;
    scriptName: string;
    callbackUrl: string;
    projectName: string;
  }>(`${apiBase}/api/projects/${projectId}/deploy-cursor`, {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });

  if (values['dry-run']) {
    console.log('\n--- Deploy prompt ---\n');
    console.log(prepared.prompt);
    console.log('\n--- Script name ---\n', prepared.scriptName);
    console.log('\n--- Callback ---\n', prepared.callbackUrl);
    return;
  }

  let Agent: typeof import('@cursor/sdk').Agent;
  try {
    ({ Agent } = await import('@cursor/sdk'));
  } catch {
    console.error('Install @cursor/sdk: npm install -D @cursor/sdk');
    console.error('\nPrepared prompt saved at OMC R2. CLI command:', prepared.cliCommand);
    process.exit(1);
  }

  const repoRoot = process.cwd();
  console.log(`Launching Cursor agent for "${prepared.projectName}" in ${repoRoot}…`);

  const result = await Agent.prompt(prepared.prompt, {
    apiKey,
    model: { id: 'composer-2.5' },
    local: { cwd: repoRoot },
  });

  console.log('\n--- Cursor agent finished ---');
  console.log('Status:', result.status);
  if (result.result) {
    console.log(result.result.slice(0, 4000));
  }

  if (result.status === 'error') {
    process.exit(2);
  }

  console.log('\nIf the agent deployed successfully, report the URL:');
  console.log(`curl -X POST "${prepared.callbackUrl}" \\`);
  console.log(`  -H "Content-Type: application/json" \\`);
  console.log(
    `  -d '{"mode":"${mode}","scriptName":"${prepared.scriptName}","workersDevUrl":"<url>","buildSource":"cursor","cursorAgentId":"${result.id ?? ''}"}'`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
