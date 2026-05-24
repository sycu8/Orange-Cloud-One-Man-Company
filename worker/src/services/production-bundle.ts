/** Assembles a production Worker with static assets module + security headers + API stubs. */

export interface StaticAsset {
  path: string;
  contentType: string;
  body: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html;charset=UTF-8',
  '.css': 'text/css;charset=UTF-8',
  '.js': 'application/javascript;charset=UTF-8',
  '.json': 'application/json;charset=UTF-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain;charset=UTF-8',
};

export function guessContentType(path: string): string {
  const dot = path.lastIndexOf('.');
  const ext = dot >= 0 ? path.slice(dot) : '';
  return MIME[ext] ?? 'application/octet-stream';
}

export function normalizeAssetPath(path: string): string {
  let p = path.trim();
  if (!p.startsWith('/')) p = `/${p}`;
  if (p === '/') return '/index.html';
  return p;
}

function escapeForJsString(s: string): string {
  return JSON.stringify(s);
}

export function buildAssetsModule(assets: StaticAsset[]): string {
  const entries = assets.map((a) => {
    const path = normalizeAssetPath(a.path);
    return `  ${escapeForJsString(path)}: { contentType: ${escapeForJsString(a.contentType)}, body: ${escapeForJsString(a.body)} }`;
  });
  return `export const ASSETS = {\n${entries.join(',\n')}\n};\n`;
}

export function buildProductionRouterModule(apiPaths: string[]): string {
  const pathList = JSON.stringify(apiPaths);
  return `import { ASSETS } from './assets.js';

const API_PATHS = new Set(${pathList});

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'content-type': 'application/json;charset=UTF-8',
      'cache-control': 'no-store',
    },
  });
}

async function handleApi(request, url) {
  const path = url.pathname;
  if (path === '/api/health') {
    return json({ ok: true, service: 'omc-production', ts: new Date().toISOString() });
  }
  if (path === '/api/config' && request.method === 'GET') {
    return json({
      version: '1.0.0',
      environment: 'production',
      endpoints: [...API_PATHS],
    });
  }
  if (API_PATHS.has(path)) {
    if (request.method === 'GET') {
      return json({ path, data: [], message: 'Wire this endpoint to your backend or D1 in a later release.' });
    }
    if (request.method === 'POST') {
      let body = null;
      try { body = await request.json(); } catch { /* empty */ }
      return json({ path, received: body, stored: false, message: 'Accepted (in-memory stub).' }, 201);
    }
  }
  return json({ error: 'Not found' }, 404);
}

function serveAsset(pathname) {
  const asset = ASSETS[pathname] || ASSETS['/index.html'];
  if (!asset) {
    return new Response('Not Found', { status: 404, headers: SECURITY_HEADERS });
  }
  return new Response(asset.body, {
    headers: {
      ...SECURITY_HEADERS,
      'content-type': asset.contentType,
      'cache-control': asset.contentType.includes('html') ? 'no-cache' : 'public, max-age=3600',
    },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, url);
    }
    let path = url.pathname;
    if (path.endsWith('/') && path.length > 1) path = path.slice(0, -1);
    if (path === '/') path = '/index.html';
    if (!ASSETS[path] && path.includes('.')) {
      return new Response('Not Found', { status: 404, headers: SECURITY_HEADERS });
    }
    return serveAsset(ASSETS[path] ? path : '/index.html');
  },
};
`;
}

export function buildProductionWorkerModules(
  assets: StaticAsset[],
  apiPaths: string[],
): { name: string; content: string }[] {
  return [
    { name: 'assets.js', content: buildAssetsModule(assets) },
    { name: 'index.js', content: buildProductionRouterModule(apiPaths) },
  ];
}
