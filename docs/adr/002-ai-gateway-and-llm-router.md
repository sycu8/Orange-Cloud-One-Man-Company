# ADR 002: LLM router — OpenAI direct vs Cloudflare AI Gateway

## Status

Proposed — 2026-05-23

## Context

- Users can connect a personal OpenAI key (KV).
- Product goal: support **multiple models and providers** without rewriting agents.
- Cloudflare **AI Gateway** offers unified endpoint, caching, rate limits, analytics, and provider routing.

## Decision

Introduce an **`LlmRouter`** that selects a provider implementation per workspace policy and agent role:

```
AgentRunner → LlmRouter.resolve(workspaceId, agentRole) → LlmProvider
```

Implementations:

1. `OpenAiDirectProvider` — existing; `api.openai.com` + user `sk-*`.
2. `AiGatewayProvider` — `https://gateway.ai.cloudflare.com/v1/{account_id}/{gateway_id}/openai/chat/completions` (and provider-specific paths as needed).
3. `WorkersAiProvider` — existing; for economy tier / fallback.

Workspace settings (`workspace_llm_settings.mode`):

| Mode | Behavior |
|------|----------|
| `openai_direct` | Always direct OpenAI with user key |
| `ai_gateway` | All calls via Gateway; keys stored in Gateway dashboard |
| `workers_ai` | Workers AI only |
| `hybrid` | Per-agent map in `policy_json` |

Default agent policy preset **Balanced**: CEO/QA/Orchestrator on higher-tier model; COO/CMO on mini.

## Configuration

**Platform (wrangler secrets / vars):**

- `AI_GATEWAY_ACCOUNT_ID` (optional default)
- `AI_GATEWAY_ID` (optional default)
- `AI_GATEWAY_TOKEN` (optional; CF API token with AI Gateway read)

**Per workspace (KV or D1):**

- Override gateway IDs
- User OpenAI key (existing)
- Selected preset: `economy` | `balanced` | `best`

## Request shape (Gateway OpenAI-compatible)

```typescript
await fetch(
  `https://gateway.ai.cloudflare.com/v1/${accountId}/${gatewayId}/openai/chat/completions`,
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${openAiKeyOrGatewayToken}`,
      'Content-Type': 'application/json',
      'cf-aig-metadata': JSON.stringify({ workspaceId, agentRole, runId }),
    },
    body: JSON.stringify({ model, messages, ... }),
  },
);
```

## Observability

- Persist `provider`, `model`, `tokens_in`, `tokens_out` on `agent_messages`.
- Correlate with Gateway analytics via `cf-aig-metadata`.

## Consequences

- **Positive:** Single integration surface; provider swaps without agent changes; better ops for production.
- **Negative:** Users must configure Gateway in CF dashboard; more settings UI complexity.
- **Mitigation:** Presets + “Use my OpenAI key only” simple path remains.

## Alternatives rejected

- **Hardcode multiple provider SDKs in each agent** — violates DRY and testability.
- **Only Workers AI** — insufficient quality for CEO/QA on complex plans.
