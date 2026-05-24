#!/usr/bin/env bash
# Source device-wide Cloudflare credentials for wrangler deploys.
set -a
if [ -f "$HOME/.config/omc/cloudflare.env" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.config/omc/cloudflare.env"
fi
set +a
