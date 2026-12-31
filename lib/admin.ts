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
  if (a === "admin")
    return {
      metrics: await one(
        "SELECT (SELECT COUNT(*) FROM users WHERE email IS NOT NULL) learners,(SELECT COUNT(*) FROM cards WHERE status='live') posts,(SELECT COUNT(*) FROM plans) plans,(SELECT COUNT(*) FROM attempts) attempts,(SELECT COUNT(*) FROM events WHERE action='report') reports,(SELECT COUNT(*) FROM cards WHERE media IS NOT NULL) images",
      ),
      users: await q(
        "SELECT id,handle,role,disabled FROM users WHERE email IS NOT NULL ORDER BY id DESC LIMIT 80",
      ),
      posts: await q(
        "SELECT id,title,status FROM cards WHERE audience='public' AND status IN ('live','hidden','pending') ORDER BY id DESC LIMIT 80",
      ),
      events: await q("SELECT * FROM events ORDER BY id DESC LIMIT 40"),
    };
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
