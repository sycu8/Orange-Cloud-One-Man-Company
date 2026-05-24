/** Desk agents shown in the pixel office (maps to planning pipeline roles). */
export const OFFICE_AGENTS = [
  { id: 'ceo', label: 'CEO', short: 'CEO', color: '#e8b86d' },
  { id: 'cto', label: 'CTO', short: 'CTO', color: '#7ec8e3' },
  { id: 'coo', label: 'COO', short: 'COO', color: '#c9a0dc' },
  { id: 'developer_head', label: 'Dev Lead', short: 'DEV', color: '#8fdc8f' },
  { id: 'devops_head', label: 'DevOps', short: 'OPS', color: '#f4a261' },
  { id: 'cmo', label: 'CMO', short: 'MKT', color: '#ff8fab' },
] as const;

export type OfficeAgentId = (typeof OFFICE_AGENTS)[number]['id'];
