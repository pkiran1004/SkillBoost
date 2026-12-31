import { z } from "zod";
import { type DB, check } from "./db";
export async function summarize(
  { one, q }: DB,
  b: any,
  id: number,
  flags: any,
) {
  const text = z.string().min(1).max(5000).parse(b.body);
  const provider = z.enum(["groq", "gemini", "openrouter"]).parse(b.provider);
  const endpoints = {
    groq: "https://api.groq.com/openai/v1",
    gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
    openrouter: "https://openrouter.ai/api/v1",
  };
  const model = (process.env.APPROVED_FREE_MODELS || "")
    .split(",")
    .find((s) => s.startsWith(provider + "="))
    ?.split("=")[1];
  const key = process.env[provider.toUpperCase() + "_KEY"];
  const fallback = {
    summary: text
      .split(/(?<=[.!?])\s+/)
      .slice(0, 2)
      .join(" ")
      .slice(0, 500),
    source: "Local excerpt",
  };
  if (
    !flags[provider] ||
    !key ||
    !model ||
    b.consent !== true ||
    (provider === "openrouter" && !model.endsWith(":free"))
  )
    return fallback;
  const bucket = "ai-" + new Date().toISOString().slice(0, 10);
  await q(
    "INSERT INTO limits_store VALUES(?,1,NOW()+INTERVAL 2 DAY) ON DUPLICATE KEY UPDATE hits=hits+1",
    bucket,
  );
  if (
    (await one("SELECT hits FROM limits_store WHERE bucket=?", bucket)).hits >
      50 ||
    (
      await one(
        "SELECT COUNT(*) n FROM events WHERE actor=? AND action LIKE 'ai:%' AND created>NOW()-INTERVAL 1 DAY",
        id,
      )
    ).n >= 5
  )
    return fallback;
  await q("INSERT INTO events(actor,action) VALUES(?,?)", id, "ai:" + provider);
  try {
    const res = await fetch(endpoints[provider] + "/chat/completions", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6500),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 250,
        messages: [
          {
            role: "system",
            content: b.level
              ? "Explain this lesson at " +
                z
                  .enum(["Beginner", "Intermediate", "Experienced"])
                  .parse(b.level) +
                " level. Include an example and one practice question."
              : "Summarize the lesson in three clear sentences.",
          },
          { role: "user", content: text },
        ],
      }),
    });
    if (res.ok)
      return {
        summary: z
          .string()
          .max(3000)
          .parse((await res.json()).choices[0].message.content),
        source: provider,
      };
  } catch {}
  return fallback;
}
