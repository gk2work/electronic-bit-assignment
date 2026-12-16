#!/bin/sh
# Use a fresh Docker container, isolated from both the CRM and upstream databases.
set -eu
dir=$(mktemp -d "./.pgtest.XXXXXXXX")
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
id=$(docker run -d --rm -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-bookworm)
cleanup(){
 docker stop "$id" >/dev/null
 for f in "$dir"/*.ts; do unlink "$f"; done
 rmdir "$dir"
}
trap cleanup EXIT
port=$(docker port "$id" 5432/tcp | head -1 | cut -d: -f2)
for i in $(seq 1 40); do
 if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
 sleep 1
done
export EB_STORAGE=postgres EB_SYNTHETIC=0 EB_DB=isolated EB_SAVE_FIXTURE=''
for suite in integrations scale crm conversation; do
 docker exec "$id" createdb -U postgres "$suite"
 export EB_CRM_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/$suite"
 node --import tsx lib/migrate.ts
 sed -e 's/":memory:"/"isolated"/g' -e 's|"\./|"../lib/|g' "lib/$suite.test.ts" > "$dir/$suite.ts"
 node --import tsx --test "$dir/$suite.ts"
done
