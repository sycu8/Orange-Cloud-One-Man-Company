export const ARTIFACT_LABELS: Record<string, string> = {
  product_brief: 'Big picture',
  prd: 'What to build',
  mvp_scope: 'Start small',
  execution_plan: 'Action plan',
  phased_roadmap: 'Roadmap',
  timeline: 'Timeline',
  backlog: 'Tasks',
  sprint_plan: 'Sprint',
  launch_plan: 'Launch',
  deployment_plan: 'Shipping',
  cloudflare_checklist: 'Cloud checklist',
  risks_assumptions: 'Risks',
  technical_architecture: 'Tech (advanced)',
  database_schema: 'Database (advanced)',
};

export function friendlyArtifactLabel(type: string): string {
  return ARTIFACT_LABELS[type] ?? type.replace(/_/g, ' ');
}
