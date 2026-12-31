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
