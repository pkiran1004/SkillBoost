import { z } from "zod";
import { type DB, check } from "./db";
import { num } from "./cards";
export async function admin(
  { one, q }: DB,
  a: string,
  b: any,
  me: any,
  flags: any,
) {
  check(["admin", "super", "moderator"].includes(me.role));
  if (a === "admin") {
    const page = z
      .number()
      .int()
      .min(0)
      .max(1000000)
      .parse(b.page ?? 0);
    const offset = page * 25;
    const needle = z
      .string()
      .trim()
      .max(90)
      .parse(b.search ?? "");
    const days = z
      .union([z.literal(7), z.literal(30), z.literal(90)])
      .parse(b.days ?? 30);
    const periods = [];
    for (const back of [0, 1]) {
      const bounds =
        ">=CURRENT_DATE-INTERVAL " + (days * (back + 1) - 1) + " DAY AND ";
      const end = "<CURRENT_DATE+INTERVAL " + (1 - days * back) + " DAY";
      const within = (col: string) => col + bounds + col + end;
      periods.push(
        await one(
          `SELECT (SELECT COUNT(*) FROM users WHERE email IS NOT NULL AND ${within("joined")}) registrations,(SELECT COUNT(*) FROM cards WHERE status='live' AND ${within("created")}) lessons,COUNT(DISTINCT uid) learners,COUNT(*) activities,COUNT(CASE WHEN kind='private quiz' THEN 1 END) quizzes,ROUND(AVG(CASE WHEN kind='private quiz' THEN points END)) accuracy FROM activity_log WHERE ${within("created")}`,
        ),
      );
    }
    const users = await q(
      "SELECT id,handle,role,disabled FROM users WHERE email IS NOT NULL AND (INSTR(handle,?) OR INSTR(name,?)) ORDER BY id DESC LIMIT 26 OFFSET " +
        offset,
      needle,
      needle,
    );
    const posts = await q(
      "SELECT id,title,body,tech,status FROM cards WHERE audience='public' AND status IN ('live','hidden','pending') AND (INSTR(title,?) OR INSTR(tech,?)) ORDER BY (status='pending') DESC,id DESC LIMIT 26 OFFSET " +
        offset,
      needle,
      needle,
    );
    const events = await q(
      "SELECT * FROM events WHERE INSTR(action,?) ORDER BY id DESC LIMIT 26 OFFSET " +
        offset,
      needle,
    );

    return {
      metrics: await one(
        "SELECT (SELECT COUNT(*) FROM users WHERE email IS NOT NULL) learners,(SELECT COUNT(*) FROM cards WHERE status='live') posts,(SELECT COUNT(*) FROM plans) plans,(SELECT COUNT(*) FROM attempts) attempts,(SELECT COUNT(*) FROM events WHERE action='report') reports,(SELECT COUNT(*) FROM cards WHERE media IS NOT NULL) images",
      ),
      users: users.slice(0, 25),
      posts: posts.slice(0, 25),
      events: events.slice(0, 25),
      more: [users, posts, events].some((rows) => rows.length > 25),
      periods,
      distribution: await q(
        "SELECT kind,status,COUNT(*) total FROM cards GROUP BY kind,status ORDER BY total DESC",
      ),
      popularity: await q(
        "SELECT d.name,COUNT(*) total FROM cards c JOIN domains d ON c.domain=d.id WHERE c.status='live' AND c.created>=CURRENT_DATE-INTERVAL " +
          (days - 1) +
          " DAY GROUP BY d.name ORDER BY total DESC LIMIT 15",
      ),
    };
  }
  if (a === "bulkTopics") {
    check(me.role !== "moderator");
    const rows = z
      .array(
        z.object({
          tech: z.string().trim().min(1).max(80),
          topic: z.string().trim().min(1).max(80),
          prerequisite: z.string().trim().max(120),
        }),
      )
      .min(1)
      .max(100)
      .parse(b.entries);
    const domain = num.parse(b.domain);
    for (const r of rows) {
      await q(
        "INSERT INTO technologies(domain,name) VALUES(?,?) ON DUPLICATE KEY UPDATE name=VALUES(name)",
        domain,
        r.tech,
      );
      await q(
        "INSERT INTO topics(technology,name,prerequisite) SELECT id,?,? FROM technologies WHERE domain=? AND name=? ON DUPLICATE KEY UPDATE prerequisite=VALUES(prerequisite)",
        r.topic,
        r.prerequisite,
        domain,
        r.tech,
      );
    }
    await q(
      "INSERT INTO events(actor,action,target) VALUES(?,?,?)",
      me.id,
      a,
      domain,
    );
    return {};
  }
  if (a === "moderate")
    await q(
      "UPDATE cards SET status=IF(status='live','hidden','live'),rev=rev+1 WHERE id=? AND audience='public' AND status IN ('hidden','live','pending')",
      num.parse(b.id),
    );
  else {
    check(me.role !== "moderator");
    if (a === "domain")
      await q(
        "INSERT INTO domains(name) VALUES(?)",
        z.string().trim().min(1).max(90).parse(b.name),
      );
    if (a === "toggleDomain")
      await q("UPDATE domains SET active=1-active WHERE id=?", num.parse(b.id));
    if (a === "flag") {
      check(Object.hasOwn(flags, b.name));
      if (b.name === "messaging" && !flags.messaging)
        check(
          /^[a-f0-9]{64}$/i.test(process.env.SB_DATA_KEY || ""),
          "Configure SB_DATA_KEY first.",
        );
      await q("UPDATE flags SET enabled=1-enabled WHERE name=?", b.name);
    }
    if (a === "suspend" || a === "role") {
      const target = await one(
        "SELECT role FROM users WHERE id=? AND email IS NOT NULL FOR UPDATE",
        num.parse(b.id),
      );
      check(
        target &&
          target.role !== "super" &&
          b.id !== me.id &&
          (me.role === "super" || target.role === "learner"),
      );
      if (a === "role") {
        check(me.role === "super");
        await q(
          "UPDATE users SET role=? WHERE id=?",
          z
            .enum([
              "admin",
              "moderator",
              "learner",
              "mentor",
              "expert",
              "groupAdmin",
            ])
            .parse(b.role),
          b.id,
        );
      } else await q("UPDATE users SET disabled=1-disabled WHERE id=?", b.id);
      await q("DELETE FROM sessions WHERE uid=?", b.id);
    }
  }
  await q(
    "INSERT INTO events(actor,action,target) VALUES(?,?,?)",
    me.id,
    a + (a === "flag" ? ":" + b.name : ""),
    b.id || null,
  );
  return {};
}
