# SkillBoost 0.5 · Hostinger release checklist

A push updates the connected branch. The hosting process, database, scheduled worker, provider credentials and public DNS are separate. Confirm the deployed commit and build status in hPanel. Do not put production credentials in GitHub source, client variables, messages or screenshots.

## First visit on Hostinger

For a new site, configure the exact HTTPS APP_URL, a private random SB_INSTALL_TOKEN, MAIL_FROM and BREVO_API_KEY in hPanel. Set MEDIA_DIR to persistent protected storage. Open the domain after restarting. The [first-install guide](SETUP.md#first-installation) explains database choices, owner verification and key removal.

- **Using the database form** — Leave DATABASE_URL blank. Pin SB_DB_HOST and SB_DB_PORT if the database is remote. Choose a private persistent SB_CONFIG_DIR outside public_html and the checkout. The web process and cron commands must have access to the same directory.
- **Using hosting secrets** — Set DATABASE_URL to the dedicated MySQL database. The installer uses it without displaying the password or writing a second copy.
- **Limited database privileges** — Create a database and MySQL user in hPanel first. Use the exact prefixed names. The installer initializes tables and the first owner. Database creation in the form is optional and needs a server grant.
- **After verification** — Remove SB_INSTALL_TOKEN from hPanel and restart. Do not remove the MySQL or email settings. Do not cache the installer or API at Cloudflare.

## 1. Start the site

1. Keep the existing Hostinger GitHub connection on main, project root, Node 24, npm ci, npm run build and npm start. Keep the platform-assigned port. The npm prestart hook applies migrations to existing installations. On an upgrade where the host starts Next directly, run npm run db from the deployed checkout with the runtime variables before accepting traffic. The schema requires a dedicated MySQL database and CREATE privileges. Preserve the current database, uploads and encryption keys during upgrades.
2. Set APP_URL to your actual HTTPS origin without a trailing slash. Set the database connection as described above, MEDIA_DIR, REQUIRE_VERIFICATION=1, MAIL_FROM and BREVO_API_KEY using [Setup](SETUP.md). Redirect other hostnames to this origin. Set SITE_OPERATOR to the actual operator and CONTACT_EMAIL to a public support address. Review the [privacy policy](app/site.tsx), terms, retention, provider list and local obligations before collecting real user data.
3. Create a writable, persistent MEDIA_DIR outside the project, web root and backup directory. Keep media, recovery and backup directories separate, accessible only to the application user. Check that each survives redeploys. Use chmod 700 on private directories. The full archive needs free disk space for both the encrypted archive and extracted files. Confirm memory, inode and cron runtime limits on your plan.
4. Open /api/health and check for HTTP 200 and {"ok":true}. Load /, verify a test account and check access from a second browser. Create the first owner in the installer. For existing sites see [the trusted CLI](ADMIN_GUIDE.md). Keep one owner with a password, verified mailbox and working email delivery. Confirm login and recovery before enabling maintenance.
5. Test registration, Google linking, a private upload and a backup round trip with disposable content before inviting real users. Use npm run e2e only on an isolated disposable database. It modifies accounts and settings.

## 2. Configure scheduled work

In the hosting scheduler run the following each minute if available, or every five minutes. Substitute real absolute paths. The shell file must export the same private settings as the web process, including the Node 24 PATH. The worker also loads the project's local environment if present. Test one manual run from the same shell first.

```sh
cd /ABSOLUTE/APP && . /PRIVATE/skillboost-env.sh && /ABSOLUTE/node scripts/worker.mjs
```

Run the cleanup job hourly using the same prefix and node migrate.mjs clean. Confirm that **Admin → Site controls → Last worker run** advances. A database advisory lock prevents overlapping worker runs. Each invocation handles up to 20 due emails and one backup job. Long backups can delay reminders. Check nonzero exits and failed jobs. The worker does not run inside a request.

- **Reminders** — Privacy → Topic reminders by email. Set a topic, note and local date and time. The server stores UTC and sends once on the next eligible run. Cancel queued reminders there.
- **Announcements** — Members must opt in under Privacy. In Admin choose category, field and name or handle. Search, select individual recipients or a page, review the subject and message and confirm. Each recipient gets a separate email. Consent, account status and sender privileges are checked again before delivery. Turning off announcements cancels queued announcements. The app limits batches to 50 and announcement scheduling to 200 per UTC day. Provider quotas also cover other emails, including sign-in codes. Reserve capacity for them.
- **Delivery log** — Sent means the provider accepted the message. Check provider logs for inbox delivery. Failed sends can retry twice at 30-minute intervals. A worker interrupted during delivery marks uncertain sends for review. Inspect provider logs before resending. Maintenance suspends background email, while owner authentication remains available.

## 3. Backups and Google Drive

Generate a separate 64-character hexadecimal SB_BACKUP_KEY using the command in SETUP.md. Keep an off-server copy of this key, SB_DATA_KEY, deployment variables and provider credentials in a password manager. A lost key cannot be recovered from a backup. Set SB_BACKUP_DIR to an absolute persistent private path outside the project and media root. Never expose this directory through HTTP.

| Mode      | Included                                                                                                                                   | Recovery needs                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Database  | SkillBoost schema, stored account data, posts, settings, file references, saved work, message ciphertext, delivery records and job history | Compatible code, matching media and environment               |
| Full site | Database plus deployed application tree, source, public files, build output, installed dependencies and the separate media tree            | Compatible Linux runtime, original secrets and a new database |

Full mode captures files as deployed, including relative internal symlinks. It excludes .git, .env files except .env.example, .npmrc, test reports, coverage and the Next build cache. External symlinks cause a failure. SB_PORTABLE=1 additionally excludes node_modules and .next and requires a clean install and rebuild. Keep the default 0 for a runtime copy. Hostinger settings, DNS, external ImgBB objects, Drive files and provider accounts are outside the archive. Expiring sessions, device cookies, OAuth tickets and rate counters are deliberately omitted. Use an isolated database with only the migrated SkillBoost tables.

**Create and verify**

1. Pause user writes, deployment, cleanup and media edits for a consistent full snapshot. Enable maintenance before a manual full backup. The database is read in a consistent transaction. Files are copied separately, so a scheduled backup during active writes may capture a different file state.
2. As super administrator, open Admin → Site controls → Backups and restoration. Choose database or full site. Refresh status after the worker runs. The application compresses and encrypts the archive with AES-256-GCM and verifies it before publishing the .sbk file. Keep its exact filename.
3. Set a daily UTC hour. Optionally replace one weekday's database backup with a full backup. Off disables scheduled creation. Drive sync queues a separate upload for the next worker run. Check both job results.
4. Verify archives periodically and rehearse restoration separately. Review sizes, worker results, local storage and Drive space. No automatic pruning is enabled. Delete local copies only after verifying a separate usable copy. Deleting a local copy does not delete its Drive copy. Delete operations require the exact filename and owner password.

**Connect Drive**

1. Enable the Google Drive API and create a dedicated OAuth desktop client for the backup operator. Use a separate client from Google web login. On your own computer with Node 24 and npm ci, put DRIVE_CLIENT_ID and DRIVE_CLIENT_SECRET in .env.local.
2. Run npm run drive:connect on that computer. Open the printed Google consent URL in the same computer's browser. The one-time loopback callback uses a state value and PKCE. It requests the drive.file scope and creates a private SkillBoost backups folder.
3. Copy DRIVE_REFRESH_TOKEN and DRIVE_FOLDER_ID from the private file named by the tool into hosting secrets, along with the desktop client ID and secret. Keep the local file protected and out of Git. Restart the worker environment. Monitor token expiry and reconnect if authorization lapses.
4. Upload a verified archive, inspect Drive and try **Fetch and verify** using its original filename on a separate recovery host. A local file of the same name is never overwritten. Preserve the original folder and OAuth app. Uploads use resumable 4 MiB chunks. A failed job can be queued again.

## 4. Recovery without an in-place overwrite

Set SB_RESTORE_DATABASE_URL to a new empty schema with its own credentials. For a full restore, set SB_RESTORE_DIR to a new private empty directory. Do not run migrations on the empty target. Keep DATABASE_URL pointing at the source while running recovery. The administrator panel queues restoration after owner password and filename confirmation. An unavailable site can also be recovered using the CLI from a clean checkout with the original key.

```sh
npm run backup:db
npm run backup:full
node scripts/backup.mjs upload ARCHIVE.sbk
node scripts/backup.mjs download ARCHIVE.sbk
npm run verify-backup -- ARCHIVE.sbk
npm run restore -- ARCHIVE.sbk
```

Use only the commands needed for your operation. A database restore leaves existing media untouched. Full restoration writes SB_RESTORE_DIR/site and SB_RESTORE_DIR/media. Authentication checks complete before SQL or files are materialized. The recovery target starts in maintenance with queued deliveries paused, old jobs cancelled and backup schedules off. This prevents duplicate sends and scheduled uploads. Review paused deliveries individually before requeuing.

1. Check dashboard history and the private SB_BACKUP_DIR/recovery.jsonl journal for operation, actor, archive, UTC time and result. Inspect scheduler logs on failures. Failed restores can leave partial data in the recovery target. Use another empty target after investigating. The live database stays unchanged.
2. Use the same MySQL engine and compatible version. Run the restored build with a separate origin, the restored database URL and media directory, original messaging key and private mail settings. Never point the restore tool at the live database. If rebuilding, use the archived lock file with npm ci and npm run build.
3. Verify health, owner sign-in, account and post counts, private downloads with and without permission, images and sample messages. For a database-only restore, reconcile media against the backup timestamp before serving files.
4. Stop writes. Keep the old deployment and database as rollback copies. Switch the hosting app to the recovered site and database only after verification. Update APP_URL and provider callbacks. Check the restored owner session, exit maintenance, verify the public site and re-enable the desired schedules. Unset the recovery target variables until needed again.

## 5. Cloudflare, privacy and promotions

- Configure SSL and origin access first. Bypass shared caching for HTML, account pages, APIs, protected files, cookies and OAuth callbacks. Cache immutable static assets separately. Never enable whole-site caching of authenticated responses. Only set TRUSTED_CLIENT_IP_HEADER when the origin exclusively accepts a trusted proxy that overwrites that header. Apply edge rate limits to login, email, uploads and contact requests.
- Add TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY for the exact APP_URL hostname. The contact form uses the contact action. The server verifies the token, action and hostname before storing the submission. Without both keys, intake stays closed. Admin → Contact inbox supports review, close and deletion. Keep contact access limited and remove resolved records according to your retention policy.
- Set CF_ZONE_ID and a token with cache purge permission limited to this zone in CF_PURGE_TOKEN. Admin → Cache management clears only the application home and branding URLs. Browser brand cache revision updates on refresh for people who accepted optional storage. This leaves unrelated sites, account sessions and private content untouched.
- Admin → Sign-in prompt and promotions controls the delay (0 disables it, otherwise 3–120 seconds). A guest sees the prompt once per tab. Schedule a text banner or popup with an HTTPS link, audience, page and local start/end time. The latest matching active placement wins. Pause or delete it to stop it. No advertiser scripts or raw HTML are accepted. Account, admin, contact and policy pages are excluded.
- Public pages are /about, /privacy-policy, /terms, /cookies and /contact. The legal copy describes the included defaults. Review it against the actual operator, audience, vendors and retention practices before public launch.

Provider references include [Turnstile validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [Cloudflare cache purge](https://developers.cloudflare.com/api/cache/methods/purge/) and [Drive uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads).

## Troubleshoot HTTP 500 / empty JSON responses

1. Confirm the latest `main` commit is deployed and open `https://YOUR-DOMAIN/api/health`. HTTP 200 with `{"ok":true}` means the database is reachable and basic site settings have been seeded. HTTP 503 with `{"ok":false}` means readiness failed. A proxy-generated HTML or empty response means the request may not be reaching Next.js at all; check the build/startup logs and app status in hPanel.
2. Check the private Node.js application logs for `request_failed` (route, phase and code). These codes are safe diagnostics; do not share database URLs or credentials.
   - `APP_CONFIG_MISSING`: set `APP_URL` to the exact HTTPS origin with no trailing slash.
   - `DB_CONFIG_MISSING` / `DB_CONFIG_INVALID`: set `DATABASE_URL=mysql://USER:PASSWORD@HOST:3306/DATABASE` in the runtime environment. Use the MySQL hostname and database name from hPanel, not the public website URL. URL-encode special characters in credentials.
   - `ER_ACCESS_DENIED_ERROR` / `ER_DBACCESS_DENIED_ERROR`: check the database user, password and grants.
   - `ECONNREFUSED` / `ETIMEDOUT` / `ENOTFOUND`: check hostname, port, availability and permitted database access from the Node.js process.
   - `ER_BAD_DB_ERROR`: verify that the named database exists and is assigned to the app user.
   - `ER_NO_SUCH_TABLE` / `ER_BAD_FIELD_ERROR` / `DB_SCHEMA_NOT_READY`: back up the current database and run `npm run db` from the deployed project root with the production environment; investigate any remaining schema mismatch in the migration logs.
3. Restart the application after correcting the runtime configuration, check health again, then reload the site. The UI now handles non-JSON error responses without displaying a JSON parsing exception. Do not disable origin checks or recreate the production database to resolve a connection error.
