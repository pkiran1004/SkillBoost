import { z } from "zod";
import { check, join, visible, type DB } from "./db";
import { interval } from "./planner";
import { upload, location } from "./media";
import { unlink } from "node:fs/promises";
export const num = z.number().int().positive();
const cardSchema = z.object({
  domain: num,
  tech: z.string().max(80),
  topic: z.string().max(80).default(""),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(12000),
  kind: z.enum([
    "Lesson",
    "Command",
    "Interview",
    "Challenge",
    "Checklist",
    "Story",
    "Poll",
    "Video",
  ]),
  answer: z.string().max(3000).default(""),
  difficulty: z.enum(["Beginner", "Intermediate", "Advanced"]),
  audience: z.enum(["public", "followers", "me"]),
  status: z.enum(["note", "draft", "live", "archive"]),
  alt: z.string().max(150).default(""),
});
export async function cards(
  { one, q }: DB,
  a: string,
  b: any,
  me: any,
  f: any,
  cleanup: string[],
) {
  const id = me?.id || 0;
  const policy = visible(id);
  if (a === "feed") {
    const params: any[] = [id];
    const filters = ["c.id<?", policy];
    params.push(num.parse(b.before || 2147483647));
    const filter = (sql: string, v: unknown) => {
      filters.push(sql);
      params.push(v);
    };
    if (b.folder)
      filter(
        "EXISTS(SELECT 1 FROM saved_items si WHERE si.uid=" +
          id +
          " AND si.card=c.id AND si.folder=?)",
        z.string().max(64).parse(b.folder),
      );
    if (b.id) filter("c.id=?", num.parse(b.id));
    else {
      const modes: Record<string, string> = {
        "For you": "c.status='live' AND c.audience='public' AND u.private=0",
        Explore: "c.status='live' AND c.audience='public' AND u.private=0",
        Following:
          "c.status='live' AND c.audience!='me' AND EXISTS(SELECT 1 FROM links WHERE src=" +
          id +
          " AND dst=c.owner AND state='accepted')",
        Notes: "c.owner=" + id + " AND c.status='note'",
        Library: "c.owner=" + id + " AND c.status!='note'",
        Saved: "m.saved=1",
        Review: "m.due<=CURRENT_DATE",
        Interview:
          "c.status='live' AND c.kind='Interview' AND c.audience='public' AND u.private=0",
        Creator:
          "c.status='live' AND (c.owner=" +
          num.parse(b.owner || 1) +
          " OR (c.audience='public' AND EXISTS(SELECT 1 FROM users sharer WHERE sharer.id=" +
          num.parse(b.owner || 1) +
          " AND sharer.private=0 AND sharer.disabled=0 AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=sharer.id AND dst=" +
          id +
          ") OR (dst=sharer.id AND src=" +
          id +
          "))) AND (EXISTS(SELECT 1 FROM reposts rp WHERE rp.card=c.id AND rp.uid=sharer.id) OR EXISTS(SELECT 1 FROM collaborators co WHERE co.card=c.id AND co.uid=sharer.id AND accepted=1)))))",
      };
      check(Object.hasOwn(modes, b.mode));
      filters.push(modes[b.mode]);
      if (!["Library", "Notes"].includes(b.mode))
        filters.push("(c.kind!='Story' OR c.created>NOW()-INTERVAL 1 DAY)");
      if (b.mode === "Interview") check(f.practice);
    }
    if (b.kind) filter("c.kind=?", z.string().max(40).parse(b.kind));
    if (b.difficulty)
      filter("c.difficulty=?", z.string().max(20).parse(b.difficulty));
    if (b.domain) filter("c.domain=?", num.parse(b.domain));
    if (b.search)
      filter(
        "CONCAT_WS(' ',c.title,c.tech,c.body,c.topic) LIKE ?",
        "%" + z.string().max(80).parse(b.search) + "%",
      );
    const rows = await q(
      "SELECT (SELECT COUNT(*) FROM slides WHERE card=c.id) slideCount,(SELECT folder FROM saved_items WHERE uid=" +
        id +
        " AND card=c.id) folder,(SELECT p.badge FROM preferences p WHERE p.uid=c.owner) badge,(SELECT x.handle FROM collaborators co JOIN users x ON co.uid=x.id WHERE co.card=c.id AND co.accepted=1 AND x.private=0 AND x.disabled=0 AND c.audience='public' AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=x.id AND dst=" +
        id +
        ") OR (dst=x.id AND src=" +
        id +
        ")))) coauthor,c.id,c.owner,c.domain,c.tech,c.topic,c.kind,c.difficulty,c.title,c.body,c.audience,c.status,c.rev,c.alt,c.created,(c.media IS NOT NULL) hasMedia,IF(c.audience='public' AND c.status='live' AND u.private=0,c.externalUrl,NULL) externalUrl,IF(c.owner=" +
        id +
        ",c.answer,'') answer,u.name,u.handle," +
        (me
          ? "(SELECT portrait FROM member_options WHERE uid=c.owner) portrait,EXISTS(SELECT 1 FROM preferences WHERE uid=c.owner AND avatar IS NOT NULL) photo,"
          : "") +
        "m.liked,m.saved,m.learned,m.due,(SELECT count(*) FROM marks WHERE card=c.id AND liked=1) likes " +
        join +
        "LEFT JOIN marks m ON m.card=c.id AND m.uid=? WHERE " +
        filters.join(" AND ") +
        " ORDER BY c.id DESC LIMIT 16",
      ...params,
    );
    const next = rows.length === 16 ? rows[15].id : 0;
    if (b.mode === "For you" && me) {
      const weak = await q(
        "SELECT subject FROM activity_log WHERE uid=? AND created>NOW()-INTERVAL 30 DAY GROUP BY subject HAVING AVG(points)<60 LIMIT 20",
        id,
      );
      const goals = await q(
        "SELECT spec FROM plans WHERE owner=? AND deadline>=CURRENT_DATE LIMIT 10",
        id,
      );
      for (const r of rows) {
        const reasons = [];
        if (r.tech && weak.some((x: any) => x.subject === r.tech))
          reasons.push("Needs practice");
        if (
          r.tech &&
          goals.some((x: any) =>
            JSON.stringify(x.spec).toLowerCase().includes(r.tech.toLowerCase()),
          )
        )
          reasons.push("Current plan");
        if (r.domain === me.domain) reasons.push("Your field");
        if (r.tech && me.interests.toLowerCase().includes(r.tech.toLowerCase()))
          reasons.push("Your interests");
        r.reason = reasons.join(" · ");
        r.priority =
          reasons.length +
          Number(reasons.includes("Needs practice")) -
          Number(r.learned || 0);
      }
      rows.sort((x: any, y: any) => y.priority - x.priority);
    }
    if (b.mode === "For you" && !b.id)
      rows.sort(
        (a: any, b: any) =>
          Number(b.kind === "Story") - Number(a.kind === "Story"),
      );
    return { cards: rows, next };
  }
  if (a === "write") {
    const p: Omit<z.infer<typeof cardSchema>, "status"> & { status: string } =
      cardSchema.parse(b);
    check(
      await one("SELECT id FROM domains WHERE active=1 AND id=?", p.domain),
    );
    if (p.status === "note" || p.status === "draft") p.audience = "me";
    check(p.status === "note" || f.posts, "Posting disabled");
    check(
      !me.private || p.audience !== "public",
      "Private accounts cannot publish publicly",
    );
    if (p.kind === "Poll") {
      const options = p.body.split("\n").map((x) => x.trim());
      check(
        options.length >= 2 &&
          options.length <= 6 &&
          new Set(options).size === options.length &&
          options.every((x) => x.length > 0 && x.length <= 140),
        "Use 2–6 unique choices, one per line.",
      );
    }
    if (
      f.approval &&
      p.audience === "public" &&
      p.status === "live" &&
      !["admin", "super", "moderator"].includes(me.role)
    )
      p.status = "pending";
    if (p.kind === "Video")
      check(
        f.video && /^[a-zA-Z0-9_-]{11}$/.test(p.body),
        "Video disabled or invalid YouTube ID",
      );
    if (p.kind === "Interview")
      check(p.answer.trim(), "Provide an example answer");
    const old = b.id
      ? await one(
          "SELECT * FROM cards WHERE id=? AND owner=? FOR UPDATE",
          num.parse(b.id),
          id,
        )
      : null;
    if (b.id)
      check(
        old &&
          old.rev === b.rev &&
          old.status !== "hidden" &&
          (old.status === "note") === (p.status === "note"),
        "Refresh before editing",
        409,
      );
    if (old?.kind === "Poll" && (old.body !== p.body || p.kind !== "Poll"))
      await q("DELETE FROM poll_votes WHERE card=?", old.id);
    if (
      old &&
      (p.body !== old.body || p.title !== old.title || p.audience !== "public")
    )
      await q("DELETE FROM collaborators WHERE card=?", old.id);
    let media = old?.media || null,
      url =
        p.audience === "public" && p.status === "live"
          ? old?.externalUrl || null
          : null;
    if (b.image || b.removeImage) {
      if (media) cleanup.push(media);
      media = url = null;
      if (b.image) {
        check(
          f.images && p.alt.trim() && typeof b.image === "string",
          "Images disabled or alt text missing",
        );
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
          "Image storage or daily allowance reached",
        );
        const r = await upload(
          b.image,
          !!(
            f.imgbb &&
            b.external === true &&
            p.status === "live" &&
            p.audience === "public" &&
            !me.private
          ),
        );
        await q(
          "INSERT INTO uploads(storageKey,uid,bytes) VALUES(?,?,?)",
          r.key,
          id,
          r.bytes,
        );
        media = r.key;
        url = r.url;
      }
    }
    const values = [
      p.domain,
      p.tech,
      p.topic,
      p.title,
      p.body,
      p.kind,
      p.answer,
      p.difficulty,
      p.audience,
      p.status,
      p.alt,
      media,
      url,
    ];
    const fields =
      "domain=?,tech=?,topic=?,title=?,body=?,kind=?,answer=?,difficulty=?,audience=?,status=?,alt=?,media=?,externalUrl=?";
    if (old && old.status === "note")
      await q(
        "INSERT INTO revisions(card,rev,title,body) VALUES(?,?,?,?)",
        old.id,
        old.rev,
        old.title,
        old.body,
      );
    if (old?.kind === "Story" || (p.kind === "Story" && old))
      check(old.kind === p.kind, "Stories cannot change format");
    if (old)
      await q(
        "UPDATE cards SET " + fields + ",rev=rev+1 WHERE id=?",
        ...values,
        old.id,
      );
    else
      return {
        id: (
          await q("INSERT INTO cards SET " + fields + ",owner=?", ...values, id)
        ).insertId,
        localOnly: !!b.external && !url,
      };
    return { id: old.id, localOnly: !!b.external && !url };
  }
  const card = await one(
    "SELECT c.*" + join + "WHERE c.id=? AND " + policy + " FOR UPDATE",
    num.parse(b.id),
  );
  check(card);
  if (a === "history") {
    check(card.owner === id);
    return {
      versions: await q(
        "SELECT rev,title,body FROM revisions WHERE card=? ORDER BY rev DESC LIMIT 20",
        card.id,
      ),
    };
  }
  if (a === "delete") {
    check(card.owner === id);
    for (const x of await q(
      "SELECT storageKey FROM slides WHERE card=?",
      card.id,
    ))
      cleanup.push(x.storageKey);
    await q("DELETE FROM cards WHERE id=?", card.id);
    if (card.media) cleanup.push(card.media);
    return {};
  }
  if (a === "report") {
    check(card.status === "live");
    await q(
      "INSERT INTO events(actor,action,target) VALUES(?,'report',?)",
      id,
      card.id,
    );
    return {};
  }
  if (a === "comments" || a === "comment") {
    check(f.comments && card.status === "live");
    if (a === "comment")
      await q(
        "INSERT INTO comments(uid,card,body) VALUES(?,?,?)",
        id,
        card.id,
        z.string().trim().min(1).max(600).parse(b.body),
      );
    return {
      comments: await q(
        "SELECT u.handle,t.body FROM comments t JOIN users u ON t.uid=u.id WHERE card=? AND disabled=0 AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=? AND dst=u.id) OR (dst=? AND src=u.id))) ORDER BY t.id DESC LIMIT 50",
        card.id,
        id,
        id,
      ),
    };
  }
  await q("INSERT IGNORE INTO marks(uid,card) VALUES(?,?)", id, card.id);
  if (["saved", "liked", "learned"].includes(a)) {
    if (
      a === "learned" &&
      !(
        await one(
          "SELECT learned FROM marks WHERE uid=? AND card=?",
          id,
          card.id,
        )
      ).learned
    )
      await q(
        "UPDATE marks SET due=COALESCE(due,CURRENT_DATE+INTERVAL 1 DAY) WHERE uid=? AND card=?",
        id,
        card.id,
      );
    await q(
      "UPDATE marks SET " + a + "=1-" + a + " WHERE uid=? AND card=?",
      id,
      card.id,
    );
    return {};
  }
  let result = {};
  if (a === "attempt") {
    check(f.practice && card.kind === "Interview");
    const answer = z.string().max(3000).parse(b.response);
    const words = Array.from(
      new Set<string>(card.answer.toLowerCase().match(/[a-z]{5,}/g) || []),
    );
    const missing = words.filter((w) => !answer.toLowerCase().includes(w));
    const score = words.length
      ? Math.round(100 * (1 - missing.length / words.length))
      : 0;
    await q(
      "INSERT INTO attempts(uid,card,response,score) VALUES(?,?,?,?)",
      id,
      card.id,
      answer,
      score,
    );
    if (
      score >= 60 &&
      card.owner !== id &&
      card.status === "live" &&
      card.audience === "public" &&
      (await one(
        "SELECT id FROM users WHERE id=? AND handle='studio'",
        card.owner,
      ))
    )
      await q(
        "INSERT IGNORE INTO rewards VALUES(?,?,CURRENT_DATE)",
        id,
        card.id,
      );
    await q(
      "INSERT INTO activity_log(uid,subject,kind,points) VALUES(?,?,'interview',?)",
      id,
      card.tech || "General",
      score,
    );
    result = { model: card.answer, missing, score };
    b.success = score >= 60;
  } else check(a === "review");
  const current = await one(
    "SELECT intervalDays FROM marks WHERE uid=? AND card=?",
    id,
    card.id,
  );
  const n = interval(current.intervalDays, b.success === true);
  await q(
    "UPDATE marks SET intervalDays=?,due=DATE_ADD(CURRENT_DATE,INTERVAL ? DAY) WHERE uid=? AND card=?",
    n,
    n,
    id,
    card.id,
  );
  return result;
}
export const discard = (key: string) =>
  unlink(location(key)).catch(() => console.warn("media_cleanup_pending"));
