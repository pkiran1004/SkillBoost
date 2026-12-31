"use client";
import { useEffect, useState, useRef } from "react";
import { Row, api, notice, Card } from "./shared";
import { call } from "./study";
import { compress } from "./forms";
import { keySentences, keywords } from "../lib/study";
export function Create({ ctx: c }: { ctx: Row }) {
  const items = [
    ["Create post", "Share a lesson", () => c.edit()],
    [
      "Private note",
      "Write and format a note",
      () => c.edit({ status: "note", audience: "me" }),
    ],
    ["Upload document", "Share a handout", () => c.go("/materials/upload")],
    [
      "PDF to cards",
      "Choose pages and build a deck",
      () => c.go("/materials/convert"),
    ],
    ["Create quiz", "Build a quiz from a passage", () => c.go("/quizmaker")],
    ["Create roadmap", "Plan around a deadline", () => c.go("/plans")],
    ["Study group", "Invite learners", () => c.go("/groups")],
    ["24-hour story", "Share a short tip", () => c.edit({ kind: "Story" })],
    ["Poll", "Ask the community", () => c.edit({ kind: "Poll" })],
  ] as const;
  return (
    <div className="grid2">
      {items.map(([name, desc, fn], i) =>
        ((i === 2 || i === 3) && !c.flags.materials) ||
        (i === 4 && !c.flags.practice) ||
        ([0, 7, 8].includes(i) && !c.flags.posts) ? null : (
          <button className="panel tile" key={name} onClick={fn}>
            <strong>{name}</strong>
            <small>{desc}</small>
          </button>
        ),
      )}
    </div>
  );
}
export function QuizMaker({ ctx: c }: { ctx: Row }) {
  const [text, set] = useState(""),
    [tech, name] = useState("");
  return (
    <section className="panel stack">
      <h2>Make a recall quiz</h2>
      <label>
        Subject
        <input value={tech} onChange={(e) => name(e.target.value)} />
      </label>
      <label>
        Paste study text, one passage per line
        <textarea value={text} onChange={(e) => set(e.target.value)} />
      </label>
      <small>One keyword is hidden per passage. Questions stay private.</small>
      <button
        className="primary"
        onClick={async () => {
          const chunks = text
            .split("\n")
            .filter((x) => x.trim())
            .map((body, i) => ({ title: "Passage " + (i + 1), body }));
          if (await call("quizBuild", { tech, chunks })) c.go("/learning/quiz");
        }}
      >
        Build quiz
      </button>
    </section>
  );
}
export function Presentation({
  ctx: c,
  close,
}: {
  ctx: Row;
  close: () => void;
}) {
  const [i, set] = useState(0),
    cards = c.cards;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="present"
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") set(Math.min(cards.length - 1, i + 1));
        if (e.key === "ArrowLeft") set(Math.max(0, i - 1));
      }}
    >
      <div className="row">
        <button onClick={close}>Exit focus</button>
        <b>
          {i + 1} / {cards.length}
        </b>
        <button disabled={!i} onClick={() => set(i - 1)}>
          Previous
        </button>
        <button disabled={i === cards.length - 1} onClick={() => set(i + 1)}>
          Next
        </button>
      </div>
      {cards[i] && <Card c={cards[i]} ctx={c} preview />}
    </dialog>
  );
}
export function Poll({ c }: { c: Row }) {
  const [d, set] = useState<Row>();
  return (
    <div className="stack">
      {c.body.split("\n").map((x: string, i: number) => (
        <button
          key={i}
          disabled={d?.mine !== undefined}
          className="soft"
          onClick={async () => set(await call("vote", { id: c.id, choice: i }))}
        >
          {x}{" "}
          {d && " · " + (d.votes.find((r: Row) => r.choice === i)?.total || 0)}{" "}
          {d?.mine === i ? "✓" : ""}
        </button>
      ))}
      <button onClick={async () => set(await call("poll", { id: c.id }))}>
        View results
      </button>
    </div>
  );
}
export function CardTools({ c, ctx }: { c: Row; ctx: Row }) {
  const [explain, level] = useState(""),
    [text, show] = useState("");
  const mine = ctx.me?.id === c.owner;
  const run = (a: string, b: Row = {}) => call(a, { id: c.id, ...b });
  return (
    <details className="tool">
      <summary>Study tools and sharing</summary>
      <div className="stack">
        {ctx.me && (
          <div className="actions">
            <button
              className="soft"
              onClick={async () => {
                const folder = prompt(
                  "Private folder or collection. Leave blank to remove.",
                  c.folder || "",
                );
                if (folder !== null)
                  await ctx.act("organize", { id: c.id, folder });
              }}
            >
              {c.folder || "Add to folder"}
            </button>
            {ctx.flags.practice && (
              <button
                onClick={async () => {
                  if (
                    await call("quizBuild", {
                      tech: c.tech,
                      chunks: [{ title: c.title, body: c.body }],
                    })
                  )
                    ctx.go("/learning/quiz");
                }}
              >
                Quiz me
              </button>
            )}
            {!mine && c.audience === "public" && c.kind !== "Story" && (
              <button
                onClick={async () => {
                  const r = await run("repost");
                  if (r)
                    notice(
                      r.active
                        ? "Reposted with author credit"
                        : "Repost removed",
                    );
                }}
              >
                Toggle repost
              </button>
            )}
            {mine && c.audience === "public" && c.status === "live" && (
              <button
                onClick={async () => {
                  const handle = prompt(
                    "Public follower username, or blank to remove",
                  );
                  if (handle !== null && (await run("coauthor", { handle })))
                    notice(handle ? "Invitation sent" : "Invitation removed");
                }}
              >
                Coauthor
              </button>
            )}
            {c.coauthor === ctx.me.handle && (
              <button
                onClick={() => ctx.act("respond", { id: c.id, accept: false })}
              >
                Leave collaboration
              </button>
            )}
            {mine && ctx.flags.images && (
              <>
                <label>
                  Add carousel image
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    onChange={async (e) => {
                      const file = e.target.files?.[0],
                        alt = prompt("Describe the image");
                      if (file && alt)
                        try {
                          await ctx.act("slide", {
                            id: c.id,
                            image: await compress(file),
                            alt,
                          });
                        } catch (e: any) {
                          notice(e.message);
                        }
                    }}
                  />
                </label>
                {!!c.slideCount && (
                  <button
                    onClick={() =>
                      confirm("Remove all extra images?") &&
                      ctx.act("slide", { id: c.id, clear: true })
                    }
                  >
                    Clear carousel
                  </button>
                )}
              </>
            )}
          </div>
        )}
        <label>
          Explain at my level
          <select
            value={explain}
            onChange={(e) => {
              level(e.target.value);
              show("");
            }}
          >
            <option value="">Choose level</option>
            {["Beginner", "Intermediate", "Experienced"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {explain && (
          <>
            <p>
              {keySentences(c.body, explain === "Beginner" ? 1 : 3).join(" ")}
            </p>
            <small>
              {explain === "Beginner"
                ? "Start with these terms · " +
                  keywords(c.body).slice(0, 3).join(", ")
                : explain === "Intermediate"
                  ? "Apply this to one project and verify the result."
                  : "Identify a failure mode, explain tradeoffs and propose a recovery plan."}
            </small>
            {["groq", "gemini", "openrouter"]
              .filter((p) => ctx.flags[p])
              .map((provider) => (
                <button
                  key={provider}
                  onClick={async () => {
                    if (
                      !confirm(
                        "Send this text to " +
                          provider +
                          " for an explanation?",
                      )
                    )
                      return;
                    const r = await call("summary", {
                      body: c.body.slice(0, 5000),
                      provider,
                      consent: true,
                      level: explain,
                    });
                    if (r) show(r.source + " · " + r.summary);
                  }}
                >
                  Explain with {provider}
                </button>
              ))}
            {text && <p>{text}</p>}
          </>
        )}
      </div>
    </details>
  );
}
export function Writing({ d, set }: { d: Row; set: (v: Row) => void }) {
  const [saved, status] = useState(""),
    [recovery, restore] = useState<Row>();
  const slot = d.id ? "card-" + d.id : d.status === "note" ? "note" : "new";
  const data = JSON.stringify({
    title: d.title || "",
    body: d.body || "",
    domain: Number(d.domain),
    tech: d.tech || "",
    topic: d.topic || "",
    rev: d.rev,
  });
  const first = useRef(data);
  useEffect(() => {
    let ok = true;
    call("draft", { slot }).then((r) => {
      if (ok && r?.draft && JSON.stringify(r.draft) !== first.current)
        restore(r.draft);
    });
    return () => {
      ok = false;
    };
  }, [slot]);
  useEffect(() => {
    if (first.current === data || recovery) return;
    const timer = setTimeout(async () => {
      try {
        await api("draft", { slot, data: JSON.parse(data) });
        status("Text autosaved privately");
      } catch {
        status("Autosave failed. Save manually.");
      }
    }, 1300);
    return () => clearTimeout(timer);
  }, [data, slot, recovery]);
  const wrap = (left: string, right: string) => {
    const input = document.getElementById("writing") as HTMLTextAreaElement;
    if (!input) return;
    const a = input.selectionStart,
      b = input.selectionEnd;
    set({
      ...d,
      body:
        input.value.slice(0, a) +
        left +
        (input.value.slice(a, b) || "text") +
        right +
        input.value.slice(b),
    });
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(a + left.length, a + left.length + (b - a || 4));
    });
  };
  return (
    <>
      <div className="actions">
        {[
          ["Bold", "**", "**"],
          ["Italic", "*", "*"],
          ["Heading", "\n## ", "\n"],
          ["Code", "`", "`"],
          ["Highlight", "==", "=="],
          ["List", "\n- ", ""],
        ].map(([name, l, r]) => (
          <button
            type="button"
            className="soft"
            key={name}
            onClick={() => wrap(l, r)}
          >
            {name}
          </button>
        ))}
      </div>
      {recovery ? (
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              set({ ...d, ...recovery, rev: d.rev });
              restore(undefined);
            }}
          >
            Restore autosaved text
          </button>
          <button
            type="button"
            onClick={() => {
              call("draft", { slot, clear: true });
              restore(undefined);
            }}
          >
            Discard recovery
          </button>
        </div>
      ) : (
        <small>{saved}</small>
      )}
    </>
  );
}
export function InterviewSetup({ ctx: c }: { ctx: Row }) {
  const [reply, answer] = useState(""),
    [show, feedback] = useState(false);
  const [years, set] = useState(0),
    [tech, select] = useState(""),
    [round, change] = useState("Technical");
  const prompt =
    round === "HR"
      ? "Why this role? What do you want to learn next?"
      : round === "Behavioral"
        ? "Describe a disagreement with a teammate. How did you reach a decision?"
        : round === "Scenario"
          ? "A release fails after a configuration change. How do you protect users and isolate the cause?"
          : "Describe the core components and a practical example.";
  return (
    <details className="panel">
      <summary>Customize mock interview</summary>
      <div className="stack">
        <label>
          Experience in years
          <input
            type="number"
            min={0}
            max={60}
            value={years}
            onChange={(e) => set(+e.target.value)}
          />
        </label>
        <label>
          Subject or role
          <input value={tech} onChange={(e) => select(e.target.value)} />
        </label>
        <label>
          Round
          <select value={round} onChange={(e) => change(e.target.value)}>
            {["Technical", "Scenario", "Behavioral", "HR"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <h3>
          {tech || "Your field"} · {prompt}
        </h3>
        <p>
          {years >= 4
            ? "Include tradeoffs, stakeholder impact and measurable outcomes."
            : years >= 1
              ? "Use a real project and describe your own contribution."
              : "Use a course or portfolio example and walk through each step."}
        </p>
        <textarea
          value={reply}
          onChange={(e) => {
            answer(e.target.value);
            feedback(false);
          }}
          placeholder="Rehearse your answer here. It stays in this tab unless you save."
        />
        <button disabled={!reply.trim()} onClick={() => feedback(true)}>
          Review my answer
        </button>
        {show && (
          <div className="stack">
            <b>Self-review · {reply.trim().split(/\s+/).length} words</b>
            {(round === "HR"
              ? [
                  "Connect your motivation to the role",
                  "Give a concrete learning goal",
                  "Show relevant experience",
                ]
              : round === "Behavioral"
                ? [
                    "Describe the situation and task",
                    "Explain your personal action",
                    "Quantify the result",
                  ]
                : round === "Scenario"
                  ? [
                      "Contain the impact",
                      "Compare evidence with a baseline",
                      "Verify recovery and prevent recurrence",
                    ]
                  : [
                      "Define the concept",
                      "Explain a practical example",
                      "Discuss a tradeoff",
                    ]
            ).map((x) => (
              <label key={x}>
                <input type="checkbox" /> {x}
              </label>
            ))}
            <small>
              {/\d/.test(reply)
                ? "Check that the metrics you gave are verifiable."
                : "Consider adding a measurable result if relevant."}
            </small>
          </div>
        )}
        <button
          className="soft"
          onClick={() =>
            c.edit({
              status: "note",
              title: round + " · " + tech,
              body: prompt + "\n\n" + reply,
              tech,
            })
          }
        >
          Open as a private note
        </button>
      </div>
    </details>
  );
}
