#!/usr/bin/env bash
# Lance la suite Vitest sur une base PostgreSQL de test dédiée (port 54323),
# séparée de la base de développement (54322) qui peut contenir la démo
# commerciale ou des données saisies à la main.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

export PG_PROFILE=test
export DATABASE_URL="postgresql://quantis_app:quantis_app_dev@127.0.0.1:54323/quantis_atrium"
export DATABASE_ADMIN_URL="postgresql://quantis_owner@127.0.0.1:54323/quantis_atrium"

# Les tests d'intégration lisent la base de test ; si une URL externe est
# fournie (CI), on la respecte.
if [ -n "${TEST_DATABASE_URL:-}" ]; then
  export DATABASE_URL="${TEST_DATABASE_URL}"
  export DATABASE_ADMIN_URL="${TEST_DATABASE_ADMIN_URL:-${TEST_DATABASE_URL}}"
else
  bash scripts/db-local.sh start >/dev/null
fi

npx tsx src/db/migrate.ts >/dev/null
npx tsx src/db/seed.ts >/dev/null
exec npx vitest run "$@"
