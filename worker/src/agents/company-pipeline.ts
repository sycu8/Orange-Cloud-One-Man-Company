import type { AgentRole } from '@omc/shared';

export type RunMode = 'produce' | 'debate' | 'synthesize' | 'deploy';

export interface CompanyPhase {
  id: string;
  label: string;
  roles: AgentRole[];
  mode: RunMode;
}

/** Lean company: strategy → war room debate → ship → review → execute. */
export const COMPANY_PHASES: CompanyPhase[] = [
  {
    id: 'strategy',
    label: 'CEO sets direction',
    roles: ['ceo'],
    mode: 'produce',
  },
  {
    id: 'war_room',
    label: 'War room debate',
    roles: ['cto', 'coo', 'developer_head'],
    mode: 'debate',
  },
  {
    id: 'mvp_lock',
    label: 'MVP scope lock',
    roles: ['developer_head'],
    mode: 'produce',
  },
  {
    id: 'ship',
    label: 'Cloudflare ship plan',
    roles: ['devops_head'],
    mode: 'produce',
  },
  {
    id: 'launch_lean',
    label: 'Lean launch',
    roles: ['cmo'],
    mode: 'produce',
  },
  {
    id: 'reality_check',
    label: 'Reality check',
    roles: ['qa', 'finance'],
    mode: 'debate',
  },
  {
    id: 'execution',
    label: 'Execution board',
    roles: ['orchestrator'],
    mode: 'synthesize',
  },
];

export const LEAN_AGENT_LABELS: Record<AgentRole, string> = {
  ceo: 'CEO',
  cto: 'CTO',
  coo: 'COO',
  devops_head: 'DevOps',
  developer_head: 'Dev Lead',
  cmo: 'CMO',
  marketing_team: 'Marketing',
  qa: 'QA',
  finance: 'Finance',
  orchestrator: 'Chief of Staff',
};
