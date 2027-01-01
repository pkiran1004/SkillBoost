import mysql, { type PoolConnection } from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { sql } from "drizzle-orm";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextRequest } from "next/server";
const globalDb = globalThis as typeof globalThis & { pool?: mysql.Pool };
export function pool() {
  return (globalDb.pool ??= mysql.createPool({
    uri: process.env.DATABASE_URL!,
    connectionLimit: 4,
    queueLimit: 24,
    dateStrings: true,
    timezone: "Z",
  }));
}
export async function health() {
  await drizzle(pool()).execute(sql`SELECT id FROM site_options WHERE id=1`);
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
