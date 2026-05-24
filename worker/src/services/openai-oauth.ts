import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import { generateOAuthState, generatePkce } from '../lib/pkce.js';
import { ensureDefaultWorkspace } from '../db/projects.js';
import { setWorkspaceOpenAiKey } from './llm-keys.js';

const PLACEHOLDER_CLIENT_ID = 'REPLACE_WITH_OPENAI_OAUTH_CLIENT_ID';
const DEFAULT_ISSUER = 'https://auth.openai.com';
const STATE_TTL_SECONDS = 600;
const ORIGINATOR = 'one_man_company_web';

export interface OAuthPending {
  verifier: string;
  redirectUri: string;
  returnTo: string;
  workspaceId: string;
}

function stateKey(state: string): string {
  return `oauth_openai:${state}`;
}

export function resolveSiteUrl(origin: string | undefined, fallback: string): string {
  if (!origin) return fallback.replace(/\/$/, '');
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      return u.origin;
    }
  } catch {
    /* ignore */
  }
  return fallback.replace(/\/$/, '');
}

export function oauthConfig(env: Env) {
  return {
    clientId: env.OPENAI_OAUTH_CLIENT_ID ?? PLACEHOLDER_CLIENT_ID,
    issuer: (env.OPENAI_OAUTH_ISSUER ?? DEFAULT_ISSUER).replace(/\/$/, ''),
  };
}

export async function startOpenAiOAuth(
  env: Env,
  input: { siteUrl: string; returnTo?: string },
): Promise<{ authUrl: string; state: string }> {
  const { clientId, issuer } = oauthConfig(env);
  const siteUrl = input.siteUrl.replace(/\/$/, '');
  const redirectUri = `${siteUrl}/api/auth/openai/callback`;
  const returnTo = input.returnTo?.startsWith('/') ? input.returnTo : '/settings';
  const workspaceId = await ensureDefaultWorkspace(env.DB);

  const { verifier, challenge } = await generatePkce();
  const state = generateOAuthState();

  const pending: OAuthPending = {
    verifier,
    redirectUri,
    returnTo,
    workspaceId,
  };
  await env.CACHE.put(stateKey(state), JSON.stringify(pending), {
    expirationTtl: STATE_TTL_SECONDS,
  });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'openid profile email offline_access',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    id_token_add_organizations: 'true',
    codex_cli_simplified_flow: 'true',
    originator: ORIGINATOR,
  });

  const authUrl = `${issuer}/oauth/authorize?${params.toString()}`;
  return { authUrl, state };
}

async function exchangeCodeForTokens(
  issuer: string,
  clientId: string,
  redirectUri: string,
  code: string,
  verifier: string,
): Promise<{ id_token: string; access_token: string; refresh_token?: string }> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: verifier,
  });

  const res = await fetch(`${issuer}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new AppError(
      parseOAuthError(text, res.status),
      res.status === 401 ? 401 : 400,
      'openai_oauth_failed',
    );
  }

  return JSON.parse(text) as {
    id_token: string;
    access_token: string;
    refresh_token?: string;
  };
}

async function exchangeIdTokenForApiKey(
  issuer: string,
  clientId: string,
  idToken: string,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
    client_id: clientId,
    requested_token: 'openai-api-key',
    subject_token: idToken,
    subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
  });

  const res = await fetch(`${issuer}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new AppError(
      parseOAuthError(text, res.status),
      400,
      'openai_api_key_exchange_failed',
    );
  }

  const data = JSON.parse(text) as { access_token: string };
  if (!data.access_token?.startsWith('sk-')) {
    throw new AppError(
      'OpenAI login succeeded but no API key was returned. Try pasting a key from platform.openai.com/api-keys instead.',
      400,
      'openai_api_key_exchange_failed',
    );
  }
  return data.access_token;
}

function parseOAuthError(body: string, status: number): string {
  try {
    const j = JSON.parse(body) as {
      error_description?: string;
      error?: string | { message?: string };
    };
    if (typeof j.error === 'object' && j.error?.message) return j.error.message;
    if (j.error_description) return j.error_description;
    if (typeof j.error === 'string') return j.error;
  } catch {
    /* ignore */
  }
  if (status === 403) {
    return 'OpenAI denied login. You may need ChatGPT Plus/Pro and billing enabled on your account.';
  }
  return `OpenAI login failed (${status}). Try manual API key instead.`;
}

export async function completeOpenAiOAuth(
  env: Env,
  input: { code: string; state: string },
): Promise<{ returnTo: string; apiKeyStored: boolean }> {
  const raw = await env.CACHE.get(stateKey(input.state));
  if (!raw) {
    throw new AppError('Login session expired. Start Sign in with OpenAI again.', 400, 'oauth_state_expired');
  }
  await env.CACHE.delete(stateKey(input.state));

  const pending = JSON.parse(raw) as OAuthPending;
  const { clientId, issuer } = oauthConfig(env);

  const tokens = await exchangeCodeForTokens(
    issuer,
    clientId,
    pending.redirectUri,
    input.code,
    pending.verifier,
  );

  const apiKey = await exchangeIdTokenForApiKey(issuer, clientId, tokens.id_token);
  await setWorkspaceOpenAiKey(env, apiKey, pending.workspaceId);

  if (tokens.refresh_token) {
    await env.CACHE.put(
      `openai_refresh:${pending.workspaceId}`,
      tokens.refresh_token,
      { expirationTtl: 60 * 60 * 24 * 90 },
    );
  }

  return { returnTo: pending.returnTo, apiKeyStored: true };
}
