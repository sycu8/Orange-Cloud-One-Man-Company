# One Man Company — System Architecture

## Agent topology

```mermaid
flowchart TB
  User[Founder UI] --> API[Worker API]
  API --> Q[Planning Queue]
  Q --> Orch[Planning Service]
  Orch --> CEO[CEO Agent]
  CEO --> CTO[CTO Agent]
  CTO --> COO[COO Agent]
  COO --> DevHead[Developer Head]
  DevHead --> DevOps[DevOps Head]
  DevOps --> CMO[CMO]
  CMO --> Mkt[Marketing Team]
  Mkt --> QA[QA]
  QA --> Fin[Finance]
  Fin --> Final[Orchestrator]
  Final --> D1[(D1)]
  Final --> R2[(R2)]
```

## Orchestration flow

1. User submits founder intake → `POST /api/projects`
2. User starts planning → `POST /api/projects/:id/plan` → enqueue message
3. Queue consumer runs `PLANNING_PIPELINE` sequentially
4. Each agent writes `agent_messages` + `artifacts`
5. UI polls `GET /api/projects/:id/runs/:runId`
6. Export → `GET /api/projects/:id/artifacts/export`

## Cloudflare service mapping

| Concern | Service |
|--------|---------|
| API + routing | Workers (Hono) |
| Real-time coordination (future) | Durable Objects (`PlanningCoordinator`) |
| Long-running flows (future) | Workflows (`PlanningWorkflow`) |
| Background planning | Queues (`omc-planning-jobs`) |
| Structured data | D1 |
| Artifact blobs (Phase 5) | R2 |
| Session/cache (Phase 7) | KV |
| Company memory RAG (Phase 5+) | Vectorize |
| Optional LLM | Workers AI |
| Primary LLM | OpenAI via user secret |
| Frontend | Pages (Vite build) |
| Observability | Workers Observability + audit_logs |

## Security model (target)

- MVP: open API behind CORS (dev/staging only)
- Phase 7: Cloudflare Access / OAuth, workspace-scoped API tokens
- Secrets: `OPENAI_API_KEY` via wrangler secrets
- No account IDs or tokens in source control

## Failure / retry

- Queue: `max_retries: 3`, DLQ `omc-planning-dlq`
- Agent validation failure → run `failed`, project `failed`
- LLM 429 → surfaced as 429 to operator logs

## API boundaries

- `/api/health` — liveness
- `/api/projects` — CRUD + planning + artifacts

## Frontend screens

| Screen | Route | Purpose |
|--------|-------|---------|
| Home | `/` | Project list |
| Founder intake | `/projects/new` | Create project |
| Workspace | `/projects/:id` | Run planning, view artifacts, export |
