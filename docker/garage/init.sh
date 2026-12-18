#!/usr/bin/env bash
# One-time (idempotent) Garage setup for the DEV stack. Run from the repo root:
#   npm run storage:init
# The garage image has no shell, so this drives it from the host via `docker compose exec`.
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash on Windows would otherwise rewrite /garage

BUCKET="${S3_BUCKET:-sb-app}"
KEY_ID="${S3_ACCESS_KEY_ID:-GKa1b2c3d4e5f60718293a4b5c}"
SECRET="${S3_SECRET_ACCESS_KEY:-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}"
CAP="${GARAGE_CAPACITY:-5G}"
g() { docker compose exec -T garage /garage "$@"; }

docker compose up -d --wait garage

if g status 2>&1 | grep -q "NO ROLE ASSIGNED"; then
  NODE_ID=$(g status 2>&1 | awk '/NO ROLE ASSIGNED/{print $1; exit}')
  g layout assign -z dc1 -c "$CAP" "$NODE_ID"
  g layout apply --version 1
  echo "layout applied ($CAP)"
else
  echo "layout already set"
fi

g bucket info "$BUCKET" >/dev/null 2>&1 || g bucket create "$BUCKET"
g key info "$KEY_ID" >/dev/null 2>&1 || g key import --yes -n sb-app-dev "$KEY_ID" "$SECRET"
g bucket allow --read --write --owner "$BUCKET" --key "$KEY_ID"

echo
echo "S3 ready. Put in backend/.env:"
echo "  STORAGE_PROVIDER=s3"
echo "  S3_ENDPOINT=http://127.0.0.1:3900"
echo "  S3_REGION=garage"
echo "  S3_BUCKET=$BUCKET"
echo "  S3_ACCESS_KEY_ID=$KEY_ID"
echo "  S3_SECRET_ACCESS_KEY=$SECRET"
