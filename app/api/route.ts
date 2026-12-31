import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pool, context, hash, Failure, check } from "../../lib/db";
import { materials, purge } from "../../lib/materials";
import { groups } from "../../lib/groups";
import { auth } from "../../lib/auth";
import { social } from "../../lib/social";
import { cards, discard } from "../../lib/cards";
import { plans } from "../../lib/plans";
import { admin } from "../../lib/admin";
import { summarize } from "../../lib/ai";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const c = await pool().getConnection();
  try {
    check(
      process.env.APP_URL &&
        req.headers.get("origin") === process.env.APP_URL &&
        req.headers.get("content-type") === "application/json",
      "Invalid origin",
    );
    check(
      Number(req.headers.get("content-length") || Infinity) < 3000000,
      "Request too large",
      413,
    );
    const b = await req.json(),
      a = z.string().max(30).parse(b?.a);
    const db = context(c, req),
      { q, one } = db;
    const authAction = [
      "login",
      "register",
      "reset",
      "logout",
      "code",
    ].includes(a);
    if (authAction || a === "follow") {
      const bucket = hash(
        a +
          String(b.email || b.handle || "").toLowerCase() +
          Math.floor(Date.now() / 600000),
      );
      await q(
        "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 10 MINUTE) ON DUPLICATE KEY UPDATE hits=hits+1",
        bucket,
      );
      check(
        (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket))
          .hits <= 25,
        "Try later",
        429,
      );
    }
    await c.beginTransaction();
    const me = await db.session(),
      id = me?.id || 0,
      cleanup: string[] = [],
      removed: string[] = [];
    const flags = Object.fromEntries(
      (await q("SELECT * FROM flags")).map((r: any) => [r.name, !!r.enabled]),
    );
    if (!authAction && !["init", "feed", "people", "creator"].includes(a))
      check(id, "Sign in first", 401);
    let data: any;
    if (a === "init")
      data = {
        me: me || null,
        flags,
        domains: await q("SELECT * FROM domains ORDER BY name"),
      };
    else if (
      [
        "materials",
        "editMaterial",
        "download",
        "removeMaterial",
        "importCards",
      ].includes(a)
    )
      data = await materials(db, me, a, b, flags, removed);
    else if (authAction) data = await auth(db, a, b, flags);
    else if (
      [
        "profile",
        "creator",
        "people",
        "follow",
        "cancel",
        "approve",
        "remove",
        "block",
        "unblock",
        "inbox",
      ].includes(a)
    )
      data = await social(db, a, b, id);
    else if (
      [
        "groups",
        "group",
        "workspace",
        "member",
        "kick",
        "document",
        "removeDoc",
      ].includes(a)
    )
      data = await groups(db, a, b, id);
    else if (
      [
        "history",
        "feed",
        "write",
        "saved",
        "learned",
        "liked",
        "review",
        "delete",
        "comments",
        "comment",
        "report",
        "attempt",
      ].includes(a)
    )
      data = await cards(db, a, b, me, flags, cleanup);
    else if (
      ["plans", "plan", "invite", "revoke", "task", "reschedule"].includes(a)
    )
      data = await plans(db, a, b, id, flags);
    else if (
      [
        "admin",
        "flag",
        "suspend",
        "moderate",
        "role",
        "domain",
        "toggleDomain",
      ].includes(a)
    )
      data = await admin(db, a, b, me, flags);
    else if (a === "summary") data = await summarize(db, b, id, flags);
    else if (a === "export")
      data = {
        me,
        materials: await q(
          "SELECT uuid,title,subject,domain,audience,bytes FROM materials WHERE owner=?",
          id,
        ),
        cards: await q("SELECT * FROM cards WHERE owner=?", id),
        plans: await q("SELECT * FROM plans WHERE owner=?", id),
        attempts: await q("SELECT * FROM attempts WHERE uid=?", id),
        marks: await q("SELECT * FROM marks WHERE uid=?", id),
        comments: await q("SELECT * FROM comments WHERE uid=?", id),
      };
    else if (a === "erase") {
      check(me.role !== "super" && b.confirm === me.handle);
      for (const row of await q(
        "SELECT media FROM cards WHERE owner=? AND media IS NOT NULL",
        id,
      ))
        cleanup.push(row.media);
      for (const item of await q(
        "SELECT storageKey FROM materials WHERE owner=?",
        id,
      )) {
        await q(
          "INSERT IGNORE INTO material_cleanup VALUES(?)",
          item.storageKey,
        );
        removed.push(item.storageKey);
      }
      await q("DELETE FROM users WHERE id=?", id);
      data = { cookie: "" };
    } else check(false);
    await c.commit();
    if (removed.length) await purge(removed, q);
    for (const key of cleanup) await discard(key);
    const { cookie, ...payload } = data;
    const res = NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    });
    if (cookie !== undefined)
      res.cookies.set("sb", cookie, {
        httpOnly: true,
        secure: process.env.APP_URL.startsWith("https:"),
        sameSite: "lax",
        maxAge: cookie ? 604800 : 0,
        path: "/",
      });
    return res;
  } catch (e: any) {
    await c.rollback();
    const invalid = e instanceof z.ZodError,
      duplicate = e.code === "ER_DUP_ENTRY";
    if (!(e instanceof Failure || invalid || duplicate))
      console.error(
        JSON.stringify({ event: "request_failed", code: e.code || "internal" }),
      );
    return NextResponse.json(
      {
        error:
          e instanceof Failure
            ? e.message
            : invalid
              ? "Check " +
                e.issues[0].path.join(".") +
                " — " +
                e.issues[0].message
              : duplicate
                ? "That entry already exists."
                : "Request failed. Please retry.",
      },
      { status: e.status || (invalid || duplicate ? 400 : 500) },
    );
  } finally {
    c.release();
  }
}
