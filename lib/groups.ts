import { z } from "zod";
import { check, type DB } from "./db";
import { num } from "./cards";
import { handle } from "./auth";
export async function groups({ one, q }: DB, a: string, b: any, id: number) {
  if (a === "groups")
    return {
      groups: await q(
        "SELECT g.* FROM groups_study g JOIN members m ON m.gid=g.id WHERE m.uid=? ORDER BY g.id DESC LIMIT 40",
        id,
      ),
    };
  if (a === "group") {
    const r = await q(
      "INSERT INTO groups_study(owner,name,goal) VALUES(?,?,?)",
      id,
      z.string().trim().min(1).max(100).parse(b.name),
      z.string().max(250).parse(b.goal),
    );
    await q("INSERT INTO members VALUES(?,?)", r.insertId, id);
    return {};
  }
  const g = await one(
    "SELECT g.* FROM groups_study g JOIN members m ON m.gid=g.id WHERE m.uid=? AND g.id=? FOR UPDATE",
    id,
    num.parse(b.gid),
  );
  check(g);
  if (a === "workspace")
    return {
      members: await q(
        "SELECT u.handle,u.id FROM members m JOIN users u ON u.id=m.uid WHERE m.gid=?",
        g.id,
      ),
      docs: await q(
        "SELECT * FROM documents WHERE gid=? ORDER BY id DESC LIMIT 30",
        g.id,
      ),
    };
  if (a === "member" || a === "kick") {
    const u = await one(
      "SELECT id FROM users WHERE handle=? AND disabled=0",
      handle.parse(b.handle),
    );
    check(
      u &&
        u.id !== g.owner &&
        (id === g.owner || (a === "kick" && id === u.id)),
    );
    if (a === "member") {
      check(
        await one(
          "SELECT src FROM links WHERE src=? AND dst=? AND state='accepted'",
          u.id,
          id,
        ),
        "Only approved followers may be added",
      );
      check(
        !(await one(
          "SELECT m.uid FROM members m JOIN links l ON (l.src=m.uid AND l.dst=?) OR (l.dst=m.uid AND l.src=?) WHERE l.state='blocked' AND m.gid=?",
          u.id,
          u.id,
          g.id,
        )),
      );
      await q("INSERT IGNORE INTO members VALUES(?,?)", g.id, u.id);
    } else await q("DELETE FROM members WHERE gid=? AND uid=?", g.id, u.id);
    return {};
  }
  if (a === "removeDoc") {
    await q(
      "DELETE FROM documents WHERE gid=? AND id=? AND (author=? OR ?=?)",
      g.id,
      num.parse(b.id),
      id,
      g.owner,
      id,
    );
    return {};
  }
  const title = z.string().trim().min(1).max(150).parse(b.title),
    body = z.string().trim().min(1).max(10000).parse(b.body);
  if (b.id) {
    const r = await q(
      "UPDATE documents SET title=?,body=?,rev=rev+1 WHERE gid=? AND id=? AND rev=?",
      title,
      body,
      g.id,
      num.parse(b.id),
      num.parse(b.rev),
    );
    check(
      r.affectedRows,
      "Someone edited this note. Copy your changes and refresh before merging.",
      409,
    );
  } else
    await q(
      "INSERT INTO documents(gid,author,title,body) VALUES(?,?,?,?)",
      g.id,
      id,
      title,
      body,
    );
  return {};
}
