# Orange Cloud · One Man Company

[**Giới thiệu**](https://orangecloud.vn/projects/one-man-company/) &nbsp; · &nbsp; [Ý tưởng (Idea)](#ý-tưởng-idea) · [Kiến trúc công nghệ](#kiến-trúc-công-nghệ) · [Cài đặt & chạy local](#cài-đặt--chạy-local)

Từ một ý tưởng sản phẩm, các tác nhân AI cùng lập kế hoạch, viết tài liệu và chia việc để người sáng lập xem lại.

A Cloudflare Workers experiment that turns a founder’s product brief into requirements, architecture notes and a backlog with multiple AI agents.

> **Bắt đầu** · Bắt đầu với một vấn đề của khách hàng. Xem lại yêu cầu sản phẩm, kiến trúc và danh sách việc cần làm trước khi chuyển sang triển khai.

Mỗi lần lập kế hoạch tạo ra các tệp Markdown để người sáng lập xem lại. Phần triển khai dùng Cursor Cloud Agent và Cloudflare Workers.

## Ý tưởng (Idea)

Founder thường có ý tưởng sản phẩm nhưng thiếu:

- PRD, kiến trúc, roadmap, backlog có cấu trúc
- Luồng “ship nhanh” từ spec → app chạy thật trên Cloudflare

OMC giải quyết bằng cách:

1. **Intake** — mô tả ý tưởng, khách hàng, ràng buộc (form hoặc chat GPT).
2. **Company run** — pipeline agent tuần tự + tranh luận (war room) → artifact Markdown lưu theo từng company.
3. **Deploy** — Cursor đọc artifact, implement Worker app, `wrangler deploy`, báo URL về platform.
4. **Theo dõi** — UI hiển thị team feed, task board, link MVP/production sau khi deploy xong.

Mỗi **company** = một `project` với folder artifact riêng trên R2 (`companies/{projectId}/`), tách biệt dữ liệu giữa các sản phẩm.

---

## Kiến trúc công nghệ

```mermaid
flowchart TB
  subgraph Client
    UI[React + Vite<br/>Cloudflare Pages]
    Fn[Pages Function<br/>/api proxy]
  end

  subgraph Cloudflare
    API[Worker API<br/>Hono + TypeScript]
    Q[Queue<br/>omc-planning-jobs]
    D1[(D1 — projects, runs, tasks)]
    R2[(R2 — artifacts, cursor prompts)]
    KV[(KV — API keys workspace)]
    DO[Durable Object<br/>PlanningCoordinator]
  end

  subgraph External
    OAI[OpenAI<br/>planning / intake]
    CUR[Cursor Cloud Agents API<br/>build + deploy]
    CF[Cloudflare API<br/>Workers deploy]
  end

  UI --> Fn
  Fn --> API
  UI -->|local dev| API
  API --> Q
  Q --> API
  API --> D1
  API --> R2
  API --> KV
  API --> DO
  API --> OAI
  API --> CUR
  CUR --> CF
```

| Thành phần | Công nghệ | Vai trò |
|------------|-----------|---------|
| Frontend | React 19, Vite, TypeScript | Dashboard founder, project workspace, settings |
| API | Cloudflare Workers, Hono | REST `/api/*`, queue consumer, JWT Access |
| Queue | Cloudflare Queues | Chạy planning/deploy nền, retry + DLQ |
| Database | D1 (SQLite) | Projects, agent runs, tasks, deployment config |
| Artifacts | R2 | Markdown artifacts, cursor deploy prompts/rules |
| Cache | KV | OpenAI / Cloudflare / Cursor keys (workspace override) |
| LLM | OpenAI (+ AI Gateway tùy chọn) | Agent planning, intake chat |
| Deploy engine | Cursor Cloud Agents API | Build app từ artifact, deploy Worker |
| Auth (prod) | Cloudflare Zero Trust Access | OTP email, JWT verify trên Worker |
| Shared | `@omc/shared` (Zod) | Schema founder input, artifact types, agent roles |

---

## Cấu trúc repository

```
one-man-company/
├── packages/shared/       # Zod schemas, agent role constants
├── worker/                # Cloudflare Worker (API + queue)
│   ├── src/agents/        # Pipeline, debate, synthesize, contracts
│   ├── src/orchestration/ # company-run, planning-service
│   ├── src/services/      # cursor-deploy, artifact-store, llm-keys…
│   └── wrangler.jsonc     # Bindings D1, R2, KV, Queue, DO
├── web/                   # React UI + Pages Functions (/api proxy)
├── migrations/            # D1 SQL
├── scripts/               # secrets sync, access setup, cursor CLI
└── docs/                  # ARCHITECTURE, ADR, ROADMAP
```

---

## Logic làm việc — Planning (Company Run)

### 1. Tạo company

```
POST /api/projects
Body: { name, founderInput: { productIdea, targetCustomer, … } }
```

→ Ghi D1 `projects`, khởi tạo folder R2 `companies/{id}/`.

### 2. Chạy lean company planning

```
POST /api/projects/:id/plan
Body: { autoDeploy?: boolean, deployEngine?: "cursor" }
```

→ Tạo `agent_runs`, enqueue message `{ step: "company_run", runId, autoDeploy }`.

Queue consumer gọi `executeCompanyRun()` — **7 phase** theo `COMPANY_PHASES`:

| Phase | Agent(s) | Mode | Artifact chính |
|-------|----------|------|----------------|
| strategy | CEO | produce | product_brief |
| war_room | CTO, COO, Dev Lead | **debate** | (log debate → risks_assumptions) |
| mvp_lock | Dev Lead | produce | mvp_scope, prd, backlog, sprint_plan |
| ship | DevOps | produce | deployment_plan, cloudflare_checklist |
| launch_lean | CMO | produce | launch_plan |
| reality_check | QA, Finance | **debate** | risks_assumptions |
| execution | Chief of Staff | **synthesize** | execution_plan + tasks |

**Mode:**

- `produce` — agent viết deliverable theo contract (`worker/src/agents/contracts.ts`).
- `debate` — nhiều góc nhìn phản biện, ghi team feed.
- `synthesize` — gom task board + execution plan.

Mỗi bước: cập nhật `agent_runs.current_step`, insert `agent_messages`, lưu artifact (D1 + R2).

UI poll `GET /api/projects/:id/runs/:runId` mỗi 3s.

### 3. Auto-deploy sau planning (tùy chọn)

Nếu `autoDeploy: true` ở phase `execution`:

→ `launchCursorDeploy(projectId, { mode: "mvp" })` — chuẩn bị prompt + gọi Cursor Cloud Agent.

---

## Logic làm việc — Deploy (Cursor)

Deploy **MVP** và **Production** đều đi qua Cursor (không còn nút deploy riêng).

```
POST /api/projects/:id/deploy-mvp
POST /api/projects/:id/deploy-production
```

### Luồng `launchCursorDeploy`

```mermaid
sequenceDiagram
  participant UI as Project Page
  participant API as Worker API
  participant R2 as R2
  participant Cursor as Cursor Cloud Agents
  participant CF as Cloudflare Workers

  UI->>API: deploy-mvp / deploy-production
  API->>R2: load artifacts (companies/{id}/)
  API->>R2: write cursor prompt + deploy rule
  API->>Cursor: POST /v1/agents (prompt + CF env vars)
  Cursor-->>API: agentId, runId, agentUrl
  API-->>UI: status agent_running + link Cursor

  loop Poll 5s
    UI->>API: GET cursor-deploy status
    API->>Cursor: GET run status (if running)
  end

  Cursor->>CF: wrangler deploy (trong VM agent)
  Note over API: Trích workers.dev URL từ result
  API->>API: completeCursorDeploy → D1 deployment_configs
  API-->>UI: mvpUrl / productionUrl cập nhật
```

**Chi tiết kỹ thuật:**

1. **`prepareCursorDeploy`** — `buildCursorDeployPrompt()` gom PRD, architecture, MVP scope… (tối đa ~64k chars), script name `omc-mvp-{uuid32}` hoặc `omc-prod-{uuid32}`.
2. **`createCloudAgent`** — Cursor API; inject `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` qua `envVars`.
3. **Poll & hoàn tất** — `GET /api/projects/:id/cursor-deploy` poll run Cursor; khi `FINISHED`, regex trích URL `*.workers.dev`, gọi `completeCursorDeploy`.
4. **Lưu URL** — `deployment_configs` (staging = MVP, production = prod app); UI đọc qua `enrichProject()` → `mvpUrl`, `productionUrl`.

Callback thủ công (CLI/local agent):

```
POST /api/projects/:id/cursor-deploy/complete
{ mode, scriptName, workersDevUrl, cursorAgentId? }
```

---

## API chính

| Method | Path | Mô tả |
|--------|------|--------|
| GET | `/api/health` | Health (bypass Access JWT) |
| GET/POST | `/api/projects` | List / tạo company |
| GET | `/api/projects/:id` | Chi tiết + MVP/production URL |
| POST | `/api/projects/:id/plan` | Bắt đầu company run |
| GET | `/api/projects/:id/runs/:runId` | Trạng thái planning |
| GET | `/api/projects/:id/artifacts` | Danh sách artifact |
| GET | `/api/projects/:id/team-feed` | Feed agent |
| GET | `/api/projects/:id/tasks` | Task board |
| POST | `/api/projects/:id/deploy-mvp` | Cursor deploy MVP |
| POST | `/api/projects/:id/deploy-production` | Cursor deploy production |
| GET | `/api/projects/:id/cursor-deploy` | Trạng thái deploy + poll Cursor |
| GET/POST | `/api/settings/llm` | OpenAI key |
| GET/POST | `/api/settings/cloudflare` | CF token |
| GET/POST | `/api/settings/cursor` | Cursor API key |
| POST | `/api/intake/chat` | GPT gợi ý founder input |

---

## Bảo mật & secrets

| Secret | Lưu ở đâu | Ghi chú |
|--------|-----------|---------|
| `OPENAI_API_KEY` | Worker secret hoặc KV | Planning / intake |
| `CURSOR_API_KEY` | Worker secret hoặc KV | Cloud Agents deploy |
| `CLOUDFLARE_API_TOKEN` | Worker secret hoặc KV | Deploy Workers |
| Access JWT | Header / cookie | `ACCESS_ENABLED`, verify RS256 |

**Không commit:** `.dev.vars`, `~/.config/omc/*.env`. Dùng file mẫu:

```bash
cp scripts/cloudflare.env.example ~/.config/omc/cloudflare.env
cp scripts/openai.env.example ~/.config/omc/openai.env
cp scripts/cursor.env.example ~/.config/omc/cursor.env
cp worker/.dev.vars.example worker/.dev.vars
chmod 600 ~/.config/omc/*.env
npm run secrets:sync   # đẩy lên Worker secrets (production)
```

**Zero Trust (tùy chọn):** `npm run access:setup` — bảo vệ custom domain + Pages; **không** bọc `*.workers.dev` (Pages proxy gọi server-side).

---

## Cài đặt & chạy local

### Yêu cầu

- Node.js 20+
- Tài khoản Cloudflare + Wrangler 4+
- OpenAI API key, Cursor API key, Cloudflare API token

### Bước 1 — Clone & cấu hình

```bash
git clone https://github.com/sycu8/Orange-Cloud-One-Man-Company.git
cd Orange-Cloud-One-Man-Company
npm install
```

Sửa `worker/wrangler.jsonc`: thay mọi `REPLACE_WITH_*` bằng ID thật (account, D1, KV).

### Bước 2 — Tạo tài nguyên Cloudflare

```bash
cd worker
npm run cf:create-d1
npm run cf:create-r2
npm run cf:create-kv
npm run cf:create-queue
# Cập nhật ID vào wrangler.jsonc
npm run db:migrate:local   # hoặc migrate remote
```

### Bước 3 — Secrets & chạy dev

```bash
# Xem mục Bảo mật ở trên
npm run dev:worker   # :8787
npm run dev:web      # :5173, proxy /api → worker
```

Mở http://localhost:5173 → Settings (OpenAI + Cloudflare + Cursor) → Tạo company → Run planning → Deploy.

### Deploy production

```bash
cd worker && npx wrangler deploy
cd web && npm run build && npx wrangler pages deploy dist --project-name=one-man-company
```

Pages: set biến môi trường `API_ORIGIN` = URL Worker của bạn.

---

## Scripts npm

| Script | Mô tả |
|--------|--------|
| `npm run dev` | Worker + Web song song |
| `npm run secrets:sync` | Đồng bộ secrets từ `~/.config/omc/` lên Worker |
| `npm run cursor:deploy` | CLI local: Cursor SDK + artifact (dry-run / fallback) |
| `npm run access:setup` | Tạo Cloudflare Access apps (OTP) |
| `npm run db:migrate:*` | D1 migrations |

---

## Roadmap & tài liệu thêm

- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — sơ đồ agent, mapping Cloudflare
- [docs/PHASES.md](./docs/PHASES.md) — lộ trình phase 0–7
- [docs/ROADMAP.md](./docs/ROADMAP.md) — UX, AI Gateway, Vectorize RAG
- [docs/adr/](./docs/adr/) — Architecture Decision Records

---

## License

MIT — thêm file `LICENSE` nếu cần phát hành chính thức.
