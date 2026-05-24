#!/usr/bin/env bash
# Cloudflare Zero Trust Access — block public access; OTP login for admin email only.
# Requires API token with: Account.Zero Trust:Edit
#
# Usage:
#   source ~/.config/omc/cloudflare.env
#   ./scripts/setup-cloudflare-access.sh
#
# Optional env:
#   OMC_ACCESS_ADMIN_EMAIL — default admin@example.com
#   OMC_ACCESS_HOSTNAMES — UI hostnames only (API worker URL stays JWT-protected, not Access-wrapped)
#   OMC_ACCESS_TEAM_DOMAIN — auto-detected if unset

set -euo pipefail

ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-}"
TOKEN="${CLOUDFLARE_API_TOKEN:-}"
ADMIN_EMAIL="${OMC_ACCESS_ADMIN_EMAIL:-admin@example.com}"
HOSTNAMES="${OMC_ACCESS_HOSTNAMES:-your-custom-domain.example.com,one-man-company.pages.dev}"
POLICY_NAME="Allow admin OTP — ${ADMIN_EMAIL}"

if [ -z "$TOKEN" ]; then
  echo "Set CLOUDFLARE_API_TOKEN (source scripts/load-cf-env.sh)" >&2
  exit 1
fi

if [ -z "$ACCOUNT_ID" ]; then
  ACCOUNT_ID=$(curl -sS "https://api.cloudflare.com/client/v4/accounts" \
    -H "Authorization: Bearer ${TOKEN}" \
    | python3 -c "import json,sys; d=json.load(sys.stdin); r=d.get('result') or []; print(r[0]['id'] if r else '')" 2>/dev/null || true)
fi

if [ -z "$ACCOUNT_ID" ]; then
  echo "Set CLOUDFLARE_ACCOUNT_ID or use a token with Account:Read" >&2
  exit 1
fi

cf_api() {
  local method="$1"
  local path="$2"
  local data="${3:-}"
  if [ -n "$data" ]; then
    curl -sS -X "$method" "https://api.cloudflare.com/client/v4${path}" \
      -H "Authorization: Bearer ${TOKEN}" \
      -H "Content-Type: application/json" \
      --data "$data"
  else
    curl -sS -X "$method" "https://api.cloudflare.com/client/v4${path}" \
      -H "Authorization: Bearer ${TOKEN}" \
      -H "Content-Type: application/json"
  fi
}

if [ -z "${OMC_ACCESS_TEAM_DOMAIN:-}" ]; then
  ORG_JSON=$(cf_api GET "/accounts/${ACCOUNT_ID}/access/organizations")
  OMC_ACCESS_TEAM_DOMAIN=$(echo "$ORG_JSON" | python3 -c "
import json,sys
d=json.load(sys.stdin)
r=d.get('result')
if isinstance(r, list) and r:
  print(r[0].get('auth_domain',''))
elif isinstance(r, dict):
  print(r.get('auth_domain',''))
" 2>/dev/null || true)
fi

if [ -z "${OMC_ACCESS_TEAM_DOMAIN:-}" ]; then
  echo "Could not detect team domain. Set OMC_ACCESS_TEAM_DOMAIN=myteam.cloudflareaccess.com" >&2
  exit 1
fi

# One-time PIN (email OTP) identity provider
IDP_JSON=$(cf_api GET "/accounts/${ACCOUNT_ID}/access/identity_providers")
OTP_IDP_ID=$(echo "$IDP_JSON" | python3 -c "
import json,sys
d=json.load(sys.stdin)
for p in d.get('result') or []:
  if p.get('type') == 'onetimepin':
    print(p.get('id',''))
    break
" 2>/dev/null || true)

if [ -z "$OTP_IDP_ID" ]; then
  echo "Creating One-time PIN identity provider…"
  CREATE_IDP=$(cf_api POST "/accounts/${ACCOUNT_ID}/access/identity_providers" '{"name":"One-time PIN login","type":"onetimepin","config":{}}')
  OTP_IDP_ID=$(echo "$CREATE_IDP" | python3 -c "import json,sys; d=json.load(sys.stdin); print((d.get('result') or {}).get('id',''))")
fi

if [ -z "$OTP_IDP_ID" ]; then
  echo "Failed to resolve One-time PIN IdP" >&2
  exit 1
fi

echo "Zero Trust team: ${OMC_ACCESS_TEAM_DOMAIN}"
echo "Admin email (OTP): ${ADMIN_EMAIL}"
echo "Login method: One-time PIN (${OTP_IDP_ID})"
echo ""

AUD_TAGS=()

IFS=',' read -ra HOSTS <<< "$HOSTNAMES"
for host in "${HOSTS[@]}"; do
  host=$(echo "$host" | xargs)
  [ -z "$host" ] && continue
  app_name="OMC — ${host}"

  EXISTING=$(cf_api GET "/accounts/${ACCOUNT_ID}/access/apps?domain=${host}")
  APP_ID=$(echo "$EXISTING" | python3 -c "
import json,sys
d=json.load(sys.stdin)
for a in d.get('result') or []:
  if a.get('domain') == '${host}':
    print(a.get('id',''))
    break
" 2>/dev/null || true)

  if [ -z "$APP_ID" ]; then
    echo "Creating Access app for ${host}…"
    CREATE=$(cf_api POST "/accounts/${ACCOUNT_ID}/access/apps" "$(cat <<EOF
{
  "name": "${app_name}",
  "domain": "${host}",
  "type": "self_hosted",
  "session_duration": "24h",
  "allowed_idps": ["${OTP_IDP_ID}"],
  "auto_redirect_to_identity": true,
  "enable_binding_cookie": false
}
EOF
)")
    APP_ID=$(echo "$CREATE" | python3 -c "import json,sys; d=json.load(sys.stdin); print((d.get('result') or {}).get('id',''))")
    if [ -z "$APP_ID" ]; then
      echo "Failed to create app for ${host}: $CREATE" >&2
      exit 1
    fi
  else
    echo "Updating Access app for ${host} (${APP_ID})…"
    cf_api PUT "/accounts/${ACCOUNT_ID}/access/apps/${APP_ID}" "$(cat <<EOF
{
  "name": "${app_name}",
  "domain": "${host}",
  "type": "self_hosted",
  "session_duration": "24h",
  "allowed_idps": ["${OTP_IDP_ID}"],
  "auto_redirect_to_identity": true,
  "enable_binding_cookie": false
}
EOF
)" >/dev/null
  fi

  APP_DETAIL=$(cf_api GET "/accounts/${ACCOUNT_ID}/access/apps/${APP_ID}")
  AUD=$(echo "$APP_DETAIL" | python3 -c "import json,sys; d=json.load(sys.stdin); print((d.get('result') or {}).get('aud',''))")
  if [ -n "$AUD" ]; then
    AUD_TAGS+=("$AUD")
  fi

  POLICIES=$(cf_api GET "/accounts/${ACCOUNT_ID}/access/apps/${APP_ID}/policies")
  POLICY_IDS=$(echo "$POLICIES" | python3 -c "
import json,sys
d=json.load(sys.stdin)
for p in d.get('result') or []:
  if p.get('name') != '''${POLICY_NAME}''':
    print(p.get('id',''))
" 2>/dev/null || true)

  while IFS= read -r pid; do
    [ -z "$pid" ] && continue
    cf_api DELETE "/accounts/${ACCOUNT_ID}/access/apps/${APP_ID}/policies/${pid}" >/dev/null || true
  done <<< "$POLICY_IDS"

  HAS_POLICY=$(cf_api GET "/accounts/${ACCOUNT_ID}/access/apps/${APP_ID}/policies" | python3 -c "
import json,sys
d=json.load(sys.stdin)
for p in d.get('result') or []:
  if p.get('name') == '''${POLICY_NAME}''':
    print('yes')
    break
" 2>/dev/null || true)

  if [ "$HAS_POLICY" != "yes" ]; then
    echo "  Policy: allow ${ADMIN_EMAIL} via OTP only"
    cf_api POST "/accounts/${ACCOUNT_ID}/access/apps/${APP_ID}/policies" "$(cat <<EOF
{
  "name": "${POLICY_NAME}",
  "decision": "allow",
  "precedence": 1,
  "include": [
    { "email": { "email": "${ADMIN_EMAIL}" } }
  ],
  "require": [
    { "login_method": { "id": "${OTP_IDP_ID}" } }
  ]
}
EOF
)" >/dev/null
  else
    echo "  Policy already set for ${ADMIN_EMAIL}"
  fi
done

UNIQUE_AUD=$(printf '%s\n' "${AUD_TAGS[@]}" | sort -u | paste -sd, -)

echo ""
echo "=== Done ==="
echo "Protected: ${HOSTNAMES}"
echo "Only ${ADMIN_EMAIL} can log in (email OTP / One-time PIN)."
echo ""
echo "Worker ACCESS_AUD (unchanged unless new apps): ${UNIQUE_AUD}"
