export const AGENT_ROLES = [
  'ceo',
  'cto',
  'coo',
  'devops_head',
  'developer_head',
  'cmo',
  'marketing_team',
  'qa',
  'finance',
  'orchestrator',
] as const;

export type AgentRole = (typeof AGENT_ROLES)[number];

export const AGENT_DISPLAY_NAMES: Record<AgentRole, string> = {
  ceo: 'CEO',
  cto: 'CTO',
  coo: 'COO',
  devops_head: 'Head of DevOps',
  developer_head: 'Developer Head',
  cmo: 'CMO',
  marketing_team: 'Marketing Team',
  qa: 'QA',
  finance: 'Finance & Planning',
  orchestrator: 'Orchestrator',
};
