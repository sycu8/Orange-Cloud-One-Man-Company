import type { FounderInput } from '@omc/shared';
import type { DeployArtifact } from './project-folder.js';
import { mvpScriptName, productionScriptName } from './deploy-script-names.js';

const ARTIFACT_ORDER = [
  'product_brief',
  'mvp_scope',
  'prd',
  'technical_architecture',
  'database_schema',
  'backlog',
  'sprint_plan',
  'deployment_plan',
  'execution_plan',
  'launch_plan',
  'risks_assumptions',
] as const;

function sortArtifacts(artifacts: DeployArtifact[]): DeployArtifact[] {
  const order = new Map(ARTIFACT_ORDER.map((t, i) => [t, i]));
  return [...artifacts].sort((a, b) => {
    const ia = order.get(a.type as (typeof ARTIFACT_ORDER)[number]) ?? 999;
    const ib = order.get(b.type as (typeof ARTIFACT_ORDER)[number]) ?? 999;
    return ia !== ib ? ia - ib : a.type.localeCompare(b.type);
  });
}

function artifactsMarkdown(artifacts: DeployArtifact[], maxChars = 64_000): string {
  const sorted = sortArtifacts(artifacts);
  const parts: string[] = [];
  let total = 0;
  for (const a of sorted) {
    const block = `### ${a.title} (${a.type})\n\n${a.contentMarkdown.slice(0, 8_000)}`;
    if (total + block.length > maxChars) break;
    parts.push(block);
    total += block.length;
  }
  return parts.join('\n\n---\n\n');
}

export function buildCursorDeployRule(
  projectId: string,
  projectName: string,
  mode: 'mvp' | 'production',
): string {
  const scriptName = mode === 'mvp' ? mvpScriptName(projectId) : productionScriptName(projectId);
  return `---
description: Deploy ${projectName} from OMC planning artifacts via Cursor + Cloudflare Workers
globs:
  - "deployments/${projectId}/**"
alwaysApply: false
---

When deploying **${projectName}** (${projectId}):

1. Read artifacts from OMC API \`GET /api/projects/${projectId}/folder\` or local sync under \`companies/${projectId}/\`.
2. Implement the product from **PRD + MVP scope + technical architecture** — not a checklist page.
3. Build under \`deployments/${projectId}/\` as a Cloudflare Worker (vanilla JS or TS + wrangler).
4. Worker script name: \`${scriptName}\`
5. Source Cloudflare creds from env (\`CLOUDFLARE_API_TOKEN\`, \`CLOUDFLARE_ACCOUNT_ID\`) — never commit tokens.
6. Deploy: \`cd deployments/${projectId} && npx wrangler deploy\`
7. Report completion: \`POST /api/projects/${projectId}/cursor-deploy/complete\` with \`workersDevUrl\`, \`scriptName\`, \`mode\`.

${mode === 'production' ? 'Production: multi-file Worker with /api/health, /api/config, and PRD API routes.' : 'MVP: single interactive HTML app served from the Worker.'}
`;
}

export function buildCursorDeployPrompt(input: {
  projectId: string;
  projectName: string;
  founderInput: FounderInput;
  artifacts: DeployArtifact[];
  mode: 'mvp' | 'production';
  apiBase: string;
}): string {
  const scriptName =
    input.mode === 'mvp' ? mvpScriptName(input.projectId) : productionScriptName(input.projectId);
  const founder = input.founderInput;
  const docs = artifactsMarkdown(input.artifacts);

  return `# Ship ${input.projectName} — Cursor deploy (${input.mode})

You are the **Developer Head + DevOps** team for One Man Company. Build and deploy a **real, working app** from the planning artifacts below.

## Product
- **Company:** ${input.projectName}
- **Project ID:** ${input.projectId}
- **Idea:** ${founder.productIdea}
- **Customer:** ${founder.targetCustomer}
- **Goals:** ${founder.productGoals}
- **Constraints:** ${founder.constraints || 'none listed'}
- **Preferred stack:** ${founder.preferredTechStack || 'Cloudflare Workers'}

## Artifacts (${input.artifacts.length} docs — implement exactly)

${docs || '(No artifacts — use founder intake only.)'}

## Build requirements

${input.mode === 'mvp' ? `- Ship a **playable MVP** in one Worker: inline HTML/CSS/JS or a small module bundle.
- User can interact on first visit (forms, buttons, localStorage OK).
- No checklist-only pages, no "coming soon".` : `- Ship a **production Worker**: \`index.js\` router + static assets module.
- Include \`/api/health\`, \`/api/config\`, and API routes from the PRD/architecture.
- Security headers on all responses.`}

## Deploy (Cloudflare)

1. Create app at \`deployments/${input.projectId}/\` with \`wrangler.jsonc\`.
2. Script name **must** be: \`${scriptName}\`
3. Cloudflare credentials are injected as \`CLOUDFLARE_API_TOKEN\` and \`CLOUDFLARE_ACCOUNT_ID\` in your shell — use them with wrangler (no need to source local files).
4. Run \`npx wrangler deploy\` from the app directory.
5. Verify the workers.dev URL loads and core flows work.

## Report back

When deploy succeeds, run (or tell the operator to run):

\`\`\`bash
curl -X POST "${input.apiBase}/api/projects/${input.projectId}/cursor-deploy/complete" \\
  -H "Content-Type: application/json" \\
  -d '{"mode":"${input.mode}","scriptName":"${scriptName}","workersDevUrl":"<your-workers-dev-url>","buildSource":"cursor"}'
\`\`\`

Implement the product from artifacts. Do not reuse templates from other companies.
`;
}
