import {databaseURL} from "../scripts/database-config.mjs";
import mysql, { type PoolConnection } from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { sql } from "drizzle-orm";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextRequest } from "next/server";
const globalDb = globalThis as typeof globalThis & { pool?: mysql.Pool };
export function pool() {
  const uri = databaseURL();
  if (!uri)
    throw Object.assign(new Error("Database configuration missing"), {
      code: "DB_CONFIG_MISSING",
    });
  // Never let mysql2 silently fall back to its default local database.
  try {
    const address = new URL(uri);
    if (
      address.protocol !== "mysql:" ||
      !address.hostname ||
      address.pathname.length < 2
    )
      throw Error();
  } catch {
    throw Object.assign(new Error("Invalid database configuration"), {
      code: "DB_CONFIG_INVALID",
    });
  }
  return (globalDb.pool ??= mysql.createPool({
    uri,
    connectionLimit: 4,
    queueLimit: 24,
    dateStrings: true,
    timezone: "Z",
  }));
}
export async function health() {
  const [rows] = await drizzle(pool()).execute(sql`
    SELECT s.id FROM site_options s JOIN platform p ON p.id=s.id
    WHERE s.id=1 AND EXISTS(SELECT 1 FROM flags WHERE name='maintenance')
  `);
  if (!Array.isArray(rows) || !rows.length)
    throw Object.assign(new Error("Database migration required"), {
      code: "DB_SCHEMA_NOT_READY",
    });
}
export function errorCode(e: unknown) {
  const error = e as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = error?.code ?? error?.cause?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code)
    ? code
    : "internal";
}
export function databaseUnavailable(e: unknown) {
  return /^(DB_CONFIG_|DB_SCHEMA_|ER_NO_SUCH_TABLE$|ER_BAD_FIELD_ERROR$|ER_BAD_DB_ERROR$|ER_ACCESS_DENIED_ERROR$|ER_DBACCESS_DENIED_ERROR$|ER_CON_COUNT_ERROR$|ER_TOO_MANY_USER_CONNECTIONS$|PROTOCOL_CONNECTION_LOST$|ECONN|ETIMEDOUT$|EHOSTUNREACH$|ENOTFOUND$|EAI_AGAIN$)/.test(
    errorCode(e),
  );
}
export function logFailure(route: string, phase: string, e: unknown) {
  // Driver messages can contain SQL, connection details or user data.
  console.error(
    JSON.stringify({
      event: "request_failed",
      route,
      phase,
      code: errorCode(e),
    }),
  );
}
export async function rollback(c: PoolConnection, route: string) {
  try {
    await c.rollback();
  } catch (e) {
    logFailure(route, "rollback", e);
    c.destroy(); // Do not return a potentially open transaction to the pool.
  }
}
export class Failure extends Error {
  status = 403;
}
export function check(
  ok: unknown,
  message = "Unavailable",
  status = 403,
): asserts ok {
  if (!ok) throw Object.assign(new Failure(message), { status });
}
export const token = () => randomBytes(32).toString("hex");
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export async function secret(password: string, salt = token()) {
  return (
    salt +
    ":" +
    ((await promisify(scrypt)(password, salt, 64)) as Buffer).toString("hex")
  );
}
export async function matches(password: string, stored: string) {
  const digest = await secret(password, stored.split(":")[0]);
  return (
    digest.length === stored.length &&
    timingSafeEqual(Buffer.from(digest), Buffer.from(stored))
  );
}
export function requiresVerification() {
  return (
    process.env.REQUIRE_VERIFICATION !== "0" ||
    !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      process.env.APP_URL || "",
    )
  );
}
export function context(c: PoolConnection, req: NextRequest) {
  const q = async (query: string, ...args: any[]) =>
    (await c.execute(query, args))[0] as any;
  const one = async (query: string, ...args: any[]) =>
    (await q(query, ...args))[0];
  const sid = hash(req.cookies.get("sb")?.value || "");
  return {
    q,
    one,
    sid,
    agent: (req.headers.get("user-agent") || "Unknown device").slice(0, 200),
    session: () =>
      one(
        "SELECT u.id,u.handle,u.name,u.role,u.private,u.category,u.domain,u.bio,u.interests,u.verified FROM users u JOIN sessions s ON s.uid=u.id WHERE s.token=? AND s.purpose='login' AND s.expires>NOW() AND u.disabled=0 AND (u.verified=1 OR ?=0) FOR UPDATE",
        sid,
        Number(requiresVerification()),
      ),
  };
}
export type DB = ReturnType<typeof context>;
export function visible(id: number) {
  // id is always a numeric database session id. Aliases c and u are mandatory.
  return `u.disabled=0 AND (c.owner=${id} OR (c.status='live' AND (c.kind!='Story' OR c.created>NOW()-INTERVAL 1 DAY) AND
(c.kind!='Video' OR EXISTS(SELECT 1 FROM flags WHERE name='video' AND enabled=1))
AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=${id} AND dst=u.id) OR (src=u.id AND dst=${id})))
AND ((c.audience='public' AND u.private=0) OR (c.audience='followers' AND EXISTS(SELECT 1 FROM links WHERE src=${id} AND dst=u.id AND state='accepted')))))`;
}
export const join = " FROM cards c JOIN users u ON c.owner=u.id ";
