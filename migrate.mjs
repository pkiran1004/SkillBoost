import { unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import mysql from "mysql2/promise";
import { migrate } from "./scripts/schema.mjs";
import { databaseURL } from "./scripts/database-config.mjs";
import env from "@next/env";
env.loadEnvConfig(process.cwd());
const uri = databaseURL();
const startup = process.argv[2] === "startup";
if (!uri && startup) {
  console.log("Awaiting first installation");
  process.exit(0);
}
if (!uri) throw Error("No database configured. Open the installer first.");
const db = await mysql.createConnection(uri).catch((e) => {
  if (startup && e.code === "ER_BAD_DB_ERROR") {
    console.log("Awaiting database creation");
    process.exit(0);
  }
  throw e;
});
const q = async (sql, ...args) => (await db.query(sql, args))[0];
try {
  if (process.argv[2] === "promote") {
    const r = await q(
      "UPDATE users SET role='super',verified=1 WHERE email=? AND secret IS NOT NULL",
      process.argv[3],
    );
    if (!r.affectedRows) throw Error("Account missing");
    await q(
      "DELETE FROM sessions WHERE uid IN (SELECT id FROM users WHERE email=?)",
      process.argv[3],
    );
  } else if (process.argv[2] === "clean") {
    for (const table of [
      "sessions",
      "limits_store",
      "oauth_states",
      "google_signup",
    ])
      await q("DELETE FROM " + table + " WHERE expires<NOW() LIMIT 500");
    if (process.env.MEDIA_DIR && isAbsolute(process.env.MEDIA_DIR)) {
      for (const { storageKey } of await q(
        "SELECT storageKey FROM material_cleanup LIMIT 100",
      )) {
        if (!/^[a-f0-9-]{36}$/.test(storageKey)) continue;
        try {
          await unlink(join(process.env.MEDIA_DIR, "materials", storageKey));
        } catch (e) {
          if (e.code !== "ENOENT") continue;
        }
        await q("DELETE FROM material_cleanup WHERE storageKey=?", storageKey);
      }
      for (const row of await q(
        "SELECT storageKey FROM uploads LEFT JOIN cards ON media=storageKey WHERE cards.id IS NULL AND NOT EXISTS(SELECT 1 FROM preferences WHERE avatar=uploads.storageKey OR cover=uploads.storageKey) AND NOT EXISTS(SELECT 1 FROM slides WHERE slides.storageKey=uploads.storageKey) AND uploads.created<NOW()-INTERVAL 1 DAY LIMIT 100",
      )) {
        if (!/^[a-f0-9-]{36}$/.test(row.storageKey)) continue;
        try {
          await unlink(join(process.env.MEDIA_DIR, row.storageKey + ".webp"));
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
        await q("DELETE FROM uploads WHERE storageKey=?", row.storageKey);
      }
    }
    await q("INSERT INTO events(action) VALUES('cleanup')");
  } else {
    if (!startup || (await q("SHOW TABLES LIKE 'users'")).length)
      await migrate(db);
    else console.log("Open SkillBoost to initialize the database");
  }
} finally {
  await db.end();
}
