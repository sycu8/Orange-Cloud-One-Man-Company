import { z } from 'zod';
import type { FounderInput } from '@omc/shared';
import type { LlmProvider } from '../providers/llm/types.js';
import { AppError } from '../lib/errors.js';
import { extractHtmlFromLlm } from './mvp-generate.js';
import { guessContentType, normalizeAssetPath, type StaticAsset } from './production-bundle.js';
import { detectProductKind, fallbackApiPaths, pickProductFallback } from './mvp-fallbacks.js';
import { isValidProductHtml } from './mvp-html-validate.js';

const staticFileSchema = z.object({
  path: z.string().min(1),
  content: z.string().min(1),
  contentType: z.string().optional(),
});

const productionAppSchema = z.object({
  staticFiles: z.array(staticFileSchema).min(1),
  apiPaths: z
    .array(z.string().refine((p) => p.startsWith('/api/'), { message: 'API path must start with /api/' }))
    .optional()
    .default([]),
  description: z.string().optional(),
});

export type ProductionAppSpec = z.infer<typeof productionAppSchema>;

const ARTIFACT_ORDER = [
  'product_brief',
  'mvp_scope',
  'prd',
  'technical_architecture',
  'deployment_plan',
  'backlog',
  'execution_plan',
] as const;

const SYSTEM_PROMPT = `You are a senior full-stack engineer shipping a production-ready web application for Cloudflare Workers.

Return JSON only (no markdown) with this shape:
{
  "description": "one line summary",
  "apiPaths": ["/api/example"],
  "staticFiles": [
    { "path": "/index.html", "content": "<!DOCTYPE html>...", "contentType": "text/html;charset=UTF-8" },
    { "path": "/styles.css", "content": "...", "contentType": "text/css;charset=UTF-8" },
    { "path": "/app.js", "content": "...", "contentType": "application/javascript;charset=UTF-8" }
  ]
}

Rules:
- Minimum files: /index.html, /styles.css, /app.js (vanilla JS, no React build step)
- The app must be fully functional in the browser (real product behavior from PRD)
- NEVER ship checklists, journey trackers, or marketing-only pages
- Use apiPaths for REST endpoints the UI calls (e.g. /api/watchlist, /api/prices)
- Separate concerns: HTML structure, CSS in styles.css, logic in app.js
- Include <meta name="viewport"> and accessible markup
- Footer: "Built by One Man Company"
- No external CDN scripts unless essential
- Keep total JSON under 120000 characters`;

function buildArtifactsBlock(
  artifacts: Array<{ type: string; title: string; contentMarkdown: string }>,
): string {
  const byType = new Map(artifacts.map((a) => [a.type, a]));
  const parts: string[] = [];
  for (const type of ARTIFACT_ORDER) {
    const a = byType.get(type);
    if (a) parts.push(`### ${a.title} (${type})\n${a.contentMarkdown.slice(0, 4000)}`);
  }
  for (const a of artifacts) {
    if ((ARTIFACT_ORDER as readonly string[]).includes(a.type)) continue;
    parts.push(`### ${a.title} (${a.type})\n${a.contentMarkdown.slice(0, 2000)}`);
  }
  return parts.join('\n\n') || '(use founder intake only)';
}

export interface GenerateProductionInput {
  projectName: string;
  founderInput: FounderInput;
  artifacts: Array<{ type: string; title: string; contentMarkdown: string }>;
}

export interface GenerateProductionResult {
  spec: ProductionAppSpec;
  assets: StaticAsset[];
  model: string;
  source: 'llm' | 'fallback';
}

function htmlToSplitFiles(html: string, projectName: string): StaticAsset[] {
  const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const scriptMatch = html.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
  const styles = styleMatch?.[1]?.trim() ?? 'body{font-family:system-ui;margin:0;padding:1rem}';
  const script = scriptMatch?.[1]?.trim() ?? "console.log('app');";
  let bodyHtml = html;
  if (styleMatch) bodyHtml = bodyHtml.replace(styleMatch[0], '');
  if (scriptMatch) bodyHtml = bodyHtml.replace(scriptMatch[0], '');
  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${projectName}</title>
<link rel="stylesheet" href="/styles.css"/>
</head>
<body>
${bodyHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? bodyHtml}
<script src="/app.js" defer></script>
</body>
</html>`;
  return [
    { path: '/index.html', contentType: 'text/html;charset=UTF-8', body: indexHtml },
    { path: '/styles.css', contentType: 'text/css;charset=UTF-8', body: styles },
    { path: '/app.js', contentType: 'application/javascript;charset=UTF-8', body: script },
  ];
}

function fallbackProductionAssets(
  projectName: string,
  founder: FounderInput,
  artifactsText: string,
): StaticAsset[] {
  const html = pickProductFallback(projectName, founder, artifactsText);
  return htmlToSplitFiles(html, projectName);
}

export async function generateProductionApp(
  llm: LlmProvider,
  input: GenerateProductionInput,
): Promise<GenerateProductionResult> {
  const founder = input.founderInput;
  const artifactsText = input.artifacts.map((a) => a.contentMarkdown).join('\n');
  const userPrompt = [
    `# Production app: ${input.projectName}`,
    '',
    '## Founder intake',
    JSON.stringify(founder, null, 2),
    '',
    '## Team artifacts',
    buildArtifactsBlock(input.artifacts),
    '',
    'Build the production v1 app: multi-file, API paths, full client functionality. Implement PRD — not a checklist.',
  ].join('\n');

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await llm.complete({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content:
              attempt > 1
                ? `${userPrompt}\n\nRETRY ${attempt}: Valid JSON only. Build the real product from PRD/MVP scope.`
                : userPrompt,
          },
        ],
        temperature: 0.2,
        maxTokens: 16_384,
        jsonMode: true,
        agentRole: 'developer_head',
        taskKind: 'production_codegen',
      });

      let parsed: unknown;
      try {
        parsed = JSON.parse(result.content);
      } catch {
        throw new AppError('Invalid JSON from production codegen', 502, 'production_json_invalid');
      }

      const spec = productionAppSchema.parse(parsed);
      const assets: StaticAsset[] = spec.staticFiles.map((f) => ({
        path: normalizeAssetPath(f.path),
        contentType: f.contentType ?? guessContentType(f.path),
        body: f.content,
      }));

      if (!assets.some((a) => a.path === '/index.html')) {
        throw new AppError('Production app missing index.html', 502, 'production_no_index');
      }

      const bundleText = assets.map((a) => a.body).join('\n');
      if (!isValidProductHtml(bundleText)) {
        throw new AppError('Production bundle is not an interactive product', 502, 'production_invalid');
      }

      const apiPaths = [
        '/api/health',
        '/api/config',
        ...spec.apiPaths.filter((p) => p !== '/api/health' && p !== '/api/config'),
      ];

      return {
        spec: { ...spec, apiPaths },
        assets,
        model: result.model,
        source: 'llm',
      };
    } catch (error) {
      lastError = error;
    }
  }

  console.warn('Production codegen fell back after retries', lastError);
  const assets = fallbackProductionAssets(input.projectName, founder, artifactsText);
  const kind = detectProductKind(input.projectName, founder, artifactsText);
  return {
    spec: {
      staticFiles: assets.map((a) => ({
        path: a.path,
        content: a.body,
        contentType: a.contentType,
      })),
      apiPaths: ['/api/health', ...fallbackApiPaths(kind)],
      description: 'Product fallback bundle',
    },
    assets,
    model: 'fallback',
    source: 'fallback',
  };
}

/** If LLM returns single HTML in staticFiles, split it. */
export function coerceProductionAssets(
  spec: ProductionAppSpec,
  projectName: string,
): { assets: StaticAsset[]; apiPaths: string[] } {
  if (spec.staticFiles.length === 1 && spec.staticFiles[0]!.path.endsWith('.html')) {
    const html = extractHtmlFromLlm(spec.staticFiles[0]!.content) ?? spec.staticFiles[0]!.content;
    const assets = htmlToSplitFiles(html, projectName);
    return {
      assets,
      apiPaths: ['/api/health', '/api/config', ...(spec.apiPaths ?? [])],
    };
  }

  const assets = spec.staticFiles.map((f) => ({
    path: normalizeAssetPath(f.path),
    contentType: f.contentType ?? guessContentType(f.path),
    body: f.content,
  }));

  return {
    assets,
    apiPaths: [
      '/api/health',
      '/api/config',
      ...(spec.apiPaths ?? []).filter((p) => p !== '/api/health' && p !== '/api/config'),
    ],
  };
}
