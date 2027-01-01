import { z } from "zod";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { check, type DB, hash, matches } from "./db";
import { mailReady } from "./mail";
const id = z.number().int().positive();
const text = (n: number) => z.string().trim().min(1).max(n);
const title = text(100).regex(/^[^\r\n]+$/);
const archive = z.string().regex(/^(db|full)-\d{17}-[a-f0-9]{8}\.sbk$/);
const utc = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
const date = (s: unknown) =>
  z.iso
    .datetime()
    .transform((x) => new Date(x))
    .parse(s);
const env = process.env;
export async function publicSite({ q, one }: DB, user: number) {
  return {
    ...(await one(
      "SELECT promptSeconds,cacheRevision FROM site_options WHERE id=1",
    )),
    promos: await q(
      "SELECT id,placement,routeName,title,body,url FROM promotions WHERE active=1 AND starts<=UTC_TIMESTAMP() AND ends>UTC_TIMESTAMP() AND audience IN ('all',?) ORDER BY id DESC LIMIT 100",
      user ? "members" : "guests",
    ),
    turnstile: env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null,
    operator: env.SITE_OPERATOR || "SkillBoost",
    contactEmail: env.CONTACT_EMAIL || null,
  };
}
export async function operations({ q, one }: DB, a: string, b: any, me: any) {
  if (a === "contact") {
    check(
      env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY,
      "Contact verification unavailable",
      503,
    );
    const email = z.email().max(254).toLowerCase().parse(b.email);
    const token = text(2048).parse(b.token);
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: new URLSearchParams({
          secret: env.TURNSTILE_SECRET_KEY,
          response: token,
        }),
        signal: AbortSignal.timeout(7000),
        redirect: "error",
      },
    );
    const v = await res.json();
    check(
      res.ok &&
        v.success === true &&
        v.action === "contact" &&
        v.hostname === new URL(env.APP_URL!).hostname,
      "Please repeat human verification",
    );
    const bucket = hash("contact" + email + Math.floor(Date.now() / 3600000));
    await q(
      "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 2 HOUR) ON DUPLICATE KEY UPDATE hits=hits+1",
      bucket,
    );
    check(
      (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket))
        .hits <= 3,
      "Please try later",
      429,
    );
    await q(
      "INSERT INTO inquiries(email,subject,body,created) VALUES(?,?,?,UTC_TIMESTAMP())",
      email,
      title.parse(b.subject),
      text(2000).parse(b.body),
    );
    return {};
  }
  check(me, "Sign in first", 401);
  const uid = me.id;
  if (a === "memberOptions") {
    const portrait = z
      .enum(["initials", "man", "woman", "person"])
      .parse(b.portrait);
    await q(
      "INSERT INTO member_options(uid,portrait,mailOpt) VALUES(?,?,?) ON DUPLICATE KEY UPDATE portrait=VALUES(portrait),mailOpt=VALUES(mailOpt)",
      uid,
      portrait,
      b.mailOpt === true,
    );
    if (b.mailOpt !== true)
      await q(
        "UPDATE delivery_queue SET state='cancelled' WHERE uid=? AND kind='broadcast' AND state='queued'",
        uid,
      );
    return {};
  }
  if (a === "remind") {
    check(
      me.verified && mailReady(),
      "Verify your email and configure mail first",
    );
    const when = date(b.when);
    check(
      +when > Date.now() && +when < Date.now() + 366 * 86400000,
      "Choose a future time within one year",
    );
    check(
      (
        await one(
          "SELECT COUNT(*) n FROM delivery_queue WHERE uid=? AND kind='reminder' AND state='queued'",
          uid,
        )
      ).n < 40,
      "Limit of 40 active reminders",
    );
    await q(
      "INSERT INTO delivery_queue(uid,kind,title,body,due) VALUES(?,'reminder',?,?,?)",
      uid,
      title.parse(b.title),
      text(600).parse(b.body || "Time to review this topic."),
      utc(when),
    );
    return {};
  }
  if (a === "cancelReminder") {
    await q(
      "UPDATE delivery_queue SET state='cancelled' WHERE id=? AND uid=? AND kind='reminder' AND state='queued'",
      id.parse(b.id),
      uid,
    );
    return {};
  }
  check(["admin", "super"].includes(me.role));
  const owner = me.role === "super";
  if (a === "console") {
    const dir = env.SB_BACKUP_DIR;
    const files =
      owner && dir ? await readdir(dir).catch(() => [] as string[]) : [];
    const archives = await Promise.all(
      files
        .filter((f) => archive.safeParse(f).success)
        .sort()
        .reverse()
        .map(async (name) => ({
          name,
          bytes: (await stat(join(dir!, name))).size,
        })),
    );
    return {
      archives,
      config: await one("SELECT * FROM site_options WHERE id=1"),
      mail: mailReady(),
      purgeReady: !!(env.CF_PURGE_TOKEN && env.CF_ZONE_ID),
      drive:
        owner &&
        !!(
          env.DRIVE_CLIENT_ID &&
          env.DRIVE_CLIENT_SECRET &&
          env.DRIVE_REFRESH_TOKEN
        ),
      backup: owner && !!(dir && env.SB_BACKUP_KEY),
      recovery: owner && !!env.SB_RESTORE_DATABASE_URL,
      jobs: owner
        ? await q("SELECT * FROM backup_jobs ORDER BY id DESC LIMIT 80")
        : [],
      ads: await q("SELECT * FROM promotions ORDER BY id DESC LIMIT 100"),
      inquiries: await q(
        "SELECT * FROM inquiries ORDER BY closed,id DESC LIMIT 80",
      ),
      deliveries: await q(
        "SELECT d.id,d.title,d.due,d.state,u.handle FROM delivery_queue d JOIN users u ON d.uid=u.id WHERE kind='broadcast' ORDER BY d.id DESC LIMIT 100",
      ),
    };
  }
  if (a === "recipients") {
    const category = z
        .string()
        .max(40)
        .parse(b.category || ""),
      domain = z
        .number()
        .int()
        .min(0)
        .parse(b.domain || 0),
      s = z
        .string()
        .trim()
        .max(70)
        .parse(b.search || "");
    const after = z
      .number()
      .int()
      .min(0)
      .parse(b.after || 0);
    return {
      rows: await q(
        "SELECT u.id,u.handle,u.name,u.category,u.domain FROM users u JOIN member_options m ON m.uid=u.id WHERE u.id>? AND u.disabled=0 AND u.verified=1 AND m.mailOpt=1 AND (?='' OR u.category=?) AND (?=0 OR u.domain=?) AND (INSTR(u.handle,?) OR INSTR(u.name,?)) ORDER BY u.id LIMIT 50",
        after,
        category,
        category,
        domain,
        domain,
        s,
        s,
      ),
    };
  }
  if (a === "broadcast") {
    check(mailReady(), "Configure email first");
    const ids = Array.from(new Set(z.array(id).min(1).max(50).parse(b.ids)));
    const subject = title.parse(b.title),
      body = text(3000).parse(b.body);
    await one("SELECT id FROM site_options WHERE id=1 FOR UPDATE");
    check(
      Number(
        (
          await one(
            "SELECT COUNT(*) n FROM delivery_queue WHERE kind='broadcast' AND due>=UTC_DATE()",
          )
        ).n,
      ) +
        ids.length <=
        200,
      "Daily announcement allowance reached",
    );
    for (const user of ids) {
      const r = await q(
        "INSERT INTO delivery_queue(uid,sender,kind,title,body,due) SELECT u.id,?,'broadcast',?,?,UTC_TIMESTAMP() FROM users u JOIN member_options m ON m.uid=u.id WHERE u.id=? AND u.disabled=0 AND u.verified=1 AND m.mailOpt=1",
        uid,
        subject,
        body,
        user,
      );
      check(r.affectedRows, "Selection changed. Refresh the recipient list.");
    }
  } else if (a === "cancelDelivery")
    await q(
      "UPDATE delivery_queue SET state='cancelled' WHERE id=? AND kind='broadcast' AND state='queued'",
      id.parse(b.id),
    );
  else if (a === "closeInquiry")
    await q("UPDATE inquiries SET closed=1 WHERE id=?", id.parse(b.id));
  else if (a === "deleteInquiry")
    await q("DELETE FROM inquiries WHERE id=?", id.parse(b.id));
  else if (a === "promptSettings") {
    const seconds = z.number().int().min(0).max(120).parse(b.seconds);
    check(!seconds || seconds >= 3, "Use zero or 3–120 seconds");
    await q("UPDATE site_options SET promptSeconds=? WHERE id=1", seconds);
  } else if (a === "promotion") {
    const start = date(b.starts),
      end = date(b.ends);
    check(+end > +start, "End must follow start");
    const url = z
      .url({ protocol: /^https$/ })
      .max(500)
      .parse(b.url);
    check(!new URL(url).username && !new URL(url).password);
    await q(
      "INSERT INTO promotions(placement,routeName,audience,title,body,url,starts,ends) VALUES(?,?,?,?,?,?,?,?)",
      z.enum(["banner", "popup"]).parse(b.placement),
      z
        .string()
        .regex(
          /^(all|home|explore|people|post|u|notes|library|materials|learning|interview|plans|groups|saved|review|discover)$/,
        )
        .parse(b.routeName),
      z.enum(["members", "guests", "all"]).parse(b.audience),
      title.parse(b.title),
      text(400).parse(b.body),
      url,
      utc(start),
      utc(end),
    );
  } else if (a === "togglePromotion")
    await q("UPDATE promotions SET active=1-active WHERE id=?", id.parse(b.id));
  else if (a === "deletePromotion")
    await q("DELETE FROM promotions WHERE id=?", id.parse(b.id));
  else if (a === "purgeCache") {
    if (b.cloud === true) {
      check(
        env.CF_PURGE_TOKEN && /^[a-f0-9]{32}$/i.test(env.CF_ZONE_ID || ""),
        "Configure Cloudflare first",
      );
      const res = await fetch(
        "https://api.cloudflare.com/client/v4/zones/" +
          env.CF_ZONE_ID +
          "/purge_cache",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.CF_PURGE_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            files: [
              "/",
              "/logo.webp",
              "/icon-192.png",
              "/icon-512.png",
              "/sw.js",
              "/app.webmanifest",
            ].map((p) => env.APP_URL + p),
          }),
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        },
      );
      check(
        res.ok && (await res.json()).success === true,
        "Cloudflare purge failed",
        502,
      );
    }
    await q("UPDATE site_options SET cacheRevision=cacheRevision+1 WHERE id=1");
  } else {
    check(owner);
    if (a === "backupSchedule") {
      await q(
        "UPDATE site_options SET dbHour=?,fullDay=?,driveSync=? WHERE id=1",
        z.number().int().min(-1).max(23).parse(b.hour),
        z.number().int().min(-1).max(6).parse(b.day),
        b.sync === true,
      );
    } else if (a === "backupJob") {
      const op = z
        .enum([
          "full",
          "db",
          "restore",
          "verify",
          "upload",
          "download",
          "delete",
        ])
        .parse(b.operation);
      const name = ["full", "db"].includes(op)
        ? null
        : archive.parse(b.archive);
      check(
        env.SB_BACKUP_DIR && env.SB_BACKUP_KEY,
        "Backups are not configured",
      );
      if (["restore", "delete"].includes(op)) {
        const row = await one("SELECT secret FROM users WHERE id=?", uid);
        check(
          b.confirm === name &&
            row.secret &&
            (await matches(text(128).parse(b.password), row.secret)),
          "Recheck archive name and password",
        );
      }
      check(
        (await one("SELECT COUNT(*) n FROM backup_jobs WHERE state='queued'"))
          .n < 10,
        "Queue full",
      );
      await q(
        "INSERT INTO backup_jobs(actor,operation,archive,created) VALUES(?,?,?,UTC_TIMESTAMP())",
        uid,
        op,
        name,
      );
    } else if (a === "cancelJob")
      await q(
        "UPDATE backup_jobs SET state='cancelled',finished=UTC_TIMESTAMP() WHERE id=? AND state='queued'",
        id.parse(b.id),
      );
    else check(false);
  }
  await q("INSERT INTO events(actor,action) VALUES(?,?)", uid, a);
  return {};
}
