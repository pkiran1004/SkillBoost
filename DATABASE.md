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

## 0.4 migration

The topics table associates technology names with topics and prerequisite hints. The google_signup table stores a hashed ticket, subject, email and ten-minute expiry while a new Google user completes the profile. Successful completion consumes the ticket. The identities table links a Google subject to one user. Google-only users have a null password digest until they complete recovery.

The sessions table also holds short-lived digests for verify, reset, second and otp. Only login rows authenticate requests. Run node migrate.mjs clean regularly to remove expired records.

## 0.5 migration

member_options holds avatar and announcement consent. delivery_queue stores per-user reminders and broadcast state. site_options contains the prompt, cache revision, backup schedule and worker heartbeat. promotions stores time-bounded sponsored content. inquiries stores submitted contact messages. backup_jobs tracks operations with unique daily schedule slots. All six tables are additive. Run npm run db on upgrades and preserve the existing media directory.
