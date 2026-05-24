#!/usr/bin/env bash
# Load device-wide OMC credentials (never commit these files).
set -a
if [ -f "$HOME/.config/omc/cloudflare.env" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.config/omc/cloudflare.env"
fi
if [ -f "$HOME/.config/omc/openai.env" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.config/omc/openai.env"
fi
if [ -f "$HOME/.config/omc/cursor.env" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.config/omc/cursor.env"
fi
set +a
