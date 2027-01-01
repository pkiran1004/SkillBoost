import { z } from "zod";
import { check, visible, join, type DB } from "./db";
import { num } from "./cards";
import { schedule, spec, type Task } from "./planner";
import { handle } from "./auth";
const parse = (s: any) => (typeof s === "string" ? JSON.parse(s) : s);
export async function plans(
  { q, one }: DB,
  a: string,
  b: any,
  id: number,
  f: any,
) {
  if (a === "plans") {
    const list = await q(
      "SELECT p.*,u.handle FROM plans p JOIN users u ON u.id=p.owner WHERE p.owner=? OR (?=1 AND EXISTS(SELECT 1 FROM editors WHERE plan=p.id AND uid=?)) ORDER BY p.id DESC LIMIT 40",
      id,
      Number(f.sharing),
      id,
    );
    return {
      plans: list.map((r: any) => ({
        ...r,
        tasks: parse(r.tasks),
        spec: parse(r.spec),
      })),
      xp: (await one("SELECT COUNT(*)*10 points FROM rewards WHERE uid=?", id))
        .points,
      activity: await q(
        "SELECT DATEDIFF(CURRENT_DATE,created) ago,COUNT(*) n FROM attempts WHERE uid=? AND created>=CURRENT_DATE-INTERVAL 6 DAY GROUP BY DATEDIFF(CURRENT_DATE,created)",
        id,
      ),
      stats: await one(
        "SELECT SUM(m.learned) learned,SUM(m.saved) saved,SUM(m.due<=CURRENT_DATE) due " +
          join +
          "JOIN marks m ON m.card=c.id WHERE m.uid=? AND " +
          visible(id),
        id,
      ),
      scores: await q(
        "SELECT c.tech,COUNT(*) total,ROUND(AVG(a.score)) score " +
          join +
          "JOIN attempts a ON a.card=c.id WHERE a.uid=? AND c.status='live' AND " +
          visible(id) +
          " GROUP BY c.tech",
        id,
      ),
    };
  }
  if (a === "plan") {
    const s = spec.parse(b),
      r = schedule(s);
    check(r.ok, "Insufficient study time");
    await q(
      "INSERT INTO plans(owner,title,deadline,spec,tasks) VALUES(?,?,?,?,?)",
      id,
      z.string().trim().min(1).max(160).parse(b.title),
      s.deadline,
      JSON.stringify(s),
      JSON.stringify(r.tasks),
    );
    return {};
  }
  const p = await one(
    "SELECT * FROM plans WHERE id=? FOR UPDATE",
    num.parse(b.id),
  );
  check(p && p.rev === b.rev, "Plan changed. Refresh and retry.", 409);
  if (a === "invite" || a === "removeEditor") {
    check(p.owner === id && f.sharing);
    const u = await one(
      "SELECT id FROM users WHERE handle=? AND disabled=0",
      handle.parse(b.handle),
    );
    check(
      u &&
        u.id !== id &&
        !(await one(
          "SELECT src FROM links WHERE state='blocked' AND ((src=? AND dst=?) OR (dst=? AND src=?))",
          id,
          u.id,
          id,
          u.id,
        )),
    );
    await q(
      a === "invite"
        ? "INSERT IGNORE INTO editors(plan,uid) VALUES(?,?)"
        : "DELETE FROM editors WHERE plan=? AND uid=?",
      p.id,
      u.id,
    );
    return {};
  }
  check(
    id === p.owner ||
      (f.sharing &&
        (await one(
          "SELECT uid FROM editors WHERE plan=? AND uid=?",
          p.id,
          id,
        ))),
  );
  let tasks: Task[] = parse(p.tasks),
    s = parse(p.spec);
  if (a === "task") {
    const t = tasks[z.number().int().nonnegative().parse(b.index)];
    check(t);
    t.done = !t.done;
  } else {
    check(a === "reschedule" && p.owner === id);
    s = spec.parse({ ...s, start: b.start, deadline: b.deadline });
    const r = schedule(s, tasks);
    check(r.ok, "Extend your deadline to fit the remaining work");
    tasks = r.tasks;
  }
  await q(
    "UPDATE plans SET tasks=?,spec=?,deadline=?,rev=rev+1 WHERE id=?",
    JSON.stringify(tasks),
    JSON.stringify(s),
    s.deadline,
    p.id,
  );
  return {};
}
