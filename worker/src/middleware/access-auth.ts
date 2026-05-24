import { createMiddleware } from 'hono/factory';
import type { Env } from '../env.js';
import {
  accessBypassPaths,
  extractAccessJwt,
  isAccessProtected,
  verifyAccessJwt,
} from '../lib/access-jwt.js';

export type AccessVariables = {
  accessUserEmail?: string;
  accessSub?: string;
};

export const accessAuthMiddleware = createMiddleware<{ Bindings: Env; Variables: AccessVariables }>(
  async (c, next) => {
    if (!isAccessProtected(c.env)) {
      await next();
      return;
    }

    const path = new URL(c.req.url).pathname;
    if (accessBypassPaths(c.env).some((p) => path === p || path.startsWith(`${p}/`))) {
      await next();
      return;
    }

    const jwt = extractAccessJwt(c.req.raw.headers);
    if (!jwt) {
      return c.json(
        {
          error: 'Cloudflare Access login required',
          code: 'access_required',
        },
        401,
      );
    }

    try {
      const payload = await verifyAccessJwt(jwt, c.env);
      const email =
        (typeof payload.email === 'string' && payload.email) ||
        (typeof payload.common_name === 'string' && payload.common_name) ||
        undefined;
      if (email) c.set('accessUserEmail', email);
      if (typeof payload.sub === 'string') c.set('accessSub', payload.sub);
      await next();
    } catch (error) {
      console.error('Access JWT rejected', error);
      return c.json(
        {
          error: 'Invalid or expired Cloudflare Access session',
          code: 'access_invalid',
        },
        403,
      );
    }
  },
);
