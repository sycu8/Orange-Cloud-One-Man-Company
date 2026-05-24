# Implementation phases

## Phase 0 — Repo audit and setup ✅

**Objective**: Monorepo, wrangler bindings, D1 schema, dev docs.

**Files**: root `package.json`, `worker/wrangler.jsonc`, `migrations/0001_initial.sql`

**Acceptance**: `wrangler dev` starts; migrations apply locally.

**Risks**: Placeholder binding IDs block remote deploy until configured.

---

## Phase 1 — Core data model and project workspace ✅ (slice)

**Objective**: Projects CRUD, founder form, artifact list/export.

**Files**: `worker/src/db/*`, `worker/src/routes/projects.ts`, `web/src/pages/*`

**Acceptance**: Create project, view status, export markdown.

---

## Phase 2 — Agent orchestration skeleton

**Objective**: Durable Object for run state, WebSocket progress, idempotent steps.

**Files**: `worker/src/durable-objects/planning-coordinator.ts`, queue handler refactor.

**Tasks**: DO RPC for lock; emit step events; UI subscription.

---

## Phase 3 — GPT/OpenAI provider integration ✅

**Objective**: Provider abstraction, secrets, optional Workers AI.

**Files**: `worker/src/providers/llm/*`

---

## Phase 4 — Multi-agent planning workflow

**Objective**: Move pipeline to Cloudflare Workflows with per-step retries.

**Files**: `worker/src/workflows/planning-workflow.ts`, wrangler workflow binding.

---

## Phase 5 — Artifact generation and persistence

**Objective**: R2 for large docs; versioned artifacts; sprint_plans + tasks tables populated.

---

## Phase 6 — Cloudflare deployment integration

**Objective**: Generate wrangler checklist artifacts; `deployment_configs` CRUD.

---

## Phase 7 — Observability, security, production hardening

**Objective**: Access auth, rate limits, structured logging, audit_logs writes, staging/prod runbooks.
