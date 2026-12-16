import { readFileSync } from "node:fs";
import { ingest } from "./store";
import { hash, parse } from "./workbook";
async function main() {
  const [week, file] = process.argv.slice(2);
  const raw = readFileSync(file);
  console.log(
    "SIMULATION · drafts changed",
    await ingest(week, await parse(raw), hash(raw), "CLI"),
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
