"use client";
import { useEffect, useState } from "react";
import { api, Row, notice, saveFile } from "./shared";
import { extract } from "../lib/extract";
import { gaps, keySentences, keywords, quizFrom } from "../lib/study";
import { schedule, spec } from "../lib/planner";
export const call = async (a: string, b: Row = {}) => {
  try {
    return await api(a, b);
  } catch (e: any) {
    notice(e.message);
    return null;
  }
};
export function DocumentTools({
  cards,
  tech,
  ctx,
}: {
  cards: Row[];
  tech: string;
  ctx: Row;
}) {
  const [question, ask] = useState(""),
    [mode, change] = useState("Summary"),
    [i, index] = useState(0),
    [reveal, flip] = useState(false);
  const words = keywords(question);
  const selected = cards.filter((c) => c.selected);
  const ranked: Row[] = selected
    .map((c) => ({
      ...c,
      n: words.filter((w) => c.body.toLowerCase().includes(w)).length,
    }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n);
  const c = selected[i] || selected[0];
  const quiz = c && quizFrom(c.body);
  return (
    <details className="tool">
      <summary>Study from selected pages</summary>
      <div className="stack">
        <div className="tabs">
          {["Summary", "Flashcards", "Ask PDF", "Interview"].map((x) => (
            <button
              className={mode === x ? "chosen" : ""}
              key={x}
              onClick={() => {
                change(x);
                flip(false);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        {!c ? (
          "Select at least one card."
        ) : mode === "Ask PDF" ? (
          <>
            <input
              aria-label="Question about document"
              value={question}
              placeholder="Which pages mention readiness probes?"
              onChange={(e) => ask(e.target.value)}
            />
            <small>
              Matching passages from selected pages, ranked by shared terms.
            </small>
            {question && !ranked.length && "No match. Try another term."}
            {ranked.slice(0, 4).map((r) => (
              <div key={r.title}>
                <b>{r.title}</b>
                <p>{r.body}</p>
              </div>
            ))}
          </>
        ) : mode === "Summary" ? (
          selected.slice(0, 10).map((r, n) => (
            <div key={n}>
              <b>{r.title}</b>
              <p>{keySentences(r.body, 1)}</p>
            </div>
          ))
        ) : (
          <>
            <small>{c.title}</small>
            <h3>
              {mode === "Interview"
                ? "Explain " +
                  keywords(c.body).slice(0, 2).join(" and ") +
                  " using a work example. What would you measure to verify it?"
                : quiz?.prompt || c.title}
            </h3>
            {reveal && <p>{c.body}</p>}
            <div className="actions">
              <button className="soft" onClick={() => flip(!reveal)}>
                {reveal ? "Hide" : "Reveal source"}
              </button>
              <button
                onClick={() => {
                  index((i + 1) % selected.length);
                  flip(false);
                }}
              >
                Next
              </button>
            </div>
          </>
        )}
        {ctx.flags.practice && (
          <button
            disabled={!selected.length}
            className="primary"
            onClick={async () => {
              const r = await call("quizBuild", { tech, chunks: selected });
              if (r) {
                notice(r.count + " private questions saved");
                ctx.go("/learning/quiz");
              }
            }}
          >
            Create private quiz
          </button>
        )}
        <small>
          Uses your selected text locally. Quiz questions are saved separately
          from your cards.
        </small>
      </div>
    </details>
  );
}
export function Learning({ ctx: c, tab }: { ctx: Row; tab: string }) {
  const [data, put] = useState<Row>(),
    [result, set] = useState<Row>(),
    [busy, wait] = useState(false),
    [filter, choose] = useState(""),
    [time, tick] = useState(600),
    [running, start] = useState(false);
  useEffect(() => {
    call("dashboard").then(put);
  }, []);
  useEffect(() => {
    if (!running || time <= 0) return;
    const t = setTimeout(() => tick(time - 1), 1000);
    return () => clearTimeout(t);
  }, [running, time]);
  if (!data) return <div className="skeleton" />;
  const day = data.dates.find((x: Row) => x.day === data.today);
  const privateMode = tab === "quiz";
  const list = (privateMode ? data.quizzes : data.puzzles).filter(
    (x: Row) => !filter || x.tech === filter,
  );
  const item = list[0],
    topics = Array.from(
      new Set<string>(
        (privateMode ? data.quizzes : data.puzzles).map((x: Row) => x.tech),
      ),
    );
  const today =
    c.plans?.flatMap((p: Row) =>
      p.tasks.filter((t: Row) => t.day <= data.today && !t.done),
    ) || [];
  const go = c.go;
  return (
    <div className="stack">
      <section className="panel stack">
        <div className="row">
          <h2>My learning</h2>
          <span className="badge soft">{data.streak} day streak</span>
        </div>
        <div className="stats">
          <div>
            <b>{day?.total || 0}</b>Today
          </div>
          <div>
            <b>{data.points}</b>Weekly points
          </div>
          <div>
            <b>{data.quizzes.length}</b>Quiz review
          </div>
        </div>
        <div className="tabs">
          {["today", "quiz", "challenge", "mistakes", "report"].map((x) => (
            <button
              key={x}
              className={tab === x ? "chosen" : ""}
              onClick={() => go("/learning/" + x)}
            >
              {x}
            </button>
          ))}
        </div>
      </section>
      {tab === "today" && (
        <>
          <section className="panel stack">
            <h2>Ten-minute session</h2>
            <p>
              Recall a concept, solve a question and explain your reasoning.
            </p>
            <div className="actions">
              <strong>
                {Math.floor(time / 60)}:{String(time % 60).padStart(2, "0")}
              </strong>
              <button
                className="soft"
                onClick={() => {
                  if (!time) tick(600);
                  start(!running || !time);
                }}
              >
                {!time ? "Restart" : running ? "Pause" : "Start timer"}
              </button>
            </div>
            {running && time > 0 && (
              <p>
                {time > 360
                  ? "First four minutes · review a recent mistake."
                  : time > 120
                    ? "Next four minutes · answer the practice question."
                    : "Last two minutes · explain your answer aloud."}
              </p>
            )}
            {time === 0 && (
              <strong>Time is up. Save one takeaway in Notes.</strong>
            )}
            {today.slice(0, 4).map((t: Row, n: number) => (
              <button key={n} onClick={() => go("/plans")}>
                {t.label} · {t.minutes} min
              </button>
            ))}
            <div className="actions">
              {[
                ["Notes", "/notes"],
                ["Plans", "/plans"],
                ["Materials", "/materials"],
                ["Review", "/review"],
                ["Career planner", "/career"],
                ["Mock interview", "/interview"],
              ].map(([x, y]) => (
                <button className="soft" key={y} onClick={() => go(y)}>
                  {x}
                </button>
              ))}
            </div>
            {data.attempts.length > 0 && (
              <p>Revisit · {data.attempts[0].title}</p>
            )}
          </section>
        </>
      )}
      {["today", "quiz", "challenge"].includes(tab) && c.flags.practice && (
        <section className="panel stack">
          <h3>
            {privateMode
              ? "Due for recall"
              : "Weekly challenge · " + data.answered + "/16"}
          </h3>
          {topics.length > 0 && (
            <select
              aria-label="Quiz subject"
              value={filter}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">All subjects</option>
              {topics.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
          {result ? (
            <>
              <strong>
                {result.correct ? "Correct" : "Review this answer"} ·{" "}
                {result.solution}
              </strong>
              <p>
                {privateMode
                  ? result.days
                    ? "Review again in " + result.days + " days."
                    : "Added to Mistakes."
                  : "One attempt counts each week."}
              </p>
              <button
                className="primary"
                onClick={() => {
                  choose("");
                  set(undefined);
                }}
              >
                Continue
              </button>
            </>
          ) : item ? (
            <>
              <small>
                {item.tech} · {item.source || "SkillBoost Studio"}
              </small>
              <h2>{item.prompt}</h2>
              {item.choices.map((choice: string) => (
                <button
                  className="soft"
                  key={choice}
                  disabled={busy}
                  onClick={async () => {
                    wait(true);
                    const r = await call(
                      privateMode ? "quizAnswer" : "challengeAnswer",
                      { id: item.id, index: item.index, choice },
                    );
                    if (r) {
                      set(r);
                      const next = await call("dashboard");
                      if (next) put(next);
                    }
                    wait(false);
                  }}
                >
                  {choice}
                </button>
              ))}
            </>
          ) : (
            <p>
              {privateMode
                ? "No questions due. Create a quiz from a note or PDF."
                : "You finished this week’s questions."}
            </p>
          )}
        </section>
      )}
      {tab === "challenge" && (
        <section className="panel stack">
          <h3>Weekly standings</h3>
          <small>
            Public opt-in only · 10 points for each correct first attempt.
            Battle a mutual follower from Notifications.
          </small>
          {data.ranks
            .filter((r: Row) => !filter || r.tech === filter)
            .map((r: Row) => (
              <div className="row" key={r.tech + r.handle}>
                <span>
                  {r.tech} · @{r.handle}
                </span>
                <b>{r.points}</b>
              </div>
            ))}
          <button onClick={() => go("/privacy")}>Ranking preferences</button>
        </section>
      )}
      {tab === "mistakes" && (
        <section className="panel stack">
          <h2>Mistake notebook</h2>
          {!data.attempts.length &&
            !data.quizzes.some((x: Row) => x.missed) &&
            "No missed questions yet."}
          {data.quizzes
            .filter((x: Row) => x.missed)
            .map((x: Row) => (
              <button key={x.id} onClick={() => go("/learning/quiz")}>
                {x.prompt}
              </button>
            ))}
          {data.attempts.map((x: Row) => (
            <button key={x.id} onClick={() => go("/interview/" + x.card)}>
              {x.title} · {x.score}% coverage
            </button>
          ))}
        </section>
      )}
      {tab === "report" && (
        <>
          <section className="panel stack">
            <h2>Last 30 days</h2>
            <div className="calendar">
              {Array.from({ length: 30 }, (_, i) => {
                const d = new Date(Date.parse(data.today) - (29 - i) * 86400000)
                    .toISOString()
                    .slice(0, 10),
                  n = data.dates.find((r: Row) => r.day === d)?.total;
                return (
                  <span
                    key={d}
                    className={n ? "worked" : ""}
                    title={d + " · " + (n || 0) + " attempts"}
                  >
                    {d.slice(-2)}
                  </span>
                );
              })}
            </div>
            <div className="actions">
              {[
                data.dates.length && "First session",
                data.streak >= 3 && "Three-day streak",
                data.points >= 50 && "Five wins",
                data.answered === 16 && "Weekly finisher",
              ]
                .filter(Boolean)
                .map((x) => (
                  <span className="badge soft" key={x}>
                    {x}
                  </span>
                ))}
            </div>
            <small>
              Practice scores combine quiz correctness with interview keyword
              coverage. They do not certify proficiency.
            </small>
            {data.mastery.map((r: Row) => (
              <div key={r.subject}>
                {r.subject} · {r.score}% · {r.total} attempts
                <progress max="100" value={r.score} />
              </div>
            ))}
            {data.months.map((r: Row) => (
              <div key={r.period}>
                {r.period} · {r.total} attempts · {r.score}%
              </div>
            ))}
            <button
              className="soft"
              onClick={() =>
                saveFile(
                  {
                    months: data.months,
                    subjects: data.mastery,
                    days: data.dates,
                  },
                  "learning-report",
                )
              }
            >
              Export report
            </button>
          </section>
          <section className="panel stack">
            <h3>Creator analytics</h3>
            {data.analytics.map((x: Row) => (
              <div key={x.id}>
                {x.title}
                <small>
                  {x.likes} likes · {x.saves} saves · {x.comments} comments
                </small>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
const localDate = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
export function Career({ ctx: c }: { ctx: Row }) {
  const [resume, bio] = useState(c.me.interests || ""),
    [role, title] = useState(""),
    [job, desc] = useState(""),
    [manual, topics] = useState(""),
    [deadline, end] = useState(localDate(30)),
    [minutes, budget] = useState(60),
    [level, set] = useState("Intermediate"),
    [experience, years] = useState(0);
  const skills = gaps(
    resume,
    job,
    c.technologies.filter((x: Row) => x.active).map((x: Row) => x.name),
  );
  const missing = manual || skills.missing.join(", ");
  const data = {
    title: role,
    start: localDate(0),
    deadline,
    weekday: minutes,
    weekend: minutes,
    level,
    topics: missing,
    interview: true,
  };
  let estimate;
  try {
    estimate = schedule(spec.parse(data));
  } catch {}
  return (
    <section className="panel stack">
      <h2>Plan for an interview</h2>
      <label>
        Target role
        <input value={role} onChange={(e) => title(e.target.value)} />
      </label>
      <label>
        Read a resume PDF on this device
        <input
          type="file"
          accept=".pdf"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 5242880) throw Error("Choose a PDF up to 5 MB.");
              const r = await extract(
                await file.arrayBuffer(),
                "pdf",
                "Resume",
                1,
                10,
                () => {},
              );
              bio(r.cards.map((x) => x.body).join(" "));
              notice("Loaded up to ten pages locally");
            } catch (e: any) {
              notice(e.message);
            }
          }}
        />
      </label>
      <label>
        Resume or skills
        <textarea value={resume} onChange={(e) => bio(e.target.value)} />
      </label>
      <label>
        Job description
        <textarea value={job} onChange={(e) => desc(e.target.value)} />
      </label>
      <small>
        Text stays in this tab. Literal technology matches are suggestions. Only
        the plan fields below and role are saved.
      </small>
      <b>Matched · {skills.matched.join(", ") || "None yet"}</b>
      <p>
        Suggested gaps ·{" "}
        {skills.missing.join(", ") || "Add missing topics manually"}
      </p>
      <label>
        Study topics in order
        <input value={missing} onChange={(e) => topics(e.target.value)} />
      </label>
      <div className="grid2">
        <label>
          Years of experience
          <input
            type="number"
            min="0"
            max="60"
            value={experience}
            onChange={(e) => {
              years(+e.target.value);
              set(
                +e.target.value >= 5
                  ? "Advanced"
                  : +e.target.value >= 2
                    ? "Intermediate"
                    : "Beginner",
              );
            }}
          />
        </label>
        <label>
          Current level
          <select value={level} onChange={(e) => set(e.target.value)}>
            {["Beginner", "Intermediate", "Advanced"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Minutes per day
          <input
            type="number"
            value={minutes}
            onChange={(e) => budget(+e.target.value)}
          />
        </label>
        <label>
          Interview date
          <input
            type="date"
            value={deadline}
            onChange={(e) => end(e.target.value)}
          />
        </label>
      </div>
      {estimate && (
        <p>
          {estimate.required} minutes required · {estimate.available} available{" "}
          {!estimate.ok && "· Extend your deadline or reduce scope."}
        </p>
      )}
      <button
        disabled={!estimate?.ok || !role.trim()}
        className="primary"
        onClick={async () => {
          if (await call("plan", data)) c.go("/plans");
        }}
      >
        Create dated plan
      </button>
      <button onClick={() => c.go("/interview")}>Practice now</button>
    </section>
  );
}
