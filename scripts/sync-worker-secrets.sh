#!/usr/bin/env bash
# Push Cloudflare + OpenAI credentials to Worker secrets (server-side, ZTNA-independent).
#
# Local files (never commit):
#   ~/.config/omc/cloudflare.env  → CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
#   ~/.config/omc/openai.env      → OPENAI_API_KEY
#   ~/.config/omc/cursor.env      → CURSOR_API_KEY
#
# Usage:
#   ./scripts/sync-worker-secrets.sh
#   ./scripts/sync-worker-secrets.sh --env production

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT/scripts/load-omc-secrets.sh"

WRANGLER_ENV=""
if [ "${1:-}" = "--env" ] && [ -n "${2:-}" ]; then
  WRANGLER_ENV="$2"
fi

if [ -n "$WRANGLER_ENV" ]; then
  WRANGLE_ARGS=(--env "$WRANGLER_ENV")
else
  WRANGLE_ARGS=(--env="")
fi

NODE_BIN="${NODE_BIN:-}"
if [ -z "$NODE_BIN" ]; then
  if [ -x "/Applications/Cursor.app/Contents/Resources/app/resources/helpers/node" ]; then
    NODE_BIN="/Applications/Cursor.app/Contents/Resources/app/resources/helpers/node"
  else
    NODE_BIN="$(command -v node || true)"
  fi
fi

if [ -z "$NODE_BIN" ]; then
  echo "node not found" >&2
  exit 1
fi

export PATH="$(dirname "$NODE_BIN"):$PATH"
cd "$ROOT/worker"

put_secret() {
  local name="$1"
  local value="$2"
  if [ -z "$value" ]; then
    echo "  skip $name (not set locally)"
    return 0
  fi
  echo "  → $name"
  printf '%s' "$value" | npx wrangler secret put "$name" "${WRANGLE_ARGS[@]}"
}

echo "Syncing Worker secrets (${WRANGLER_ENV:-default})…"

put_secret CLOUDFLARE_API_TOKEN "${CLOUDFLARE_API_TOKEN:-}"
put_secret OPENAI_API_KEY "${OPENAI_API_KEY:-}"
put_secret CURSOR_API_KEY "${CURSOR_API_KEY:-}"

if [ -n "${OPENAI_ORGANIZATION_ID:-}" ]; then
  put_secret OPENAI_ORGANIZATION_ID "$OPENAI_ORGANIZATION_ID"
fi
if [ -n "${OPENAI_PROJECT_ID:-}" ]; then
  put_secret OPENAI_PROJECT_ID "$OPENAI_PROJECT_ID"
fi

echo ""
echo "Done. Worker uses platform secrets automatically (queue, deploy, planning)."
echo "Settings UI overrides via KV still work but Worker secrets take precedence."
if [ -z "${OPENAI_API_KEY:-}" ]; then
  echo ""
  echo "Tip: create ~/.config/omc/openai.env with OPENAI_API_KEY=sk-... then re-run."
fi
