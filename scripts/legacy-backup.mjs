// Only materialize authenticated entries. Restore requires a new, empty schema.
import { createDecipheriv } from "node:crypto";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { join, resolve, sep, isAbsolute } from "node:path";
import { gunzipSync } from "node:zlib";
import mysql from "mysql2/promise";
import env from "@next/env";
env.loadEnvConfig(process.cwd());
const { SB_BACKUP_KEY, SB_BACKUP_DIR } = process.env;
const DATABASE_URL = process.env.SB_RESTORE_DATABASE_URL;
const MEDIA_DIR = process.env.SB_RESTORE_DIR;
if (!DATABASE_URL || DATABASE_URL === process.env.DATABASE_URL)
  throw Error("Legacy archives require a separate recovery database");
function assert(ok, msg) {
  if (!ok) throw Error(msg);
}
assert(
  /^[a-f\d]{64}$/i.test(SB_BACKUP_KEY || "") &&
    SB_BACKUP_KEY !== process.env.SB_DATA_KEY,
  "Set a separate SB_BACKUP_KEY",
);
for (const root of [MEDIA_DIR, SB_BACKUP_DIR])
  assert(
    root &&
      isAbsolute(root) &&
      !resolve(root)
        .split(sep)
        .some((k) =>
          ["public", "public_html", ".next"].includes(k.toLowerCase()),
        ),
    "Use protected absolute paths",
  );
const key = Buffer.from(SB_BACKUP_KEY, "hex");
const command = process.argv[2] || "create";
const stamp =
  command === "create"
    ? new Date().toISOString().replace(/[^0-9]/g, "")
    : process.argv[3];
assert(/^\d{17}$/.test(stamp), "Specify backup ID");
const dir = join(SB_BACKUP_DIR, stamp);
const schema = await readFile("schema.sql", "utf8");
const tables = Array.from(
  schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g),
  (x) => x[1],
).filter(
  (t) => !["sessions", "devices", "limits_store", "oauth_states"].includes(t),
);
const legacyTables = tables.slice(0, tables.indexOf("google_signup"));
const filePattern = /^(?:materials\/)?[0-9a-f-]{36}(?:\.webp)?$/;
async function load(name) {
  const bytes = await readFile(join(dir, name)),
    cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(stamp + name));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return gunzipSync(
    Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]),
  );
}
const db = await mysql.createConnection({
  uri: DATABASE_URL,
  dateStrings: true,
  jsonStrings: true,
});
const q = async (sql, ...args) => (await db.query(sql, args))[0];
try {
  assert(["verify", "restore"].includes(command), "Unknown action");
  const manifest = JSON.parse(await load("manifest"));
  const restore = command === "restore";
  if (restore) {
    assert(
      !(await q("SHOW TABLES")).length,
      "Restore requires an empty database",
    );
    await mkdir(MEDIA_DIR, { recursive: true, mode: 0o700 });
    assert(
      !(await readdir(MEDIA_DIR)).length,
      "Restore requires an empty media directory",
    );
    for (const stmt of schema.split(";")) if (stmt.trim()) await q(stmt);
    await mkdir(join(MEDIA_DIR, "materials"), { mode: 0o700 });
    await db.beginTransaction();
  }
  for (const table of legacyTables.filter(
    (t) => t !== "topics" || manifest.tables.topics !== undefined,
  )) {
    const count = manifest.tables[table];
    assert(Number.isInteger(count), "Schema mismatch");
    for (let i = 0; i < count; i += 50) {
      const rows = JSON.parse(await load(table + "-" + i));
      assert(rows.length === Math.min(50, count - i), "Incomplete batch");
      if (restore)
        for (const row of rows) await q("INSERT INTO ?? SET ?", table, row);
    }
    if (restore)
      assert(
        (await q("SELECT COUNT(*) n FROM ??", table))[0].n === count,
        "Row count mismatch",
      );
  }
  for (const [i, name] of manifest.files.entries()) {
    assert(filePattern.test(name), "Bad media path");
    const bytes = await load("file-" + i);
    if (restore)
      await writeFile(join(MEDIA_DIR, name), bytes, {
        flag: "wx",
        mode: 0o600,
      });
  }
  if (restore) await db.commit();
  console.log(command, "complete", stamp);
} finally {
  await db.end();
}
