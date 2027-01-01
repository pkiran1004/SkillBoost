import { extraProfile } from "./settings";
import { z } from "zod";
import { check, type DB } from "./db";
import { profile, handle } from "./auth";
export async function social(db: DB, a: string, b: any, id: number) {
  const { q, one } = db;
  if (a === "profile") {
    const p = profile.parse(b);
    check(
      await one("SELECT id FROM domains WHERE id=? AND active=1", p.domain),
    );
    const old = await one(
      "SELECT private FROM users WHERE id=? FOR UPDATE",
      id,
    );
    if (!old.private && p.private) {
      await q("UPDATE preferences SET ranked=0,matchable=0 WHERE uid=?", id);
      await q(
        "DELETE FROM collaborators WHERE uid=? OR card IN (SELECT id FROM cards WHERE owner=?)",
        id,
        id,
      );
      await q("DELETE FROM reposts WHERE uid=?", id);
      await q(
        "UPDATE materials SET audience='followers',rev=rev+1 WHERE owner=? AND audience='public'",
        id,
      );
      check(
        b.confirm === true,
        "Confirm that all public posts will become followers only",
      );
      await q(
        "UPDATE cards SET audience='followers',externalUrl=NULL,rev=rev+1 WHERE owner=? AND audience='public'",
        id,
      );
    }
    if (old.private && !p.private)
      await q("DELETE FROM links WHERE dst=? AND state='pending'", id);
    await q(
      "UPDATE users SET name=?,category=?,private=?,domain=?,bio=?,interests=? WHERE id=?",
      p.name,
      p.category,
      p.private,
      p.domain,
      p.bio,
      p.interests,
      id,
    );
    return {};
  }
  if (a === "people") {
    const s =
      "%" +
      z
        .string()
        .max(60)
        .parse(b.search || "") +
      "%";
    return {
      people: await q(
        "SELECT id,name,handle,private FROM users u WHERE disabled=0 AND (?<>0 OR private=0) AND (handle LIKE ? OR name LIKE ? OR (private=0 AND interests LIKE ?)) AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=? AND dst=u.id) OR (dst=? AND src=u.id))) LIMIT 40",
        id,
        s,
        s,
        s,
        id,
        id,
      ),
    };
  }
  if (a === "inbox")
    return {
      links: await q(
        "SELECT u.handle,u.name,l.state,l.src,l.dst FROM links l JOIN users u ON u.id=IF(l.src=?,l.dst,l.src) WHERE (l.dst=? AND l.state!='blocked') OR l.src=? LIMIT 200",
        id,
        id,
        id,
      ),
    };
  const u = await one(
    "SELECT id,handle,name,private,bio,interests,domain,category FROM users WHERE handle=? AND disabled=0 FOR UPDATE",
    handle.parse(b.handle),
  );
  check(u);
  const edges = await q(
    "SELECT * FROM links WHERE (src=? AND dst=?) OR (dst=? AND src=?)",
    id,
    u.id,
    id,
    u.id,
  );
  if (a === "block") {
    check(id !== u.id);
    await q(
      "DELETE FROM links WHERE ((src=? AND dst=?) OR (dst=? AND src=?)) AND state!='blocked'",
      id,
      u.id,
      id,
      u.id,
    );
    await q(
      "DELETE x FROM collaborators x JOIN cards c ON x.card=c.id WHERE (x.uid=? AND c.owner=?) OR (x.uid=? AND c.owner=?)",
      id,
      u.id,
      u.id,
      id,
    );
    await q(
      "DELETE FROM duels WHERE (host=? AND guest=?) OR (guest=? AND host=?)",
      id,
      u.id,
      id,
      u.id,
    );
    await q("INSERT IGNORE INTO links VALUES(?,?,'blocked')", id, u.id);
    await q(
      "DELETE FROM members WHERE uid=? AND gid IN (SELECT id FROM groups_study WHERE owner=?)",
      u.id,
      id,
    );
    await q(
      "DELETE m FROM members m JOIN members other ON other.gid=m.gid WHERE m.uid=? AND other.uid=?",
      id,
      u.id,
    );
    await q(
      "DELETE e FROM editors e JOIN plans p ON e.plan=p.id WHERE (p.owner=? AND e.uid=?) OR (p.owner=? AND e.uid=?)",
      id,
      u.id,
      u.id,
      id,
    );
    return {};
  }
  if (a === "unblock") {
    await q(
      "DELETE FROM links WHERE src=? AND dst=? AND state='blocked'",
      id,
      u.id,
    );
    return {};
  }
  check(!edges.some((e: any) => e.state === "blocked"));
  const state = edges.find((e: any) => e.src === id)?.state || "";
  if (a === "creator") {
    if (!id) {
      check(!u.private, "Sign in to find private profiles", 401);
      return {
        creator: {
          id: u.id,
          name: u.name,
          handle: u.handle,
          private: false,
          preview: true,
        },
      };
    }
    if (id !== u.id && u.private && state !== "accepted")
      return {
        creator: {
          id: u.id,
          handle: u.handle,
          name: u.name,
          private: true,
          state,
          locked: true,
        },
      };
    return {
      creator: {
        ...u,
        ...(await extraProfile(db, u.id)),
        state,
        ...(await one(
          "SELECT COUNT(IF(dst=?,1,NULL)) followers, COUNT(IF(src=?,1,NULL)) following FROM links WHERE (src=? OR dst=?) AND state='accepted'",
          u.id,
          u.id,
          u.id,
          u.id,
        )),
      },
    };
  }
  check(id !== u.id);
  if (a === "follow")
    await q(
      "INSERT IGNORE INTO links VALUES(?,?,?)",
      id,
      u.id,
      u.private ? "pending" : "accepted",
    );
  if (a === "cancel")
    await q(
      "DELETE FROM links WHERE src=? AND dst=? AND state!='blocked'",
      id,
      u.id,
    );
  if (a === "remove")
    await q(
      "DELETE FROM links WHERE dst=? AND src=? AND state!='blocked'",
      id,
      u.id,
    );
  if (a === "approve")
    await q(
      "UPDATE links SET state='accepted' WHERE dst=? AND src=? AND state='pending'",
      id,
      u.id,
    );
  return {};
}
