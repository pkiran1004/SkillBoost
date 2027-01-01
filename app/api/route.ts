import { installed, localFixtures } from "../../lib/installation";
import { publicSite, operations } from "../../lib/operations";
import { learning } from "../../lib/learning";
import { community } from "../../lib/community";
import { settings } from "../../lib/settings";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  pool,
  context,
  hash,
  Failure,
  check,
  databaseUnavailable,
  logFailure,
  rollback,
} from "../../lib/db";
import type { PoolConnection } from "mysql2/promise";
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
  let c: PoolConnection | undefined;
  let phase = "validation",
    transaction = false;
  try {
    if (!process.env.APP_URL)
      logFailure("/api", phase, { code: "APP_CONFIG_MISSING" });
    check(
      process.env.APP_URL,
      "SkillBoost is temporarily unavailable. Please retry later.",
      503,
    );
    check(
      req.headers.get("origin") === process.env.APP_URL &&
        req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ===
          "application/json",
      "Invalid origin",
    );
    check(
      Number(req.headers.get("content-length") || Infinity) < 3000000,
      "Request too large",
      413,
    );
    const b = await req.json().catch(() => {
      check(false, "Invalid JSON request.", 400);
    });
    const a = z.string().max(30).parse(b?.a);
    phase = "connect";
    c = await pool().getConnection();
    phase = "query";
    const db = context(c, req),
      { q, one } = db;
    const authAction = [
      "login",
      "otp",
      "googleRegister",
      "register",
      "reset",
      "logout",
      "code",
    ].includes(a);
    if (
      [
        "register",
        "login",
        "reset",
        "otp",
        "googleRegister",
        "code",
        "contact",
      ].includes(a) &&
      process.env.TRUSTED_CLIENT_IP_HEADER
    ) {
      const address = req.headers.get(process.env.TRUSTED_CLIENT_IP_HEADER);
      check(address, "Missing trusted proxy header");
      const bucket = "auth-" + hash(address + Math.floor(Date.now() / 600000));
      await q(
        "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 20 MINUTE) ON DUPLICATE KEY UPDATE hits=hits+1",
        bucket,
      );
      check(
        (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket))
          .hits <= 60,
        "Too many attempts",
        429,
      );
    }
    if (
      (authAction && a !== "logout" && a !== "googleRegister") ||
      a === "follow"
    ) {
      const bucket = hash(
        a +
          (a === "code"
            ? String(b.challengeId)
            : String(a === "follow" ? b.handle : b.email).toLowerCase() +
              Math.floor(Date.now() / 600000)),
      );
      await q(
        "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 20 MINUTE) ON DUPLICATE KEY UPDATE hits=hits+1",
        bucket,
      );
      check(
        (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket))
          .hits <= (a === "code" ? 5 : ["otp", "reset"].includes(a) ? 3 : 15),
        "Try later",
        429,
      );
    }
    await c.beginTransaction();
    transaction = true;
    if (!localFixtures())
      check(await installed(c), "Complete first-time installation first.", 503);
    const me = await db.session(),
      id = me?.id || 0,
      cleanup: string[] = [],
      removed: string[] = [];
    const flags = Object.fromEntries(
      (await q("SELECT * FROM flags")).map((r: any) => [r.name, !!r.enabled]),
    );
    if (
      !authAction &&
      !["init", "contact", "feed", "people", "creator"].includes(a)
    )
      check(id, "Sign in first", 401);
    if (flags.maintenance && !["init", "login", "code", "logout"].includes(a))
      check(
        ["super", "admin"].includes(me?.role),
        "Maintenance in progress. Please try later.",
        503,
      );
    if (
      id &&
      [
        "write",
        "comment",
        "vote",
        "message",
        "quizBuild",
        "report",
        "draft",
        "duel",
        "slide",
        "challengeAnswer",
        "attempt",
        "importCards",
      ].includes(a)
    ) {
      const bucket = "rate-" + id + "-" + Math.floor(Date.now() / 60000);
      await q(
        "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 2 MINUTE) ON DUPLICATE KEY UPDATE hits=hits+1",
        bucket,
      );
      check(
        (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket))
          .hits <= 60,
        "Please slow down.",
        429,
      );
    }
    let data: any;
    if (a === "init")
      data = {
        me: me || null,
        site: {
          ...(await one("SELECT brand,announcement FROM platform WHERE id=1")),
          ...(await publicSite(db, id)),
        },
        pendingGoogle:
          !id && req.cookies.has("sbJoin")
            ? !!(await one(
                "SELECT ticket FROM google_signup WHERE ticket=? AND expires>NOW()",
                hash(req.cookies.get("sbJoin")!.value),
              ))
            : false,
        google: !!(
          process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ),
        topics: await q(
          "SELECT t.name,t.prerequisite,x.domain,x.name tech FROM topics t JOIN technologies x ON t.technology=x.id WHERE x.active=1 ORDER BY t.name",
        ),
        technologies: await q("SELECT * FROM technologies ORDER BY name"),
        folders: id
          ? await q(
              "SELECT DISTINCT folder FROM saved_items WHERE uid=? ORDER BY folder",
              id,
            )
          : [],
        flags,
        domains: await q("SELECT * FROM domains ORDER BY name"),
      };
    else if (
      [
        "contact",
        "memberOptions",
        "remind",
        "cancelReminder",
        "console",
        "recipients",
        "broadcast",
        "cancelDelivery",
        "closeInquiry",
        "deleteInquiry",
        "promotion",
        "togglePromotion",
        "deletePromotion",
        "promptSettings",
        "purgeCache",
        "backupSchedule",
        "backupJob",
        "cancelJob",
      ].includes(a)
    )
      data = await operations(db, a, b, me);
    else if (
      [
        "dashboard",
        "quizBuild",
        "quizAnswer",
        "challengeAnswer",
        "draft",
        "organize",
      ].includes(a)
    )
      data = await learning(db, a, b, me, flags);
    else if (
      [
        "notifications",
        "discover",
        "thread",
        "message",
        "duel",
        "poll",
        "vote",
        "repost",
        "coauthor",
        "respond",
      ].includes(a)
    )
      data = await community(db, a, b, me, flags);
    else if (a === "revoke" && b.handle !== undefined)
      data = await plans(db, "removeEditor", b, id, flags);
    else if (
      [
        "preferences",
        "settings",
        "revoke",
        "photo",
        "slide",
        "mfa",
        "disconnect",
        "ops",
        "resolve",
        "platform",
        "verifyBadge",
        "tech",
        "toggleTech",
      ].includes(a)
    )
      data = await settings(db, a, b, me, flags, cleanup);
    else if (
      [
        "bookmarkFile",
        "materials",
        "editMaterial",
        "download",
        "removeMaterial",
        "importCards",
      ].includes(a)
    )
      data = await materials(db, me, a, b, flags, removed);
    else if (authAction)
      data = await auth(
        db,
        a,
        { ...b, ticket: req.cookies.get("sbJoin")?.value || "" },
        flags,
      );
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
      [
        "plans",
        "plan",
        "invite",
        "removeEditor",
        "task",
        "reschedule",
      ].includes(a)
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
        "bulkTopics",
      ].includes(a)
    )
      data = await admin(db, a, b, me, flags);
    else if (a === "summary") data = await summarize(db, b, id, flags);
    else if (a === "export")
      data = {
        me,
        activity: await q("SELECT * FROM activity_log WHERE uid=?", id),
        quizzes: await q("SELECT * FROM private_quiz WHERE uid=?", id),
        portfolio: await one("SELECT about FROM preferences WHERE uid=?", id),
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
      const pics = await one(
        "SELECT avatar,cover FROM preferences WHERE uid=?",
        id,
      );
      cleanup.push(...[pics?.avatar, pics?.cover].filter(Boolean));
      for (const row of await q(
        "SELECT storageKey FROM slides JOIN cards c ON c.id=slides.card WHERE c.owner=?",
        id,
      ))
        cleanup.push(row.storageKey);
      await q("DELETE FROM users WHERE id=?", id);
      data = { cookie: "" };
    } else check(false);
    await c.commit();
    transaction = false;
    if (removed.length) await purge(removed, q);
    for (const key of cleanup) await discard(key);
    const { cookie, ...payload } = data;
    const res = NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    });
    if (a === "googleRegister") res.cookies.delete("sbJoin");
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
    if (c && transaction) await rollback(c, "/api");
    const invalid = e instanceof z.ZodError,
      duplicate = e?.code === "ER_DUP_ENTRY",
      unavailable = phase === "connect" || databaseUnavailable(e);
    if (!(e instanceof Failure || invalid || duplicate))
      logFailure("/api", phase, e);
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
                : unavailable
                  ? "SkillBoost is temporarily unavailable. Please retry later."
                  : "Request failed. Please retry.",
      },
      {
        status:
          e instanceof Failure
            ? e.status
            : invalid || duplicate
              ? 400
              : unavailable
                ? 503
                : 500,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } finally {
    c?.release();
  }
}
