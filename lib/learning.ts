import { z } from "zod";
import { check, type DB, visible, join } from "./db";
import { quizFrom, streak } from "./study";
import { challenges } from "./challenges";
import { interval } from "./planner";
import { randomInt } from "node:crypto";
const key = z.number().int().positive();
const parse = (s: any) => (typeof s === "string" ? JSON.parse(s) : s);
export async function logStudy(
  db: DB,
  uid: number,
  tech: string,
  kind: string,
  points: number,
) {
  await db.q(
    "INSERT INTO activity_log(uid,subject,kind,points) VALUES(?,?,?,?)",
    uid,
    tech || "General",
    kind,
    points,
  );
}
export async function learning(db: DB, a: string, b: any, me: any, flags: any) {
  const { one, q } = db,
    id = me.id;
  if (a === "organize") {
    const row = await one(
      "SELECT c.*" + join + " WHERE c.id=? AND " + visible(id),
      key.parse(b.id),
    );
    check(row);
    const folder = z.string().trim().max(64).parse(b.folder);
    if (folder) {
      await q(
        "INSERT INTO saved_items VALUES(?,?,?) ON DUPLICATE KEY UPDATE folder=VALUES(folder)",
        id,
        row.id,
        folder,
      );
      if (row.status !== "note")
        await q(
          "INSERT INTO marks(uid,card,saved) VALUES(?,?,1) ON DUPLICATE KEY UPDATE saved=1",
          id,
          row.id,
        );
    } else
      await q("DELETE FROM saved_items WHERE uid=? AND card=?", id, row.id);
    return {};
  }
  if (a === "draft") {
    const slot = z
      .string()
      .regex(/^(new|note|card-\d+)$/)
      .parse(b.slot);
    if (b.clear) await q("DELETE FROM drafts WHERE uid=? AND slot=?", id, slot);
    else if (b.data) {
      const payload = z
        .object({
          title: z.string().max(160),
          body: z.string().max(12000),
          tech: z.string().max(80),
          topic: z.string().max(80),
          domain: key,
          rev: z.number().int().optional(),
        })
        .parse(b.data);
      await q(
        "INSERT INTO drafts(uid,slot,payload) VALUES(?,?,?) ON DUPLICATE KEY UPDATE payload=VALUES(payload)",
        id,
        slot,
        JSON.stringify(payload),
      );
    } else
      return {
        draft: parse(
          (
            await one(
              "SELECT payload FROM drafts WHERE uid=? AND slot=?",
              id,
              slot,
            )
          )?.payload,
        ),
      };
    return {};
  }
  if (a === "quizBuild") {
    check(flags.practice);
    const chunks = z
      .array(
        z.object({
          title: z.string().max(160),
          body: z.string().min(1).max(12000),
        }),
      )
      .min(1)
      .max(40)
      .parse(b.chunks);
    let count = 0;
    for (const c of chunks) {
      const r = quizFrom(c.body);
      if (!r) continue;
      await q(
        "INSERT INTO private_quiz(uid,tech,prompt,choices,solution,source,due) VALUES(?,?,?,?,?,?,CURRENT_DATE)",
        id,
        z
          .string()
          .max(80)
          .parse(b.tech || "General"),
        r.prompt,
        JSON.stringify(r.choices),
        r.solution,
        c.title,
      );
      count++;
    }
    check(count, "Choose longer passages with at least two distinct terms.");
    return { count };
  }
  if (a === "quizAnswer") {
    check(flags.practice);
    const item = await one(
      "SELECT * FROM private_quiz WHERE uid=? AND id=? AND due<=CURRENT_DATE FOR UPDATE",
      id,
      key.parse(b.id),
    );
    check(item, "Refresh your quiz queue.");
    const correct = item.solution === b.choice;
    const days = interval(item.daysGap, correct);
    await q(
      "UPDATE private_quiz SET daysGap=?,due=CURRENT_DATE+INTERVAL ? DAY,missed=? WHERE id=?",
      days,
      days,
      !correct,
      item.id,
    );
    await logStudy(db, id, item.tech, "private quiz", correct ? 100 : 0);
    return { correct, solution: item.solution, days };
  }
  const { weekId, today } = await one(
    "SELECT YEARWEEK(CURRENT_DATE,3) weekId,CURRENT_DATE today",
  );
  if (a === "challengeAnswer") {
    check(flags.practice);
    const index = z
      .number()
      .int()
      .min(0)
      .max(challenges.length - 1)
      .parse(b.index);
    const [tech, , answer] = challenges[index];
    const correct = b.choice === answer;
    const res = await q(
      "INSERT IGNORE INTO challenge_results VALUES(?,?,?,?,?)",
      id,
      index,
      weekId,
      tech,
      correct ? 10 : 0,
    );
    check(res.affectedRows, "Already attempted this week.");
    await logStudy(db, id, tech, "challenge", correct ? 100 : 0);
    return { correct, solution: answer };
  }
  check(a === "dashboard");
  const dates = await q(
    "SELECT DATE(created) day,COUNT(*) total,ROUND(AVG(points)) score FROM activity_log WHERE uid=? GROUP BY DATE(created) ORDER BY day DESC LIMIT 366",
    id,
  );
  const count = streak(
    dates.map((x: any) => x.day),
    today,
  );
  const attempts = await q(
    "SELECT a.id,a.card,c.tech,c.title,a.score,a.created FROM attempts a JOIN cards c ON a.card=c.id JOIN users u ON u.id=c.owner WHERE a.uid=? AND a.score<60 AND " +
      visible(id) +
      " ORDER BY a.id DESC LIMIT 30",
    id,
  );
  const answered = (await q(
    "SELECT question,score FROM challenge_results WHERE uid=? AND weekId=?",
    id,
    weekId,
  )) as { question: number; score: number }[];
  const puzzles = challenges.flatMap(([tech, prompt, ...choices], index) => {
    if (answered.some((r) => r.question === index)) return [];
    for (let i = choices.length - 1; i > 0; i--) {
      const n = randomInt(i + 1);
      [choices[i], choices[n]] = [choices[n], choices[i]];
    }
    return [{ tech, prompt, choices, index }];
  });
  const quizzes = await q(
    "SELECT id,prompt,choices,tech,source,missed FROM private_quiz WHERE uid=? AND due<=CURRENT_DATE ORDER BY missed DESC,due,id LIMIT 60",
    id,
  );
  return {
    today,
    dates,
    streak: count,
    attempts,
    quizzes: quizzes.map((x: any) => ({ ...x, choices: parse(x.choices) })),
    puzzles,
    weekId,
    points: answered.reduce((n, x) => n + x.score, 0),
    answered: answered.length,
    mastery: await q(
      "SELECT subject,COUNT(*) total,ROUND(AVG(points)) score FROM activity_log WHERE uid=? AND created>=CURRENT_DATE-INTERVAL 29 DAY GROUP BY subject ORDER BY score LIMIT 30",
      id,
    ),
    months: await q(
      "SELECT DATE_FORMAT(created,'%Y-%m') period,COUNT(*) total,ROUND(AVG(points)) score FROM activity_log WHERE uid=? GROUP BY period ORDER BY period DESC LIMIT 12",
      id,
    ),
    ranks: await q(
      "SELECT u.handle,r.tech,CAST(SUM(r.score) AS SIGNED) points FROM challenge_results r JOIN users u ON u.id=r.uid JOIN preferences p ON p.uid=u.id WHERE u.private=0 AND u.disabled=0 AND p.ranked=1 AND r.weekId=? AND NOT EXISTS(SELECT 1 FROM links WHERE state='blocked' AND ((src=? AND dst=u.id) OR (dst=? AND src=u.id))) GROUP BY u.handle,r.tech ORDER BY points DESC,u.handle LIMIT 120",
      weekId,
      id,
      id,
    ),
    analytics: await q(
      "SELECT c.title,c.id,(SELECT COUNT(*) FROM marks WHERE card=c.id AND liked=1) likes,(SELECT COUNT(*) FROM marks WHERE card=c.id AND saved=1) saves,(SELECT COUNT(*) FROM comments WHERE card=c.id) comments FROM cards c WHERE c.owner=? AND status='live' ORDER BY c.id DESC LIMIT 40",
      id,
    ),
  };
}
