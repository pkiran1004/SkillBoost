import { z } from "zod";
import nodemailer from "nodemailer";
import { check, hash, token, secret, matches, type DB } from "./db";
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
  async function send(uid: number, email: string, purpose: string) {
    check(
      process.env.SMTP_URL && process.env.MAIL_FROM,
      "Email delivery is not configured.",
    );
    const code = token();
    await q(
      "INSERT INTO sessions VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 15 MINUTE))",
      hash(code),
      uid,
      purpose,
    );
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({
      from: process.env.MAIL_FROM,
      to: email,
      subject: "SkillBoost " + purpose,
      text:
        "Enter this single-use code within 15 minutes in SkillBoost. Never share it.\n" +
        code,
    });
  }
  if (a === "logout") {
    await q("DELETE FROM sessions WHERE token=?", sid);
    return { cookie: "" };
  }
  if (a === "code") {
    const row = await one(
      "SELECT s.* FROM sessions s JOIN users u ON u.id=s.uid WHERE token=? AND expires>NOW() AND purpose!='login' AND u.disabled=0 FOR UPDATE",
      hash(z.string().length(64).parse(b.code)),
    );
    check(row, "Invalid or expired code");
    await q("DELETE FROM sessions WHERE token=?", row.token);
    if (row.purpose === "reset") {
      await q(
        "UPDATE users SET secret=? WHERE id=?",
        await secret(password.parse(b.password)),
        row.uid,
      );
      await q("DELETE FROM sessions WHERE uid=?", row.uid);
      return { message: "Password updated. Sign in again." };
    }
    if (row.purpose === "verify") {
      await q("UPDATE users SET verified=1 WHERE id=?", row.uid);
      return { message: "Verified. Sign in now." };
    }
    return login(db, row.uid);
  }
  const email = z.email().max(254).toLowerCase().parse(b.email);
  const verify = process.env.REQUIRE_VERIFICATION !== "0";
  if (a === "register") {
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
      await secret(password.parse(b.password)),
      p.category,
      p.domain,
      p.private,
      p.bio,
      p.interests,
    );
    if (!verify) return login(db, r.insertId);
    await send(r.insertId, email, "verify");
    return { challenge: true };
  }
  const u = await one(
    "SELECT * FROM users WHERE email=? AND disabled=0",
    email,
  );
  if (a === "reset") {
    if (u) await send(u.id, email, "reset");
    return { challenge: true };
  }
  check(
    (await matches(password.parse(b.password), u?.secret || "invalid")) && u,
    "Check your sign-in details",
  );
  if (
    (verify && !u.verified) ||
    (await one("SELECT mfa FROM preferences WHERE uid=?", u.id))?.mfa ||
    ["admin", "super", "moderator"].includes(u.role)
  ) {
    await send(u.id, email, u.verified ? "second" : "verify");
    return { challenge: true };
  }
  return login(db, u.id);
}
