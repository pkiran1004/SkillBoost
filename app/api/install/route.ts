import { NextRequest, NextResponse } from "next/server";
import { randomInt, timingSafeEqual } from "node:crypto";
import mysql, { type Connection } from "mysql2/promise";
import { z } from "zod";
import {
  databaseURL,
  saveDatabase,
} from "../../../scripts/database-config.mjs";
import { migrate, schemaText } from "../../../scripts/schema.mjs";
import { installed } from "../../../lib/installation";
import {
  hash,
  check,
  Failure,
  errorCode,
  secret,
  token,
} from "../../../lib/db";
import { handle } from "../../../lib/auth";
import { sendCode, mailReady } from "../../../lib/mail";

export const dynamic = "force-dynamic";
const respond = (data: object, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const owner = z.object({
  email: z.email().max(254).toLowerCase(),
  name: z.string().trim().min(1).max(70),
  handle,
  password: z.string().min(12).max(128),
});
const field = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
function address(b: any) {
  const host =
    process.env.SB_DB_HOST || z.enum(["localhost", "127.0.0.1"]).parse(b.host);
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(process.env.SB_DB_PORT || 3306);
  const uri = new URL(
    "mysql://" + host + ":" + port + "/" + field.parse(b.database),
  );
  uri.username = encodeURIComponent(field.parse(b.user));
  uri.password = encodeURIComponent(
    z.string().min(1).max(512).parse(b.dbPassword),
  );
  return uri.href;
}
async function connect(uri: string, create: boolean) {
  try {
    return await mysql.createConnection({ uri, connectTimeout: 7000 });
  } catch (e) {
    if (errorCode(e) !== "ER_BAD_DB_ERROR" || !create) throw e;
    const url = new URL(uri),
      name = field.parse(url.pathname.slice(1));
    url.pathname = "/";
    const admin = await mysql.createConnection(url.href);
    try {
      await admin.query(
        "CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4",
        [name],
      );
    } finally {
      await admin.end();
    }
    return mysql.createConnection(uri);
  }
}
export async function POST(req: NextRequest) {
  let db: Connection | undefined;
  try {
    const origin = process.env.APP_URL;
    check(
      origin &&
        /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$)/.test(
          origin,
        ) &&
        req.headers.get("origin") === origin &&
        req.headers.get("content-type") === "application/json",
      "Check APP_URL and HTTPS.",
    );
    check(
      Number(req.headers.get("content-length") || Infinity) < 8192,
      "Invalid request",
      400,
    );
    const key = process.env.SB_INSTALL_TOKEN;
    check(
      key && key.length >= 32,
      "Setup is disabled. Configure SB_INSTALL_TOKEN on the host.",
      403,
    );
    const b = await req.json().catch(() => null);
    check(
      typeof b?.key === "string" &&
        timingSafeEqual(Buffer.from(hash(b.key)), Buffer.from(hash(key))),
      "Invalid setup key.",
      403,
    );
    const action = z.enum(["connect", "owner", "finish"]).parse(b.action);
    const configured = databaseURL();
    check(configured || action === "connect", "Connect the database first.");
    const uri = configured || address(b);
    db = await connect(uri, action === "connect" && b.create === true);
    const conn = db;
    const query = async (sql: string, ...args: any[]) =>
      (await conn.execute(sql, args))[0] as any;
    const one = async (sql: string, ...args: any[]) =>
      (await query(sql, ...args))[0];
    check(
      (
        await one(
          "SELECT GET_LOCK(CONCAT('sb-setup-',LEFT(SHA2(DATABASE(),256),32)),4) acquired",
        )
      ).acquired === 1,
      "Setup is busy. Retry shortly.",
      409,
    );
    const names = ((await conn.query("SHOW TABLES"))[0] as any[]).map(
      (r: any) => String(Object.values(r)[0]),
    );
    const known = new Set(
      Array.from(
        schemaText().matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g),
        (x) => x[1],
      ),
    );
    check(
      names.every((x: string) => known.has(x)),
      "Choose a dedicated empty SkillBoost database.",
      409,
    );
    if (names.includes("users"))
      check(
        !(await installed(conn)),
        "Installation already completed. Sign in instead.",
        409,
      );
    if (action === "connect") {
      if (!configured) {
        check(
          !databaseURL(),
          "A database is already configured. Refresh this page.",
          409,
        );
        await saveDatabase(uri);
      }
      await migrate(conn);
      return respond({ connected: true, mail: mailReady() });
    }
    check(
      names.includes("site_options") &&
        (await one("SELECT id FROM site_options WHERE id=1")),
      "Complete the database step first.",
    );
    const p = owner.parse(b);
    check(p.handle !== "studio", "Choose a different username.", 400);
    const digest = hash(JSON.stringify(p));
    if (action === "owner") {
      check(
        mailReady(),
        "Configure MAIL_FROM and Brevo or SMTP on the host first.",
        503,
      );
      const bucket = "init-mail-" + Math.floor(Date.now() / 600000);
      await query(
        "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 15 MINUTE) ON DUPLICATE KEY UPDATE hits=hits+1",
        bucket,
      );
      check(
        (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket))
          .hits <= 5,
        "Please wait before requesting another code.",
        429,
      );
      const challenge = token(),
        code = randomInt(1000000).toString().padStart(6, "0");
      await query(
        "DELETE FROM limits_store WHERE bucket LIKE 'init-code-%' OR bucket='init-attempts'",
      );
      await query(
        "INSERT INTO limits_store VALUES(?,0,NOW()+INTERVAL 10 MINUTE),('init-attempts',0,NOW()+INTERVAL 10 MINUTE)",
        "init-code-" + hash(challenge + digest + code),
      );
      await sendCode(p.email, "verify", code);
      return respond({ challenge });
    }
    const challenge = z.string().length(64).parse(b.challenge),
      code = z
        .string()
        .regex(/^\d{6}$/)
        .parse(b.code);
    const attempt = await query(
      "UPDATE limits_store SET hits=hits+1 WHERE bucket='init-attempts' AND expires>NOW() AND hits<5",
    );
    check(
      attempt.affectedRows,
      "Code expired or attempts exhausted. Request a fresh code.",
    );
    await db.beginTransaction();
    check(
      (
        await query(
          "DELETE FROM limits_store WHERE bucket=? AND expires>NOW()",
          "init-code-" + hash(challenge + digest + code),
        )
      ).affectedRows,
      "Incorrect or expired email code.",
    );
    check(!(await installed(db)), "Already installed", 409);
    const result = await query(
      "INSERT INTO users(handle,name,email,secret,verified,role,private,category,domain) VALUES(?,?,?,?,1,'super',1,'Other',(SELECT MIN(id) FROM domains WHERE active=1))",
      p.handle,
      p.name,
      p.email,
      await secret(p.password),
    );
    await query(
      "INSERT INTO events(actor,action) VALUES(?,'first owner created')",
      result.insertId,
    );
    await query("DELETE FROM limits_store WHERE bucket LIKE 'init-%'");
    await db.commit();
    return respond({ complete: true });
  } catch (e) {
    if (db) await db.rollback().catch(() => {});
    if (e instanceof Failure) return respond({ error: e.message }, e.status);
    if (e instanceof z.ZodError)
      return respond(
        {
          error:
            "Check the " +
            String(e.issues[0].path[0] || "database or account") +
            " field.",
        },
        400,
      );
    const code = errorCode(e);
    console.error(JSON.stringify({ event: "installation_failed", code }));
    const hint: Record<string, string> = {
      ER_BAD_DB_ERROR:
        "Database missing. Create it in hPanel or select Create database if permitted.",
      ER_ACCESS_DENIED_ERROR: "Check MySQL credentials and host permissions.",
      ER_DBACCESS_DENIED_ERROR: "Grant this database user access in hPanel.",
      EACCES: "Set SB_CONFIG_DIR to a writable private folder.",
      ER_DUP_ENTRY: "That username or email is already in use.",
      ECONNREFUSED: "Check the MySQL host and port.",
    };
    return respond(
      {
        error:
          hint[code] ||
          "Setup could not finish. Check the host configuration and application log.",
      },
      503,
    );
  } finally {
    await db?.end().catch(() => {});
  }
}
