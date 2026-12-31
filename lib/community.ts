import { z } from "zod";
import { check, type DB, visible, join } from "./db";
import { handle } from "./auth";
import { open, seal } from "./vault";
const key = z.number().int().positive();
export const blocked =
  "NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=? AND dst=u.id) OR (dst=? AND src=u.id)))";
export async function community(
  db: DB,
  a: string,
  b: any,
  me: any,
  flags: any,
) {
  const { q, one } = db,
    id = me.id;
  if (a === "discover") {
    const query =
      "%" +
      z
        .string()
        .trim()
        .max(80)
        .parse(b.search || "") +
      "%";
    return {
      partners: await q(
        "SELECT u.handle,u.name,u.interests,d.name field FROM users u JOIN domains d ON d.id=u.domain JOIN preferences p ON p.uid=u.id WHERE u.id!=? AND p.matchable=1 AND u.private=0 AND u.disabled=0 AND " +
          blocked +
          " AND CONCAT_WS(' ',u.handle,u.interests,d.name) LIKE ? ORDER BY (u.domain=?) DESC LIMIT 30",
        id,
        id,
        id,
        query,
        me.domain,
      ),
      trending: await q(
        "SELECT c.tech,COUNT(*) total FROM cards c JOIN users u ON u.id=c.owner WHERE c.status='live' AND c.audience='public' AND c.tech!='' AND c.created>=NOW()-INTERVAL 30 DAY AND " +
          visible(id) +
          " AND u.private=0 AND (c.kind!='Story' OR c.created>NOW()-INTERVAL 1 DAY) GROUP BY c.tech ORDER BY total DESC LIMIT 12",
      ),
      plans: await q(
        "SELECT id,title,deadline FROM plans WHERE owner=? AND title LIKE ? LIMIT 20",
        id,
        query,
      ),
    };
  }
  if (a === "notifications") {
    return {
      comments: await q(
        "SELECT u.handle,t.body,c.title,c.id FROM comments t JOIN cards c ON t.card=c.id JOIN users u ON u.id=t.uid WHERE c.owner=? AND c.status='live' AND u.disabled=0 AND u.id!=? AND " +
          blocked +
          " ORDER BY t.id DESC LIMIT 20",
        id,
        id,
        id,
        id,
      ),
      invites: await q(
        "SELECT c.id,c.title,u.handle FROM collaborators x JOIN cards c ON x.card=c.id JOIN users u ON c.owner=u.id WHERE x.uid=? AND x.accepted=0 AND c.status='live' AND " +
          visible(id),
        id,
      ),
      contacts: await q(
        "SELECT u.handle,u.name,(SELECT MAX(id) FROM conversations WHERE sender=u.id AND recipient=?) lastMessage FROM users u JOIN links l ON l.dst=u.id AND l.src=? AND l.state='accepted' JOIN links r ON r.src=u.id AND r.dst=? AND r.state='accepted' WHERE u.disabled=0 ORDER BY lastMessage DESC LIMIT 100",
        id,
        id,
        id,
      ),
      duels: await q(
        "SELECT u.handle,MAX(d.host=?) invited,IF(COUNT(*)=2,(SELECT COALESCE(SUM(score),0) FROM challenge_results WHERE uid=u.id AND weekId=YEARWEEK(CURRENT_DATE,3)),NULL) points FROM duels d JOIN users u ON u.id=IF(host=?,guest,host) WHERE (host=? OR guest=?) AND d.weekId=YEARWEEK(CURRENT_DATE,3) AND u.disabled=0 AND EXISTS(SELECT 1 FROM links WHERE src=? AND dst=u.id AND state='accepted') AND EXISTS(SELECT 1 FROM links WHERE dst=? AND src=u.id AND state='accepted') GROUP BY u.id,u.handle",
        id,
        id,
        id,
        id,
        id,
        id,
      ),
      logins: await q(
        "SELECT created,action FROM events WHERE actor=? AND action IN ('sign-in','new device','second factor changed') ORDER BY id DESC LIMIT 10",
        id,
      ),
    };
  }
  if (["thread", "message", "duel"].includes(a)) {
    const other = await one(
      "SELECT u.id FROM users u JOIN links l ON l.dst=u.id AND l.src=? AND l.state='accepted' JOIN links r ON r.src=u.id AND r.dst=? AND r.state='accepted' WHERE u.handle=? AND u.disabled=0",
      id,
      id,
      handle.parse(b.handle),
    );
    check(other, "Both learners must follow each other.");
    if (a === "duel") {
      check(flags.practice);
      await q(
        "INSERT IGNORE INTO duels VALUES(NULL,?,?,YEARWEEK(CURRENT_DATE,3))",
        id,
        other.id,
      );
      return {};
    }
    check(flags.messaging, "Messages are disabled.");
    if (a === "message") {
      const text = z.string().trim().min(1).max(1500).parse(b.body);
      await q(
        "INSERT INTO conversations(sender,recipient,cipher) VALUES(?,?,?)",
        id,
        other.id,
        seal(text, id + "-" + other.id),
      );
    }
    const messages = await q(
      "SELECT * FROM conversations WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY id DESC LIMIT 50",
      id,
      other.id,
      other.id,
      id,
    );
    return {
      messages: messages.reverse().map((m: any) => ({
        id: m.id,
        mine: m.sender === id,
        body: open(m.cipher, m.sender + "-" + m.recipient),
        created: m.created,
      })),
    };
  }
  const card = await one(
    "SELECT c.*" +
      join +
      "WHERE c.id=? AND c.status='live' AND " +
      visible(id) +
      " FOR UPDATE",
    key.parse(b.id),
  );
  check(card);
  if (a === "vote" || a === "poll") {
    check(card.kind === "Poll");
    if (a === "vote")
      await q(
        "INSERT IGNORE INTO poll_votes VALUES(?,?,?)",
        card.id,
        id,
        z
          .number()
          .int()
          .min(0)
          .max(card.body.split("\n").length - 1)
          .parse(b.choice),
      );
    return {
      votes: await q(
        "SELECT choice,COUNT(*) total FROM poll_votes WHERE card=? GROUP BY choice",
        card.id,
      ),
      mine: (
        await one(
          "SELECT choice FROM poll_votes WHERE card=? AND uid=?",
          card.id,
          id,
        )
      )?.choice,
    };
  }
  if (a === "repost") {
    check(
      card.owner !== id && card.audience === "public" && card.kind !== "Story",
    );
    const r = await q(
      "DELETE FROM reposts WHERE uid=? AND card=?",
      id,
      card.id,
    );
    if (!r.affectedRows)
      await q("INSERT INTO reposts(uid,card) VALUES(?,?)", id, card.id);
    return { active: !r.affectedRows };
  }
  if (a === "coauthor") {
    check(card.owner === id && card.audience === "public");
    if (!b.handle) await q("DELETE FROM collaborators WHERE card=?", card.id);
    else {
      const u = await one(
        "SELECT u.id FROM users u JOIN links l ON l.src=u.id AND l.dst=? AND l.state='accepted' WHERE handle=? AND u.private=0 AND disabled=0 AND " +
          blocked,
        id,
        handle.parse(b.handle),
        id,
        id,
      );
      check(u, "Choose a public follower.");
      await q("REPLACE INTO collaborators VALUES(?,?,0)", card.id, u.id);
    }
    return {};
  }
  if (a === "respond") {
    if (b.accept === true) {
      check(!me.private && card.audience === "public");
      await q(
        "UPDATE collaborators SET accepted=1 WHERE card=? AND uid=?",
        card.id,
        id,
      );
    } else
      await q("DELETE FROM collaborators WHERE card=? AND uid=?", card.id, id);
    return {};
  }
  check(false);
}
