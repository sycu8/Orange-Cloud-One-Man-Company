import type { Env } from '../env.js';

export interface AiGatewayConfig {
  accountId: string;
  gatewayId: string;
  /** Optional Cloudflare API token for cf-aig-authorization header */
  cfToken?: string;
}

export function resolveAiGateway(env: Env): AiGatewayConfig | null {
  if (env.AI_GATEWAY_ENABLED === 'false') return null;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID ?? env.AI_GATEWAY_ACCOUNT_ID;
  const gatewayId = env.AI_GATEWAY_ID ?? 'default';
  if (!accountId) return null;
  return {
    accountId,
    gatewayId,
    cfToken: env.AI_GATEWAY_TOKEN ?? env.CLOUDFLARE_API_TOKEN,
  };
}

export function gatewayChatCompletionsUrl(config: AiGatewayConfig): string {
  return `https://gateway.ai.cloudflare.com/v1/${config.accountId}/${config.gatewayId}/compat/chat/completions`;
}

/** Unified API model id: openai/gpt-3.5-turbo */
export function gatewayModelId(model: string): string {
  return model.startsWith('openai/') ? model : `openai/${model}`;
}

export function gatewayExtraHeaders(config: AiGatewayConfig): Record<string, string> {
  if (!config.cfToken) return {};
  return { 'cf-aig-authorization': `Bearer ${config.cfToken}` };
}
