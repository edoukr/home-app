#!/usr/bin/env bash
# Build the evening summary (Hebrew) and print it. Needs gh (GH_TOKEN) and,
# for spend, gcloud auth with Firestore read access.
set -euo pipefail

since=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)

shipped=$(gh pr list --state merged --search "merged:>=$since -author:app/dependabot" \
  --json title --jq '.[].title | "• " + .' | head -10)
building=$(gh issue list --label agent:build --state open --json title --jq '.[].title | "• " + .' | head -5)
waiting=$(gh issue list --label question --state open --json title --jq '.[].title | "• " + .' | head -5)
blocked=$(gh pr list --state open --json number,title,comments \
  --jq '.[] | select([.comments[].body] | any(test("Needs a human"))) | "• #\(.number) \(.title)"' | head -5)

spend=""
if token=$(gcloud auth print-access-token 2>/dev/null); then
  doc=$(curl -fsS -H "Authorization: Bearer $token" \
    "https://firestore.googleapis.com/v1/projects/${GCP_PROJECT}/databases/(default)/documents/ops/budget" || true)
  cost=$(echo "$doc" | jq -r '.fields.costAmount | (.doubleValue // .integerValue // empty)' 2>/dev/null || true)
  budget=$(echo "$doc" | jq -r '.fields.budgetAmount | (.doubleValue // .integerValue // empty)' 2>/dev/null || true)
  if [ -n "$cost" ] && [ -n "$budget" ]; then
    pct=$(awk -v c="$cost" -v b="$budget" 'BEGIN { printf "%d", (c / b) * 100 }')
    spend=$(awk -v c="$cost" -v b="$budget" -v p="$pct" 'BEGIN { printf "₪%.2f מתוך ₪%d (%d%%)", c, b, p }')
  fi
fi

echo "📋 סיכום יומי"
echo
echo "💰 ענן החודש: ${spend:-אין עדיין נתון}"
echo "   (Actions חינם, ריפו ציבורי. Claude: מנוי Pro קבוע)"
if [ -n "$shipped" ]; then printf '\n✅ עלה היום:\n%s\n' "$shipped"; fi
if [ -n "$building" ]; then printf '\n🔨 בבנייה:\n%s\n' "$building"; fi
if [ -n "$waiting$blocked" ]; then printf '\n🙋 מחכה לך:\n%s\n' "$(printf '%s\n%s' "$waiting" "$blocked" | sed '/^$/d')"; fi
if [ -z "$shipped$building$waiting$blocked" ]; then printf '\nיום שקט. אין מה לעשות.\n'; fi
