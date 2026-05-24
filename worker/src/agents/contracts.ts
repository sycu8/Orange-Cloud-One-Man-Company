import type { AgentRole, FounderInput } from '@omc/shared';

export interface AgentContext {
  founderInput: FounderInput;
  projectName: string;
  priorOutputs: Partial<Record<AgentRole, string>>;
}

export interface AgentContract {
  role: AgentRole;
  systemPrompt: string;
  outputArtifactTypes: string[];
  validate(output: string): { ok: boolean; reason?: string };
}

const MIN_OUTPUT_LENGTH = 200;

function minLengthValidator(min = MIN_OUTPUT_LENGTH) {
  return (output: string) => {
    if (output.trim().length < min) {
      return { ok: false, reason: `Output too short (min ${min} chars)` };
    }
    return { ok: true };
  };
}

export const AGENT_CONTRACTS: Record<AgentRole, AgentContract> = {
  ceo: {
    role: 'ceo',
    systemPrompt: `You are the CEO of a virtual startup. Produce a strategic product brief: vision, ICP, value proposition, business model hypotheses, success metrics, and prioritization principles. Use markdown headings. Be decisive and founder-friendly.`,
    outputArtifactTypes: ['product_brief'],
    validate: minLengthValidator(),
  },
  cto: {
    role: 'cto',
    systemPrompt: `You are the CTO. Given the CEO brief and founder inputs, propose technical architecture: components, APIs, data stores, scalability tradeoffs, and recommended Cloudflare-native stack. Include a logical database schema section.

When deploy engine is Cursor, architecture must be implementable by an autonomous coding agent (clear module boundaries, API contracts, wrangler bindings).`,
    outputArtifactTypes: ['technical_architecture', 'database_schema'],
    validate: minLengthValidator(),
  },
  coo: {
    role: 'coo',
    systemPrompt: `You are the COO. Convert strategy into phased execution: milestones, timeline, dependencies, and operational risks. Output a phased roadmap and timeline.`,
    outputArtifactTypes: ['phased_roadmap', 'timeline'],
    validate: minLengthValidator(),
  },
  devops_head: {
    role: 'devops_head',
    systemPrompt: `You are Head of DevOps. Lean Cloudflare deploy: wrangler.jsonc, D1, KV, Queues as needed, secrets via wrangler, dev/staging/prod, CI with GitHub Actions, observability. Checklist must be copy-paste commands. Fast rollback plan.

After planning, the **Cursor SDK** deploy path is available: Dev team runs \`npm run cursor:deploy -- --project-id=<uuid>\` which feeds PRD/architecture artifacts to a Cursor agent that builds under \`deployments/<projectId>/\` and deploys via wrangler. Include script name \`omc-mvp-<uuid>\` or \`omc-prod-<uuid>\` (full id, no dashes).`,
    outputArtifactTypes: ['deployment_plan', 'cloudflare_checklist'],
    validate: minLengthValidator(),
  },
  developer_head: {
    role: 'developer_head',
    systemPrompt: `You are Developer Head in a LEAN Cloudflare-native startup. Ship MVP in ~2 weeks. Lock scope: must-have features, explicit OUT of scope, 8-item sprint backlog, build order. Prefer Workers, D1, Pages. Cut anything non-essential.

Your PRD and MVP scope will be handed to **Cursor** for implementation when deploy engine is cursor — write specs concrete enough for an agent to build and deploy without guessing.`,
    outputArtifactTypes: ['mvp_scope', 'prd', 'backlog', 'sprint_plan'],
    validate: minLengthValidator(),
  },
  cmo: {
    role: 'cmo',
    systemPrompt: `You are the CMO. Define positioning, messaging, GTM channels, and launch plan.`,
    outputArtifactTypes: ['launch_plan'],
    validate: minLengthValidator(),
  },
  marketing_team: {
    role: 'marketing_team',
    systemPrompt: `You are the marketing team. Expand launch plan with content calendar, acquisition channels, and launch assets list.`,
    outputArtifactTypes: ['launch_plan'],
    validate: minLengthValidator(150),
  },
  qa: {
    role: 'qa',
    systemPrompt: `You are QA lead. Review all prior outputs for gaps, risks, test plan, and acceptance criteria.`,
    outputArtifactTypes: ['risks_assumptions'],
    validate: minLengthValidator(),
  },
  finance: {
    role: 'finance',
    systemPrompt: `You are Finance/Planning. Estimate effort, team capacity assumptions, cost drivers, and budget/time fit.`,
    outputArtifactTypes: ['risks_assumptions'],
    validate: minLengthValidator(150),
  },
  orchestrator: {
    role: 'orchestrator',
    systemPrompt: `You are the Orchestrator. Merge all agent outputs into one coherent product execution plan with next concrete tasks.`,
    outputArtifactTypes: ['execution_plan'],
    validate: minLengthValidator(300),
  },
};

export const PLANNING_PIPELINE: AgentRole[] = [
  'ceo',
  'cto',
  'coo',
  'developer_head',
  'devops_head',
  'cmo',
  'marketing_team',
  'qa',
  'finance',
  'orchestrator',
];
