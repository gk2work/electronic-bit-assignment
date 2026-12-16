# ElectronicBit operations

## Start the migrated workspace

Start Docker Desktop. Keep the existing private .env.db and .env.local files. From the project directory run the following after a restart.

```sh
npm run db:start
npm run build
npm start
```

The main CRM binds to 127.0.0.1 on port 3000. PostgreSQL 17 runs in the electronicbitlocal Compose project, with a persistent volume and a local port of 55432. EB_STORAGE=postgres and EB_CRM_URL configure the writable CRM database. EB_DATABASE_URL is a separate read-only ElectronicBit source. The server fails closed if configured PostgreSQL is unavailable. The original data/progress.sqlite is a pre-migration copy. Never alternate sending between copies of the CRM.

Founder credentials and sessions stay in data/auth/founder.sqlite. Keep one instance and protect the device, environment, database volume and backups. Starting a second process on the same port will fail. In a second terminal use `npm run demo:1000` for the isolated simulator on port 3100. It uses SQLite, shares founder login and cannot use external providers. The first nine example students have practice scenarios. Existing conversations are preserved.

## Fresh setup or migration

A new installation can use SQLite with EB_STORAGE=sqlite. For local PostgreSQL create a private .env.db once. Do not run this on an existing workspace.

```sh
umask 077
test ! -e .env.db && printf 'CRM_PASSWORD=%s\nCOMPOSE_PROJECT_NAME=electronicbitlocal\n' "$(openssl rand -hex 32)" > .env.db
npm run db:start
```

Set EB_STORAGE=postgres and EB_CRM_URL in .env.local. The URL format is `postgres://electronicbit:YOUR_HEX_PASSWORD@127.0.0.1:55432/crm`. Use the generated hex password locally. For a managed PostgreSQL server use a trusted TLS certificate, a dedicated database and a URL without query parameters. Provision separate migration and restricted runtime roles before public deployment.

Stop writes before moving a database. Run `npm run db:migrate` to initialize or update the schema. For a one-time import into an empty database run `npm run db:migrate -- data/progress.sqlite`. The importer opens SQLite read-only, copies tables, checks counts and resets sequences in a transaction. It rejects populated destinations. Verify contacts, approvals, provider history and suppressions before restarting. Preserve the original until acceptance. A rollback after any new sends requires reconciling provider claims first.

## Backup and restore

`npm run db:backup` targets the local electronicbitlocal Compose database and the default founder file. It creates a private timestamped directory under data/backups with a PostgreSQL custom dump, an integrity-checked founder copy without sessions and SHA256SUMS. Back up secrets separately. This is a manual local backup. Set retention and encrypted off-device backups before deployment.

Validate a backup with `shasum -a 256 -c SHA256SUMS` from its directory. Restore into a new, empty database. For example, with PostgreSQL 17 client tools and a separately configured restore target use `pg_restore --exit-on-error --no-owner --no-acl --dbname=crm_restore crm.dump`. Check row counts and approvals. To restore founder access, stop the app and place the backed-up founder.sqlite in a fresh protected EB_AUTH_DIR. Set WA_MODE=off and EB_AUTO_SYNC=0 during recovery. Reconcile events since the backup before enabling sends.

## Container deployment rehearsal

Use a separate Compose project and a private environment file containing CRM_PASSWORD with a new random hex value. For example, `docker compose --env-file .env.staging -p eb-staging up -d --build` runs a fresh app and PostgreSQL on a private network. The app binds to loopback port 3300 by default. An optional .env.container supplies provider settings. Keep credentials out of the build context. Open the app once, then retrieve its private founder activation code locally with `docker compose --env-file .env.staging -p eb-staging exec crm cat data/auth/setup-code.txt`. This instance has separate founder and database volumes. Preserve both. Never delete volumes containing operational records.

This configuration is for a local or private single-instance deployment. The app enforces a loopback origin. Expose only the signed WhatsApp callback path through HTTPS. Public founder access, managed secrets, encrypted storage, scheduled backups, monitoring and provider validation require deployment-specific setup.

## Verification

- `npm test` runs application tests with isolated SQLite and mocked providers.
- `npm run test:postgres` uses a temporary Docker PostgreSQL instance for the CRM, provider, conversation and 1,000-student suites. It removes the test instance on exit.
- `npm audit --omit=dev`, `npx tsc --noEmit` and `npm run build` check dependencies, types and the production bundle.

## Vercel assignment demo

The [hosted workspace](https://electronic-bit-assignment.vercel.app/?week=2026-12-14) is a separate synthetic rehearsal. Its founder account, student data and sessions are separate from local installations. Live WhatsApp, external AI and scheduled imports are disabled. Use only synthetic information. Never upload real student data to this instance.

Vercel production uses a private Blob store containing two provisioned SQLite snapshots, founder.sqlite and demo.sqlite. The former contains the hosted password verifier and session records. The latter contains the generated student cohort. Requests use temporary files and check the stored version before persisting writes. A conflicting save requires refreshing the page and repeating the change. This architecture is for single-founder demos with modest write traffic. It copies the snapshot per request. Use a managed transactional database and a dedicated identity service for a production rollout.

Use the linked Vercel project and production Blob credentials for new releases. Deploy from a clean checkout with the Vercel CLI. Preview deployments without production storage cannot log in. The project requires the EB_SYNTHETIC flag and the configured HTTPS host. Keep the founder password, provisioning files and Blob credentials outside Git and deployment uploads.
