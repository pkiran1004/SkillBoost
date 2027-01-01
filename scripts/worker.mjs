import env from "@next/env";
import mysql from "mysql2/promise";
import { deliver, bulletin } from "./delivery.mjs";
import { databaseURL } from "./database-config.mjs";
env.loadEnvConfig(process.cwd());
const configured = databaseURL();
if (configured) process.env.DATABASE_URL = configured;

if (!configured)
  throw Error("Complete installation before starting the worker");
const { runArchive } = await import("./archive.mjs");
const db = await mysql.createConnection({
  uri: process.env.DATABASE_URL,
  dateStrings: true,
});
const q = async (sql, ...args) => (await db.execute(sql, args))[0];
const one = async (...args) => (await q(...args))[0];
async function worker() {
  if (
    !(
      await one(
        "SELECT GET_LOCK(CONCAT('sb-',LEFT(SHA2(DATABASE(),256),32)),0) ok",
      )
    ).ok
  )
    return;
  await q("UPDATE site_options SET lastWorker=UTC_TIMESTAMP() WHERE id=1");
  const config = await one(
    "SELECT *,HOUR(UTC_TIMESTAMP()) h,WEEKDAY(UTC_TIMESTAMP()) d FROM site_options WHERE id=1",
  );
  await q("UPDATE delivery_queue SET state='review' WHERE state='sending'");
  await q(
    "UPDATE backup_jobs SET state='failed',detail='Worker interrupted. Inspect recovery log.',finished=UTC_TIMESTAMP() WHERE state='running'",
  );
  const maintenance = (
    await one("SELECT enabled FROM flags WHERE name='maintenance'")
  )?.enabled;
  if (
    !maintenance &&
    process.env.MAIL_FROM &&
    (process.env.BREVO_API_KEY || process.env.SMTP_URL)
  ) {
    const rows = await q(
      "SELECT id FROM delivery_queue WHERE state='queued' AND due<=UTC_TIMESTAMP() ORDER BY due,id LIMIT 20",
    );
    for (const { id } of rows) {
      const row = await one(
        "SELECT d.*,u.email FROM delivery_queue d JOIN users u ON d.uid=u.id LEFT JOIN member_options m ON m.uid=u.id LEFT JOIN users a ON d.sender=a.id WHERE d.id=? AND d.state='queued' AND u.verified=1 AND u.disabled=0 AND (d.kind='reminder' OR (m.mailOpt=1 AND a.disabled=0 AND a.role IN ('admin','super')))",
        id,
      );
      if (!row) {
        await q(
          "UPDATE delivery_queue SET state='cancelled' WHERE id=? AND state='queued'",
          id,
        );
        continue;
      }
      if (
        !(
          await q(
            "UPDATE delivery_queue SET state='sending',tries=tries+1 WHERE id=? AND state='queued'",
            id,
          )
        ).affectedRows
      )
        continue;
      try {
        await deliver(row.email, bulletin(row.kind, row.title, row.body));
      } catch {
        await q(
          "UPDATE delivery_queue SET state=IF(tries>=3,'failed','queued'),due=UTC_TIMESTAMP()+INTERVAL 30 MINUTE WHERE id=?",
          id,
        );
        continue;
      }
      await q("UPDATE delivery_queue SET state='sent' WHERE id=?", id);
    }
  }
  if (config.dbHour === config.h) {
    const op = config.fullDay === config.d ? "full" : "db";
    await q(
      "INSERT IGNORE INTO backup_jobs(operation,created,slot) VALUES(?,UTC_TIMESTAMP(),CONCAT('daily-',UTC_DATE()))",
      op,
    );
  }
  const job = await one(
    "SELECT * FROM backup_jobs WHERE state='queued' ORDER BY id LIMIT 1",
  );
  if (!job) return;
  if (
    !(
      await q(
        "UPDATE backup_jobs SET state='running' WHERE id=? AND state='queued'",
        job.id,
      )
    ).affectedRows
  )
    return;
  try {
    const name = await runArchive(
      job.operation,
      job.archive,
      job.actor || "schedule",
    );
    await q(
      "UPDATE backup_jobs SET state='complete',archive=?,finished=UTC_TIMESTAMP() WHERE id=?",
      name,
      job.id,
    );
    if (config.driveSync && ["db", "full"].includes(job.operation))
      await q(
        "INSERT INTO backup_jobs(operation,archive,created) VALUES('upload',?,UTC_TIMESTAMP())",
        name,
      );
  } catch (e) {
    const reason = /^[A-Z0-9_]+$/.test(e.code || "")
      ? e.code
      : "Check archive integrity, paths, keys and recovery target";
    await q(
      "UPDATE backup_jobs SET state='failed',detail=?,finished=UTC_TIMESTAMP() WHERE id=?",
      reason,
      job.id,
    );
    process.exitCode = 1;
  }
}
try {
  await worker();
} catch (e) {
  console.error("Worker failed", e.code || e.name);
  process.exitCode = 1;
} finally {
  await db.end();
}
