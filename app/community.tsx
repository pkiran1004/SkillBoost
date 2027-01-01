"use client";
import { useEffect, useState } from "react";
import { MemberControls } from "./controls";
import { api, Row, notice } from "./shared";
import { call } from "./study";
import { compress } from "./forms";
export function Discover({ ctx: c }: { ctx: Row }) {
  const [query, find] = useState(""),
    [data, put] = useState<Row>({});
  useEffect(() => {
    let stopped = false;
    const timer = setTimeout(async () => {
      try {
        const [d, p, f, n, m] = await Promise.all([
          api("discover", { search: query }),
          api("people", { search: query }),
          api("feed", { mode: "Explore", search: query }),
          api("feed", { mode: "Notes", search: query }),
          c.flags.materials ? api("materials", { search: query }) : {},
        ]);
        if (!stopped)
          put({
            ...d,
            ...p,
            lessons: f.cards,
            notes: n.cards,
            materials: (m as Row).items || [],
          });
      } catch (e: any) {
        notice(e.message);
      }
    }, 220);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [query, c.flags.materials]);
  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Search SkillBoost</h2>
        <input
          type="search"
          maxLength={60}
          placeholder="People, subjects, cards, files and plans"
          value={query}
          onChange={(e) => find(e.target.value)}
        />
        <div className="actions">
          {data.trending?.map((x: Row) => (
            <button className="soft" key={x.tech} onClick={() => find(x.tech)}>
              #{x.tech} · {x.total}
            </button>
          ))}
        </div>
      </section>
      <section className="panel stack">
        <h3>Study partners</h3>
        <small>Opt-in public learners in your field appear first.</small>
        {data.partners?.map((x: Row) => (
          <button key={x.handle} onClick={() => c.go("/u/" + x.handle)}>
            @{x.handle} · {x.field}
          </button>
        ))}
        <button onClick={() => c.go("/privacy")}>Partner preferences</button>
      </section>
      {data.people &&
        Object.entries({
          lessons: "/post/",
          notes: "/post/",
          people: "/u/",
          materials: "/materials/",
          plans: "/plans",
        }).map(([k, url]) => (
          <details open key={k} className="panel">
            <summary>
              {k} · {data[k].length}
            </summary>
            {data[k].map((r: Row) => (
              <button
                key={r.id}
                onClick={() =>
                  c.go(
                    url +
                      (k === "plans"
                        ? ""
                        : r.uuid ||
                          (r.handle && k === "people" && r.handle) ||
                          r.id),
                  )
                }
              >
                {r.title || "@" + r.handle}
              </button>
            ))}
          </details>
        ))}
    </div>
  );
}
export function Notifications({ ctx: c }: { ctx: Row }) {
  const [data, put] = useState<Row>(),
    [who, select] = useState(""),
    [body, type] = useState(""),
    [messages, list] = useState<Row[]>([]);
  const load = async () => {
    const d = await call("notifications");
    if (d) put(d);
  };
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    list([]);
    if (!who || !c.flags.messaging) return;
    let stop = false;
    const update = async () => {
      const d = await call("thread", { handle: who });
      if (!stop) list(d?.messages || []);
    };
    update();
    const t = setInterval(() => {
      if (!document.hidden) update();
    }, 20000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [who, c.flags.messaging]);
  if (!data) return <div className="skeleton" />;
  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Reminders</h2>
        <button onClick={() => c.go("/inbox")}>
          {c.links?.filter(
            (r: Row) => r.dst === c.me.id && r.state === "pending",
          ).length || 0}{" "}
          follow requests · Manage connections
        </button>
        <button onClick={() => c.go("/review")}>
          {c.stats?.due || 0} cards due for review
        </button>
        {c.plans
          ?.filter((p: Row) => p.tasks.some((t: Row) => !t.done))
          .map((p: Row) => (
            <button key={p.id} onClick={() => c.go("/plans")}>
              {p.title} · due {p.deadline}
            </button>
          ))}
        {data.invites.map((x: Row) => (
          <div key={x.id}>
            <button onClick={() => c.go("/post/" + x.id)}>
              Coauthor invitation · {x.title} by @{x.handle}
            </button>
            <div className="actions">
              {[true, false].map((accept) => (
                <button
                  key={String(accept)}
                  onClick={async () => {
                    await call("respond", { id: x.id, accept });
                    load();
                  }}
                >
                  {accept ? "Accept publicly" : "Decline"}
                </button>
              ))}
            </div>
          </div>
        ))}
        {data.comments.map((x: Row, i: number) => (
          <button key={i} onClick={() => c.go("/post/" + x.id)}>
            @{x.handle} on {x.title} · {x.body}
          </button>
        ))}
      </section>
      <section className="panel stack">
        <h2>Messages and quiz battles</h2>
        <small>
          Available to mutual followers. Battles compare this week’s challenge
          points.
        </small>
        <select
          aria-label="Mutual follower"
          value={who}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Select a connection</option>
          {data.contacts.map((x: Row) => (
            <option key={x.handle} value={x.handle}>
              @{x.handle}
              {x.lastMessage ? " · messages" : ""}
            </option>
          ))}
        </select>
        {who && (
          <>
            <button
              className="soft"
              onClick={async () => {
                if (await call("duel", { handle: who })) {
                  await load();
                  c.go("/learning/challenge");
                }
              }}
            >
              Challenge @{who}
            </button>
            {c.flags.messaging ? (
              <>
                <div className="thread">
                  {messages.map((m) => (
                    <p className={m.mine ? "outgoing" : ""} key={m.id}>
                      <small>
                        {m.mine ? "You" : who} · {m.created}
                      </small>
                      {m.body}
                    </p>
                  ))}
                </div>
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const d = await call("message", { handle: who, body });
                    if (d) {
                      list(d.messages);
                      type("");
                    }
                  }}
                >
                  <input
                    required
                    maxLength={1500}
                    aria-label="Message"
                    value={body}
                    onChange={(e) => type(e.target.value)}
                  />
                  <button className="primary">Send message</button>
                </form>
              </>
            ) : (
              <small>Direct messages are disabled.</small>
            )}
          </>
        )}
        {data.duels.map((x: Row) => (
          <button
            key={x.handle}
            onClick={async () => {
              if (x.points === null && !x.invited) {
                await call("duel", { handle: x.handle });
                await load();
              } else c.go("/learning/challenge");
            }}
          >
            @{x.handle} ·{" "}
            {x.points === null
              ? x.invited
                ? "Waiting for opponent"
                : "Accept and share weekly score"
              : x.points + " points · Play"}
          </button>
        ))}
      </section>
      <section className="panel stack">
        <h3>Login alerts</h3>
        {data.logins.map((x: Row, i: number) => (
          <p key={i}>
            {x.action} · {x.created}
          </p>
        ))}
        <button onClick={() => c.go("/privacy")}>Review active devices</button>
      </section>
    </div>
  );
}
export function Privacy({ ctx: c }: { ctx: Row }) {
  const [d, set] = useState<Row>(),
    [password, type] = useState("");
  async function load() {
    const x = await call("settings");
    if (x) set({ ...x, ...x.about });
  }
  useEffect(() => {
    load();
  }, []);
  if (!d) return <div className="skeleton" />;
  const change = async (a: string, b: Row) => {
    if (await call(a, b)) {
      notice("Updated");
      await load();
      type("");
    }
  };
  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Profile and portfolio</h2>
        <MemberControls d={d} c={c} change={change} />
        <small>
          {c.me.private
            ? "Approved followers can see your portfolio."
            : "Signed-in members can see your portfolio. Guests see your public posts, name and handle."}{" "}
          Partner matching and rankings require a public account.
        </small>
        <button className="soft" onClick={() => c.go("/settings")}>
          Edit account visibility and details
        </button>
        {c.flags.images &&
          ["avatar", "cover"].map((field) => (
            <div className="row" key={field}>
              <label>
                {field === "avatar" ? "Profile photo" : "Cover image"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      try {
                        await change("photo", {
                          field,
                          image: await compress(file),
                        });
                      } catch (e: any) {
                        notice(e.message);
                      }
                  }}
                />
              </label>
              <button onClick={() => change("photo", { field, clear: true })}>
                Remove
              </button>
            </div>
          ))}
        {["skills", "experience", "portfolio", "url"].map((k, i) => (
          <label key={k}>
            {
              [
                "Skills",
                "Experience",
                "Projects and achievements",
                "Portfolio link (HTTPS)",
              ][i]
            }
            {k === "portfolio" ? (
              <textarea
                value={d[k] || ""}
                maxLength={1800}
                onChange={(e) => set({ ...d, [k]: e.target.value })}
              />
            ) : (
              <input
                value={d[k] || ""}
                onChange={(e) => set({ ...d, [k]: e.target.value })}
              />
            )}
          </label>
        ))}
        {["ranked", "matchable"].map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={!!d[k]}
              onChange={(e) => set({ ...d, [k]: e.target.checked })}
            />{" "}
            {k === "ranked"
              ? "Join weekly rankings"
              : "Let learners find me as a study partner"}
          </label>
        ))}
        <button
          className="primary"
          onClick={() =>
            change("preferences", {
              skills: d.skills || "",
              experience: d.experience || "",
              portfolio: d.portfolio || "",
              url: d.url || "",
              ranked: !!d.ranked,
              matchable: !!d.matchable,
            })
          }
        >
          Save portfolio
        </button>
        <button onClick={() => c.go("/u/" + c.me.handle)}>View profile</button>
      </section>
      <section className="panel stack">
        <h3>Sign-in protection</h3>
        {c.google &&
          c.me.role === "learner" &&
          (d.linked ? (
            <button onClick={() => change("disconnect", {})}>
              Disconnect Google
            </button>
          ) : (
            <button
              onClick={() =>
                location.assign(new URL("/api/google", location.origin))
              }
            >
              Link Google with the same verified email
            </button>
          ))}
        <small>
          Privileged accounts always require an email code. Learner two-step
          verification requires a verified email. Use password login when it is
          enabled.
        </small>
        <input
          type="password"
          placeholder="Current password"
          value={password}
          onChange={(e) => type(e.target.value)}
        />
        <button
          disabled={!password}
          onClick={() => change("mfa", { password, enabled: !d.mfa })}
        >
          {d.mfa ? "Disable" : "Enable"} email second factor
        </button>
        <h3>Active devices</h3>
        {d.devices.map((x: Row, i: number) => (
          <div key={i}>
            <small>
              {x.label || "Previous session"} · Expires {x.expires}
            </small>
            {x.currentDevice
              ? "Current device"
              : x.id && (
                  <button onClick={() => change("revoke", { id: x.id })}>
                    Revoke
                  </button>
                )}
          </div>
        ))}
        <button
          className="soft"
          onClick={() => change("revoke", { all: true })}
        >
          Sign out other devices
        </button>
      </section>
    </div>
  );
}
export function Operations({ ctx: c }: { ctx: Row }) {
  const [ops, set] = useState<Row>(),
    [d, edit] = useState<Row>({ ...c.site, domain: c.domains[0]?.id });
  useEffect(() => {
    call("ops").then(set);
  }, [c.events]);
  if (!ops) return null;
  return (
    <section className="panel stack">
      <h2>Operations</h2>
      <div className="grid2">
        {Object.entries(ops.metrics).map(([k, v]) => (
          <div key={k}>
            <small>{k.replace(/[A-Z]/g, (m) => " " + m.toLowerCase())}</small>
            <b>{String(v ?? "No record")}</b>
          </div>
        ))}
      </div>
      <small>
        Scanner {ops.scanner ? "configured" : "not configured"} · Last backup{" "}
        {c.site.backupAt || "not recorded"}
      </small>
      {ops.reports.map((x: Row) => (
        <div className="row" key={x.id}>
          <button onClick={() => c.go("/post/" + x.target)}>
            Report for #{x.target}
          </button>
          <button onClick={() => c.act("resolve", { id: x.id })}>
            Resolve
          </button>
        </div>
      ))}
      {c.me.role !== "moderator" && (
        <details>
          <summary>Site, technologies and badges</summary>
          <div className="stack">
            <label>
              Site label
              <input
                value={d.brand}
                onChange={(e) => edit({ ...d, brand: e.target.value })}
              />
            </label>
            <label>
              Announcement
              <textarea
                value={d.announcement}
                onChange={(e) => edit({ ...d, announcement: e.target.value })}
              />
            </label>
            <button
              className="primary"
              onClick={() =>
                c.act("platform", {
                  brand: d.brand,
                  announcement: d.announcement,
                })
              }
            >
              Save site settings
            </button>
            <select
              aria-label="Technology category"
              value={d.domain}
              onChange={(e) => edit({ ...d, domain: +e.target.value })}
            >
              {c.domains.map((x: Row) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <input
              placeholder="Technology name"
              onChange={(e) => edit({ ...d, name: e.target.value })}
            />
            <button
              onClick={() => c.act("tech", { domain: d.domain, name: d.name })}
            >
              Add technology
            </button>
            {c.technologies
              .filter((x: Row) => x.domain === d.domain)
              .map((x: Row) => (
                <button
                  key={x.id}
                  onClick={() => c.act("toggleTech", { id: x.id })}
                >
                  {x.active ? "Disable" : "Enable"} {x.name}
                </button>
              ))}
            <button
              onClick={() => {
                const handle = prompt(
                  "Toggle creator badge for verified username",
                );
                if (handle) c.act("verifyBadge", { handle });
              }}
            >
              Toggle creator badge
            </button>
          </div>
        </details>
      )}
    </section>
  );
}
