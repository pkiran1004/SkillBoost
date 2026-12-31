import { it, expect } from "vitest";
import { quizFrom, gaps, streak, keySentences } from "../lib/study";
import { seal, open } from "../lib/vault";
import { randomBytes } from "node:crypto";
it("uses real source terms and hides the answer in recall prompts", () => {
  const text =
    "Containers package code and dependencies. Containers support reproducible builds.";
  const quiz = quizFrom(text)!;
  expect(quiz.prompt).toContain("____");
  expect(quiz.choices).toContain(quiz.solution);
  expect(text.toLowerCase()).toContain(quiz.solution);
  expect(keySentences(text, 1)).toHaveLength(1);
  expect(quizFrom("   ")).toBeNull();
});
it("computes skill gaps from the selected taxonomy", () => {
  expect(
    gaps("AWS and Linux", "Need AWS, Kubernetes, SQL", [
      "Linux",
      "AWS",
      "Kubernetes",
      "SQL",
    ]).missing,
  ).toEqual(["Kubernetes", "SQL"]);
});
it("allows study yesterday to maintain a streak", () => {
  expect(streak(["2026-01-31", "2026-01-30", "2026-01-28"], "2026-02-01")).toBe(
    2,
  );
});
it("protects the contents of stored messages and checks recipient binding", () => {
  const old = process.env.SB_DATA_KEY;
  try {
    process.env.SB_DATA_KEY = randomBytes(32).toString("hex");
    const encrypted = seal("Study meetup", "1-2");
    expect(encrypted).not.toContain("meetup");
    expect(open(encrypted, "1-2")).toBe("Study meetup");
    expect(() => open(encrypted, "1-3")).toThrow();
  } finally {
    if (old) process.env.SB_DATA_KEY = old;
    else delete process.env.SB_DATA_KEY;
  }
});
