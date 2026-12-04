#!/usr/bin/env bash
# Make a VAPID key pair and store it in Secret Manager as new versions.
# Keys go straight from the generator into gcloud. They are never printed.
# Usage: infra/gen-vapid.sh [project-id]
set -euo pipefail

PROJECT="${1:-home-management-516617}"

keys="$(npx --yes web-push generate-vapid-keys --json)"

add() {
  printf '%s' "$keys" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s)[process.argv[1]]))' "$1" \
    | gcloud secrets versions add "$2" --project "$PROJECT" --data-file=- >/dev/null
}

add publicKey VAPID_PUBLIC_KEY
add privateKey VAPID_PRIVATE_KEY
unset keys
echo "VAPID keys stored in Secret Manager (project $PROJECT)."
