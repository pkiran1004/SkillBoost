"use client";
import { useState, useEffect } from "react";
import { CardTools, Poll } from "./extras";
import Markdown from "react-markdown";
import {
  Bookmark,
  Heart,
  Copy,
  Check,
  MessageCircle,
  Share2,
  RotateCcw,
  MoreHorizontal,
  Terminal,
  BookOpen,
  Play,
  ArrowRight,
} from "lucide-react";
export type Row = Record<string, any>;
export async function api(a: string, b: Row = {}) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...b, a }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Please retry");
  return data;
}
export function notice(s: string) {
  window.dispatchEvent(new CustomEvent("notice", { detail: s }));
}
export function saveFile(data: Row, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  link.download = name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export const categories = [
  "Student",
  "Fresher",
  "Working Professional",
  "Career Switcher",
  "Educator",
  "Other",
];
export function Field({ label, k, d, set, options, area, ...props }: Row) {
  const common = {
    value: d[k] ?? "",
    onChange: (e: any) => set({ ...d, [k]: e.target.value }),
    ...props,
  };
  return (
    <label>
      {label}
      {options ? (
        <select {...common}>
          {options.map((x: any) => (
            <option value={x.id ?? x} key={x.id ?? x}>
              {x.name ?? x}
            </option>
          ))}
        </select>
      ) : area ? (
        <textarea {...common} />
      ) : (
        <input {...common} />
      )}
    </label>
  );
}
export function Portrait({
  user,
  large = false,
}: {
  user: Row;
  large?: boolean;
}) {
  const icon: Row = { man: "👨", woman: "👩", person: "🧑" };
  return user.photo ? (
    <img
      className={large ? "portrait" : "avatar"}
      alt=""
      src={"/api/media?photo=avatar&id=" + (user.owner || user.id)}
    />
  ) : (
    <span aria-hidden="true" className={large ? "avatar big-face" : "avatar"}>
      {icon[user.portrait] || user.name?.slice(0, 1)}
    </span>
  );
}
export function Card({
  c,
  ctx,
  preview = false,
}: {
  c: Row;
  ctx: Row;
  preview?: boolean;
}) {
  const { me, flags, go, act, edit, domains } = ctx;
  const [comments, set] = useState<Row[] | null>(null),
    [body, type] = useState("");
  const mine = c.owner === me?.id,
    tech =
      c.tech ||
      domains.find((d: Row) => d.id === Number(c.domain))?.name ||
      "General";
  const color = /docker|cloud|kubernetes/i.test(tech)
    ? "blue"
    : /qa|test|sql/i.test(tech)
      ? "green"
      : "purple";
  const run = (a: string, b = {}) => act(a, { id: c.id, ...b });
  return (
    <article className={"panel card " + color}>
      <div className="row">
        <button
          className="author"
          disabled={preview}
          onClick={() => go("/u/" + c.handle)}
        >
          <Portrait user={c} />
          <span>
            {c.name}
            <small>
              @{c.handle} {c.badge ? "✓" : ""} · {c.audience}{" "}
              {c.status !== "live" ? c.status : ""}
            </small>
          </span>
        </button>
        {!preview && (
          <details className="menu">
            <summary aria-label="Card options">
              <MoreHorizontal />
            </summary>
            <div className="panel">
              {mine && c.status !== "hidden" && (
                <button onClick={() => edit(c)}>Edit</button>
              )}
              {mine && c.status === "note" && flags.posts && (
                <button
                  onClick={() =>
                    edit({
                      ...c,
                      id: undefined,
                      hasMedia: false,
                      externalUrl: null,
                      status: "live",
                      audience: "followers",
                      snapshot: true,
                      body: c.body,
                    })
                  }
                >
                  Convert to card
                </button>
              )}
              {mine && c.status !== "note" && c.status !== "hidden" && (
                <button
                  onClick={() =>
                    act("write", {
                      ...c,
                      topic: c.topic || "",
                      status: c.status === "archive" ? "live" : "archive",
                    })
                  }
                >
                  {c.status === "archive" ? "Restore" : "Archive"}
                </button>
              )}
              {mine ? (
                <button
                  onClick={() =>
                    confirm(
                      "Delete permanently? External copies may remain accessible.",
                    ) && run("delete")
                  }
                >
                  Delete
                </button>
              ) : (
                <button onClick={() => run("report")}>Report</button>
              )}
              <button onClick={() => window.print()}>Print / PDF</button>
            </div>
          </details>
        )}
      </div>
      {c.coauthor && <small>Coauthored with @{c.coauthor}</small>}
      {c.reason && <small className="reason">{c.reason}</small>}
      <section className="lesson">
        <div className="row">
          <span className="badge">
            {/docker|sql|linux/i.test(tech) ? <Terminal /> : <BookOpen />}
            {tech}
          </span>
          <small>
            {c.difficulty} · {c.kind}
          </small>
        </div>
        <h2>{c.title || "Your lesson title"}</h2>
        {c.kind === "Poll" && !preview && me ? (
          <Poll c={c} />
        ) : c.kind === "Video" ? (
          flags.video &&
          (ctx.optional ? (
            <iframe
              title={c.title}
              src={
                "https://www.youtube-nocookie.com/embed/" +
                encodeURIComponent(c.body)
              }
              allowFullScreen
            />
          ) : (
            <button onClick={ctx.cookies}>
              Enable optional media in cookie settings
            </button>
          ))
        ) : (
          <Markdown
            components={{
              img: () => null,
              p: ({ children }) => (
                <p>
                  {typeof children === "string"
                    ? children
                        .split(/(==[^=]+==)/)
                        .map((x, i) =>
                          x.startsWith("==") ? (
                            <mark key={i}>{x.slice(2, -2)}</mark>
                          ) : (
                            x
                          ),
                        )
                    : children}
                </p>
              ),
              a: ({ href, children }) =>
                href && /^https:\/\//i.test(href) ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer nofollow ugc"
                    title={href}
                  >
                    {children} ↗
                  </a>
                ) : (
                  <span>{children}</span>
                ),
              pre: ({ children }) => (
                <pre>
                  <button
                    aria-label="Copy code"
                    onClick={(e) => {
                      navigator.clipboard.writeText(
                        e.currentTarget.parentElement!.innerText,
                      );
                      notice("Copied");
                    }}
                  >
                    <Copy />
                  </button>
                  {children}
                </pre>
              ),
            }}
          >
            {c.body || "Start writing to preview your card."}
          </Markdown>
        )}
        {(c.image || (!!c.hasMedia && !c.removeImage)) && (
          <img
            className="attachment"
            loading="lazy"
            alt={c.alt}
            src={
              c.image ||
              (ctx.optional && c.externalUrl) ||
              "/api/media?id=" + c.id
            }
          />
        )}
        {!!c.slideCount && (
          <div className="carousel">
            {Array.from({ length: c.slideCount }, (_, i) => (
              <img
                key={i}
                loading="lazy"
                src={"/api/media?id=" + c.id + "&slide=" + (i + 1)}
                alt={c.title + " · " + (i + 1)}
              />
            ))}
          </div>
        )}
        {c.topic && <small>#{c.topic}</small>}
      </section>
      {!preview && (
        <>
          <div className="actions">
            <button
              className={c.liked ? "active" : ""}
              onClick={() => run("liked")}
              aria-label="Like"
            >
              <Heart />
              {c.likes}
            </button>
            {flags.comments && c.status === "live" && (
              <button
                aria-label="Comments"
                onClick={async () =>
                  comments
                    ? set(null)
                    : set((await run("comments"))?.comments || [])
                }
              >
                <MessageCircle />
              </button>
            )}
            <button
              aria-label="Share link"
              onClick={() => {
                navigator.clipboard.writeText(
                  location.origin + "/post/" + c.id,
                );
                notice("Link copied. Audience rules still apply.");
              }}
            >
              <Share2 />
            </button>
            <button
              aria-label="Save"
              className={c.saved ? "active" : ""}
              onClick={() => run("saved")}
            >
              <Bookmark />
            </button>
            <button title="Review today" onClick={() => run("review")}>
              <RotateCcw />
              Review
            </button>
            <button
              className={c.learned ? "active push" : "push"}
              onClick={() => run("learned")}
            >
              <Check />
              {c.learned ? "Learned" : "Got it"}
            </button>
          </div>
          {ctx.mode === "Review" && (
            <button
              className="primary"
              onClick={() => run("review", { success: true })}
            >
              Recalled · schedule next review
            </button>
          )}
          {c.kind === "Interview" && flags.practice && (
            <button className="soft" onClick={() => go("/interview/" + c.id)}>
              <Play /> Practice answer <ArrowRight />
            </button>
          )}
          {me && <CardTools c={c} ctx={ctx} />}
          {comments && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await run("comment", { body });
                if (r) {
                  set(r.comments);
                  type("");
                }
              }}
            >
              <input
                required
                placeholder="Write a comment"
                value={body}
                onChange={(e) => type(e.target.value)}
              />
              <button>Send</button>
              {comments.map((r, i) => (
                <p key={i}>
                  @{r.handle} · {r.body}
                </p>
              ))}
            </form>
          )}
        </>
      )}
    </article>
  );
}
export function Interview({ ctx }: { ctx: Row }) {
  const [i, next] = useState(0),
    [response, type] = useState(""),
    [result, set] = useState<Row>(),
    [seconds, tick] = useState(0);
  const c = ctx.cards[i];
  useEffect(() => {
    if (result) return;
    const t = setInterval(() => tick((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [result]);
  if (!c)
    return (
      <div className="panel">
        No questions here.{" "}
        <button onClick={() => ctx.go("/interview")}>All topics</button>
      </div>
    );
  return (
    <div className="panel stack">
      <div className="row">
        <b>
          {c.tech} · {i + 1} / {ctx.cards.length}
        </b>
        <span>{seconds}s elapsed</span>
      </div>
      <h2>{c.title}</h2>
      <p>{c.body}</p>
      <textarea
        placeholder="Explain your approach, evidence and next steps…"
        value={response}
        disabled={!!result}
        onChange={(e) => type(e.target.value)}
      />
      {result ? (
        <>
          <strong>Example answer</strong>
          <p>{result.model}</p>
          <b>{result.score}% keyword coverage</b>
          <p>
            Check these terms in context —{" "}
            {result.missing.join(", ") || "all matched"}. This measures wording
            only. Below 60% returns the card to Review.
          </p>
          <button
            className="primary"
            onClick={() => {
              if (i + 1 === ctx.cards.length) return ctx.go("/plans");
              next(i + 1);
              set(undefined);
              type("");
              tick(0);
            }}
          >
            {i + 1 === ctx.cards.length ? "See progress" : "Next question"}
          </button>
        </>
      ) : (
        <button
          className="primary"
          onClick={async () =>
            set(await ctx.act("attempt", { id: c.id, response }))
          }
        >
          {response ? "Submit answer" : "Skip and review"}
        </button>
      )}
    </div>
  );
}
