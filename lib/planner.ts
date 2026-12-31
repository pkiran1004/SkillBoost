import { z } from "zod";
export const spec = z.object({
  start: z.iso.date(),
  deadline: z.iso.date(),
  weekday: z.number().int().min(0).max(720),
  weekend: z.number().int().min(0).max(720),
  topics: z.string().min(1).max(500),
  level: z.enum(["Beginner", "Intermediate", "Advanced"]),
  interview: z.boolean(),
});
export type Task = {
  day: string;
  label: string;
  minutes: number;
  done: boolean;
};
export function schedule(s: z.infer<typeof spec>, existing?: Task[]) {
  const topics = s.topics
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const unit = { Beginner: 60, Intermediate: 40, Advanced: 25 }[s.level];
  const queue = existing
    ? existing.filter((t) => !t.done).map((t) => ({ ...t }))
    : topics.flatMap((t) =>
        [
          "Explain with an example",
          "Build and test a small project",
          "Recall without notes",
        ].map((a, i) => ({
          label: a + " · " + t,
          minutes: [unit, 2 * unit, 20][i],
          done: false,
          day: "",
        })),
      );
  if (s.interview && !existing)
    queue.push(
      { label: "Timed mock interview", minutes: 30, done: false, day: "" },
      { label: "Review missed questions", minutes: 30, done: false, day: "" },
    );
  const tasks = existing?.filter((t) => t.done) ?? [];
  const start = Date.parse(s.start),
    end = Date.parse(s.deadline);
  if (
    !topics.length ||
    topics.length > 30 ||
    end < start ||
    end - start > 730 * 86400000
  )
    throw Error("Choose 1–30 topics and a date range of up to two years.");
  let available = 0;
  const required = queue.reduce((n, t) => n + t.minutes, 0);
  for (let d = start; d <= end; d += 86400000) {
    const date = new Date(d),
      day = date.toISOString().slice(0, 10);
    let left = Math.max(
      0,
      ([0, 6].includes(date.getUTCDay()) ? s.weekend : s.weekday) -
        tasks.filter((t) => t.day === day).reduce((a, b) => a + b.minutes, 0),
    );
    available += left;
    while (left && queue.length) {
      const t = queue[0],
        minutes = Math.min(left, t.minutes);
      tasks.push({ ...t, day, minutes });
      left -= minutes;
      t.minutes -= minutes;
      if (!t.minutes) queue.shift();
    }
  }
  return { required, available, tasks, ok: !queue.length };
}
export function progress(tasks: Task[]) {
  return Math.round(
    (100 * tasks.reduce((n, t) => n + (t.done ? t.minutes : 0), 0)) /
      (tasks.reduce((n, t) => n + t.minutes, 0) || 1),
  );
}
export function interval(days: number, success: boolean) {
  return success ? Math.min(90, days ? days * 2 : 1) : 0;
}
