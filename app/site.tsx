"use client";
import { useEffect, useState, useRef } from "react";
import { api, notice, type Row } from "./shared";

export function useConsent(revision?: number) {
  const [choice, set] = useState("loading"),
    [show, open] = useState(false);
  useEffect(() => {
    set(localStorage.sbChoice || "");
  }, []);
  useEffect(() => {
    if (!revision || choice === "loading" || !("serviceWorker" in navigator))
      return;
    if (choice === "all") {
      navigator.serviceWorker
        .register("/sw.js?rev=" + revision)
        .catch(() => {});
    } else {
      navigator.serviceWorker
        .getRegistration("/")
        .then((r) => {
          if (r?.active?.scriptURL.startsWith(location.origin + "/sw.js"))
            return r.unregister();
        })
        .catch(() => {});
      if ("caches" in window)
        caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((k) => k.startsWith("brand-"))
                .map((k) => caches.delete(k)),
            ),
          )
          .catch(() => {});
    }
  }, [choice, revision]);
  function decide(value: string) {
    localStorage.sbChoice = value;
    if (value !== "all") localStorage.removeItem("theme");
    set(value);
    open(false);
  }
  return {
    choice,
    decide,
    optional: choice === "all",
    cookies: () => open(true),
    show,
  };
}
export function SiteTools({ c }: { c: Row }) {
  return (
    <details className="site-links">
      <summary>Help & privacy</summary>
      {Object.entries({
        about: "About SkillBoost",
        "privacy-policy": "Privacy policy",
        terms: "Terms & conditions",
        contact: "Contact us",
        cookies: "Cookie settings",
      }).map(([path, label]) => (
        <button key={path} onClick={() => c.go("/" + path)}>
          {label}
        </button>
      ))}
    </details>
  );
}
function Consent({ c }: { c: Row }) {
  return (
    <section className="panel consent stack" aria-label="Cookie choices">
      <strong>Your privacy choices</strong>
      <small>
        We use essential account cookies and store your choice. Optional storage
        remembers your theme, caches brand images and enables third-party media.
      </small>
      <div className="row">
        <button className="soft" onClick={() => c.decide("essential")}>
          Reject optional
        </button>
        <button className="soft" onClick={() => c.decide("all")}>
          Accept optional
        </button>
        <button onClick={() => c.go("/cookies")}>Details</button>
      </div>
    </section>
  );
}
function Popup({
  close,
  children,
}: {
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="panel sb-popup"
      onCancel={close}
      aria-label="SkillBoost"
    >
      <div className="stack">
        <button className="push soft" onClick={close}>
          Close ×
        </button>
        {children}
      </div>
    </dialog>
  );
}
function Ad({ ad }: { ad: Row }) {
  return (
    <section className="panel stack sb-ad">
      <small>Sponsored · {new URL(ad.url).hostname}</small>
      <h2>{ad.title}</h2>
      <p>{ad.body}</p>
      <a href={ad.url} target="_blank" rel="noopener noreferrer sponsored">
        Learn more ↗
      </a>
    </section>
  );
}
export function Promotions({ c }: { c: Row }) {
  const [popup, set] = useState("");
  const route = c.page || "home";
  const ads: Row[] = (c.site?.promos || []).filter((x: Row) =>
    ["all", route].includes(x.routeName),
  );
  const allowed =
    ![
      "settings",
      "register",
      "admin",
      "privacy",
      "cookies",
      "contact",
      "terms",
      "about",
      "privacy-policy",
    ].includes(route) &&
    !c.flags?.maintenance &&
    !!c.site &&
    (!!c.me || ["home", "people", "u", "post", "explore"].includes(route));
  const banner = ads.find((x) => x.placement === "banner"),
    ad = ads.find((x) => x.placement === "popup");
  const seconds = c.site?.promptSeconds;
  const logged = !!c.me;
  const adId = ad?.id;
  useEffect(() => {
    if (!allowed || c.show || popup) return;
    const login = !logged && seconds && !sessionStorage.sbPrompt;
    const promo = adId && !sessionStorage.getItem("sbAd" + adId);
    if (!login && !promo) return;
    const timer = setTimeout(
      () => {
        if (
          document.visibilityState !== "visible" ||
          document.querySelector("dialog[open],input:focus,textarea:focus")
        )
          return;
        sessionStorage.setItem(login ? "sbPrompt" : "sbAd" + adId, "1");
        set(login ? "login" : "ad");
      },
      login ? seconds * 1000 : 6000,
    );
    return () => clearTimeout(timer);
  }, [allowed, seconds, logged, adId, c.show, popup]);
  return (
    <>
      {(c.choice === "" || c.show) && route !== "cookies" && <Consent c={c} />}
      {allowed && banner && <Ad ad={banner} />}
      {allowed && popup && (
        <Popup close={() => set("")}>
          {popup === "login" ? (
            <>
              <img src="/logo.webp" alt="SkillBoost" className="logo" />
              <h2>Keep your learning in one place</h2>
              <p>
                Save lessons, plan a deadline and get reminders for the topics
                you choose.
              </p>
              <div className="row">
                <button className="primary" onClick={() => c.go("/settings")}>
                  Sign in
                </button>
                {c.flags.registration && (
                  <button className="soft" onClick={() => c.go("/register")}>
                    Create account
                  </button>
                )}
              </div>
              <button onClick={() => set("")}>Continue browsing</button>
            </>
          ) : (
            ad && <Ad ad={ad} />
          )}
        </Popup>
      )}
    </>
  );
}
function Contact({ site }: { site: Row }) {
  const box = useRef<HTMLDivElement>(null);
  const [token, set] = useState(""),
    [busy, wait] = useState(false),
    [result, say] = useState(""),
    [attempt, retry] = useState(0);
  const key = site?.turnstile;
  useEffect(() => {
    if (!key) return;
    let disposed = false,
      widget: string | undefined;
    const win = window as any;
    const render = () => {
      if (!disposed && box.current && win.turnstile)
        widget = win.turnstile.render(box.current, {
          sitekey: key,
          action: "contact",
          size: "flexible",
          callback: set,
          "expired-callback": () => set(""),
          "error-callback": () => {
            set("");
            say("Verification failed. Refresh and try again.");
          },
        });
    };
    if (win.turnstile) render();
    else {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = render;
      script.onerror = () => say("Unable to load verification.");
      document.head.append(script);
    }
    return () => {
      disposed = true;
      if (widget !== undefined) win.turnstile?.remove(widget);
    };
  }, [key, attempt]);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        wait(true);
        try {
          await api("contact", {
            ...Object.fromEntries(new FormData(form)),
            token,
          });
          form.reset();
          say("Received. The site team can now review your message.");
          notice("Message received");
        } catch (err: any) {
          say(err.message);
        } finally {
          set("");
          retry((t) => t + 1);
          wait(false);
        }
      }}
    >
      <h2>Contact us</h2>
      <p>
        For account help, content reports or privacy requests. Please leave out
        passwords, verification codes and confidential files.
      </p>
      {site?.contactEmail && (
        <a href={"mailto:" + site.contactEmail}>{site.contactEmail}</a>
      )}
      {key ? (
        <>
          <label>
            Reply email
            <input type="email" name="email" maxLength={254} required />
          </label>
          <label>
            Subject
            <input name="subject" maxLength={100} required />
          </label>
          <label>
            Message
            <textarea name="body" maxLength={2000} required />
          </label>
          <small>
            Cloudflare Turnstile checks this form for automated submissions.
          </small>
          <div ref={box} />
          <button disabled={!token || busy} className="primary">
            Send message
          </button>
        </>
      ) : (
        <p>Human verification is currently unavailable. The form is closed.</p>
      )}
      <p role="status">{result}</p>
    </form>
  );
}
export function InfoPage({ c }: { c: Row }) {
  const name = c.site?.operator || "SkillBoost";
  return (
    <section className="panel stack legal">
      {c.page === "contact" ? (
        <Contact site={c.site} />
      ) : c.page === "about" ? (
        <>
          <h2>About SkillBoost</h2>
          <p>
            SkillBoost helps learners turn notes and reading into short practice
            sessions. Build a roadmap, rehearse interview questions and share
            what you learn with a community.
          </p>
          <p>
            Operated by {name}. Community lessons and automated feedback can
            contain mistakes. Check critical information against the original
            source.
          </p>
        </>
      ) : c.page === "cookies" ? (
        <>
          <h2>Cookies and local storage</h2>
          <p>
            Essential cookies keep you signed in (sb, seven days), protect
            Google sign-in (sbState, five minutes) and finish Google
            registration (sbJoin, ten minutes). We store your choice until you
            change it. Session storage prevents repeated prompts in the same
            tab.
          </p>
          <p>
            Optional storage saves your theme and caches the logo and app icons.
            Optional media can connect to YouTube or ImgBB. External services
            receive connection details and may apply their own policies.
            Rejecting optional storage removes saved theme and brand caches. You
            can change your choice here at any time.
          </p>
          <strong>
            Current choice ·{" "}
            {c.optional
              ? "Optional enabled"
              : c.choice === "essential"
                ? "Essential only"
                : "No choice yet"}
          </strong>
          <Consent c={c} />
        </>
      ) : c.page === "privacy-policy" ? (
        <>
          <h2>Privacy policy</h2>
          <small>Effective 1 January 2027 · {name}</small>
          <h3>What we use and why</h3>
          <p>
            We use your email, password digest or linked Google identifier to
            operate and secure your account. We store profile information,
            posts, files, interactions, messages, progress, device labels,
            security events and preferences to deliver the features you use.
            Contact requests go to authorized site staff.
          </p>
          <h3>Visibility</h3>
          <p>
            Guests can read public posts and see public names and handles.
            Members can find private profiles by name or handle. Private details
            are limited to approved followers and the owner. Public profiles
            share portfolio details with signed-in members. Notes and drafts
            start private. Group members can read shared group notes. Recipients
            may retain copies.
          </p>
          <h3>Service providers</h3>
          <p>
            Hosting and security may use Hostinger and Cloudflare. Turnstile
            checks contact requests. Brevo or an SMTP provider delivers account
            codes and requested email. Google handles optional sign-in and may
            store encrypted backups. Enabled AI integrations receive text
            submitted for processing. Public images sent to ImgBB may remain
            accessible after deletion. Providers may process data in other
            countries.
          </p>
          <h3>Retention and choices</h3>
          <p>
            Records are kept while needed for the account, support, safety and
            recovery. In Settings you can export core data or delete your
            account. Shared contributions, security logs, delivered messages and
            encrypted backups can remain until removed separately. Manage
            optional messages in Privacy. To request access, correction,
            deletion or help, use Contact us.
          </p>
        </>
      ) : (
        <>
          <h2>Terms and conditions</h2>
          <small>Effective 1 January 2027 · {name}</small>
          <h3>Using the service</h3>
          <p>
            Use an account you control and protect your credentials. Use
            SkillBoost only where you are permitted to agree to these terms. Do
            not impersonate others, harass users, distribute harmful files, spam
            or attempt unauthorized access.
          </p>
          <h3>Your content</h3>
          <p>
            You retain your rights. You give us permission to host, process,
            back up and display your contributions according to your sharing
            settings. Share only material you have permission to use. Avoid
            personal, employer or client secrets. Report violations using
            Contact us.
          </p>
          <h3>Moderation and availability</h3>
          <p>
            We may restrict content or accounts for safety or policy violations.
            You can request a review. Features may change or be interrupted.
            Keep your own copies of important work. Learning tools do not
            guarantee accuracy, certification or employment. Sponsored links
            lead to independent services. These terms do not limit rights
            provided by applicable law.
          </p>
        </>
      )}
      <div className="row">
        {["about", "terms", "privacy-policy", "contact", "cookies"].map((p) => (
          <a key={p} href={"/" + p}>
            {p}
          </a>
        ))}
      </div>
    </section>
  );
}
