// Only materialize authenticated entries. Restore requires a new, empty schema.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { join, resolve, sep, isAbsolute } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import mysql from "mysql2/promise";
import env from "@next/env";
env.loadEnvConfig(process.cwd());
const { DATABASE_URL, SB_BACKUP_KEY, SB_BACKUP_DIR, MEDIA_DIR } = process.env;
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
const filePattern = /^(?:materials\/)?[0-9a-f-]{36}(?:\.webp)?$/;
async function store(name, value) {
  const nonce = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(stamp + name));
  const bytes = Buffer.isBuffer(value)
    ? value
    : Buffer.from(JSON.stringify(value));
  const body = Buffer.concat([cipher.update(gzipSync(bytes)), cipher.final()]);
  await writeFile(
    join(dir, name),
    Buffer.concat([nonce, cipher.getAuthTag(), body]),
    { mode: 0o600, flag: "wx" },
  );
}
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
  if (command === "create") {
    await mkdir(SB_BACKUP_DIR, { recursive: true, mode: 0o700 });
    await mkdir(dir, { mode: 0o700 });
    const manifest = { tables: {}, files: [] };
    await db.beginTransaction();
    for (const table of tables) {
      let offset = 0;
      while (true) {
        const rows = await q(
          "SELECT * FROM ?? LIMIT 50 OFFSET ?",
          table,
          offset,
        );
        if (!rows.length) break;
        await store(table + "-" + offset, rows);
        offset += rows.length;
      }
      manifest.tables[table] = offset;
    }
    const files = await q(
      "SELECT media k FROM cards WHERE media IS NOT NULL UNION SELECT avatar FROM preferences WHERE avatar IS NOT NULL UNION SELECT cover FROM preferences WHERE cover IS NOT NULL UNION SELECT storageKey FROM slides",
    );
    const keys = [
      ...files.map((r) => r.k + ".webp"),
      ...(await q("SELECT storageKey FROM materials")).map(
        (r) => "materials/" + r.storageKey,
      ),
    ];
    for (const name of keys) {
      assert(filePattern.test(name), "Invalid media key");
      await store(
        "file-" + manifest.files.length,
        await readFile(join(MEDIA_DIR, name)),
      );
      manifest.files.push(name);
    }
    await store("manifest", manifest);
    await db.commit();
    await q("UPDATE platform SET backupAt=NOW() WHERE id=1");
    console.log("Backup created", stamp);
  } else {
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
    for (const table of tables) {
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
  }
} finally {
  await db.end();
}
