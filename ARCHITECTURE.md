# Architecture

SkillBoost is a Next.js application with one Node process per instance. React renders structured cards with Markdown. Tailwind and app CSS provide responsive styling. The service worker caches the three brand assets only. No worker queue, external database cache or WebSocket service is needed.

~~~mermaid
flowchart TD
  Browser[React workspace] --> Routes[Next.js handlers]
  Routes --> Auth[Session and policy checks]
  Auth --> Modules[Learning, social and admin modules]
  Modules --> DB[(MySQL)]
  Modules --> Local[Protected WebP directory]
  Modules -->|Public opt-in| Host[ImgBB]
  Modules -->|Consent| AI[Configured summarizer]
  Jobs[Hourly cron] --> DB
  Jobs --> Local
~~~

POST requests use an exact configured origin and a single pooled connection. The session, object permissions and state change share a transaction. Media rechecks the current card policy on reads. lib/db.ts contains the shared visibility rule. The health check uses Drizzle. Business queries use parameterized mysql2 statements and fixed server-selected clauses. DB pool maximum is four per process. Some optional network calls hold a connection until completion. Measure contention in staging before broader rollout.

Plans use local ISO calendar dates and integer minutes, splitting tasks across available days. Input order defines prerequisites. The recommendation pass orders each recent page by primary field. Following remains in reverse creation ID order. MySQL stores private progress independently from public posts.

## Study and community tools

The browser renders PDF pages and extracts text for selected study actions. Resume matching runs locally. Saving a quiz or roadmap persists selected learning data. The API handles scoring, access checks and collaboration. Background backup execution relies on an external scheduler. See HOSTINGER_DEPLOYMENT.md for recovery.

## Background operations

The HTTP API authorizes and records work. A separate scheduled Node worker takes a database lock, delivers eligible queued notifications and processes one archive operation. Files remain in private operator-controlled storage. Drive transfers use an independent OAuth grant. Recovery always targets an empty schema and, for full archives, an empty protected directory. The web process never executes a submitted shell command or accepts an arbitrary storage path. See HOSTINGER_DEPLOYMENT.md.
