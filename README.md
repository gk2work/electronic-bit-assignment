# ElectronicBit · Founder workspace

[Open the Next.js dashboard](http://127.0.0.1:3000/?week=2026-12-14)

Next.js runs the React interface and TypeScript server. The main CRM uses local PostgreSQL and the isolated demo uses SQLite. **Simulation by default.** See [Integrations](INTEGRATIONS.md) for PostgreSQL, HTTPS, weekly imports, NVIDIA and WhatsApp Cloud API. Fonts and icons are packaged locally.

[Inbox & insights](http://127.0.0.1:3000/?week=2026-12-14&view=13) · [Practice with 1,000 students](http://127.0.0.1:3100/?week=2026-12-14&view=13) · [Database and Docker guide](OPERATIONS.md)

Private workbooks, assessment reports, screenshots, and credentials are excluded from this repository. To try the app without student data, run the [synthetic demo](http://127.0.0.1:3100/?week=2026-12-14&view=13) with `npm run build` followed by `npm run demo:1000` after installation.

## Run

Fresh installs default to SQLite. For a configured local PostgreSQL workspace, start Docker Desktop and run `npm run db:start` before starting Next.js. See [Operations](OPERATIONS.md) for PostgreSQL setup.

Use Node.js 26 and npm. Tested with Node 26.13.1. Install from the lockfile once with package access. Run from this folder.

```sh
npm ci
npm run dev
```

For a production build, stop the development process with Ctrl+C first. Both commands listen on 127.0.0.1 port 3000.

```sh
npm run build
npm start
```

## Founder access

The only account is **Ayush Malpani**, with the Founder role. Open the app locally. On first access, copy the private one-time code from `data/auth/setup-code.txt` into the activation form and set a password of at least 12 characters. Keep the code private. Activation deletes the file. There is no public registration or separate access for named mentors. The main workspace and synthetic demo share the same founder login. Use the same hostname for both.

All CRM API reads and writes require an active server-side founder session. New browser actions use the server identity in the audit trail. Historical entries retain their original names. Passwords use salted scrypt. Random session tokens are stored as hashes in `data/auth/founder.sqlite`, with an eight-hour expiry. Five failed attempts pause sign-in for a minute. Use the sign-out icon or Settings to revoke the current session. Password recovery by email is unavailable.

This is a local tool. Protect the device, setup code and unencrypted files. Anyone with direct filesystem access can read the database. The local CLI still runs under the operating system account for scheduled imports.

## WhatsApp practice

[Open the simulator](http://127.0.0.1:3000/?week=2026-12-14&view=11)

1. Choose a contact in the simulator or open it from Contacts, a weekly profile or Draft review. A CRM contact opens their latest reporting week. Change the week in the header to explore another report. A contact without a weekly report starts with a neutral greeting.
2. Send the prefilled founder message or type a practice message as Ayush. Under **Student response**, choose **Needs help**, **Understood**, **More time**, **What’s next?**, **Completed**, **Not interested**, **Stop messages** or **Custom reply**. Edit the example if desired, then click **Send as student**. On mobile, scroll below the chat.
3. **Ayush replies automatically** is on by default. The simulator uses local keyword rules, the pending module, the roadmap step and the prior debugging question. Turn off automatic replies to use **Use suggested reply** and edit before sending. Rules can misunderstand unusual wording. Select **No reply** and **Simulate no reply** to practice silence. Advance to 24 and 48 hours to see practice follow-ups and 72 hours to pause for review. Each advance is manual. A student response ends the simulated wait. There are no real timers or scheduled sends.
4. A simulated opt-out pauses that scenario. **New chat** starts a fresh thread. Real opted-out records remain blocked. Practice messages persist locally in practice_turns by student and week. Starting over hides earlier turns without deleting them. No practice action changes the weekly draft, review, dispatch attempts, CRM activity, progress or consent. The optional Nemotron checkbox shares fictional reply text with NVIDIA. Practice never sends to WhatsApp.

## Student CRM

[Contacts](http://127.0.0.1:3000/?view=8) · [Pipeline](http://127.0.0.1:3000/?view=9) · [Agenda](http://127.0.0.1:3000/?view=10) · [Synthetic pipeline](http://127.0.0.1:3100/?view=9)

- Use **Add contact** for a new student or import the weekly workbook. A matching student ID links the weekly snapshot to the same CRM record. Contacts exist across weeks. Creating a contact alone creates no weekly draft. Imported profiles initially appear in Mentoring and manual contacts start in New.
- Search with Cmd+K or Ctrl+K. Open a contact to edit name, track, email, masked India mobile, owner, tag, priority and next action. A separate CRM mobile is never used for WhatsApp. The weekly contact and consent record remain independent. Mentor names are free text. Assign a contact to Ayush Malpani to include it in My contacts.
- **Assign mentor** applies to all contacts in the current filtered result, up to 1,000. Check the count before confirming. A stale version cancels the whole assignment. Use the Pipeline dropdown or drag a card to change its stage. Stage changes leave the student's reported academic progress unchanged.
- **Agenda** lists each contact's current next action. Due dates use IST. Marking an action Done clears it from the agenda. Weekly mentor tasks are separate and scoped to the reporting week.
- **Activity** records internal notes and summaries of calls, meetings and email. It never initiates communication. The timeline also shows imported progress and simulated receipts. All local operators can access this data. Protect the device and database. No access control or external reminders are configured.
- The optional 1,000-student demo initializes synthetic profiles with example stages, owners and follow-up dates. It preserves subsequent edits. These examples are never written to the primary database.

## Working with 1,000 students

[Open the isolated 1,000-student demo](http://127.0.0.1:3100/?week=2026-12-14)

After `npm run build`, run `npm run demo:1000` to start the optional second server. This generates the example workbook, checks the workflow in memory and imports the synthetic students into data/scale-check.sqlite. Repeated launches preserve demo state. All phone cells are deliberately blank. Keep real records in the main workspace on port 3000.

The main workspace accepts the same ten-column XLSX format up to 5 MB. Choose a week and import the entire class at once. The roster paginates in the browser with 25, 50 or 100 rows per page. Search and filters span the full week. The header checkbox selects one page. Click **Select all matches** in the selection bar to extend the selection across pages. Filters clear selection. Above 25 students, the module chart groups counts by learning track.

Dispatch confirms the full eligible group, then processes 20 synthetic IDs per request. Keep the tab open. Stop after a batch or reopen Dispatch to continue with remaining eligible records. The default 0.25-second throttle takes about 4 minutes 10 seconds for 1,000 claims plus processing time. The separate synthetic demo and benchmark disable the throttle.

The Chrome rehearsal imported 1,000 synthetic students, found TEST-1000 on page 40 and by search, filtered 250 Stalled records, selected across pages, approved 1,000 drafts and produced 1,000 distinct simulation receipts. The automated test repeats every dispatch and checks that no extra receipt exists. This verifies a single local operator managing 1,000 records. The browser still receives a full weekly payload. Concurrent operator capacity and larger datasets have not been tested.

## Two-minute walkthrough

| Time | Mentor workflow |
|---|---|
| 0–20 s | Open 14–20 December 2026. Inspect the progress ring, module bars and simulation counts. Click a bar to view a student's roadmap or a ring legend entry to filter the roster. |
| 20–40 s | For a fresh rehearsal use the next-week arrow to select an unused Monday. Click **Import workbook** and select the supplied XLSX. Check row 2's short number and the new or updated rows. Click **Run week & create drafts**. |
| 40–65 s | Open the Stalled student. Compare completed modules with the next lab. Read private mentor context. Use **Follow up** to record a task and **Mentor tasks** to mark it resolved. |
| 65–90 s | Open **Draft review**, select the student, edit the testbench encouragement and save. Approve the new revision. The table also supports selection and bulk approval. |
| 90–110 s | Open **Dispatch**. Review exclusions and real holds. Confirm one synthetic dispatch. Expand the receipt in **History**. |
| 110–120 s | Import the identical file again to see zero changes. Reopen Dispatch to verify that the previous recipient is excluded. |

## Architecture

```text
Browser → app/page.tsx → /api/workspace → lib/store.ts → lib/database.ts → PostgreSQL or SQLite
                               ↓                 ↓
                        lib/workbook.ts     simulation claim → receipt
                               ↑
                     lib/import.ts (drafts only)
```

- The browser loads masked roster data, weekly metrics, imports, audit events and receipts. Student details fetch private notes and cross-week history separately. The dashboard has no third-party analytics or remote asset dependencies. State-changing requests require a loopback host, matching browser origin and custom request header. Responses are private and uncached.
- ExcelJS reads stored formula text and cached results without evaluating formulas. The importer looks for a unique ten-column header match and preserves source rows. Invalid IDs and conflicting duplicates stop the batch. Unsupported phone formulas, cached conflicts and invalid numbers hold the contact. Indian numbers must have ten mobile digits starting 6–9, optionally prefixed by 91 or +91. Shared numbers are flagged. Format does not establish ownership.
- The week is an explicit Monday in Asia/Kolkata. Semicolons separate modules. Blanks are unknown. Explicit none, none this week or zero means no entries. Counts describe recorded work only. Reported progress drives the message even when a student is stuck after completing work. Unknown status and missing guidance require a mentor. Fixed help phrases use blocker keywords. Private observations stay outside generated drafts.
- Import previews show the impact of each row. The server parses again on commitment and checks the file digest. Equal normalized data preserves edits and approvals. Changed data resets review and reopens existing follow-ups. Omitted students stay in the selected week. Consent defaults to unknown and is recorded separately with evidence and timestamp. Changing numbers invalidates prior opt-in.
- The simulation provider accepts synthetic IDs and message text. Approval revision, opt-out, delay and delivery state are checked in a transaction using BEGIN IMMEDIATE on SQLite or an advisory lock on PostgreSQL. A unique snapshot/channel/mode key protects concurrent dispatch. A persistent claim precedes the provider call. Attempts retain their message copy. Permanent failures and exhausted retries stop. Transient failures require another confirmation after the longer of provider delay and exponential backoff. Timeouts and stranded claims require manual reconciliation before any recovery. Editing a simulated draft cannot trigger a second weekly send.

## CLI, schedule and tests

```sh
npm run import -- 2026-12-14 "Copy of ElectronicBit - Student Progress Sample Template.xlsx"
npm test
```

Optional variables are in .env.example. Next.js, import, sync and db:migrate load .env.local. Export the same variables in the shell for CLI use. EB_DB selects a SQLite path, EB_INTERVAL sets minimum seconds between claims, EB_BACKOFF sets initial retry seconds and EB_MAX_ATTEMPTS includes the first attempt. Use a different EB_DB for isolated rehearsals.

Example cron entry on an IST machine with node and npm on PATH. It expects a file named for the previous Monday. No schedule is installed. This command only creates or refreshes drafts.

```cron
0 9 * * 1 cd /path/to/electronic-bit-assignment && WEEK=$(node -p 'new Date(Date.now()-7*86400000+19800000).toISOString().slice(0,10)') && npm run import -- "$WEEK" "data/$WEEK.xlsx"
```

### Verified locally

The original Untitled sheet produced five drafts, nine completed entries, six pending entries and four valid formats. On Track had two students. Ahead, Behind and Stalled each had one. All five lacked documented opt-in. Real eligibility remained zero. The existing five simulated receipts were preserved. An unchanged preview showed zero changes.

23 Node tests passed including the actual workbook, revision and consent invalidation, concurrent claims, week rollover, synthetic malformed inputs, shared contacts, failures, retry delays and caps. The actual workbook test skips if the private XLSX is absent. Production compilation and TypeScript checks passed. Chrome verified the desktop and 390px mobile dashboard, a fresh import, edit, approval, simulated receipt and task resolution using an isolated database. The masked sample log is from the earlier single-recipient rehearsal.

## Before any external deployment

Keep the unencrypted database, screenshots, workbook and logs on a protected local device. The dashboard includes private student information. Never expose this build on a network. Before network deployment, implement TLS, encrypted storage, retention rules, protected audit logs, account recovery and secret management. Keep access founder-only unless the access policy changes.

See the [connection guide](INTEGRATIONS.md) for supported source schemas, external service checks and remaining deployment work.
