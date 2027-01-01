import type { PoolConnection, Connection } from "mysql2/promise";
import { pool, requiresVerification, errorCode } from "./db";
import { databaseURL } from "../scripts/database-config.mjs";

export function localFixtures() {
  return !requiresVerification() && !process.env.SB_INSTALL_TOKEN;
}
export async function installed(db: Connection | PoolConnection) {
  const [rows] = await db.execute(
    "SELECT id FROM users WHERE handle<>'studio' OR email IS NOT NULL OR role IN ('super','admin') LIMIT 1",
  );
  return Array.isArray(rows) && rows.length > 0;
}
export async function setupStatus() {
  if (!databaseURL()) return "new";
  let c: PoolConnection | undefined;
  try {
    c = await pool().getConnection();
    if (await installed(c)) return "ready";
    return localFixtures() ? "ready" : "new";
  } catch (e) {
    return ["ER_NO_SUCH_TABLE", "ER_BAD_DB_ERROR"].includes(errorCode(e))
      ? "new"
      : "offline";
  } finally {
    c?.release();
  }
}
