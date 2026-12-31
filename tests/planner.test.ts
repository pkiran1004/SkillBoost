import { it, expect } from "vitest";
import { schedule, interval, progress } from "../lib/planner";
const data = {
  start: "2027-01-01",
  deadline: "2027-01-15",
  level: "Intermediate" as const,
  weekday: 60,
  weekend: 0,
  topics: "Linux,Docker,Kubernetes",
  interview: true,
};
it("respects daily capacity, rest days and topic order", () => {
  const r = schedule(data);
  expect(r.ok).toBe(true);
  expect(r.tasks[0].label).toContain("Linux");
  expect(r.tasks.at(-1)?.label).toContain("missed");
  for (const t of r.tasks) {
    expect([0, 6]).not.toContain(new Date(t.day).getUTCDay());
    expect(
      r.tasks.filter((x) => x.day === t.day).reduce((n, v) => n + v.minutes, 0),
    ).toBeLessThanOrEqual(60);
  }
});
it("rejects infeasible plans", () =>
  expect(schedule({ ...data, deadline: data.start }).ok).toBe(false));
it("preserves completed work on reschedule", () => {
  const r = schedule(data);
  r.tasks[0].done = true;
  const next = schedule({ ...data, start: "2027-01-04" }, r.tasks);
  expect(next.tasks[0]).toEqual(r.tasks[0]);
  expect(progress(next.tasks)).toBe(progress(r.tasks));
});
it("returns mistakes for same-day review and caps long intervals", () => {
  expect(interval(50, true)).toBe(90);
  expect(interval(8, false)).toBe(0);
  expect(interval(0, true)).toBe(1);
});
it("splits a long assignment without losing minutes", () => {
  const r = schedule({ ...data, weekday: 45, deadline: "2027-02-01" });
  expect(r.tasks.reduce((n, v) => n + v.minutes, 0)).toBe(r.required);
});
