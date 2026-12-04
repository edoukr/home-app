#!/usr/bin/env bash
# "It's live" message for a feature PR: title, the PR's Hebrew lines, and screenshots.
# Usage: telegram-live.sh <pr-json-file> <screens-dir> <app-url>
# The Hebrew lines come from a "## בעברית" section in the PR body (until the next "##").
# Screenshots: "Screens: a, b" in the PR body, files <screens-dir>/<name>.png (max 3).
set -euo pipefail

pr_file=$1; dir=$2; url=$3
if [ -z "${TELEGRAM_BOT_TOKEN:-}" ] || [ -z "${TELEGRAM_CHAT_ID:-}" ]; then
  echo "Telegram not configured; skipping"
  exit 0
fi

title=$(jq -r '.title // ""' "$pr_file")
body=$(jq -r '.body // ""' "$pr_file" | tr -d '\r')
hebrew=$(awk '/^## בעברית/{on=1; next} /^## /{on=0} on' <<<"$body" | sed '/^[[:space:]]*$/d' | head -8)
names=$(sed -n 's/^Screens:[[:space:]]*//p' <<<"$body" | head -1 | tr ',' '\n' | sed 's/[[:space:]]//g' | grep -E '^[a-z0-9-]{1,40}$' | head -3 || true)

text=$(printf '✅ באוויר: %s' "$title")
[ -n "$hebrew" ] && text=$(printf '%s\n\n%s' "$text" "$hebrew")
text=$(printf '%s\n\n%s' "$text" "$url")
# Telegram captions are max 1024 chars.
text=${text:0:1000}

api="https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}"
files=()
for n in $names; do [ -f "$dir/$n.png" ] && files+=("$dir/$n.png"); done

if [ ${#files[@]} -eq 0 ]; then
  curl -fsS -o /dev/null "$api/sendMessage" --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
    --data-urlencode "text=$text" --data-urlencode "disable_web_page_preview=true"
elif [ ${#files[@]} -eq 1 ]; then
  curl -fsS -o /dev/null "$api/sendPhoto" --form-string "chat_id=${TELEGRAM_CHAT_ID}" \
    --form-string "caption=$text" -F "photo=@${files[0]}"
else
  media="[]"; args=()
  for i in "${!files[@]}"; do
    item=$(jq -n --arg m "attach://p$i" '{type:"photo", media:$m}')
    [ "$i" = 0 ] && item=$(jq --arg c "$text" '. + {caption:$c}' <<<"$item")
    media=$(jq --argjson it "$item" '. + [$it]' <<<"$media")
    args+=(-F "p$i=@${files[$i]}")
  done
  curl -fsS -o /dev/null "$api/sendMediaGroup" --form-string "chat_id=${TELEGRAM_CHAT_ID}" \
    --form-string "media=$media" "${args[@]}"
fi
