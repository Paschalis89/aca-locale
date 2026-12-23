#!/usr/bin/env bash
# Real PostgreSQL with disposable loopback-only database; mock AI provider, no real calls.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
NAME="aca-advisor-qa-$$"
cleanup(){ docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
command -v docker >/dev/null
docker info >/dev/null 2>&1
docker run -d --name "$NAME" --network bridge --publish 127.0.0.1::5432 \
  --tmpfs /var/lib/postgresql/data:rw,size=256m \
  -e POSTGRES_USER=aca_seoqa -e POSTGRES_PASSWORD=aca_ephemeral_only -e POSTGRES_DB=aca_seoqa postgres:16-alpine >/dev/null
ready=0
for i in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -U aca_seoqa -d aca_seoqa >/dev/null 2>&1; then ready=1;break;fi
  sleep 1
done
test "$ready" = 1
PORT="$(docker port "$NAME" 5432/tcp | awk -F: 'NR==1 {print $NF}')"
[[ "$PORT" =~ ^[0-9]+$ ]]
export DATABASE_URL="postgresql://aca_seoqa:aca_ephemeral_only@127.0.0.1:${PORT}/aca_seoqa"
export ACA_LOCK_TEST_DATABASE_URL="$DATABASE_URL"
(
 cd backend
 npx --no-install prisma migrate deploy
 npx --no-install vitest run --maxWorkers=1 test/seo-intelligence-postgres.integration.spec.ts test/gsc-postgres.integration.spec.ts test/seo-keyword-postgres.integration.spec.ts test/seo-advisor-postgres.integration.spec.ts test/seo-audit-postgres.integration.spec.ts
)
echo '[PASS] 13D.6 PostgreSQL QA, SEO Intelligence + Google + strategy + advisor + audit (mock providers)'
