# Product roadmap — non-tech UX & multi-model AI

**Audience:** founders, solo operators, and non-technical users who want a “virtual company” without reading PRDs or wrangler configs.

**North star:** *Type your idea → watch your pixel team work → get a clear plan you can act on today.*

Inspired by [Tycoon](https://tycoon.us/) (AI CEO, task cards, human approvals) while staying Cloudflare-native and BYOK-friendly.

---

## Current state (shipped)

| Area | Status |
|------|--------|
| Pixel office UI + mobile nav | ✅ |
| Founder intake + project workspace | ✅ |
| Multi-agent planning pipeline | ✅ |
| OpenAI via Settings (KV per workspace) | ✅ |
| Export markdown | ✅ |
| Cloudflare deploy (Worker + Pages + D1/KV/R2/Queues) | ✅ |

**Gaps for non-tech users:** long forms, jargon (PRD, DevOps), no guided chat, no plain-language summaries, no “what do I do next?” card, planning errors opaque.

**Gaps for AI:** single provider path (OpenAI direct); no AI Gateway; no per-agent model routing; no cost/usage visibility.

---

## Design principles (next phases)

1. **Plain language first** — “Your plan” not “artifact type: phased_roadmap”.
2. **Progress you can see** — office animation + simple stepper (“CEO is thinking…”).
3. **One primary action per screen** — reduce choice overload.
4. **Trust & control** — show what will be sent to AI; approval before spend-heavy runs.
5. **Provider choice without lock-in** — OpenAI key *or* Cloudflare AI Gateway *or* Workers AI per agent tier.
6. **Mobile-first** — thumb reach, large tap targets, offline-friendly read-only views later.

---

## AI architecture — dual path

```mermaid
flowchart LR
  subgraph agents [Agent runner]
    CEO[CEO]
    CTO[CTO]
    Others[...]
  end

  subgraph router [LlmRouter]
    R[Route by workspace policy]
  end

  subgraph paths [Providers]
    BYOK[OpenAI direct - user sk- key]
    GW[Cloudflare AI Gateway]
    WAI[Workers AI]
  end

  CEO --> R
  CTO --> R
  Others --> R
  R --> BYOK
  R --> GW
  GW --> OpenAI
  GW --> Anthropic
  GW --> Google
  GW --> WorkersAI
  R --> WAI
```

### Path A — Bring your own OpenAI (today)

- User key in Settings → KV `openai:{workspaceId}`.
- Worker calls `api.openai.com` directly.
- Best for: users who already have OpenAI credits/billing.

### Path B — Cloudflare AI Gateway (target)

- User configures **Gateway URL** + optional **Gateway auth token** (or account-level binding).
- All agent calls go to `https://gateway.ai.cloudflare.com/v1/{account_id}/{gateway_id}/...` with unified:
  - **Caching** (repeat prompts)
  - **Rate limiting**
  - **Analytics** (per workspace / per run)
  - **Fallbacks** (e.g. gpt-4o-mini → gpt-4o on retry)
  - **Multi-provider** routing in Gateway dashboard

### Path C — Workers AI (optional / budget tier)

- No external key; use `@cf/*` models for drafts; premium agents use Gateway/OpenAI.

### Per-agent model policy (example)

| Agent | Default model (Gateway) | Rationale |
|-------|-------------------------|-----------|
| CEO, Orchestrator | `gpt-4o` | Strategy quality |
| CTO, Dev Head | `gpt-4o` or Claude | Architecture reasoning |
| COO, Finance | `gpt-4o-mini` | Structured planning |
| CMO, Marketing | `gpt-4o-mini` | Copy volume |
| QA | `gpt-4o` | Critical review |

Stored in D1 `workspace_llm_policy` or KV JSON; editable in Settings UI (“Fast & cheap” vs “Best quality” presets).

---

## UX roadmap by phase

### Phase 8 — Onboarding & plain-language shell (4–6 weeks)

**Goal:** A non-tech founder completes first plan in &lt;10 minutes without reading docs.

| Deliverable | Details |
|-------------|---------|
| **Welcome flow** | 3-step wizard: “What’s your idea?” → “Who’s it for?” → “When do you want to launch?” (maps to founder fields behind the scenes). |
| **Idea templates** | Cards: SaaS, Marketplace, Content, Local business — pre-fill examples. |
| **CEO chat entry** | Single text box: “Tell the CEO your idea” → extracts structured intake via one LLM call. |
| **Plain dashboard** | Replace artifact tabs with: **Summary · Roadmap · Build list · Launch · Risks · Tech (optional)**. |
| **Next actions card** | Top of project: 3 bullet tasks (“Validate pricing”, “Ship landing page”, …) from orchestrator output. |
| **Empty states** | Friendly pixel illustrations + one CTA. |
| **GPT setup inline** | Banner on first visit: “Connect GPT to start” → `/settings` modal, not separate jargon page. |

**Acceptance**

- Usability test: 5 non-tech users finish wizard + see summary without asking “what’s a PRD?”.
- Mobile Lighthouse accessibility ≥ 90.

**Key files**

- `web/src/pages/OnboardingPage.tsx`, `web/src/components/wizard/*`
- `web/src/components/PlainSummary.tsx`
- `worker/src/routes/intake.ts` (chat → structured JSON)

---

### Phase 9 — Live office & mission control (3–4 weeks)

**Goal:** Emotional engagement; users *feel* the team working (Tycoon-style).

| Deliverable | Details |
|-------------|---------|
| **WebSocket / SSE** | DO `PlanningCoordinator` pushes step events to UI. |
| **Agent speech bubbles** | Short plain-language updates (“CEO: Narrowing your target customer…”). |
| **Progress stepper** | 6 visible roles with checkmarks; no internal role IDs exposed. |
| **“Needs you” queue** | Human approval cards (pricing, launch date) before continuing. |
| **Celebration** | Confetti / pixel animation on plan complete. |

**Acceptance**

- Planning run shows live updates &lt;2s latency per step.
- User can pause run and approve gated steps.

**Key files**

- `worker/src/durable-objects/planning-coordinator.ts` (full implementation)
- `web/src/hooks/usePlanningStream.ts`

---

### Phase 10 — Cloudflare AI Gateway integration (3–4 weeks)

**Goal:** One settings screen: OpenAI key **or** AI Gateway; agents use router transparently.

| Deliverable | Details |
|-------------|---------|
| **LlmRouter** | `createLlmProvider(env, { workspaceId, agentRole })` |
| **Gateway provider** | `worker/src/providers/llm/ai-gateway.ts` |
| **Settings UI** | Tabs: “My OpenAI key” \| “Cloudflare AI Gateway” \| “Workers AI (beta)” |
| **Policy presets** | Economy / Balanced / Best |
| **Usage meter** | Per-run token estimate in UI (from Gateway analytics API or local counters). |
| **Secrets** | `AI_GATEWAY_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN` (wrangler + per-workspace KV overrides). |

**Wrangler (example)**

```jsonc
"ai": {
  "binding": "AI"
}
// Gateway accessed via fetch to gateway.ai.cloudflare.com with CF credentials
```

**Acceptance**

- Workspace can run full pipeline using only AI Gateway (no raw OpenAI key).
- Fallback: Gateway 5xx → retry alternate model defined in policy.
- Audit log records provider + model per `agent_messages` row.

**Key files**

- `worker/src/providers/llm/router.ts`
- `worker/src/providers/llm/ai-gateway.ts`
- `migrations/0002_workspace_llm_policy.sql`
- `docs/adr/002-ai-gateway.md`

---

### Phase 11 — Task board & “company HQ” (4–5 weeks)

**Goal:** Ongoing use after first plan — not a one-shot generator.

| Deliverable | Details |
|-------------|---------|
| **Kanban** | Todo / Doing / Done from `tasks` table; drag on desktop, swipe on mobile. |
| **Sprint view** | Week columns; plain labels. |
| **Goals & KPIs** | Optional target (“$10k MRR”) → COO agent suggests weekly focus. |
| **Share link** | Read-only plan for advisors (token URL). |
| **PDF / Notion export** | One-click share for non-tech stakeholders. |

**Acceptance**

- User returns weekly; marks 3 tasks done without touching API docs.

---

### Phase 12 — Trust, billing, and growth (4–6 weeks)

**Goal:** SaaS-ready; attractive to new signups.

| Deliverable | Details |
|-------------|---------|
| **Auth** | Cloudflare Access or Clerk; workspace per user. |
| **Usage limits** | Free tier: N plans/month; Pro: Gateway bundled. |
| **Marketing site** | `/` public landing; app at `app.` subdomain. |
| **Social proof** | Example companies (demo mode). |
| **i18n** | EN first; VI optional for local market. |
| **Email digest** | “Your team shipped this week” (Queues + Email Workers). |

---

## UI system evolution

| Now | Next |
|-----|------|
| Press Start 2P everywhere | Pixel accents + readable sans for body (e.g. **Inter** + pixel headers) |
| Long textarea form | Wizard + chat + templates |
| Technical artifact names | User-facing labels + tooltips |
| Desktop-first grids | Bottom sheet modals on mobile |
| Static office | State-driven animations per agent |

**Design tokens to add:** `--font-body`, `--radius-sm`, spacing scale, high-contrast mode.

---

## Data model additions

```sql
-- 0002_workspace_llm_policy.sql
CREATE TABLE workspace_llm_settings (
  workspace_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('openai_direct', 'ai_gateway', 'workers_ai', 'hybrid')),
  gateway_account_id TEXT,
  gateway_id TEXT,
  default_preset TEXT, -- economy | balanced | best
  policy_json TEXT,    -- per-agent model map
  updated_at TEXT
);

-- Extend agent_messages
ALTER TABLE agent_messages ADD COLUMN provider TEXT;
ALTER TABLE agent_messages ADD COLUMN model TEXT;
ALTER TABLE agent_messages ADD COLUMN tokens_in INTEGER;
ALTER TABLE agent_messages ADD COLUMN tokens_out INTEGER;
```

---

## API additions (summary)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/intake/chat` | Natural language → founder JSON |
| GET/PUT | `/api/settings/llm` | Extended: mode, gateway, presets |
| POST | `/api/settings/llm/gateway` | Save & validate Gateway config |
| GET | `/api/projects/:id/stream` | SSE planning events |
| GET | `/api/projects/:id/summary` | Plain-language rollup |
| POST | `/api/projects/:id/approve` | Human-in-the-loop gate |

---

## Cursor-friendly task breakdown (next sprint)

### Sprint A — Non-tech onboarding (Phase 8 start) ✅

- [x] `OnboardingWizard` 3 steps + template cards (`/start`)
- [x] `POST /api/intake/chat` with Zod output
- [x] `PlainSummary` + `GET /api/projects/:id/summary`
- [x] Friendly artifact labels
- [x] Inline GPT connect modal on home
- [x] `RoutedLlmProvider` — auto model per agent + complexity

### Sprint B — AI Gateway foundation (Phase 10 start)

- [ ] ADR-002 AI Gateway routing
- [ ] `AiGatewayProvider` + `LlmRouter`
- [ ] Settings UI: provider mode toggle
- [ ] Log provider/model on `agent_messages`
- [ ] Document Gateway setup in README

### Sprint C — Live progress (Phase 9 start)

- [ ] DO WebSocket broadcast
- [ ] `usePlanningStream` hook
- [ ] Stepper + bubbles UI

---

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Non-tech users abandon long planning run | Show ETA; allow “Quick plan” (3 agents only) |
| AI costs surprise users | Pre-run estimate; daily cap; Economy preset |
| Gateway misconfiguration | Test button + clear error copy in Settings |
| Pixel UI feels “gamey” for B2B | Offer “Professional” theme toggle |
| Key leakage | Never log keys; KV only; rotate docs |

---

## Success metrics

| Metric | Target (90 days post Phase 11) |
|--------|--------------------------------|
| Onboarding completion | ≥ 60% |
| Time to first plan | &lt; 8 min median |
| Return within 7 days | ≥ 30% |
| Non-tech SUS score | ≥ 75 |
| Gateway adoption | ≥ 40% of active workspaces |

---

## Recommended order

```
Phase 8 (onboarding + plain UI)  →  Phase 10 (AI Gateway)  →  Phase 9 (live office)
         ↘                              ↗
          Phase 11 (task board)  →  Phase 12 (auth + growth)
```

**Rationale:** Plain language and easy GPT connect grow conversion first; Gateway unlocks power users and ops; live office increases delight; task board drives retention.
