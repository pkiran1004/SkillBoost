import { mailReady } from "./mail";
import { z } from "zod";
import { check, type DB, matches } from "./db";
import { upload } from "./media";
import { handle } from "./auth";
const key = z.number().int().positive();
const parse = (x: any) => (typeof x === "string" ? JSON.parse(x) : x);
export async function extraProfile({ one }: DB, id: number) {
  const p = await one(
    "SELECT about,badge,avatar IS NOT NULL photo,cover IS NOT NULL banner FROM preferences WHERE uid=?",
    id,
  );
  return {
    ...p,
    ...(await one("SELECT portrait FROM member_options WHERE uid=?", id)),
    about: parse(p?.about) || {},
  };
}
export async function settings(
  db: DB,
  a: string,
  b: any,
  me: any,
  flags: any,
  cleanup: string[],
) {
  const { one, q, sid } = db,
    id = me.id;
  if (a === "settings") {
    return {
      ...(await extraProfile(db, id)),
      ...(await one(
        "SELECT mfa,ranked,matchable FROM preferences WHERE uid=?",
        id,
      )),
      ...(await one("SELECT mailOpt FROM member_options WHERE uid=?", id)),
      reminders: await q(
        "SELECT id,title,due,state FROM delivery_queue WHERE kind='reminder' AND uid=? ORDER BY (state='queued') DESC,due DESC LIMIT 50",
        id,
      ),
      linked: !!(await one("SELECT uid FROM identities WHERE uid=?", id)),
      devices: await q(
        "SELECT d.id,d.label,d.created,s.expires,(s.token=?) currentDevice FROM sessions s LEFT JOIN devices d ON d.credential=s.token WHERE uid=? AND purpose='login' AND expires>NOW() ORDER BY d.created DESC",
        sid,
        id,
      ),
    };
  }
  if (a === "revoke") {
    if (b.all === true)
      await q("DELETE FROM sessions WHERE uid=? AND token!=?", id, sid);
    else
      await q(
        "DELETE FROM sessions WHERE uid=? AND token!=? AND token IN (SELECT credential FROM devices WHERE id=?)",
        id,
        sid,
        key.parse(b.id),
      );
    return {};
  }
  if (a === "disconnect") {
    check(
      (await one("SELECT secret FROM users WHERE id=?", id)).secret,
      "Set a password using Forgot password before disconnecting Google.",
    );
    await q("DELETE FROM identities WHERE uid=?", id);
    return {};
  }
  if (a === "preferences") {
    const about = z
      .object({
        skills: z.string().max(300),
        experience: z.string().max(200),
        portfolio: z.string().max(1800),
        url: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
      })
      .parse(b);
    await q(
      "INSERT INTO preferences(uid,about,ranked,matchable) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE about=VALUES(about),ranked=VALUES(ranked),matchable=VALUES(matchable)",
      id,
      JSON.stringify(about),
      b.ranked === true,
      b.matchable === true,
    );
    return {};
  }
  if (a === "mfa") {
    const row = await one("SELECT secret,verified FROM users WHERE id=?", id);
    check(
      row.secret &&
        (await matches(z.string().max(128).parse(b.password), row.secret)),
      "Check your password",
    );
    check(
      !b.enabled || (row.verified && mailReady()),
      "Verify your email and configure mail first.",
    );
    await q(
      "INSERT INTO preferences(uid,mfa) VALUES(?,?) ON DUPLICATE KEY UPDATE mfa=VALUES(mfa)",
      id,
      b.enabled === true,
    );
    await q(
      "INSERT INTO events(actor,action) VALUES(?,'second factor changed')",
      id,
    );
    await q("DELETE FROM sessions WHERE uid=? AND token!=?", id, sid);
    return {};
  }
  if (a === "photo" || a === "slide") {
    check(flags.images);
    const slide = a === "slide";
    const field = z.enum(["avatar", "cover"]).parse(b.field || "avatar");
    let card;
    if (slide) {
      card = await one(
        "SELECT id FROM cards WHERE owner=? AND id=? AND status IN ('live','note','draft') FOR UPDATE",
        id,
        key.parse(b.id),
      );
      check(card);
      if (b.clear) {
        for (const item of await q(
          "SELECT storageKey FROM slides WHERE card=?",
          card.id,
        ))
          cleanup.push(item.storageKey);
        await q("DELETE FROM slides WHERE card=?", card.id);
        return {};
      }
      check(
        (await one("SELECT COUNT(*) total FROM slides WHERE card=?", card.id))
          .total < 4,
        "Maximum four extra images.",
      );
    } else {
      const old = await one(
        "SELECT avatar,cover FROM preferences WHERE uid=?",
        id,
      );
      if (old?.[field]) cleanup.push(old[field]);
    }
    let file = null;
    if (!b.clear) {
      const alt = slide ? z.string().trim().min(1).max(150).parse(b.alt) : "";
      await one("SELECT name FROM flags WHERE name='images' FOR UPDATE");
      const usage = await one(
        "SELECT SUM(bytes) total,SUM(IF(uid=?,bytes,0)) personal,SUM(IF(uid=? AND created>NOW()-INTERVAL 1 DAY,1,0)) daily FROM uploads",
        id,
        id,
      );
      check(
        usage.total < 1000000000 &&
          usage.personal < 50000000 &&
          usage.daily < 25,
        "Image allowance reached",
      );
      const r = await upload(z.string().parse(b.image), false);
      file = r.key;
      await q(
        "INSERT INTO uploads(storageKey,uid,bytes) VALUES(?,?,?)",
        file,
        id,
        r.bytes,
      );
      if (slide)
        await q(
          "INSERT INTO slides VALUES(?,?,?,?)",
          card.id,
          (await one("SELECT COUNT(*) n FROM slides WHERE card=?", card.id)).n +
            1,
          file,
          alt,
        );
    }
    if (!slide)
      await q(
        "INSERT INTO preferences(uid," +
          field +
          ") VALUES(?,?) ON DUPLICATE KEY UPDATE " +
          field +
          "=VALUES(" +
          field +
          ")",
        id,
        file,
      );
    return {};
  }
  check(["super", "admin", "moderator"].includes(me.role));
  if (a === "ops") {
    return {
      reports: await q(
        "SELECT e.id,e.target,e.created FROM events e LEFT JOIN resolved r ON r.report=e.id WHERE e.action='report' AND r.report IS NULL ORDER BY e.id DESC LIMIT 60",
      ),
      metrics: await one(
        "SELECT (SELECT COUNT(*) FROM users WHERE joined>NOW()-INTERVAL 7 DAY AND email IS NOT NULL) newUsers,(SELECT COUNT(DISTINCT uid) FROM activity_log WHERE created>NOW()-INTERVAL 7 DAY) activeLearners,(SELECT COALESCE(SUM(bytes),0) FROM uploads) imageBytes,(SELECT COALESCE(SUM(bytes),0) FROM materials) documentBytes,(SELECT COUNT(*) FROM events WHERE action LIKE 'ai:%' AND created>NOW()-INTERVAL 1 DAY) aiRequests,(SELECT MAX(created) FROM events WHERE action='cleanup') lastCleanup,(SELECT COUNT(*) FROM material_cleanup) cleanupQueue,(SELECT COUNT(*) FROM events WHERE action='new device' AND created>NOW()-INTERVAL 1 DAY) newDevices",
      ),
      scanner: !!process.env.CLAMSCAN_PATH,
    };
  }
  if (a === "resolve")
    await q(
      "INSERT IGNORE INTO resolved SELECT id,? FROM events WHERE id=? AND action='report'",
      id,
      key.parse(b.id),
    );
  else {
    check(me.role !== "moderator");
    if (a === "platform")
      await q(
        "UPDATE platform SET brand=?,announcement=? WHERE id=1",
        z.string().trim().min(1).max(50).parse(b.brand),
        z.string().max(500).parse(b.announcement),
      );
    else if (a === "verifyBadge") {
      const u = await one(
        "SELECT id FROM users WHERE handle=? AND verified=1",
        handle.parse(b.handle),
      );
      check(u, "Choose a verified email account.");
      await q(
        "INSERT INTO preferences(uid,badge) VALUES(?,1) ON DUPLICATE KEY UPDATE badge=1-badge",
        u.id,
      );
    } else if (a === "tech")
      await q(
        "INSERT INTO technologies(domain,name) VALUES(?,?)",
        key.parse(b.domain),
        z.string().trim().min(1).max(80).parse(b.name),
      );
    else if (a === "toggleTech")
      await q(
        "UPDATE technologies SET active=1-active WHERE id=?",
        key.parse(b.id),
      );
    else check(false);
  }
  await q(
    "INSERT INTO events(actor,action,target) VALUES(?,?,?)",
    id,
    a,
    b.id || null,
  );
  return {};
}
