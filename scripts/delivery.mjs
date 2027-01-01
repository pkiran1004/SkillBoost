import nodemailer from "nodemailer";
export async function deliver(email, { subject, text, html }) {
  const { BREVO_API_KEY, SMTP_URL, MAIL_FROM } = process.env;
  if (!MAIL_FROM || (!BREVO_API_KEY && !SMTP_URL))
    throw Error("Missing mail config");
  if (BREVO_API_KEY) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "api-key": BREVO_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: "SkillBoost", email: MAIL_FROM },
        to: [{ email }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });
    if (!response.ok) throw Error();
  } else {
    await nodemailer
      .createTransport({
        url: SMTP_URL,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      })
      .sendMail({
        from: { name: "SkillBoost", address: MAIL_FROM },
        to: email,
        subject,
        text,
        html,
      });
  }
}
export function bulletin(kind, title, body) {
  const url = new URL("/privacy", process.env.APP_URL).href;
  const label = kind === "reminder" ? "Study reminder" : "Community update";
  const escape = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  return {
    subject: "SkillBoost | " + label + " · " + title,
    text: [
      "SkillBoost",
      label,
      title,
      body,
      "Manage email preferences or unsubscribe: " + url,
    ].join("\n\n"),
    html: `<div style="max-width:540px;margin:auto;font:16px/1.6 Arial;color:#162441;border:1px solid #ddd;border-radius:16px;overflow:hidden"><div style="background:#102744;color:white;padding:20px;font-size:22px">Skill<strong style="color:#57e8c6">Boost</strong></div><div style="padding:24px"><small>${label}</small><h2>${escape(title)}</h2><p style="white-space:pre-wrap">${escape(body)}</p><a href="${escape(url)}">Manage reminders or unsubscribe</a></div></div>`,
  };
}
