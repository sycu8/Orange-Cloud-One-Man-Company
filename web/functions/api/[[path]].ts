/** Worker API origin. Set `API_ORIGIN` in Pages project → Settings → Environment variables. */
const DEFAULT_API_ORIGIN = 'https://omc-api.your-subdomain.workers.dev';

/** Forward Access session from browser → Worker (custom domain Access app). */
const ACCESS_HEADERS = [
  'Cf-Access-Jwt-Assertion',
  'Cf-Access-Authenticated-User-Email',
  'CF-Access-Client-Id',
  'CF-Access-Client-Secret',
  'Cookie',
] as const;

export const onRequest: PagesFunction<{ API_ORIGIN?: string }> = async ({ request, env }) => {
  const apiOrigin = (env.API_ORIGIN ?? DEFAULT_API_ORIGIN).replace(/\/$/, '');
  const url = new URL(request.url);
  const target = `${apiOrigin}${url.pathname}${url.search}`;

  const method = request.method;
  let body: string | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    body = await request.text();
  }

  const headers = new Headers();
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  const accept = request.headers.get('Accept');
  if (accept) headers.set('Accept', accept);

  for (const name of ACCESS_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const response = await fetch(target, {
      method,
      headers,
      body,
      redirect: 'manual',
    });

    if (response.status >= 300 && response.status < 400) {
      return Response.json(
        {
          error: 'API proxy blocked by Access on workers.dev — remove Access app for the Worker URL',
          code: 'proxy_access_redirect',
        },
        { status: 502 },
      );
    }

    const text = await response.text();
    const contentTypeOut =
      response.headers.get('Content-Type') ??
      (text.trimStart().startsWith('{') ? 'application/json' : 'text/plain');

    return new Response(text, {
      status: response.status,
      headers: {
        'Content-Type': contentTypeOut,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('API proxy fetch failed', error);
    return Response.json(
      { error: 'API temporarily unavailable.', code: 'proxy_fetch_failed' },
      { status: 502 },
    );
  }
};
