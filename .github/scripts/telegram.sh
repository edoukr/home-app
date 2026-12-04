#!/usr/bin/env bash
# Send one Telegram message to the owner. Usage: telegram.sh "text"
# Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID; does nothing without them.
set -euo pipefail

if [ -z "${TELEGRAM_BOT_TOKEN:-}" ] || [ -z "${TELEGRAM_CHAT_ID:-}" ]; then
  echo "Telegram not configured; skipping"
  exit 0
fi

curl -fsS -o /dev/null "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
  --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
  --data-urlencode "text=$1" \
  --data-urlencode "disable_web_page_preview=true"
