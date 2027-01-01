"use client";
import { Writing } from "./extras";
import { useState } from "react";
import { Field, Row, categories, notice, Card, saveFile } from "./shared";
import { schedule, progress, spec } from "../lib/planner";
const date = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
export function Account({ ctx }: { ctx: Row }) {
  const { me, act, flags, domains } = ctx;
  const [action, change] = useState(
    me
      ? "profile"
      : ctx.pendingGoogle
        ? "googleRegister"
        : ctx.register && flags.registration
          ? "register"
          : "login",
  );
  const [sending, send] = useState(false);
  const [resetting, reset] = useState(false);
  function switchTo(next: string) {
    set({ ...d, password: "", code: "", challengeId: "", consent: false });
    change(next);
  }
  const [d, set] = useState<Row>({
    ...me,
    domain: me?.domain || domains.find((x: Row) => x.active)?.id,
    category: me?.category || categories[0],
    private: me ? !!me.private : true,
    portrait: "person",
  });
  const details = ["profile", "register", "googleRegister"].includes(action);
  const field = (label: string, k: string, props = {}) => (
    <Field {...{ label, k, d, set }} required {...props} />
  );
  return (
    <form
      className="panel stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const confirmPrivate = me && !me.private && d.private;
        if (
          confirmPrivate &&
          !confirm(
            "All public posts and study materials will become followers only, even if you switch back. External copies may remain accessible. Continue?",
          )
        )
          return;
        if (sending) return;
        send(true);
        const r = await act(action, {
          ...d,
          confirm: !!confirmPrivate,
          domain: Number(d.domain),
        });
        send(false);
        if (r?.challenge) {
          reset(action === "reset");
          set({ ...d, password: "", challengeId: r.challengeId, code: "" });
          change("code");
          notice("Check your email for a code.");
        }
        if (r?.message) {
          switchTo("login");
          notice(r.message);
        }
      }}
    >
      <h2>
        {
          {
            profile: "Edit profile",
            login: "Welcome back",
            otp: "Sign in by email",
            googleRegister: "Complete your Google profile",
            register: "Create your account",
            reset: "Reset password",
            code: "Email verification",
          }[action as string]
        }
      </h2>
      {ctx.google && ["login", "register"].includes(action) && (
        <button
          type="button"
          className="soft"
          onClick={() =>
            location.assign(new URL("/api/google", location.origin))
          }
        >
          Continue with Google
        </button>
      )}
      {me && (
        <button
          type="button"
          className="soft"
          onClick={() => ctx.go("/privacy")}
        >
          Portfolio, privacy and devices
        </button>
      )}
      {action === "otp" && (
        <p>
          For verified learners. If you use two-step verification, sign in with
          your password.
        </p>
      )}
      {action === "code" ? (
        <>
          <p>
            If eligible, you’ll receive a code at <strong>{d.email}</strong>.
            Use it here within 10 minutes. Check spam too.
          </p>
          {field("Six-digit email code", "code", {
            inputMode: "numeric",
            pattern: "[0-9]{6}",
            maxLength: 6,
            autoComplete: "one-time-code",
          })}
        </>
      ) : (
        !me &&
        action !== "googleRegister" &&
        field("Email", "email", { type: "email", autoComplete: "email" })
      )}
      {(["login", "register"].includes(action) ||
        (action === "code" && resetting)) &&
        field(
          action === "code"
            ? "New password · 12+ characters"
            : "Password · 12+ characters",
          "password",
          {
            type: "password",
            minLength: 12,
            maxLength: 128,
            autoComplete:
              action === "login" ? "current-password" : "new-password",
          },
        )}
      {details && (
        <>
          {!me &&
            field("Username", "handle", { pattern: "[a-zA-Z0-9_]{3,32}" })}
          {field("Display name", "name")}
          {!me &&
            field("Default avatar", "portrait", {
              options: [
                { id: "person", name: "🧑 Neutral" },
                { id: "man", name: "👨 Male" },
                { id: "woman", name: "👩 Female" },
                { id: "initials", name: "Initial" },
              ],
            })}
          {field("Profile category", "category", { options: categories })}
          {field("Primary field", "domain", {
            options: domains.filter((x: Row) => x.active),
          })}
          {field("Bio", "bio", { required: false, area: true })}
          {field("Skills and interests", "interests", { required: false })}
          <label>
            <input
              type="checkbox"
              checked={d.private}
              onChange={(e) => set({ ...d, private: e.target.checked })}
            />{" "}
            Private account · approve followers
          </label>
          {!me && (
            <>
              <p>
                Post only material you may share. Members can search for your
                name and handle. Public posts and their authors are visible to
                guests. We store your email for account access and your work for
                learning. You control post audiences and may export or delete
                your account in Settings.
              </p>
              <p className="legal">
                <a href="/terms" target="_blank" rel="noopener">
                  Terms and conditions
                </a>{" "}
                ·{" "}
                <a href="/privacy-policy" target="_blank" rel="noopener">
                  Privacy policy
                </a>
              </p>
              <label>
                <input
                  type="checkbox"
                  required
                  onChange={(e) => set({ ...d, consent: e.target.checked })}
                />{" "}
                I accept the terms and have read the privacy policy.
              </label>
            </>
          )}
        </>
      )}
      <button disabled={sending} className="primary">
        {
          {
            login: "Sign in",
            otp: "Send sign-in code",
            googleRegister: "Join SkillBoost",
            register: "Join SkillBoost",
            reset: "Send reset code",
            code: "Verify",
            profile: "Save profile",
          }[action as string]
        }
      </button>
      {!me ? (
        <div className="row">
          {action !== "login" ? (
            <button type="button" onClick={() => switchTo("login")}>
              Sign in
            </button>
          ) : (
            <>
              <button type="button" onClick={() => switchTo("otp")}>
                Use email code
              </button>
              <button type="button" onClick={() => switchTo("reset")}>
                Forgot password?
              </button>
              {flags.registration && (
                <button type="button" onClick={() => switchTo("register")}>
                  Create account
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={async () => {
              const r = await act("export");
              if (r) saveFile(r, "SkillBoost");
            }}
          >
            Export my data
          </button>
          <button type="button" onClick={() => act("logout")}>
            Sign out
          </button>
          <button
            type="button"
            onClick={() => {
              if (
                prompt("Delete permanently? Type your username") === me.handle
              )
                act("erase", { confirm: me.handle });
            }}
          >
            Delete account
          </button>
        </>
      )}
    </form>
  );
}
export async function compress(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8000000)
    throw Error("Choose a JPEG, PNG or WebP under 8 MB");
  const img = await createImageBitmap(file),
    canvas = document.createElement("canvas"),
    scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return canvas.toDataURL("image/webp", 0.81);
}
export function Editor({ ctx }: { ctx: Row }) {
  const { me, flags, initial, domains, act } = ctx;
  const [d, set] = useState<Row>({
    name: me.name,
    handle: me.handle,
    domain: me.domain,
    tech: "",
    kind: "Lesson",
    difficulty: "Beginner",
    status: "live",
    audience: "followers",
    ...initial,
  });
  const [busy, wait] = useState(false),
    [versions, list] = useState<Row[]>([]);
  const note = d.status === "note";
  const field = (label: string, k: string, props = {}) => (
    <Field {...{ label, k, d, set }} {...props} />
  );
  return (
    <div className="stack">
      <form
        className="panel stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            initial.externalUrl &&
            d.audience !== "public" &&
            !confirm("The public ImgBB copy may still be accessible. Continue?")
          )
            return;
          if (
            d.snapshot &&
            !confirm("Publish only the text shown here as an independent copy?")
          )
            return;
          await act("write", { ...d, domain: Number(d.domain) });
        }}
      >
        <h2>{note ? "Private note" : d.id ? "Edit post" : "Create a post"}</h2>
        {note && d.id && (
          <>
            <button
              type="button"
              onClick={async () => {
                const r = await act("history", { id: d.id });
                if (r) {
                  list(r.versions);
                  if (!r.versions.length) notice("No previous versions");
                }
              }}
            >
              Version history
            </button>
            {versions.map((v) => (
              <button
                type="button"
                key={v.rev}
                onClick={() => set({ ...d, title: v.title, body: v.body })}
              >
                Load revision {v.rev} · {v.title}
              </button>
            ))}
          </>
        )}
        {field("Title", "title", { required: true })}
        <div className="grid2">
          {field("Category", "domain", {
            options: domains.filter((x: Row) => x.active),
          })}
          {field("Technology or subject", "tech", {
            placeholder: "Docker",
            list: "tech-names",
          })}
          <datalist id="tech-names">
            {ctx.technologies
              ?.filter((t: Row) => t.active && t.domain === Number(d.domain))
              .map((t: Row) => (
                <option key={t.id}>{t.name}</option>
              ))}
          </datalist>
          {field("Topic", "topic", { list: "topic-names" })}
          <datalist id="topic-names">
            {ctx.topics
              ?.filter(
                (t: Row) => t.domain === Number(d.domain) && t.tech === d.tech,
              )
              .map((t: Row) => (
                <option key={t.name} value={t.name}>
                  {t.prerequisite}
                </option>
              ))}
          </datalist>
          {ctx.topics
            ?.filter(
              (t: Row) =>
                t.domain === Number(d.domain) &&
                t.tech === d.tech &&
                t.name === d.topic &&
                t.prerequisite,
            )
            .map((t: Row) => (
              <small key={t.name}>Prerequisite · {t.prerequisite}</small>
            ))}
          {field("Difficulty", "difficulty", {
            options: ["Beginner", "Intermediate", "Advanced"],
          })}
          {field("Format", "kind", {
            options: [
              "Lesson",
              "Command",
              "Checklist",
              "Story",
              "Poll",
              "Interview",
              "Challenge",
              ...(flags.video ? ["Video"] : []),
            ],
          })}
          {!note &&
            field("Audience", "audience", {
              options: [
                { id: "followers", name: "Followers only" },
                { id: "me", name: "Only me" },
                ...(!me.private ? [{ id: "public", name: "Public" }] : []),
              ],
            })}
        </div>
        <Writing d={d} set={set} />
        {d.kind === "Poll" && (
          <small>
            Ask the question in Title. Add 2–6 options, one per line.
          </small>
        )}
        {d.kind === "Story" && (
          <small>Visible in the feed for 24 hours from creation.</small>
        )}
        {field(
          d.kind === "Video"
            ? "YouTube video ID"
            : "Content · Markdown supported",
          "body",
          {
            id: "writing",
            area: true,
            required: true,
            placeholder: "Explain a concept or add a fenced code block…",
          },
        )}
        {d.kind === "Interview" &&
          field("Example answer", "answer", { area: true, required: true })}
        {flags.images && (
          <>
            <label>
              Optional diagram or screenshot
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  wait(true);
                  try {
                    const image = await compress(file);
                    set((v) => ({ ...v, image, removeImage: false }));
                  } catch (e: any) {
                    notice(e.message);
                  } finally {
                    wait(false);
                  }
                }}
              />
            </label>
            {(d.image || (d.hasMedia && !d.removeImage)) && (
              <>
                {field("Image description", "alt", { required: true })}
                <button
                  type="button"
                  onClick={() => set({ ...d, image: null, removeImage: true })}
                >
                  Remove image
                </button>
              </>
            )}
            {d.image && flags.imgbb && d.audience === "public" && !note && (
              <label>
                <input
                  type="checkbox"
                  checked={!!d.external}
                  onChange={(e) => set({ ...d, external: e.target.checked })}
                />{" "}
                Upload publicly to ImgBB. Copies can remain available after
                removal.
              </label>
            )}
          </>
        )}
        {["gemini", "groq", "openrouter"]
          .filter((x) => flags[x])
          .map((provider) => (
            <button
              type="button"
              key={provider}
              onClick={async () => {
                if (
                  confirm("Send this text to " + provider + " for a summary?")
                ) {
                  const r = await act("summary", {
                    provider,
                    consent: true,
                    body: d.body,
                  });
                  if (
                    r &&
                    confirm(r.source + " — " + r.summary + "\nAppend summary?")
                  )
                    set({ ...d, body: d.body + "\n\n" + r.summary });
                }
              }}
            >
              Summarize with {provider}
            </button>
          ))}
        <div className="row">
          {!note && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act("write", {
                  ...d,
                  domain: Number(d.domain),
                  status: "draft",
                })
              }
            >
              Save draft
            </button>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={() => !note && set({ ...d, status: "live" })}
          >
            {busy ? "Compressing…" : note ? "Save note" : "Publish"}
          </button>
        </div>
      </form>
      <strong>Live preview</strong>
      <Card c={d} ctx={ctx} preview />
    </div>
  );
}
export function Plans({ ctx }: { ctx: Row }) {
  const { plans = [], flags, act, me, scores = [] } = ctx;
  const [d, set] = useState<Row>({
    start: date(),
    deadline: date(30),
    weekday: 60,
    weekend: 90,
    level: "Beginner",
    interview: false,
    topics: "",
  });
  const input = {
    ...d,
    weekday: Number(d.weekday),
    weekend: Number(d.weekend),
  };
  let estimate;
  try {
    estimate = schedule(spec.parse(input));
  } catch {}
  const field = (label: string, k: string, props = {}) => (
    <Field {...{ label, k, d, set }} required {...props} />
  );
  return (
    <div className="stack">
      <details className="panel" open={!plans.length}>
        <summary>＋ New learning plan</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            act("plan", input);
          }}
        >
          {field("Goal or target role", "title")}
          {field("Topics in prerequisite order, comma separated", "topics", {
            placeholder: "Linux, Docker, Kubernetes",
          })}
          <div className="grid2">
            {field("Start", "start", { type: "date" })}
            {field("Deadline", "deadline", { type: "date" })}
            {field("Weekday minutes", "weekday", { type: "number" })}
            {field("Weekend minutes", "weekend", { type: "number" })}
          </div>
          {field("Current level", "level", {
            options: ["Beginner", "Intermediate", "Advanced"],
          })}
          {flags.practice && (
            <label>
              <input
                type="checkbox"
                checked={d.interview}
                onChange={(e) => set({ ...d, interview: e.target.checked })}
              />{" "}
              Include mock interview and revision
            </label>
          )}
          <p>
            {estimate
              ? estimate.required +
                " min required · " +
                estimate.available +
                " available" +
                (estimate.ok ? "" : " — extend the deadline or reduce scope")
              : "Enter 1–30 topics and a date range up to two years."}
          </p>
          <button className="primary" disabled={!estimate?.ok}>
            Generate plan
          </button>
        </form>
      </details>
      {plans.map((p: Row) => {
        const run = (a: string, b = {}) =>
          act(a, { id: p.id, rev: p.rev, ...b });
        return (
          <section className="panel stack" key={p.id}>
            <small>
              @{p.handle} · Due {p.deadline}
            </small>
            <h2>
              {p.title} · {progress(p.tasks)}%
            </h2>
            <progress value={progress(p.tasks)} max="100" />
            {p.tasks.map((t: Row, index: number) => (
              <label key={index} className="task">
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => run("task", { index })}
                />
                <span>
                  {t.label}
                  <small>
                    {t.day} · {t.minutes} min{" "}
                    {t.day < date() && !t.done ? " · Overdue" : ""}
                  </small>
                </span>
              </label>
            ))}
            {p.spec.interview && flags.practice && (
              <button className="primary" onClick={() => ctx.go("/interview")}>
                Start mock interview
              </button>
            )}
            <div className="actions">
              <button onClick={() => saveFile(p, "plan")}>Export</button>
              {p.owner === me.id && (
                <>
                  <button
                    onClick={() => {
                      const deadline = prompt(
                        "New deadline YYYY-MM-DD",
                        p.deadline,
                      );
                      if (deadline)
                        run("reschedule", { start: date(), deadline });
                    }}
                  >
                    Reschedule remaining
                  </button>
                  {flags.sharing &&
                    ["invite", "revoke"].map((x) => (
                      <button
                        key={x}
                        onClick={() => {
                          const handle = prompt(
                            x +
                              " editor by username. Editors can see this plan and change completion.",
                          );
                          if (handle)
                            run(x === "revoke" ? "removeEditor" : x, {
                              handle,
                            });
                        }}
                      >
                        {x} editor
                      </button>
                    ))}
                </>
              )}
            </div>
          </section>
        );
      })}
      {scores.length > 0 && (
        <section className="panel stack">
          <h2>Interview keyword coverage</h2>
          {scores.map((s: Row) => (
            <div key={s.tech}>
              {s.tech} · {s.total} attempts · {s.score}%
              <progress max="100" value={s.score} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
