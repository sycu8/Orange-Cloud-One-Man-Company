/** Cloudflare Worker script names — full UUID avoids prefix collisions between companies. */
export function mvpScriptName(projectId: string): string {
  return `omc-mvp-${projectId.replace(/-/g, '')}`;
}

export function productionScriptName(projectId: string): string {
  return `omc-prod-${projectId.replace(/-/g, '')}`;
}
