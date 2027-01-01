import { deliver } from "../scripts/delivery.mjs";
import { check } from "./db";

const titles = {
  verify: "Verify your email",
  second: "Confirm your sign-in",
  otp: "Sign in to SkillBoost",
  reset: "Reset your password",
};
export type Purpose = keyof typeof titles;

export function mailReady() {
  return Boolean(
    process.env.MAIL_FROM &&
    (process.env.BREVO_API_KEY || process.env.SMTP_URL),
  );
}

export function template(purpose: Purpose, code: string) {
  const title = titles[purpose];
  const warning =
    "This code expires in 10 minutes. Never share it. If you did not request it, ignore this email.";
  return {
    subject: "SkillBoost | " + title,
    text: "SkillBoost\n" + title + "\n\n" + code + "\n\n" + warning,
    html: `<!doctype html><html lang="en"><body style="background:#eff5fa;padding:24px 8px;font-family:Arial,sans-serif;color:#122844">
    <div style="max-width:480px;margin:auto;background:white;border-radius:16px;overflow:hidden">
    <div style="padding:22px 26px;background:#102744;color:white;font-size:24px;font-weight:bold">Skill<span style="color:#57e8c6">Boost</span></div>
    <div style="padding:26px"><h1 style="font-size:22px;margin-top:0">${title}</h1>
    <p>Enter this one-time code in the SkillBoost window where you requested it.</p>
    <div style="padding:18px 4px;background:#e5f9f5;text-align:center;border-radius:12px;font:bold 30px monospace;letter-spacing:5px">${code}</div>
    <p style="font-size:14px;line-height:1.6;color:#455773">${warning}</p>
    <hr style="border:0;border-top:1px solid #dce6ee"><p style="font-size:12px">SkillBoost · Account security</p></div></div></body></html>`,
  };
}

export async function sendCode(email: string, purpose: Purpose, code: string) {
  check(mailReady(), "Email delivery is not configured.", 503);
  try {
    await deliver(email, template(purpose, code));
  } catch {
    check(false, "Email could not be sent. Please try later.", 503);
  }
}
