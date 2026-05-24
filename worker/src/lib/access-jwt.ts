import type { Env } from '../env.js';

export interface AccessJwtPayload {
  sub?: string;
  email?: string;
  common_name?: string;
  aud?: string | string[];
  iss?: string;
  exp?: number;
  iat?: number;
}

interface JwkKey {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

let cachedCerts: { fetchedAt: number; keys: JwkKey[] } | null = null;
const CERTS_TTL_MS = 5 * 60 * 1000;

function teamHost(teamDomain: string): string {
  return teamDomain.includes('.') ? teamDomain : `${teamDomain}.cloudflareaccess.com`;
}

function teamCertsUrl(teamDomain: string): string {
  return `https://${teamHost(teamDomain)}/cdn-cgi/access/certs`;
}

function issuerUrl(teamDomain: string): string {
  return `https://${teamHost(teamDomain)}`;
}

function normalizeIssuer(iss: string): string {
  return iss.replace(/\/+$/, '');
}

function tokenAudiences(aud: string | string[] | undefined): string[] {
  if (!aud) return [];
  return Array.isArray(aud) ? aud : [aud];
}

function audienceMatches(payloadAud: string | string[] | undefined, allowed: string[]): boolean {
  const tokenAuds = tokenAudiences(payloadAud);
  return tokenAuds.some((a) => allowed.includes(a));
}

/** Read Access JWT from Cf-Access-Jwt-Assertion header or CF_Authorization cookie. */
export function extractAccessJwt(headers: Headers): string | undefined {
  const header = headers.get('Cf-Access-Jwt-Assertion');
  if (header) return header;

  const cookie = headers.get('Cookie');
  if (!cookie) return undefined;

  for (const part of cookie.split(';')) {
    const trimmed = part.trim();
    if (!trimmed.startsWith('CF_Authorization=')) continue;
    const value = trimmed.slice('CF_Authorization='.length);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

function audiences(env: Env): string[] {
  return (env.ACCESS_AUD ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function base64UrlDecode(input: string): Uint8Array {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonPart<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlDecode(part))) as T;
}

async function fetchCertKeys(teamDomain: string): Promise<JwkKey[]> {
  const now = Date.now();
  if (cachedCerts && now - cachedCerts.fetchedAt < CERTS_TTL_MS) {
    return cachedCerts.keys;
  }

  const res = await fetch(teamCertsUrl(teamDomain), { cf: { cacheTtl: 300 } });
  if (!res.ok) {
    throw new Error(`Failed to fetch Access certs: ${res.status}`);
  }
  const data = (await res.json()) as { keys?: JwkKey[]; public_certs?: never };
  const keys = data.keys ?? [];
  cachedCerts = { fetchedAt: now, keys };
  return keys;
}

async function importRsaKey(jwk: JwkKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256' },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
}

async function verifySignature(token: string, key: CryptoKey): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [headerB64, payloadB64, sigB64] = parts;
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sig = base64UrlDecode(sigB64);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data);
}

export async function verifyAccessJwt(token: string, env: Env): Promise<AccessJwtPayload> {
  const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim();
  if (!teamDomain) throw new Error('ACCESS_TEAM_DOMAIN is not configured');

  const audList = audiences(env);
  if (audList.length === 0) throw new Error('ACCESS_AUD is not configured');

  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed Access JWT');

  const header = decodeJsonPart<{ kid?: string; alg?: string }>(parts[0]!);
  const payload = decodeJsonPart<AccessJwtPayload>(parts[1]!);

  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) {
    throw new Error('Access JWT expired');
  }

  if (normalizeIssuer(payload.iss ?? '') !== normalizeIssuer(issuerUrl(teamDomain))) {
    throw new Error('Access JWT issuer mismatch');
  }

  if (!audienceMatches(payload.aud, audList)) {
    throw new Error('Access JWT audience mismatch');
  }

  const keys = await fetchCertKeys(teamDomain);
  if (keys.length === 0) throw new Error('No Access cert keys available');

  const candidates = header.kid ? keys.filter((k) => k.kid === header.kid) : [];
  const jwksToTry = candidates.length > 0 ? candidates : keys;

  let valid = false;
  for (const jwk of jwksToTry) {
    const cryptoKey = await importRsaKey(jwk);
    if (await verifySignature(token, cryptoKey)) {
      valid = true;
      break;
    }
  }
  if (!valid) throw new Error('Access JWT signature invalid');

  return payload;
}

export function accessBypassPaths(env: Env): string[] {
  return (env.ACCESS_BYPASS_PATHS ?? '/api/health')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAccessProtected(env: Env): boolean {
  return env.ACCESS_ENABLED === 'true';
}
