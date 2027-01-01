"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Database,
  ShieldCheck,
  MailCheck,
  Check,
  ArrowRight,
} from "lucide-react";
import { readApiResponse } from "../lib/api-response";
const steps = ["Database", "Administrator", "Verify email"];
export default function Installer({
  configured,
  pinned,
  enabled,
}: {
  configured: boolean;
  pinned: boolean;
  enabled: boolean;
}) {
  const [stage, next] = useState(0),
    [busy, wait] = useState(false),
    [error, say] = useState(""),
    [key, setKey] = useState(""),
    [admin, save] = useState<Record<string, string>>({}),
    [challenge, remember] = useState(""),
    [mail, ready] = useState(true);
  const Icon = [Database, ShieldCheck, MailCheck, Check][stage];
  return (
    <div className="shell install">
      <section className="install-card">
        <div className="install-brand">
          <img src="/logo.webp" alt="SkillBoost" />
          <small>First-time setup</small>
        </div>
        <ol>
          {steps.map((v, i) => (
            <li
              key={v}
              className={stage >= i ? "current" : ""}
              aria-current={stage === i ? "step" : undefined}
            >
              {stage > i ? <Check size={16} /> : i + 1} {v}
            </li>
          ))}
        </ol>
        <div className="stack install-body">
          <Icon size={31} color="#483bd2" />
          <h1>
            {
              [
                "Connect your database",
                "Create the first admin",
                "Verify your email",
                "SkillBoost is installed",
              ][stage]
            }
          </h1>
          {stage === 3 ? (
            <>
              <p>
                Your administrator account is ready. Remove{" "}
                <code>SB_INSTALL_TOKEN</code> from your hosting settings. Keep
                your database and email settings in place.
              </p>
              <Link className="primary" href="/settings" prefetch={false}>
                Continue to sign in →
              </Link>
            </>
          ) : !enabled ? (
            <>
              <p>Only the site owner can start installation.</p>
              <p>
                In your hosting environment, set <code>APP_URL</code> to this
                site’s HTTPS origin and <code>SB_INSTALL_TOKEN</code> to a
                private random key of at least 32 characters. Restart the
                application and refresh this page.
              </p>
              <button className="soft" onClick={() => location.reload()}>
                Check again
              </button>
            </>
          ) : (
            <form
              key={stage}
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const f = Object.fromEntries(
                  new FormData(e.currentTarget),
                ) as Record<string, string>;
                if (stage === 1 && f.password !== f.confirm) {
                  say("The passwords do not match.");
                  return;
                }
                wait(true);
                say("");
                try {
                  const profile =
                    stage === 1
                      ? {
                          name: f.name,
                          email: f.email,
                          handle: f.handle,
                          password: f.password,
                        }
                      : admin;
                  const payload =
                    stage === 0
                      ? { ...f, create: f.create === "on" }
                      : stage === 1
                        ? profile
                        : { ...profile, challenge, code: f.code };
                  const r = await readApiResponse(
                    await fetch("/api/install", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        ...payload,
                        key,
                        action: ["connect", "owner", "finish"][stage],
                      }),
                    }),
                  );
                  if (stage === 0) ready(r.mail);
                  if (stage === 1) {
                    save(profile);
                    remember(r.challenge);
                  }
                  if (stage === 2) {
                    setKey("");
                    save({});
                    remember("");
                  }
                  next(stage + 1);
                } catch (e: any) {
                  say(e.message);
                } finally {
                  wait(false);
                }
              }}
            >
              {stage === 0 ? (
                <>
                  <p>
                    {configured
                      ? "Use the database configured on this server. We’ll check the connection and initialize the SkillBoost tables."
                      : "Enter the MySQL details from your hosting panel. Use a dedicated database for this site."}
                  </p>
                  <label>
                    Private setup key
                    <input
                      required
                      type="password"
                      autoComplete="off"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      minLength={32}
                      placeholder="SB_INSTALL_TOKEN"
                    />
                  </label>
                  {!configured && (
                    <>
                      {pinned ? (
                        <small>
                          The database host and port are set on the server.
                        </small>
                      ) : (
                        <label>
                          Database host
                          <select name="host">
                            <option>localhost</option>
                            <option>127.0.0.1</option>
                          </select>
                        </label>
                      )}
                      <div className="install-fields">
                        <label>
                          Database name
                          <input
                            name="database"
                            required
                            pattern="[A-Za-z0-9_\-]{1,64}"
                            autoComplete="off"
                          />
                        </label>
                        <label>
                          Database user
                          <input
                            name="user"
                            required
                            pattern="[A-Za-z0-9_\-]{1,64}"
                            autoComplete="off"
                          />
                        </label>
                      </div>
                      <label>
                        Database password
                        <input
                          type="password"
                          required
                          name="dbPassword"
                          autoComplete="off"
                          maxLength={512}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    <input type="checkbox" name="create" /> Create the database
                    if missing
                  </label>
                  <small>
                    On Hostinger, create the database and user in hPanel first
                    if your MySQL account cannot create databases. Existing
                    accounts are never overwritten.
                  </small>
                </>
              ) : stage === 1 ? (
                <>
                  <p>
                    Database connected. This private account will manage users,
                    backups and site settings.
                  </p>
                  {!mail && (
                    <p role="alert">
                      Configure MAIL_FROM and BREVO_API_KEY or SMTP_URL on the
                      server, then restart and reopen setup to verify the admin
                      mailbox.
                    </p>
                  )}
                  <div className="install-fields">
                    <label>
                      Display name
                      <input
                        name="name"
                        required
                        maxLength={70}
                        defaultValue={admin.name}
                      />
                    </label>
                    <label>
                      Username
                      <input
                        name="handle"
                        required
                        pattern="[a-zA-Z0-9_]{3,32}"
                        autoComplete="username"
                        defaultValue={admin.handle}
                      />
                    </label>
                  </div>
                  <label>
                    Admin email
                    <input
                      type="email"
                      name="email"
                      required
                      autoComplete="email"
                      defaultValue={admin.email}
                    />
                  </label>
                  <label>
                    Admin password
                    <input
                      name="password"
                      type="password"
                      required
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                    />
                  </label>
                  <small>
                    Use 12–128 characters and a different password from MySQL.
                  </small>
                  <label>
                    Confirm password
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      name="confirm"
                    />
                  </label>
                </>
              ) : (
                <>
                  <p>
                    Enter the six-digit code sent to <b>{admin.email}</b>. It
                    expires in 10 minutes.
                  </p>
                  <label>
                    Verification code
                    <input
                      name="code"
                      required
                      pattern="[0-9]{6}"
                      maxLength={6}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      next(1);
                      say("");
                      save({ ...admin, password: "" });
                    }}
                  >
                    Edit account or request a new code
                  </button>
                </>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy || !mail}>
                {busy
                  ? "Please wait…"
                  : [
                      "Connect and initialize",
                      "Send verification code",
                      "Finish installation",
                    ][stage]}
                <ArrowRight size={17} />
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
