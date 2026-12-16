# Connect ElectronicBit

Open [Integrations](http://127.0.0.1:3000/?view=12) as Ayush Malpani. Edit the server’s existing `.env.local` using [the settings list](.env.example). Preserve existing keys. Restart the Next.js process after changes. Keep credentials out of browser code, screenshots and version control.

## 1. Choose one data source

Leave `EB_SOURCE=workbook` for offline use. For a connected source, assign a stable `EB_SOURCE_ID` such as `electronicbit-staging`. Use a distinct database file and ID for each environment. Use the same student IDs across weeks.

| Setting | PostgreSQL | HTTPS API |
| --- | --- | --- |
| EB_SOURCE | postgres | rest |
| Connection | EB_DATABASE_URL=postgresql://reader:encoded-password@db.example.org:5432/learning | EB_API_URL=https://example.org/api/weekly-progress |
| Access | EB_VIEW=public.weekly_progress | EB_API_TOKEN for bearer authentication |
| Read pattern | One read-only query for the selected Monday | GET with week_start and optional cursor |

Grant the database account SELECT only on the reporting view. Use a date column for week_start, a boolean for phone_verified and a timestamp with time zone for consent_at. Remote PostgreSQL requires a trusted TLS certificate. Use a URL without query parameters. Percent-encode special characters in credentials. For a different engine, expose the HTTPS contract below or add a reader in [lib/source.ts](lib/source.ts).

Both adapters use these columns. A REST endpoint returns this shape. The example intentionally has no usable phone or permission.

```json
{
  "rows": [
    {
      "week_start": "2026-12-14",
      "student_id": "EXAMPLE-001",
      "student_name": "Demo Learner",
      "whatsapp_number": null,
      "track_or_role": "RTL",
      "roadmap_stage": "Sequential logic",
      "completed_modules_this_week": "Registers; Counters",
      "pending_modules_this_week": "FIFO",
      "next_roadmap_step": "Write a FIFO testbench",
      "progress_status": "On Track",
      "notes_for_mentor": "",
      "consent_state": "unknown",
      "consent_source": null,
      "consent_at": null,
      "phone_verified": false
    }
  ],
  "next_cursor": null
}
```

Use `EB_FIELD_MAP='{"student_id":"learner_id","whatsapp_number":"mobile"}'` for renamed fields. All keys must exist. Return a consistent weekly snapshot with 1–10,000 unique rows over at most 100 pages. Use semicolons between modules, explicit “None” for zero completions and blanks for unknown values. The provider must return **current** phone ownership and consent even for past reporting weeks. Use opted_in, opted_out or unknown, a nonempty evidence reference and an ISO timestamp with timezone. The adapter supports India mobile numbers only.

1. Select the reporting Monday and choose **Preview source week**. Check IDs, holds and the number of changes.
2. Choose **Confirm draft import**. The app reads again and rejects a changed preview. New or changed source records require review. Missing rows stay in history and cannot pass live preflight.
3. For a manual server import, run `npm run sync -- 2026-12-14`. This writes drafts immediately without a preview.
4. Enable `EB_AUTO_SYNC=1` only when the correct source is configured. The running Node server checks every minute, starting Monday at `EB_SCHEDULE_HOUR=9` IST for the previous Monday’s week. A late start catches up the latest due week during that week. Failed runs retry after 15 minutes. Completed weeks require manual sync for corrections. No scheduled job approves or sends.

## 2. Check NVIDIA

Choose **Test with fictional text**. In Draft review, **Suggest tone with Nemotron** sends current and prior status, progress counts and flags. The service selects an approved tone and the app assembles the draft locally. Review and save to create a new revision. The simulator’s optional intent check sends the entered fictional response. Never enter private details. Invalid responses and outages fall back to local rules. Set `EB_AI=off` to disable calls.

## 3. Configure WhatsApp

Keep `WA_MODE=off` while setting up. Configure WA_TOKEN, WA_PHONE_NUMBER_ID, WA_GRAPH_VERSION (the version enabled for your app, formatted like vNN.0), WA_TEMPLATE, WA_LANGUAGE, WA_APP_SECRET and an independent random WA_VERIFY_TOKEN. Provision the business sender and confirm the approved template in Meta. The adapter expects one positional text parameter in the body matching the preview below. Confirm the exact wording and language manually before enabling. See [Meta’s template API](https://www.postman.com/meta/whatsapp-business-platform/request/o65u5m5/send-message-template-text).

> Your weekly learning update: {{1}} Reply if you need help.

Expose only `/api/whatsapp/webhook` via a public HTTPS reverse proxy. Preserve the raw request body and signature header, limit requests to 1 MB and redact query strings in logs. Keep the dashboard and other routes on loopback. Configure the GET verification challenge and subscribe to messages for the correct sender in [Meta’s Cloud API](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api?entity=request-13382743-ba924e99-3d98-4954-b4e3-73a519939c33). Signed POST events update receipts and the latest 50 incoming messages. Recognized stop requests suppress that number locally. Review incoming messages manually and propagate revocations to the upstream system. There is no automatic live reply.

- **Sandbox sends a real test message.** Use a Meta test sender and an authorized nonstudent test phone in WA_TEST_TO with +91 prefix. Set WA_MODE=sandbox. One fixed fictional message can be accepted per CRM database. Never use a spreadsheet contact. Verify inbox and receipts before live use.
- **Live** requires WA_MODE=live and WA_LIVE_CONFIRM=ENABLE_FOUNDER_SEND. Sync from the connected source, record opt-in evidence in the CRM, approve the exact revision and select it in Integrations. The app rereads the source at preview and submission. Check recipient suffix, sender, template and text. Type `SEND WHATSAPP` and submit only with authorization. The simulator and bulk action stay local.
- **Receipts** distinguish accepted, sent, delivered, read and failed. Refresh Integrations to see changes. HTTP 429 imposes cooldown and requires another manual confirmation after the retry time. For claimed, reconcile, failed, permanent or exhausted states, check the provider and local attempt ledger before any manual intervention. Never clear the ledger to force a resend. Set WA_MODE=off and restart to disable submissions while keeping callbacks configured.

## 4. Review replies

Open **Inbox & insights** for the reporting week. The dashboard refreshes every 20 seconds. WhatsApp counts one submission record per weekly snapshot including failed attempts. Read receipts count as delivered. Responded counts distinct weekly snapshots with matched inbound messages including opt-outs. Practice has separate metrics. Select Practice on the [synthetic workspace](http://127.0.0.1:3100/?week=2026-12-14&view=13) for examples.

The app matches a signed inbound event to the most recent accepted weekly send before the message, provided the sender maps to one student. This attribution is an estimate. Integrations retains a recent list including unmatched events. The inbox suggests local guidance and creates a mentor task for support requests. **Take over** assigns the selected message to Ayush. For an eligible reply, edit the text, type SEND REPLY and confirm. The server checks permission, the current source, latest message and duplicate claims. Free-form replies expire 24 hours after the inbound timestamp under the [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy). Inspect provider outcomes manually for failed or ambiguous replies. Only one attempt per inbound event is allowed.

Live text analysis is off by default. With authorization for external processing set EB_INBOX_AI=1. After takeover, **Analyze reply with Nemotron** sends the selected text to NVIDIA. Checks for identifiers are partial. Never use this on sensitive messages. Suggestions require review. No automated reply goes to a student.

While WA_MODE=live the server checks every minute for delivered or read weekly messages with no response. At 24 and 48 hours after submission it prepares review suggestions. At 72 hours it opens a mentor task and pauses the reminder. These are internal actions. The app never dispatches reminders automatically. A late start uses the latest applicable stage.

## Operational limits

See [Operations](OPERATIONS.md) for storage, testing, backup and deployment. Confirm the actual ElectronicBit schema and access, data handling approvals, provider template and callbacks before enabling live mode. Protect the founder device and keep a single active sending ledger. Local tests use synthetic data and mocked Meta responses.
