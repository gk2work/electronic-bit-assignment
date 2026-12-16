#!/bin/sh
set -eu
umask 077
dir="data/backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p data/backups
mkdir "$dir"
database() {
 docker compose --env-file .env.db -f compose.yaml -f compose.local.yaml exec -T crm-db "$@"
}
database pg_dump -U electronicbit -d crm -Fc > "$dir/crm.dump"
database pg_restore --list < "$dir/crm.dump" >/dev/null
node --input-type=module - "$dir" <<'JS'
import {DatabaseSync,backup} from "node:sqlite"
const source=new DatabaseSync("data/auth/founder.sqlite",{readOnly:true})
await backup(source,process.argv[2]+"/founder.sqlite")
source.close()
const copy=new DatabaseSync(process.argv[2]+"/founder.sqlite")
copy.exec("DELETE FROM sessions; VACUUM")
if(copy.prepare("PRAGMA integrity_check").get().integrity_check!=="ok")throw Error("Founder backup invalid")
copy.close()
JS
(cd "$dir" && shasum -a 256 crm.dump founder.sqlite > SHA256SUMS)
echo "Backup complete in $dir"
