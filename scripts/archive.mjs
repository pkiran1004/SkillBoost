import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  open,
  mkdir,
  readdir,
  readlink,
  realpath,
  stat,
  symlink,
  link,
  unlink,
  appendFile,
  access,
} from "node:fs/promises";
import { join, resolve, isAbsolute, relative, dirname } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import mysql from "mysql2/promise";
import { drive } from "./drive.mjs";
export const pattern = /^(db|full)-\d{17}-[a-f0-9]{8}\.sbk$/;
function assert(x, s) {
  if (!x) throw Error(s);
}
const env = process.env;
const inside = (root, path) => {
  const r = relative(root, path);
  return !r || (!r.startsWith("..") && !isAbsolute(r));
};
async function protectedDir(path) {
  assert(path && isAbsolute(path), "Private directory required");
  await mkdir(path, { recursive: true, mode: 0o700 });
  const dir = await realpath(path);
  assert(
    !inside(process.cwd(), dir) &&
      !inside(dir, process.cwd()) &&
      !/\/(public|public_html|www)(\/|$)/i.test(dir) &&
      !((await stat(dir)).mode & 0o077),
    "Use private directories with mode 0700 outside the application",
  );
  return dir;
}
const skip = new Set([
  "sessions",
  "limits_store",
  "devices",
  "oauth_states",
  "google_signup",
]);
const connect = (uri) =>
  mysql.createConnection({
    uri,
    dateStrings: true,
    jsonStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
async function* records(db, full) {
  const schema = await import("node:fs/promises").then((f) =>
    f.readFile("schema.sql", "utf8"),
  );
  const tables = Array.from(
    schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g),
    (x) => x[1],
  );
  const q = async (sql, ...a) => (await db.query(sql, a))[0];
  await q("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await q("START TRANSACTION WITH CONSISTENT SNAPSHOT");
  const found = (await q("SHOW TABLES")).map((x) => Object.values(x)[0]);
  assert(
    found.every((t) => tables.includes(t)) && found.length === tables.length,
    "Expected a dedicated, migrated SkillBoost database",
  );
  for (const t of tables) {
    const ddl = (await q("SHOW CREATE TABLE ??", t))[0]["Create Table"];
    yield { t, ddl };
    if (skip.has(t)) continue;
    const keys = (await q("SHOW KEYS FROM ?? WHERE Key_name='PRIMARY'", t)).map(
      (k) => k.Column_name,
    );
    assert(keys.length, "Missing primary key");
    let count = 0;
    while (true) {
      const rows = await q(
        "SELECT * FROM ?? ORDER BY ?? LIMIT 100 OFFSET ?",
        t,
        keys,
        count,
      );
      for (const row of rows) yield { row };
      count += rows.length;
      if (rows.length < 100) break;
    }
    yield { count };
  }
  if (full) {
    const media = await realpath(env.MEDIA_DIR);
    for (const { k } of await q(
      "SELECT CONCAT(media,'.webp') k FROM cards WHERE media IS NOT NULL UNION SELECT CONCAT(avatar,'.webp') FROM preferences WHERE avatar IS NOT NULL UNION SELECT CONCAT(cover,'.webp') FROM preferences WHERE cover IS NOT NULL UNION SELECT CONCAT(storageKey,'.webp') FROM slides UNION SELECT CONCAT('materials/',storageKey) FROM materials",
    ))
      await access(join(media, k));
    yield* files(process.cwd(), "site", "", media);
    yield* files(media, "media", "", media);
  }
  await db.commit();
  yield { done: true };
}
async function* files(root, group, sub, media) {
  for (const item of await readdir(join(root, sub), { withFileTypes: true })) {
    const name = join(sub, item.name),
      path = join(root, name);
    if (
      group === "site" &&
      (path === media ||
        item.name === ".git" ||
        (/^\.env($|\.)/.test(item.name) && item.name !== ".env.example") ||
        item.name === ".npmrc" ||
        [
          "test-results",
          "playwright-report",
          "coverage",
          ".next/cache",
        ].includes(name) ||
        (env.SB_PORTABLE === "1" && ["node_modules", ".next"].includes(name)))
    )
      continue;
    if (item.isSymbolicLink()) {
      const target = await readlink(path);
      assert(
        group === "site" &&
          !isAbsolute(target) &&
          inside(root, resolve(dirname(path), target)),
        "External symlink",
      );
      yield { group, name, target };
      continue;
    }
    if (item.isDirectory()) {
      yield { group, name, dir: true };
      yield* files(root, group, name, media);
      continue;
    }
    assert(item.isFile(), "Unsupported file type");
    const info = await stat(path);
    yield { group, name, mode: info.mode & 0o777, size: info.size };
    let size = 0;
    for await (const chunk of createReadStream(path, {
      highWaterMark: 262144,
    })) {
      size += chunk.length;
      yield { chunk: chunk.toString("base64") };
    }
    assert(size === info.size, "File changed during backup");
    yield { end: true };
  }
}
async function* encode(db, full) {
  for await (const record of records(db, full))
    yield JSON.stringify(record) + "\n";
}
async function consume(path, key, name, restore) {
  const fd = await open(path, "r");
  const { size } = await fd.stat();
  const header = Buffer.alloc(12),
    tag = Buffer.alloc(16);
  try {
    assert(size > 28, "Truncated archive");
    await fd.read(header, 0, 12, 0);
    await fd.read(tag, 0, 16, size - 16);
    function stream() {
      const cipher = createDecipheriv("aes-256-gcm", key, header);
      cipher.setAAD(Buffer.from(name));
      cipher.setAuthTag(tag);
      return [
        fd.createReadStream({ start: 12, end: size - 17, autoClose: false }),
        cipher,
        createGunzip(),
      ];
    }
    // Authenticate all bytes before accepting any file or SQL from the archive.
    await pipeline(...stream(), async (source) => {
      for await (const chunk of source) void chunk;
    });
    if (!restore) return;
    assert(
      env.SB_RESTORE_DATABASE_URL &&
        env.SB_RESTORE_DATABASE_URL !== env.DATABASE_URL,
      "Separate recovery database required",
    );
    const db = await connect(env.SB_RESTORE_DATABASE_URL);
    let output,
      table,
      remaining = 0,
      done = false,
      root;
    try {
      assert(
        !(await db.query("SHOW TABLES"))[0].length,
        "Recovery database must be empty",
      );
      if (name.startsWith("full-")) {
        root = await protectedDir(env.SB_RESTORE_DIR);
        assert(!(await readdir(root)).length, "Recovery folder must be empty");
        for (const dir of ["site", "media"])
          await mkdir(join(root, dir), { mode: 0o700 });
      }
      await pipeline(...stream(), async (source) => {
        for await (const line of createInterface({ input: source })) {
          const x = JSON.parse(line);
          if (x.ddl) {
            assert(/^CREATE TABLE /.test(x.ddl), "Invalid schema");
            await db.query(x.ddl);
            table = x.t;
            await db.beginTransaction();
          } else if (x.row) {
            await db.query("INSERT INTO ?? SET ?", [table, x.row]);
          } else if (x.count !== undefined) {
            assert(
              Number(
                (await db.query("SELECT COUNT(*) n FROM ??", [table]))[0][0].n,
              ) === x.count,
              "Row count mismatch",
            );
            await db.commit();
          } else if (x.group) {
            assert(
              root &&
                ["site", "media"].includes(x.group) &&
                !isAbsolute(x.name) &&
                !x.name.split("/").includes(".."),
              "Invalid recovery path",
            );
            const base = join(root, x.group),
              dest = join(base, x.name);
            if (x.dir) await mkdir(dest, { mode: 0o700 });
            else if (x.target) {
              assert(
                !isAbsolute(x.target) &&
                  inside(base, resolve(dirname(dest), x.target)),
                "Invalid link",
              );
              await symlink(x.target, dest);
            } else {
              output = await open(dest, "wx", x.mode);
              remaining = x.size;
            }
          } else if (x.chunk) {
            const chunk = Buffer.from(x.chunk, "base64");
            await output.writeFile(chunk);
            remaining -= chunk.length;
          } else if (x.end) {
            assert(remaining === 0, "Incomplete file");
            await output.close();
            output = null;
          } else if (x.done) done = true;
          else throw Error("Unknown record");
        }
      });
      assert(done && !output, "Incomplete backup");
      await db.query(
        "UPDATE backup_jobs SET state='cancelled',detail='Cancelled during recovery' WHERE state IN ('running','queued')",
      );
      await db.query(
        "UPDATE delivery_queue SET state='paused' WHERE state IN ('queued','sending')",
      );
      await db.query(
        "UPDATE site_options SET dbHour=-1,fullDay=-1,driveSync=0,lastWorker=NULL",
      );
      await db.query("UPDATE flags SET enabled=1 WHERE name='maintenance'");
    } finally {
      await output?.close();
      await db.end();
    }
  } finally {
    await fd.close();
  }
}
export async function runArchive(op, name, actor = "cli") {
  const dir = await protectedDir(env.SB_BACKUP_DIR);
  assert(
    /^[a-f0-9]{64}$/i.test(env.SB_BACKUP_KEY || "") &&
      env.SB_BACKUP_KEY.toLowerCase() !== env.SB_DATA_KEY?.toLowerCase(),
    "Invalid backup key",
  );
  const key = Buffer.from(env.SB_BACKUP_KEY, "hex");
  const create = ["full", "db"].includes(op);
  if (create)
    name =
      op +
      "-" +
      new Date().toISOString().replace(/\D/g, "") +
      "-" +
      randomBytes(4).toString("hex") +
      ".sbk";
  assert(pattern.test(name), "Invalid archive name");
  const path = join(dir, name),
    temp = path + "." + randomBytes(6).toString("hex") + ".tmp";
  const log = (state) =>
    appendFile(
      join(dir, "recovery.jsonl"),
      JSON.stringify({ at: new Date(), op, name, actor, state }) + "\n",
      { mode: 0o600 },
    );
  await log("started");
  try {
    if (create) {
      if (op === "full") {
        const media = await realpath(env.MEDIA_DIR);
        assert(
          !inside(media, dir) &&
            !inside(dir, media) &&
            !inside(media, process.cwd()),
          "Overlapping protected paths",
        );
      }
      const db = await connect(env.DATABASE_URL);
      try {
        const nonce = randomBytes(12),
          cipher = createCipheriv("aes-256-gcm", key, nonce);
        cipher.setAAD(Buffer.from(name));
        const out = createWriteStream(temp, { flags: "wx", mode: 0o600 });
        out.write(nonce);
        await pipeline(
          encode(db, op === "full"),
          createGzip({ level: 3 }),
          cipher,
          out,
        );
        await appendFile(temp, cipher.getAuthTag());
        await consume(temp, key, name, false);
        await link(temp, path);
        await db.query("UPDATE platform SET backupAt=NOW() WHERE id=1");
      } finally {
        await db.end();
      }
    } else if (op === "download") {
      await drive(op, name, temp);
      await consume(temp, key, name, false);
      await link(temp, path);
    } else {
      assert(
        ["upload", "verify", "restore", "delete"].includes(op),
        "Unknown command",
      );
      if (op === "delete") await unlink(path);
      else {
        await consume(path, key, name, op === "restore");
        if (op === "upload") await drive(op, name, path);
      }
    }
    await log("complete");
    return name;
  } catch (e) {
    await log("failed");
    throw e;
  } finally {
    await unlink(temp).catch(() => {});
  }
}
