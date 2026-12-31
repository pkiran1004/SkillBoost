# Database

Run npm run db on an empty, dedicated utf8mb4 schema. The initial migration in schema.sql creates tables. migrate.mjs inserts flags, fields and a passwordless Studio author with seven lessons and questions. DDL may auto-commit. Re-running the initial migration skips existing tables and seeded content. Do not use it to reconcile an incompatible schema. Back up first and add numbered migrations for future changes.

~~~mermaid
erDiagram
  users ||--o{ sessions : authenticates
  users ||--o{ links : connects
  users ||--o{ cards : creates
  domains ||--o{ cards : classifies
  cards ||--o{ revisions : preserves
  cards ||--o{ marks : schedules
  cards ||--o{ comments : receives
  cards ||--o{ attempts : tests
  cards ||--o{ rewards : grants
  users ||--o{ plans : owns
  plans ||--o{ editors : permits
  groups_study ||--o{ members : includes
  groups_study ||--o{ documents : shares
~~~

The links primary key is a directed user pair. A single mark row stores each learner's reaction, bookmark, learned state and next review. Reward uniqueness is by user and Studio question. Plans store structured task arrays as JSON and increment rev on mutation. Notes have immutable text snapshots. Protected image bytes stay outside MySQL. uploads is a quota ledger retained until daily cleanup eligibility. Events contain numeric identifiers and administrative actions. Restore a matching schema, media backup and commit as described in HOSTINGER_DEPLOYMENT.md.

The 0.2 migration adds materials keyed by an internal ID, with separate random public UUID and storage key. Foreign keys reference users and domains. Changes increment rev to invalidate signed URLs. The material_cleanup queue records storage keys pending deletion. No document binary is stored in MySQL.

## Version 0.3

Run npm run db before starting the new build. See schema.sql for keys and indexes. New tables store preferences, device and OAuth state, platform metadata, activities, quizzes, challenge results, collections, file history and policy, drafts, polls, reposts, collaborators, slides, encrypted conversations, duels and report resolutions. Preserve the original messaging key separately when moving databases.
