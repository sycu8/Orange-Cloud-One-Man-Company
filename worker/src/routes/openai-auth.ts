import { Hono } from 'hono';
import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import {
  completeOpenAiOAuth,
  resolveSiteUrl,
  startOpenAiOAuth,
} from '../services/openai-oauth.js';

export const openaiAuthRoutes = new Hono<{ Bindings: Env }>();

function htmlPage(title: string, body: string): Response {
  return new Response(
    `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${title}</title>
<style>body{font-family:system-ui;max-width:480px;margin:3rem auto;padding:0 1.25rem;background:#0f172a;color:#f8fafc;line-height:1.5}
a{color:#38bdf8}p.error{color:#f87171}</style></head><body>${body}</body></html>`,
    { headers: { 'Content-Type': 'text/html;charset=UTF-8' } },
  );
}

/** Returns JSON { authUrl } for SPA or redirects browser when ?redirect=1 */
openaiAuthRoutes.get('/openai/start', async (c) => {
  let refererOrigin: string | undefined;
  const referer = c.req.header('Referer');
  if (referer) {
    try {
      refererOrigin = new URL(referer).origin;
    } catch {
      refererOrigin = undefined;
    }
  }
  const siteUrl = resolveSiteUrl(
    c.req.query('siteUrl') ?? c.req.header('Origin') ?? refererOrigin,
    c.env.CORS_ORIGIN,
  );
  const returnTo = c.req.query('returnTo') ?? '/settings';

  const { authUrl } = await startOpenAiOAuth(c.env, { siteUrl, returnTo });

  if (c.req.query('redirect') === '1') {
    return c.redirect(authUrl, 302);
  }

  return c.json({ authUrl, siteUrl });
});

openaiAuthRoutes.get('/openai/callback', async (c) => {
  const oauthError = c.req.query('error');
  const oauthDesc = c.req.query('error_description');
  const siteUrl = resolveSiteUrl(c.req.query('siteUrl'), c.env.CORS_ORIGIN);

  if (oauthError) {
    const msg = oauthDesc ?? oauthError;
    return htmlPage(
      'OpenAI login failed',
      `<h1>Could not sign in</h1><p class="error">${escapeHtml(msg)}</p>
       <p><a href="${siteUrl}/settings">Back to Settings</a> — or paste an API key manually.</p>`,
    );
  }

  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!code || !state) {
    return htmlPage(
      'OpenAI login',
      `<h1>Missing authorization</h1><p><a href="${siteUrl}/settings">Return to Settings</a></p>`,
    );
  }

  try {
    const { returnTo } = await completeOpenAiOAuth(c.env, { code, state });
    const dest = `${siteUrl}${returnTo}${returnTo.includes('?') ? '&' : '?'}gpt=connected`;
    return c.redirect(dest, 302);
  } catch (e) {
    const message = e instanceof AppError ? e.message : 'Login failed';
    return htmlPage(
      'OpenAI login failed',
      `<h1>Could not finish sign-in</h1><p class="error">${escapeHtml(message)}</p>
       <p><a href="${siteUrl}/settings">Back to Settings</a></p>`,
    );
  }
});

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
