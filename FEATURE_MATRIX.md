# Acceptance and remaining work

The repository is a runnable development preview. Each row identifies what is present and what still blocks full acceptance of the project brief.

| Area | Implemented | Remaining acceptance work |
| --- | --- | --- |
| Accounts | Registration, editable categories, private default, sign-in, email codes, reset, privileged second step, export and deletion | Google OAuth, photos, resumable onboarding, per-field privacy, complete export, preferences and verified mail delivery |
| Social | Public and restricted accounts, inbox, approval, removal, block, profiles, links, search, reactions, comments, reports | Grid switch, replies, notifications, private report review, publication-time cursor, full multi-device revocation suite |
| Content | Markdown templates, previews, manual drafts, note revisions and independent conversion, copyable commands, print view | Autosave, rich editor, syntax and formula rendering, slides, PNG export, OCR for scanned pages, folders, diagrams, collections and more templates |
| Categories | Database fields, category controls, subject and topic text, difficulty and format filters | Nested taxonomy, aliases, merges, request moderation, prerequisite graph and dynamic profile categories |
| Study materials | Categorized PDF, Markdown and TXT uploads, signed downloads, editable private study cards and share pages | OCR, malware scanning and real hosting verification |
| Media | One bounded WebP, protected local reads, optional public ImgBB, local fallback, quotas and tracked cleanup | Carousels, variants, retry queue, deduplication, encrypted remote deletion references, provider outage tests, migration and complete orphan reconciliation |
| Planning | Level-based estimated load, arbitrary ordered topics, weekday and weekend budgets, due dates, weighted progress, rescheduling, invited editors and JSON export | Day-specific schedules, manual task editing, calendars, actual effort, backwards milestones, plan versions, public forks, import and reminders |
| Assessment | Four Studio prompts plus creator questions, elapsed timer, example answers, keyword feedback, missed questions, spaced recall, XP, levels, activity chart | Resume and job mapping, baseline and role-specific banks, timed rounds, rubrics, quizzes, confidence, streaks, badges and leaderboards |
| Collaboration | Private study groups, shared targets, collaborative group notes with conflict checks, invited plan editors | Mentorship, partner matching, peer reviews, shared collections, competitions, collaborative personal notebooks and polling |
| Administration | Recent accounts, public moderation, role changes, suspension, database counts, audit events, domains, feature controls, optional YouTube embeds | Pagination, CSV, date comparisons, bulk imports, advanced role policies, analytics, approval queue, storage and job health views, per-feature settings |
| AI | Opt-in summary clients for three providers, fixed hosts, timeouts, limits and local fallback | Live terms and pricing checks, age restrictions, provider health and quotas UI, additional providers, moderation, monthly budgets, caching and circuit breakers |
| Hosting | Next.js, MySQL migration, browser PWA manifest, local tests, CI definition, backup and rollback guide | Hostinger persistence and restore drill, MySQL CI confirmation, constrained load measurements, complete security review and live deployment |

No external services or production accounts are required for the local test suite. Test-only SMTP and database credentials must not be used for real deployments.
