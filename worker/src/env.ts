export interface Env {
  ENVIRONMENT: string;
  DEFAULT_LLM_PROVIDER: string;
  OPENAI_MODEL: string;
  CORS_ORIGIN: string;
  CORS_EXTRA_ORIGINS?: string;
  OPENAI_API_KEY?: string;
  OPENAI_OAUTH_CLIENT_ID?: string;
  OPENAI_OAUTH_ISSUER?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  /** Route OpenAI calls via Cloudflare AI Gateway (default: on when account id set) */
  AI_GATEWAY_ENABLED?: string;
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_ACCOUNT_ID?: string;
  AI_GATEWAY_TOKEN?: string;
  /** Cloudflare Zero Trust Access (ZTNA) — set ACCESS_ENABLED=true after dashboard setup */
  ACCESS_ENABLED?: string;
  /** Team domain, e.g. myteam.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string;
  /** Comma-separated Access application AUD tags */
  ACCESS_AUD?: string;
  /** Paths that skip JWT check (default /api/health) */
  ACCESS_BYPASS_PATHS?: string;
  /** Optional OpenAI org/project for sk-proj-* keys (Worker secrets) */
  OPENAI_ORGANIZATION_ID?: string;
  OPENAI_PROJECT_ID?: string;
  /** Cursor Cloud Agents API key (Settings UI or Worker secret) */
  CURSOR_API_KEY?: string;
  DB: D1Database;
  ARTIFACTS: R2Bucket;
  CACHE: KVNamespace;
  PLANNING_QUEUE: Queue<PlanningQueueMessage>;
  PLANNING_COORDINATOR: DurableObjectNamespace;
}

export interface PlanningQueueMessage {
  runId?: string;
  projectId: string;
  step: 'company_run' | 'mvp_deploy' | 'production_deploy' | 'cursor_deploy';
  autoDeploy?: boolean;
  deployEngine?: 'llm' | 'cursor';
  cursorMode?: 'mvp' | 'production';
}
