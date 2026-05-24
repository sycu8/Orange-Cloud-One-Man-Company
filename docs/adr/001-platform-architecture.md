# ADR 001: One Man Company Platform Architecture

## Status

Accepted — 2026-05-23

## Context

Founders need a multi-agent virtual company to turn product ideas into execution plans, with Cloudflare-native deployment and bring-your-own OpenAI API key.

## Decision

1. **Monorepo** with npm workspaces: `@omc/shared`, `@omc/worker`, `@omc/web`.
2. **API**: Cloudflare Worker (Hono) as single API boundary.
3. **Orchestration (MVP)**: Cloudflare Queue consumer runs sequential agent pipeline; Workflows + Durable Objects reserved for Phase 4+.
4. **LLM**: Provider interface with OpenAI (primary) and Workers AI (optional).
5. **Persistence**: D1 for relational data; R2 for large artifacts (Phase 5); KV for cache; Vectorize for RAG (Phase 5+).
6. **Frontend**: Vite + React SPA on Cloudflare Pages, proxying `/api` to Worker in dev.

## Consequences

- Queue-based planning is simpler to ship but long runs may hit subrequest/time limits — migrate hot path to Workflows in Phase 4.
- Default workspace is auto-created for MVP; auth/workspaces come in Phase 7.
- Secrets only via `wrangler secret` / `.dev.vars`, never in repo.

## Alternatives considered

- **Agents SDK Durable Object per agent**: richer real-time UX, higher complexity — deferred.
- **Next.js on Pages**: heavier; Vite SPA sufficient for MVP dashboard.
