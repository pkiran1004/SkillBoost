"use client";
import { useState, useEffect } from "react";
import { Row, Portrait, categories, notice } from "./shared";
import { call } from "./study";
const iso = (s: string) => new Date(s).toISOString();
const local = (s: string) =>
  new Date(s.replace(" ", "T") + "Z").toLocaleString();
function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>;
}
export function MemberControls({
  d,
  c,
  change,
}: {
  d: Row;
  c: Row;
  change: (a: string, b: Row) => Promise<void>;
}) {
  const [portrait, set] = useState(d.portrait || "initials");
  return (
    <>
      <div className="row">
        <Portrait large user={{ ...c.me, ...d, portrait }} />
        <div>
          <strong>Default avatar</strong>
          <select
            aria-label="Default avatar"
            value={portrait}
            onChange={(e) => set(e.target.value)}
          >
            <option value="initials">Initial</option>
            <option value="man">👨 Male</option>
            <option value="woman">👩 Female</option>
            <option value="person">🧑 Neutral</option>
          </select>
        </div>
      </div>
      <small>
        Uploaded photos take priority. Remove your photo to show the default
        avatar.
      </small>
      <label>
        <input
          type="checkbox"
          checked={!!d.mailOpt}
          onChange={(e) =>
            change("memberOptions", { portrait, mailOpt: e.target.checked })
          }
        />{" "}
        Receive optional SkillBoost announcements by email
      </label>
      <button
        className="soft"
        onClick={() =>
          change("memberOptions", { portrait, mailOpt: !!d.mailOpt })
        }
      >
        Save avatar
      </button>
      <details>
        <summary>Topic reminders by email</summary>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = fields(form);
            const result = await call("remind", { ...f, when: iso(f.when) });
            if (result) {
              form.reset();
              await change("settings", {});
            }
          }}
        >
          <label>
            Study topic
            <input name="title" required maxLength={100} list="study-topics" />
          </label>
          <datalist id="study-topics">
            {c.topics?.map((t: Row, i: number) => (
              <option key={i}>{t.tech + " · " + t.name}</option>
            ))}
          </datalist>
          <label>
            Reminder note
            <textarea name="body" maxLength={600} />
          </label>
          <label>
            Local date and time
            <input type="datetime-local" required name="when" />
          </label>
          <small>
            {Intl.DateTimeFormat().resolvedOptions().timeZone} · Sent on the
            next mail run after the selected time. Avoid confidential details.
          </small>
          <button className="primary">Schedule reminder</button>
        </form>
        <div className="control-list">
          {d.reminders?.map((r: Row) => (
            <div key={r.id}>
              {r.title} · {local(r.due)} · {r.state}
              {r.state === "queued" && (
                <button onClick={() => change("cancelReminder", { id: r.id })}>
                  Cancel reminder
                </button>
              )}
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
type Run = (action: string, payload: Row) => Promise<boolean>;
function MailControl({ c, d, run }: { c: Row; d: Row; run: Run }) {
  const [f, set] = useState<Row>({ category: "", domain: 0, search: "" }),
    [rows, list] = useState<Row[]>([]),
    [ids, choose] = useState<number[]>([]);
  function filter(p: Row) {
    set({ ...f, ...p });
    list([]);
    choose([]);
  }
  async function search(after = 0) {
    const r = await call("recipients", { ...f, after });
    if (r) {
      list(r.rows);
      choose([]);
      if (!r.rows.length) notice("No eligible recipients");
    }
  }
  return (
    <details>
      <summary>Send a community email</summary>
      <div className="stack">
        <small>
          Only verified, active members who opted in. Each email is sent
          individually. Up to 50 per batch and 200 per UTC day.
        </small>
        <label>
          Category
          <select
            value={f.category}
            onChange={(e) => filter({ category: e.target.value })}
          >
            <option value="">All categories</option>
            {categories.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Field
          <select
            value={f.domain}
            onChange={(e) => filter({ domain: +e.target.value })}
          >
            <option value="0">All fields</option>
            {c.domains.map((x: Row) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Name or username
          <input
            value={f.search}
            onChange={(e) => filter({ search: e.target.value })}
          />
        </label>
        <div className="row">
          <button className="soft" onClick={() => search()}>
            Find recipients
          </button>
          {rows.length === 50 && (
            <button onClick={() => search(rows[49].id)}>Next 50</button>
          )}
          {!!rows.length && (
            <button
              onClick={() =>
                choose(ids.length === rows.length ? [] : rows.map((x) => x.id))
              }
            >
              Toggle this page
            </button>
          )}
        </div>
        <div className="control-list">
          {rows.map((x) => (
            <label key={x.id}>
              <input
                type="checkbox"
                checked={ids.includes(x.id)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...ids, x.id]
                      : ids.filter((i) => i !== x.id),
                  )
                }
              />
              @{x.handle} · {x.name} · {x.category}
            </label>
          ))}
        </div>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              b = fields(form);
            if (
              confirm(
                "Queue “" +
                  b.title +
                  "” for " +
                  ids.length +
                  " selected members?",
              ) &&
              (await run("broadcast", { ...b, ids }))
            ) {
              form.reset();
              choose([]);
            }
          }}
        >
          <label>
            Subject
            <input required name="title" maxLength={100} />
          </label>
          <label>
            Plain text message
            <textarea name="body" required maxLength={3000} />
          </label>
          <button className="primary" disabled={!ids.length || !d.mail}>
            Queue for {ids.length} recipients
          </button>
        </form>
        <div className="control-list">
          {d.deliveries.map((x: Row) => (
            <div key={x.id}>
              @{x.handle} · {x.title} · {x.state}
              {x.state === "queued" && (
                <button onClick={() => run("cancelDelivery", { id: x.id })}>
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
function Backups({ d, run }: { d: Row; run: Run }) {
  const [selected, set] = useState<Row>({});
  function job(operation: string, archive?: string) {
    if (["delete", "restore"].includes(operation)) {
      set({ operation, archive });
      return;
    }
    return run("backupJob", { operation, archive });
  }
  return (
    <details>
      <summary>Backups and restoration</summary>
      <div className="stack">
        <small>
          Encrypted storage {d.backup ? "configured" : "needs configuration"} ·
          Drive {d.drive ? "configured" : "off"} · Recovery database{" "}
          {d.recovery ? "configured" : "off"}
        </small>
        <div className="row">
          <button
            className="soft"
            disabled={!d.backup}
            onClick={() => job("db")}
          >
            Back up database
          </button>
          <button
            className="primary"
            disabled={!d.backup}
            onClick={() => job("full")}
          >
            Back up full site
          </button>
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const x = fields(e.currentTarget);
            run("backupSchedule", {
              hour: +x.hour,
              day: +x.day,
              sync: x.sync === "on",
            });
          }}
        >
          <label>
            Daily database backup · UTC
            <select name="hour" defaultValue={d.config.dbHour}>
              <option value="-1">Off</option>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {h}:00 UTC
                </option>
              ))}
            </select>
          </label>
          <label>
            Replace one daily run with a full backup
            <select name="day" defaultValue={d.config.fullDay}>
              <option value="-1">Never</option>
              {[
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
                "Sunday",
              ].map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              name="sync"
              disabled={!d.drive}
              defaultChecked={!!d.config.driveSync}
            />{" "}
            Upload new archives to Google Drive
          </label>
          <button className="soft">Save schedule</button>
        </form>
        {d.drive && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              job("download", fields(e.currentTarget).archive);
            }}
          >
            <label>
              Exact Drive filename
              <input name="archive" required placeholder="full-… .sbk" />
            </label>
            <button>Fetch and verify</button>
          </form>
        )}
        <strong>Local archives</strong>
        <div className="control-list">
          {d.archives.map((x: Row) => (
            <div key={x.name}>
              {x.name} · {(x.bytes / 1048576).toFixed(2)} MiB
              <div className="row">
                {["verify", "upload", "restore", "delete"].map((op) => (
                  <button
                    className="soft"
                    key={op}
                    disabled={
                      (op === "upload" && !d.drive) ||
                      (op === "restore" && !d.recovery)
                    }
                    onClick={() => job(op, x.name)}
                  >
                    {op === "delete" ? "Delete local" : op}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {selected.archive && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = fields(form);
              form.reset();
              if (await run("backupJob", { ...selected, ...f })) set({});
            }}
          >
            <strong>
              {selected.operation === "restore"
                ? "Restore to an EMPTY recovery target. Traffic will stay on the current site."
                : "Permanently delete this local archive."}
            </strong>
            <label>
              Retype {selected.archive}
              <input name="confirm" autoComplete="off" required />
            </label>
            <label>
              Owner password
              <input
                type="password"
                name="password"
                required
                autoComplete="current-password"
              />
            </label>
            <div className="row">
              <button className="primary">Confirm {selected.operation}</button>
              <button type="button" onClick={() => set({})}>
                Cancel
              </button>
            </div>
          </form>
        )}
        <strong>Backup and restore history · UTC</strong>
        <div className="control-list">
          {d.jobs.map((x: Row) => (
            <div key={x.id}>
              <b>
                #{x.id} · {x.operation} · {x.state}
              </b>
              <p>
                {x.archive} {x.detail}
              </p>
              <small>
                {x.created} {x.finished && " → " + x.finished} ·{" "}
                {x.actor ? "User " + x.actor : "Schedule"}
              </small>
              {x.state === "queued" && (
                <button onClick={() => run("cancelJob", { id: x.id })}>
                  Cancel job
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
export function ControlRoom({ c }: { c: Row }) {
  const [d, update] = useState<Row>(),
    [busy, wait] = useState(false);
  async function load() {
    const x = await call("console");
    if (x) update(x);
  }
  useEffect(() => {
    load();
  }, []);
  async function run(action: string, payload: Row) {
    if (busy) return false;
    wait(true);
    const r = await call(action, payload);
    if (r) {
      notice("Saved");
      await load();
    }
    wait(false);
    return !!r;
  }
  if (!d) return <button onClick={load}>Load site controls</button>;
  return (
    <section className="panel stack ops">
      <div className="row">
        <h2>Site controls</h2>
        <button className="push soft" onClick={load}>
          Refresh status
        </button>
      </div>
      <small>
        Last worker run ·{" "}
        {d.config.lastWorker
          ? local(d.config.lastWorker)
          : "Waiting for scheduled worker"}{" "}
        · Email {d.mail ? "configured" : "off"}
      </small>
      <fieldset disabled={busy} className="stack">
        {c.me.role === "super" && <Backups d={d} run={run} />}
        <MailControl c={c} d={d} run={run} />
        <details>
          <summary>Contact inbox</summary>
          <div className="control-list">
            {d.inquiries.map((x: Row) => (
              <div key={x.id}>
                <strong>{x.subject}</strong>
                <p>{x.body}</p>
                <small>
                  {x.email} · {local(x.created)} ·{" "}
                  {x.closed ? "Closed" : "Open"}
                </small>
                <div className="row">
                  {!x.closed && (
                    <button onClick={() => run("closeInquiry", { id: x.id })}>
                      Close
                    </button>
                  )}
                  <button
                    onClick={() =>
                      confirm("Delete this inquiry?") &&
                      run("deleteInquiry", { id: x.id })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </details>
        <details>
          <summary>Sign-in prompt and promotions</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run("promptSettings", {
                seconds: +fields(e.currentTarget).seconds,
              });
            }}
          >
            <label>
              Guest sign-in prompt delay in seconds · 0 disables it
              <input
                type="number"
                name="seconds"
                min="0"
                max="120"
                defaultValue={d.config.promptSeconds}
                required
              />
            </label>
            <button className="soft">Save prompt</button>
          </form>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                b = fields(form);
              if (
                await run("promotion", {
                  ...b,
                  starts: iso(b.starts),
                  ends: iso(b.ends),
                })
              )
                form.reset();
            }}
          >
            <h3>New sponsored placement</h3>
            {Object.entries({
              placement: ["banner", "popup"],
              routeName: [
                "all",
                "home",
                "people",
                "explore",
                "post",
                "u",
                "learning",
                "materials",
                "notes",
                "library",
                "review",
                "saved",
                "interview",
                "plans",
                "groups",
                "discover",
              ],
              audience: ["all", "guests", "members"],
            }).map(([key, choices]) => (
              <label key={key}>
                {key === "routeName" ? "Page" : key}
                <select name={key}>
                  {choices.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Headline
              <input name="title" maxLength={100} required />
            </label>
            <label>
              Message
              <textarea name="body" maxLength={400} required />
            </label>
            <label>
              Destination · HTTPS
              <input name="url" type="url" required />
            </label>
            <label>
              Starts · local time
              <input type="datetime-local" name="starts" required />
            </label>
            <label>
              Ends · local time
              <input type="datetime-local" name="ends" required />
            </label>
            <button className="primary">Schedule promotion</button>
          </form>
          <div className="control-list">
            {d.ads.map((x: Row) => (
              <div key={x.id}>
                <strong>{x.title}</strong> · {x.routeName} · {x.placement} ·{" "}
                {x.audience}
                <p>{x.url}</p>
                <small>
                  {local(x.starts)} – {local(x.ends)}
                </small>
                <div className="row">
                  <button onClick={() => run("togglePromotion", { id: x.id })}>
                    {x.active ? "Pause" : "Enable"}
                  </button>
                  <button
                    onClick={() =>
                      confirm("Remove promotion?") &&
                      run("deletePromotion", { id: x.id })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </details>
        <details>
          <summary>Cache management</summary>
          <small>
            Brand cache revision {d.config.cacheRevision}. Browsers update on
            the next app refresh. Cloudflare purges only this site’s home page
            and brand files.
          </small>
          <button onClick={() => run("purgeCache", { cloud: false })}>
            Refresh browser brand cache
          </button>
          <button
            disabled={!d.purgeReady}
            onClick={() =>
              confirm("Purge this site’s public Cloudflare assets?") &&
              run("purgeCache", { cloud: true })
            }
          >
            Purge Cloudflare and refresh brand cache
          </button>
        </details>
      </fieldset>
    </section>
  );
}
