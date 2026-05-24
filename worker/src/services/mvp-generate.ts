import type { FounderInput } from '@omc/shared';
import type { LlmProvider } from '../providers/llm/types.js';
import { AppError } from '../lib/errors.js';
import { pickProductFallback } from './mvp-fallbacks.js';
import { isPlaceholderHtml, isValidProductHtml } from './mvp-html-validate.js';

const ARTIFACT_ORDER = [
  'product_brief',
  'mvp_scope',
  'prd',
  'technical_architecture',
  'database_schema',
  'backlog',
  'execution_plan',
  'deployment_plan',
  'launch_plan',
  'risks_assumptions',
  'cloudflare_checklist',
] as const;

const MAX_TOTAL_PROMPT_CHARS = 72_000;
const PRIORITY_ARTIFACT_CHARS = 5_000;
const OTHER_ARTIFACT_CHARS = 2_500;
const CODEGEN_MAX_TOKENS = 16_384;

const SYSTEM_PROMPT = `You are a senior product engineer shipping a working browser MVP in one HTML file.

Output ONLY a complete HTML document starting with <!DOCTYPE html>. No markdown, no code fences, no commentary.

FORBIDDEN (never ship these):
- "MVP checklist" or user-journey checklists
- Static pages that only describe the product
- "Coming soon" or placeholder copy
- Marketing landing pages without working features

REQUIRED:
- Implement the core product from the PRD/MVP scope (e.g. price monitor → add URLs, show prices, alerts; game → playable; SaaS → CRUD workflow)
- One file: inline CSS + vanilla JS in <script>
- Buttons, forms, and state that DO something (localStorage OK)
- Follow team artifacts literally for features and user flows
- Footer: "Built by One Man Company"`;

export function extractHtmlFromLlm(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^<!DOCTYPE html/i.test(trimmed) || /^<html/i.test(trimmed)) {
    return trimmed;
  }
  const fence = trimmed.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fence) {
    const inner = fence[1].trim();
    if (/^<!DOCTYPE html/i.test(inner) || /^<html/i.test(inner)) return inner;
  }
  const docStart = trimmed.search(/<!DOCTYPE html/i);
  const htmlStart = trimmed.search(/<html/i);
  const start = docStart >= 0 ? docStart : htmlStart;
  if (start >= 0) {
    const end = trimmed.lastIndexOf('</html>');
    if (end > start) return trimmed.slice(start, end + 7);
  }
  return null;
}

function sortArtifacts(
  artifacts: Array<{ type: string; title: string; contentMarkdown: string }>,
) {
  const orderIndex = new Map(ARTIFACT_ORDER.map((t, i) => [t, i]));
  return [...artifacts].sort((a, b) => {
    const ia = orderIndex.get(a.type as (typeof ARTIFACT_ORDER)[number]) ?? 999;
    const ib = orderIndex.get(b.type as (typeof ARTIFACT_ORDER)[number]) ?? 999;
    return ia !== ib ? ia - ib : a.type.localeCompare(b.type);
  });
}

function buildArtifactsSection(
  artifacts: Array<{ type: string; title: string; contentMarkdown: string }>,
  maxChars = MAX_TOTAL_PROMPT_CHARS,
): string {
  if (artifacts.length === 0) {
    return '(No planning artifacts — use founder intake only.)';
  }
  const sorted = sortArtifacts(artifacts);
  const prioritySet = new Set<string>(ARTIFACT_ORDER);
  const parts: string[] = [];
  let total = 0;
  for (const a of sorted) {
    const limit = prioritySet.has(a.type) ? PRIORITY_ARTIFACT_CHARS : OTHER_ARTIFACT_CHARS;
    const block = `## ${a.title} (${a.type})\n${a.contentMarkdown.slice(0, limit)}`;
    if (total + block.length > maxChars) break;
    parts.push(block);
    total += block.length;
  }
  return parts.join('\n\n');
}

function coreFeaturesFromArtifacts(
  artifacts: Array<{ type: string; contentMarkdown: string }>,
): string {
  const prd = artifacts.find((a) => a.type === 'prd')?.contentMarkdown ?? '';
  const scope = artifacts.find((a) => a.type === 'mvp_scope')?.contentMarkdown ?? '';
  const brief = artifacts.find((a) => a.type === 'product_brief')?.contentMarkdown ?? '';
  return [scope, prd, brief]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2_500);
}

function buildUserPrompt(
  input: GenerateMvpInput,
  artifactsBlock: string,
  attempt: number,
): string {
  const founder = input.founderInput;
  const core = coreFeaturesFromArtifacts(input.artifacts);
  const retryNote =
    attempt > 1
      ? `\n\nRETRY ${attempt}: Previous output was invalid. You MUST implement these features:\n${core}\nReturn complete <!DOCTYPE html> only.`
      : '';

  return [
    `# Build the live MVP for: ${input.projectName}`,
    '',
    '## Founder intake',
    `Product idea: ${founder.productIdea}`,
    `Target customer: ${founder.targetCustomer}`,
    `Positioning: ${founder.marketPositioning}`,
    `Goals: ${founder.productGoals}`,
    founder.constraints ? `Constraints: ${founder.constraints}` : '',
    '',
    `## Team artifacts (${input.artifacts.length} docs — implement requirements exactly)`,
    artifactsBlock,
    '',
    '## Must implement (from PRD / MVP scope)',
    core || founder.productIdea,
    '',
    'Ship working software the user can interact with on first visit. Not a checklist. Not a description page.',
    retryNote,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface GenerateMvpInput {
  projectName: string;
  founderInput: FounderInput;
  artifacts: Array<{ type: string; title: string; contentMarkdown: string }>;
}

export interface GenerateMvpResult {
  html: string;
  model: string;
  source: 'llm' | 'fallback';
}

async function tryLlmOnce(
  llm: LlmProvider,
  userPrompt: string,
): Promise<{ html: string; model: string } | null> {
  const result = await llm.complete({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.2,
    maxTokens: CODEGEN_MAX_TOKENS,
    agentRole: 'developer_head',
    taskKind: 'mvp_codegen',
  });

  const html = extractHtmlFromLlm(result.content);
  if (!html || !isValidProductHtml(html)) return null;
  if (html.length > 900_000) {
    throw new AppError('Generated MVP HTML is too large to deploy', 502, 'mvp_html_too_large');
  }
  return { html, model: result.model };
}

export async function generateMvpHtml(
  llm: LlmProvider,
  input: GenerateMvpInput,
): Promise<GenerateMvpResult> {
  const artifactsText = input.artifacts.map((a) => a.contentMarkdown).join('\n');
  const fullBlock = buildArtifactsSection(input.artifacts);
  const compactBlock = buildArtifactsSection(input.artifacts, 12_000);

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const block = attempt === 3 ? compactBlock : fullBlock;
      const prompt = buildUserPrompt(input, block, attempt);
      const out = await tryLlmOnce(llm, prompt);
      if (out) {
        return { html: out.html, model: out.model, source: 'llm' };
      }
    } catch (error) {
      lastError = error;
      if (error instanceof AppError && error.code === 'mvp_html_too_large') throw error;
    }
  }

  console.warn('MVP codegen fell back after LLM retries', lastError);
  return {
    html: pickProductFallback(input.projectName, input.founderInput, artifactsText),
    model: 'fallback',
    source: 'fallback',
  };
}

export function rejectPlaceholderHtml(html: string): void {
  if (isPlaceholderHtml(html)) {
    throw new AppError('Generated output was a placeholder, not a product', 502, 'mvp_placeholder');
  }
}
