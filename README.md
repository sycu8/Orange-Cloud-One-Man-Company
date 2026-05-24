# Orange Cloud — One Man Company

Multi-agent AI company platform on Cloudflare — turn a founder idea into PRD, roadmap, sprint backlog, and deploy MVPs via Cursor Cloud Agents.

## Repository layout

```
one-man-company/
├── docs/                    # Architecture & ADRs
├── migrations/              # D1 SQL migrations
├── packages/shared/         # Zod schemas & agent constants
├── worker/                  # Cloudflare Worker API
└── web/                     # React dashboard (Vite + Pages Functions)
```

## Prerequisites

- Node.js 20+
- Cloudflare account + Wrangler 4+
- OpenAI API key (planning / intake)
- Cursor API key (MVP & production deploy via Cloud Agents)
- Cloudflare API token (Wrangler deploy from agents)

## Secrets (never commit)

Copy examples and fill in your values:

```bash
mkdir -p ~/.config/omc
cp scripts/cloudflare.env.example ~/.config/omc/cloudflare.env
cp scripts/openai.env.example ~/.config/omc/openai.env
cp scripts/cursor.env.example ~/.config/omc/cursor.env
chmod 600 ~/.config/omc/*.env

cp worker/.dev.vars.example worker/.dev.vars
```

Sync to Worker secrets (optional, for production):

```bash
npm run secrets:sync
```

## First-time Cloudflare setup

1. Update `worker/wrangler.jsonc` — replace all `REPLACE_WITH_*` placeholders (account ID, D1, KV, etc.).
2. Create resources from `worker/`:

```bash
npm install
cd worker
npm run cf:create-d1
npm run cf:create-r2
npm run cf:create-kv
npm run cf:create-queue
```

3. Apply migrations and deploy:

```bash
npm run db:migrate:local   # or remote migrate scripts in package.json
cd worker && npx wrangler deploy
```

4. Deploy web to Pages; set **Pages env** `API_ORIGIN` to your Worker URL (e.g. `https://omc-api.your-subdomain.workers.dev`).

5. Optional ZTNA: `npm run access:setup` — see `.cursor/rules/cloudflare-access.mdc`.

## Local development

```bash
npm install
cp worker/.dev.vars.example worker/.dev.vars
# Edit OPENAI_API_KEY, optional CURSOR_API_KEY

npm run db:migrate:local
npm run dev:worker    # Terminal 1 — :8787
npm run dev:web       # Terminal 2 — :5173 proxies /api
```

Open http://localhost:5173

## Deploy flow

- **Planning** — GPT agents produce artifacts in R2 per company.
- **Deploy MVP / Deploy production** — launches Cursor Cloud Agent from artifacts (Settings → Cursor API key).
- Agent deploys a Worker and reports URL via `/api/projects/:id/cursor-deploy/complete`.

## License

MIT (or your choice — add LICENSE if needed)
