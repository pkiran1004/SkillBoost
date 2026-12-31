"use client";
import { useEffect, useState, useRef, useEffectEvent } from "react";
import {
  House,
  Files,
  Compass,
  NotebookPen,
  Route,
  Mic,
  Bookmark,
  Users,
  Clock3,
  Settings,
  Shield,
  Plus,
  Sun,
  Moon,
  Search,
  ArrowUpRight,
  Lock,
  ChevronRight,
  Menu,
  X,
  Library,
  UserRound,
  RefreshCw,
} from "lucide-react";
import { motion } from "motion/react";
import { api, Row, Card, Interview, notice } from "./shared";
import { Materials } from "./materials";
import { Groups } from "./groups";
import { Account, Editor, Plans } from "./forms";
import { progress } from "../lib/planner";
const links = [
  ["", "Home", House],
  ["explore", "Explore", Compass],
  ["people", "People", Users],
  ["notes", "Notes", NotebookPen],
  ["materials", "Materials", Files],
  ["plans", "Study plans", Route],
  ["interview", "Interview", Mic],
  ["review", "Review", Clock3],
  ["saved", "Saved", Bookmark],
  ["library", "My posts", Library],
  ["groups", "Groups", Users],
  ["inbox", "Connections", UserRound],
  ["settings", "Settings", Settings],
  ["admin", "Admin", Shield],
] as const;
const modes: Record<string, string> = {
  "": "For you",
  explore: "Explore",
  notes: "Notes",
  review: "Review",
  saved: "Saved",
  library: "Library",
  u: "Creator",
  post: "Post",
  interview: "Interview",
};
export default function Workspace() {
  const [kind, format] = useState(""),
    [difficulty, level] = useState("");
  const [data, put] = useState<Row>({}),
    [path, pathSet] = useState(""),
    [tab, change] = useState("For you"),
    [domain, filter] = useState(0),
    [search, find] = useState(""),
    [msg, say] = useState(""),
    [dark, theme] = useState(false),
    [open, menu] = useState(false),
    [initial, start] = useState<Row>({}),
    [refresh, bump] = useState(0),
    [busy, wait] = useState(true);
  const seq = useRef(0);
  const [page = "", slug] = path.split("/"),
    mode = page ? modes[page] : tab;
  const { me, flags = {}, domains = [], cards = [], creator } = data;
  function go(url: string, push = true) {
    if (push) history.pushState(null, "", url);
    pathSet(url.slice(1));
    format("");
    level("");
    menu(false);
    find("");
    filter(0);
    change("For you");
    bump((n) => n + 1);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    go(location.pathname, false);
    theme(localStorage.theme === "dark");
    const pop = () => go(location.pathname, false),
      toast = (e: any) => say(e.detail),
      focus = () => bump((n) => n + 1);
    window.addEventListener("popstate", pop);
    window.addEventListener("notice", toast);
    window.addEventListener("focus", focus);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("notice", toast);
      window.removeEventListener("focus", focus);
    };
  }, []);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => say(""), 4500);
      return () => clearTimeout(t);
    }
  }, [msg]);
  async function load(before = 0) {
    const ticket = ++seq.current;
    if (!before) wait(true);
    try {
      const base = await api("init"),
        user = base.me,
        extra: Row = {};
      const jobs: Promise<void>[] = [];
      function get(a: string, b = {}) {
        jobs.push(
          api(a, b).then((r) => {
            Object.assign(extra, r);
          }),
        );
      }
      if (page === "u")
        extra.creator = (await api("creator", { handle: slug })).creator;
      if (user) get("plans");
      if (page === "groups" && user) {
        get("groups");
        if (slug) get("workspace", { gid: Number(slug) });
      }
      if (page === "people") get("people", { search });
      if (page === "inbox" && user) get("inbox");
      if (page === "admin" && user) get("admin");
      if (mode && !extra.creator?.locked)
        get("feed", {
          mode,
          search,
          domain,
          kind,
          difficulty,
          before,
          owner: extra.creator?.id,
          id:
            ["post", "interview"].includes(page) && slug
              ? Number(slug)
              : undefined,
        });
      await Promise.all(jobs);
      if (ticket === seq.current)
        put({
          ...base,
          ...extra,
          cards: before ? [...cards, ...extra.cards] : extra.cards || [],
        });
    } catch (e: any) {
      if (ticket === seq.current) {
        say(e.message);
        put((prev) => ({
          me: prev.me,
          flags: prev.flags,
          domains: prev.domains,
          cards: [],
        }));
      }
    } finally {
      if (ticket === seq.current) wait(false);
    }
  }
  const reload = useEffectEvent(() => load());
  useEffect(() => {
    reload();
  }, [path, tab, domain, search, refresh, kind, difficulty]);
  async function act(a: string, b: Row = {}) {
    if (!me && !["login", "register", "reset", "code"].includes(a)) {
      go("/settings");
      return;
    }
    try {
      const r = await api(a, b);
      if (
        [
          "comments",
          "comment",
          "attempt",
          "summary",
          "export",
          "history",
        ].includes(a)
      )
        return r;
      if (r.challenge || r.message) return r;
      if (
        ["login", "register", "code", "logout", "erase", "block"].includes(a)
      ) {
        start({});
        put({});
        go(
          page === "materials" &&
            slug &&
            ["login", "code", "register"].includes(a)
            ? "/materials/" + slug
            : "/",
        );
      } else if (a === "write") {
        start({});
        go(b.status === "note" ? "/notes" : "/library");
        say(r.localOnly ? "Image stored locally" : "Saved");
      } else {
        if (!["liked", "learned", "saved", "task"].includes(a)) say("Updated");
        await load();
      }
      return r;
    } catch (e: any) {
      say(e.message);
    }
  }
  function edit(c: Row = {}) {
    start(c);
    go("/create");
  }
  const ctx: Row = {
    ...data,
    gid: Number(slug),
    go,
    act,
    edit,
    mode,
    initial,
    cards,
  };
  const active = data.plans?.[0];
  const title =
    links.find((l) => l[0] === page)?.[1] ||
    ({ create: "Composer", post: "Shared lesson", u: "Profile" } as Row)[
      page
    ] ||
    "Home";
  const nav = links.filter(([k]) =>
    k === "materials"
      ? flags.materials
      : k === "admin"
        ? ["admin", "super", "moderator"].includes(me?.role)
        : k === "interview"
          ? flags.practice
          : true,
  );
  const guest =
    !me && !["", "explore", "people", "u", "post", "settings"].includes(page);
  const feeds = mode && page !== "interview";
  return (
    <div className={dark ? "shell dark" : "shell"}>
      <div className="wrap">
        <aside className={open ? "open" : ""}>
          <div className="row">
            <img className="logo" alt="SkillBoost" src="/logo.webp" />
            <button className="mobile" onClick={() => menu(false)}>
              <X />
            </button>
          </div>
          {nav.map(([k, label, Icon]) => (
            <button
              key={k}
              className={k === page ? "selected" : ""}
              onClick={() => go("/" + k)}
            >
              <Icon />
              {label}
            </button>
          ))}
          {flags.posts && (
            <button className="primary" onClick={() => edit()}>
              <Plus />
              Create post
            </button>
          )}
        </aside>
        <main>
          <header>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => menu(true)}
            >
              <Menu />
            </button>
            <h1>{title}</h1>
            <button
              className="push"
              aria-label="Refresh"
              onClick={() => load()}
            >
              <RefreshCw />
            </button>
            <button
              aria-label="Theme"
              onClick={() => {
                theme(!dark);
                localStorage.theme = dark ? "light" : "dark";
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="soft"
              onClick={() => go(me ? "/u/" + me.handle : "/settings")}
            >
              {me ? "@" + me.handle : "Sign in"}
            </button>
          </header>
          <div className="columns">
            <motion.div
              className="stack content"
              key={path}
              initial={{ opacity: 0.5, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
            >
              {!data.flags ? (
                busy ? (
                  <div className="skeleton" />
                ) : (
                  <button onClick={() => load()}>Retry connection</button>
                )
              ) : guest || page === "settings" ? (
                <Account ctx={ctx} />
              ) : (
                <>
                  {!page && (
                    <>
                      <section className="hero">
                        <div className="art">
                          <span>↑</span>
                        </div>
                        <small>DAILY LEARNING</small>
                        <h2>
                          {me
                            ? "Welcome, " + me.name.split(" ")[0]
                            : "One lesson at a time."}
                        </h2>
                        <p>
                          {active
                            ? active.title +
                              " · " +
                              progress(active.tasks) +
                              "% complete"
                            : "Build a study plan around your next goal."}
                        </p>
                        <button onClick={() => go("/plans")}>
                          {active ? "Continue plan" : "Plan my learning"}{" "}
                          <ArrowUpRight />
                        </button>
                      </section>
                      <div className="tabs">
                        {["For you", "Following"].map((t) => (
                          <button
                            key={t}
                            className={tab === t ? "chosen" : ""}
                            onClick={() =>
                              t === "Following" && !me
                                ? go("/settings")
                                : change(t)
                            }
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {page === "u" && creator && (
                    <section className="panel stack">
                      <h2>
                        {creator.name} {creator.private ? <Lock /> : null}
                      </h2>
                      <small>@{creator.handle}</small>
                      {!creator.locked && (
                        <>
                          <p>
                            {creator.bio} {creator.interests}
                          </p>
                          <strong>
                            {creator.followers} followers · {creator.following}{" "}
                            following
                          </strong>
                        </>
                      )}
                      <div className="actions">
                        {creator.id === me?.id ? (
                          <>
                            <button onClick={() => go("/settings")}>
                              Edit profile
                            </button>
                            <button onClick={() => go("/inbox")}>
                              Manage followers
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              className="primary"
                              onClick={() =>
                                act(creator.state ? "cancel" : "follow", {
                                  handle: slug,
                                })
                              }
                            >
                              {creator.state === "accepted"
                                ? "Following"
                                : creator.state
                                  ? "Requested"
                                  : "Follow"}
                            </button>
                            {me && (
                              <button
                                onClick={() =>
                                  confirm(
                                    "Block this account? Shared plan access ends and you will leave mutual groups you do not own.",
                                  ) && act("block", { handle: slug })
                                }
                              >
                                Block
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </section>
                  )}
                  {page === "create" && <Editor ctx={ctx} />}
                  {page === "materials" &&
                    (flags.materials ? (
                      <Materials key={me.id} ctx={ctx} uuid={slug} />
                    ) : (
                      <p>Study materials are unavailable.</p>
                    ))}
                  {page === "groups" && <Groups ctx={ctx} />}
                  {page === "plans" && <Plans ctx={ctx} />}
                  {page === "notes" && (
                    <button
                      className="primary"
                      onClick={() => edit({ status: "note", audience: "me" })}
                    >
                      <Plus />
                      Add private note
                    </button>
                  )}
                  {(page === "people" ||
                    (mode && page !== "post" && !creator?.locked)) && (
                    <div className="row filters">
                      <Search />
                      <input
                        type="search"
                        placeholder={
                          page === "people"
                            ? "Find a creator"
                            : "Search lessons"
                        }
                        value={search}
                        onChange={(e) => find(e.target.value)}
                      />
                      {mode && (
                        <select
                          aria-label="Filter category"
                          value={domain}
                          onChange={(e) => filter(Number(e.target.value))}
                        >
                          <option value={0}>All fields</option>
                          {domains
                            .filter((d: Row) => d.active)
                            .map((d: Row) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  )}
                  {page === "explore" && (
                    <div className="grid2">
                      <select
                        aria-label="Format"
                        value={kind}
                        onChange={(e) => format(e.target.value)}
                      >
                        <option value="">All formats</option>
                        {[
                          "Lesson",
                          "Command",
                          "Checklist",
                          "Interview",
                          "Challenge",
                        ].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Difficulty"
                        value={difficulty}
                        onChange={(e) => level(e.target.value)}
                      >
                        <option value="">All levels</option>
                        {["Beginner", "Intermediate", "Advanced"].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {page === "people" &&
                    data.people?.map((p: Row) => (
                      <button
                        className="panel"
                        key={p.id}
                        onClick={() => go("/u/" + p.handle)}
                      >
                        {p.name} · @{p.handle} {p.private ? <Lock /> : null}
                        <ChevronRight className="push" />
                      </button>
                    ))}
                  {page === "inbox" && (
                    <div className="panel stack">
                      {!data.links?.length && "No connections yet."}
                      {data.links?.map((l: Row) => {
                        const incoming = l.dst === me.id;
                        return (
                          <div className="actions" key={l.src + "-" + l.dst}>
                            <b>@{l.handle}</b>
                            {l.state === "blocked"
                              ? "Blocked"
                              : incoming
                                ? l.state === "pending"
                                  ? "Request"
                                  : "Follower"
                                : l.state === "pending"
                                  ? "Requested"
                                  : "Following"}
                            {incoming && l.state === "pending" && (
                              <button
                                className="soft"
                                onClick={() => act("approve", l)}
                              >
                                Approve
                              </button>
                            )}
                            <button
                              onClick={() =>
                                act(
                                  l.state === "blocked"
                                    ? "unblock"
                                    : incoming
                                      ? "remove"
                                      : "cancel",
                                  l,
                                )
                              }
                            >
                              {l.state === "blocked"
                                ? "Unblock"
                                : incoming
                                  ? l.state === "pending"
                                    ? "Decline"
                                    : "Remove"
                                  : "Cancel"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {page === "admin" && data.metrics && <Admin ctx={ctx} />}
                  {page === "interview" && !busy && <Interview ctx={ctx} />}
                  {feeds && (
                    <>
                      {!cards.length && !busy && (
                        <div className="panel stack">
                          {page === "post"
                            ? "This post is unavailable."
                            : creator?.locked
                              ? "Private profile. Follow to request access."
                              : "No matching cards yet."}
                          <button onClick={() => go("/people")}>
                            Find people <ChevronRight />
                          </button>
                        </div>
                      )}
                      {cards.map((c: Row) => (
                        <Card c={c} ctx={ctx} key={c.id + "-" + c.rev} />
                      ))}
                      {data.next > 0 && (
                        <button
                          className="soft"
                          onClick={() => load(data.next)}
                        >
                          More lessons
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </motion.div>
            <div className="rail stack">
              <section className="panel stack">
                <h3>{me ? "Your progress" : "Your workspace"}</h3>
                {me ? (
                  <>
                    {active && (
                      <>
                        <strong>{active.title}</strong>
                        <progress max="100" value={progress(active.tasks)} />
                        <small>Due {active.deadline}</small>
                      </>
                    )}
                    {["learned", "saved", "due"].map((k, i) => (
                      <div className="row" key={k}>
                        <span>{["Learned", "Saved", "Due for review"][i]}</span>
                        <b>{data.stats?.[k] || 0}</b>
                      </div>
                    ))}
                    <strong>
                      {data.xp || 0} XP · Level{" "}
                      {1 + Math.floor((data.xp || 0) / 30)}
                    </strong>
                    <small>
                      Earn 10 XP once per Studio interview question at 60%
                      keyword coverage.
                    </small>
                    {data.activity?.length > 0 && (
                      <>
                        <b>Attempts · last 7 days</b>
                        <div className="bars">
                          {[6, 5, 4, 3, 2, 1, 0].map((n) => {
                            const v = Number(
                              data.activity.find((x: Row) => x.ago === n)?.n ||
                                0,
                            );
                            return (
                              <div key={n}>
                                <small>{v}</small>
                                <div
                                  style={{
                                    height: Math.max(
                                      3,
                                      (50 * v) /
                                        Math.max(
                                          1,
                                          ...data.activity.map((x: Row) => x.n),
                                        ),
                                    ),
                                  }}
                                />
                                <small>{n ? n + "d" : "Now"}</small>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                    <button
                      className="soft"
                      onClick={() => edit({ status: "note", audience: "me" })}
                    >
                      <Plus /> Add note
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      Save useful cards, follow creators and practise for
                      interviews.
                    </p>
                    <button className="primary" onClick={() => go("/settings")}>
                      Get started <ChevronRight />
                    </button>
                  </>
                )}
              </section>
              <section className="panel stack">
                <h3>Explore fields</h3>
                {[...domains]
                  .filter((x) => x.active)
                  .sort((a, b) => a.id - b.id)
                  .slice(0, 5)
                  .map((x) => (
                    <button
                      key={x.id}
                      onClick={() => {
                        go("/explore");
                        filter(x.id);
                      }}
                    >
                      {x.name}
                      <ChevronRight className="push" />
                    </button>
                  ))}
              </section>
              {me && !page && (
                <small>
                  Your primary field gets priority within each page of recent
                  public lessons.
                </small>
              )}
            </div>
          </div>
        </main>
      </div>
      <nav>
        {nav.slice(0, 2).map(([k, l, I]) => (
          <button key={k} onClick={() => go("/" + k)}>
            <I />
            {l}
          </button>
        ))}
        {flags.materials && (
          <button onClick={() => go("/materials")}>
            <Files />
            Files
          </button>
        )}
        {flags.posts && (
          <button className="primary" onClick={() => edit()}>
            <Plus />
            Post
          </button>
        )}
        <button onClick={() => go("/notes")}>
          <NotebookPen />
          Notes
        </button>
        <button onClick={() => go("/plans")}>
          <Route />
          Plans
        </button>
      </nav>
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}
function Admin({ ctx: c }: { ctx: Row }) {
  return (
    <div className="stack">
      <div className="grid2">
        {Object.entries(c.metrics).map(([k, v]) => (
          <div className="panel" key={k}>
            <h2>{String(v)}</h2>
            {k}
          </div>
        ))}
      </div>
      {c.me.role !== "moderator" && (
        <>
          <details className="panel">
            <summary>Feature controls</summary>
            {Object.keys(c.flags).map((name) => (
              <button key={name} onClick={() => c.act("flag", { name })}>
                {name} · {c.flags[name] ? "On" : "Off"}
              </button>
            ))}
          </details>
          <details className="panel">
            <summary>Categories</summary>
            <button
              className="primary"
              onClick={() => {
                const name = prompt("New category");
                if (name) c.act("domain", { name });
              }}
            >
              Add category
            </button>
            {c.domains.map((x: Row) => (
              <button
                key={x.id}
                onClick={() => c.act("toggleDomain", { id: x.id })}
              >
                {x.name} · {x.active ? "Active" : "Inactive"}
              </button>
            ))}
          </details>
          <details className="panel">
            <summary>Accounts</summary>
            {c.users.map((x: Row) => (
              <div className="actions" key={x.id}>
                @{x.handle} · {x.role}
                {x.role !== "super" && (
                  <>
                    <button onClick={() => c.act("suspend", { id: x.id })}>
                      {x.disabled ? "Restore" : "Suspend"}
                    </button>
                    {c.me.role === "super" && (
                      <button
                        onClick={() => {
                          const role = prompt(
                            "admin / moderator / learner / mentor / expert / groupAdmin",
                          );
                          if (role) c.act("role", { id: x.id, role });
                        }}
                      >
                        Change role
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </details>
        </>
      )}
      <details className="panel">
        <summary>Public posts</summary>
        {c.posts.map((x: Row) => (
          <button key={x.id} onClick={() => c.act("moderate", { id: x.id })}>
            {x.status === "hidden" ? "Restore" : "Hide"} #{x.id} · {x.title}
          </button>
        ))}
      </details>
      <details className="panel">
        <summary>Audit and reports</summary>
        {c.events.map((x: Row) => (
          <p key={x.id}>
            {x.created} · {x.actor} · {x.action} · {x.target}
          </p>
        ))}
      </details>
    </div>
  );
}
