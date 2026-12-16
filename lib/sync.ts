import { readSource, sync, dueWeek } from "./source";
async function main() {
  const w = process.argv[2] || dueWeek();
  if (!w) throw Error("Choose the reporting Monday.");
  const batch = await readSource(w);
  console.log(
    w,
    batch.entries.length,
    "records ·",
    await sync(w, batch, "Source CLI"),
    "drafts changed",
  );
}
main().catch(() => {
  console.error("Sync failed. Check configuration, week and source columns.");
  process.exitCode = 1;
});
