import { z } from "zod";
import { randomInt } from "node:crypto";
import { sendCode, type Purpose } from "./mail";
import {
  requiresVerification,
  check,
  hash,
  token,
  secret,
  matches,
  type DB,
} from "./db";
export const profile = z.object({
  name: z.string().trim().min(1).max(70),
  private: z.boolean(),
  category: z.enum([
    "Student",
    "Fresher",
    "Working Professional",
    "Career Switcher",
    "Educator",
    "Other",
  ]),
  domain: z.number().int().positive(),
  bio: z.string().max(600).default(""),
  interests: z.string().max(250).default(""),
});
export const handle = z
  .string()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,32}$/);
export async function login({ q, one, agent }: DB, uid: number) {
  const cookie = token();
  await q(
    "INSERT INTO sessions VALUES(?,?,'login',DATE_ADD(NOW(),INTERVAL 7 DAY))",
    hash(cookie),
    uid,
  );
  const known = await one(
    "SELECT d.id FROM devices d JOIN sessions s ON s.token=d.credential WHERE s.uid=? AND d.label=? LIMIT 1",
    uid,
    agent,
  );
  await q(
    "INSERT INTO devices(credential,label) VALUES(?,?)",
    hash(cookie),
    agent,
  );
  await q(
    "INSERT INTO events(actor,action) VALUES(?,?)",
    uid,
    known ? "sign-in" : "new device",
  );
  return { cookie };
}

export async function auth(db: DB, a: string, b: any, flags: any) {
  const { q, one, sid } = db;
  const password = z.string().min(12).max(128);
  const emailSchema = z.email().max(254).toLowerCase();
  async function send(uid: number, email: string, purpose: Purpose) {
    const challengeId = token();
    const code = randomInt(1000000).toString().padStart(6, "0");
    await q("DELETE FROM sessions WHERE uid=? AND purpose=?", uid, purpose);
    await q(
      "INSERT INTO sessions VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE))",
      hash(challengeId + ":" + code),
      uid,
      purpose,
    );
    await sendCode(email, purpose, code);
    return { challenge: true, challengeId };
  }
  if (a === "logout") {
    await q("DELETE FROM sessions WHERE token=?", sid);
    return { cookie: "" };
  }
  if (a === "code") {
    const row = await one(
      "SELECT s.* FROM sessions s JOIN users u ON u.id=s.uid WHERE token=? AND expires>NOW() AND purpose!='login' AND u.disabled=0 FOR UPDATE",
      hash(
        z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(b.challengeId) +
          ":" +
          z
            .string()
            .regex(/^[0-9]{6}$/)
            .parse(b.code),
      ),
    );
    check(row, "Invalid or expired code");
    await q("DELETE FROM sessions WHERE token=?", row.token);
    if (row.purpose === "reset") {
      await q(
        "UPDATE users SET verified=1,secret=? WHERE id=?",
        await secret(password.parse(b.password)),
        row.uid,
      );
      await q("DELETE FROM sessions WHERE uid=?", row.uid);
      return { message: "Password updated. Sign in again." };
    }
    if (row.purpose === "verify") {
      await q("UPDATE users SET verified=1 WHERE id=?", row.uid);
    } else if (row.purpose === "otp") {
      check(
        await one(
          "SELECT u.id FROM users u LEFT JOIN preferences p ON p.uid=u.id WHERE u.id=? AND u.role='learner' AND u.verified=1 AND COALESCE(p.mfa,0)=0",
          row.uid,
        ),
      );
    } else check(row.purpose === "second");

    return login(db, row.uid);
  }
  const google = a === "googleRegister";
  const pending = google
    ? await one(
        "SELECT * FROM google_signup WHERE ticket=? AND expires>NOW() FOR UPDATE",
        hash(b.ticket),
      )
    : null;
  if (google)
    check(
      process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        pending,
      "Google registration expired. Start again.",
    );
  const email = emailSchema.parse(google ? pending.email : b.email);
  const verify = requiresVerification();
  if (a === "register" || google) {
    check(
      flags.registration && b.consent === true,
      "Registration closed or consent missing",
    );
    const p = profile.parse(b);
    check(
      await one("SELECT id FROM domains WHERE id=? AND active=1", p.domain),
    );
    const r = await q(
      "INSERT INTO users(handle,name,email,secret,category,domain,private,bio,interests) VALUES(?,?,?,?,?,?,?,?,?)",
      handle.parse(b.handle),
      p.name,
      email,
      google ? null : await secret(password.parse(b.password)),
      p.category,
      p.domain,
      p.private,
      p.bio,
      p.interests,
    );
    await q(
      "INSERT INTO member_options(uid,portrait) VALUES(?,?)",
      r.insertId,
      z
        .enum(["initials", "man", "woman", "person"])
        .default("person")
        .parse(b.portrait),
    );
    if (google) {
      await q(
        "INSERT INTO identities VALUES(?,?)",
        r.insertId,
        pending.subject,
      );
      await q("UPDATE users SET verified=1 WHERE id=?", r.insertId);
      await q("DELETE FROM google_signup WHERE ticket=?", pending.ticket);
      return login(db, r.insertId);
    }
    if (!verify) return login(db, r.insertId);
    return send(r.insertId, email, "verify");
  }
  const u = await one(
    "SELECT * FROM users WHERE email=? AND disabled=0 FOR UPDATE",
    email,
  );
  const protectedLogin =
    u &&
    (u.role !== "learner" ||
      (await one("SELECT mfa FROM preferences WHERE uid=?", u.id))?.mfa);
  if (a === "reset" || a === "otp") {
    if (u && (a === "reset" || (u.verified && !protectedLogin)))
      return send(u.id, email, a);
    return { challenge: true, challengeId: token() };
  }
  check(
    (await matches(password.parse(b.password), u?.secret || "invalid")) && u,
    "Check your sign-in details",
  );
  if (!u.verified && (verify || protectedLogin))
    return send(u.id, email, "verify");
  if (protectedLogin) return send(u.id, email, "second");
  return login(db, u.id);
}
