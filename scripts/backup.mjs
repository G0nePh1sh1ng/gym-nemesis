// Makes a consistent copy of the live database, even while the app is running, and
// removes copies older than a week. Copies hold members' data, so keep them private.
//
//   node scripts/backup.mjs
//
// To go back to a copy: stop the app, delete nemesis.db-wal and nemesis.db-shm, put the
// copy in place of nemesis.db, and start the app. Leave nemesis.db.deleted where it is:
// the app reads it on start and deletes again anyone who left after the copy was made.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const KEEP_MS = 7 * 86_400_000;
const source = resolve(process.env.DATABASE_PATH?.trim() || "./data/nemesis.db");
if (!existsSync(source)) {
  console.error(`No database at ${source}`);
  process.exit(1);
}
const folder = join(dirname(source), "backups");
mkdirSync(folder, { recursive: true });

const target = join(
  folder,
  `nemesis-${new Date().toISOString().replace(/[:.]/g, "-")}.db`,
);
const db = new DatabaseSync(source);
db.prepare("VACUUM INTO ?").run(target);
db.close();

const copy = new DatabaseSync(target, { readOnly: true });
const health = copy.prepare("PRAGMA integrity_check").get().integrity_check;
const { members } = copy.prepare("SELECT count(*) AS members FROM members").get();
copy.close();
if (health !== "ok") {
  console.error(`The copy is damaged: ${health}`);
  process.exit(1);
}

for (const name of readdirSync(folder)) {
  const path = join(folder, name);
  if (/^nemesis-.*\.db$/.test(name) && Date.now() - statSync(path).mtimeMs > KEEP_MS) {
    rmSync(path);
  }
}
console.log(`Saved ${target} with ${members} members.`);
