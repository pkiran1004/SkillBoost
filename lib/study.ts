const stop = new Set(
  "there their these those about should where under while through after before would could using into have which will been with from when that this each other than your more also only without then over first such does".split(
    " ",
  ),
);
export function keywords(text: string) {
  const words =
    text.toLowerCase().match(/[\p{L}][\p{L}\p{M}\d+#.-]{2,}/gu) || [];
  const freq = new Map<string, number>();
  for (let w of words) {
    w = w.replace(/[.-]+$/, "");
    if (w.length >= 3 && !stop.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
  }
  return Array.from(freq.keys()).sort(
    (a, b) => freq.get(b)! - freq.get(a)! || b.length - a.length,
  );
}
export function keySentences(text: string, limit = 3) {
  const keys = keywords(text).slice(0, 10);
  return text
    .split(/(?<=[.!?।])\s+|\n+/)
    .filter((s) => s.trim())
    .map((s, i) => ({
      s,
      i,
      score: keys.filter((k) => s.toLowerCase().includes(k)).length,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s.trim());
}
export function quizFrom(text: string) {
  const keys = keywords(text).filter((w) => w.length <= 60);
  for (const s of keySentences(text, 8)) {
    const answer = keys.find((w) => s.toLowerCase().includes(w));
    if (!answer) continue;
    const options = [answer, ...keys.filter((w) => w !== answer).slice(0, 3)];
    if (options.length < 2) continue;
    const mask = answer.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
    const prompt = s.replace(new RegExp(mask, "gi"), "____");
    if (prompt.includes("____") && prompt.length > 9)
      return { prompt, choices: options.sort(), solution: answer };
  }
  return null;
}
export function gaps(resume: string, description: string, skills: string[]) {
  const known = resume.toLowerCase(),
    desc = description.toLowerCase();
  const target = [
    ...new Set(
      skills
        .map((t) => t.trim())
        .filter((t) => t && desc.includes(t.toLowerCase())),
    ),
  ];
  return {
    target,
    missing: target.filter((t) => !known.includes(t.toLowerCase())),
    matched: target.filter((t) => known.includes(t.toLowerCase())),
  };
}
export function streak(dates: string[], today: string) {
  const set = new Set(dates);
  let day = Date.parse(today),
    n = 0;
  const date = () => new Date(day).toISOString().slice(0, 10);
  if (!set.has(date())) day -= 86400000;
  while (set.has(date())) {
    n++;
    day -= 86400000;
  }
  return n;
}
