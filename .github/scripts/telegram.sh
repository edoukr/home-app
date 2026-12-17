#!/usr/bin/env bash
# Send one Telegram message to the owner. Usage: telegram.sh "text"
# Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID; does nothing without them.
set -euo pipefail

if [ -z "${TELEGRAM_BOT_TOKEN:-}" ] || [ -z "${TELEGRAM_CHAT_ID:-}" ]; then
  echo "Telegram not configured; skipping"
  exit 0
fi

# Telegram is sometimes unreachable from GitHub runners (connection reset or
# timeout, as on 2026-12-12). Retry a few times; if it still fails, warn and
# exit 0, so a missed message never fails the job that sent it (same rule as
# tg() in build-queue.mjs).
if ! curl -fsS -o /dev/null --retry 3 --retry-all-errors --retry-delay 5 --max-time 20 \
  "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
  --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
  --data-urlencode "text=$1" \
  --data-urlencode "disable_web_page_preview=true"; then
  echo "::warning::Telegram message not sent after retries"
fi
