# Run locally

Use Node.js 24, npm, and a new empty MySQL 8.4 database with a user limited to that database. Test runs create and change accounts. Keep test data separate from real users.

~~~sh
git clone https://github.com/pkiran1004/SkillBoost.git
cd SkillBoost
npm ci
~~~

Copy .env.example to .env using `copy .env.example .env` in Windows Command Prompt or `cp .env.example .env` on Linux. Fill in the following values.

| Key | Value |
| --- | --- |
| DATABASE_URL | Optional on first run. Leave blank for the MySQL form, or use mysql://USER:PASSWORD@HOST:3306/DATABASE with URL-encoded credentials. |
| SB_INSTALL_TOKEN | Temporary owner-only random key, at least 32 characters. Remove after successful installation. |
| SB_CONFIG_DIR | Private persistent directory for form-entered credentials, outside the web root, project, backups and media. Defaults to ~/.skillboost. |
| SB_DB_HOST, SB_DB_PORT | For the form only. Pin a remote MySQL host here. Otherwise choose localhost or 127.0.0.1. Port defaults to 3306. |
| APP_URL | http://localhost:3000 without a trailing slash. Open this exact origin. |
| MEDIA_DIR | Absolute writable directory outside the checkout and web root. Windows example C:\SkillBoostData\media |
| BREVO_API_KEY | Server-only transactional API key. Takes priority over SMTP_URL. |
| SMTP_URL | Authenticated TLS mail transport URL. Use a test mail sink locally. |
| MAIL_FROM | Authorized sender address |
| REQUIRE_VERIFICATION | 1 for email verification. Only for isolated local tests, 0 permits learner signup without mail. Privileged login always requires mail. |

## First installation

1. Generate a new secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Set it as SB_INSTALL_TOKEN in the hosting environment or private .env. Never commit it or pass it in a URL. Configure APP_URL and working mail credentials before opening setup.
2. Run `npm run dev` locally or the normal production build and start commands. Open your site at its configured origin. On a fresh installation the setup screen replaces the regular feed. A missing installation key keeps the screen locked.
3. Enter your setup key. If DATABASE_URL is blank, enter the MySQL host, database name, username and password. Use the raw password in the form. Choose **Create the database if missing** only when the MySQL account has database creation privileges. On shared hosting use an empty database and associated user from the hosting panel. Select **Connect and initialize** to create the tables and starter content.
4. Enter the first administrator's name, username, email and a separate password of at least 12 characters. Verify the six-digit code in the same tab within ten minutes. Five incorrect attempts require another code. The installer creates a private super administrator only after confirmation.
5. Remove SB_INSTALL_TOKEN and restart the app. Keep the storage directory, site origin and database settings. Sign in with the new account, complete the normal email challenge and open Admin. Check /api/health. A subsequent visit must show the regular site.

**Existing installations** with any account beyond the starter Studio user skip the wizard. Use [trusted server administration](ADMIN_GUIDE.md) to promote an existing account if needed. A database outage does not authorize replacing its credentials through the installer. For local fixtures only, REQUIRE_VERIFICATION=0 on HTTP localhost without a setup key retains the CLI-seeded development flow.

**Credential storage** — DATABASE_URL takes priority. Otherwise the form writes a server-only mysql.url file with permissions 0600 in a private origin-specific subdirectory. Back it up separately as a secret. Keep the same APP_URL and SB_CONFIG_DIR across all instances, jobs and redeploys. For a domain change, configure DATABASE_URL before changing APP_URL. If the filesystem is ephemeral, use hosting environment variables instead. To change a saved connection, update DATABASE_URL on the server and restart.

Stop development before a production build.

~~~sh
npm run check
npm run lint
npm test
npm run build
npm start
~~~

If the feed cannot load, compare the browser origin and APP_URL, check database access and rerun the migration. If uploads fail, check the directory owner, image type, resulting size and quotas. Restart the server after changing environment values.

### Upgrade from 0.1

Back up the database and protected directory. Run npm ci, npm run db, npm run build and restart the app. The migration creates the materials and material_cleanup tables and enables the materials flag. The install hook copies the matching PDF.js worker into public/vendor. If install scripts are disabled run node scripts/pdf-worker.mjs before building. No additional API key is required.

## Upgrade to 0.3

Back up the existing schema and media first. Run npm ci, npm run db, npm run check, npm test, npm run build and restart. Keep the original MEDIA_DIR. The migration creates additional tables and seeds technology suggestions. Existing accounts and documents remain in place.

Optional configuration is in .env.example. Keep every private setting outside Git and the web root.

* Set SB_DATA_KEY to an independent 32-byte random secret encoded as 64 hexadecimal characters before enabling messaging in Admin. Keep the same value across deployments. Losing it makes stored conversations unreadable.
* Set SB_BACKUP_KEY to a different random secret of the same length. Generate each value separately using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` in a private terminal. Keep a secured recovery copy separate from the backup directory.
* Set SB_BACKUP_DIR to a protected, persistent absolute path outside MEDIA_DIR, the checkout and all web roots. See HOSTINGER_DEPLOYMENT.md for the restore procedure.
* Set CLAMSCAN_PATH only to an operator-controlled ClamAV clamscan executable with current signatures. A configured scanner failure blocks document upload. With no scanner configured, file type and structure checks still run. Do not assume shared hosting includes a scanner.
* TRUSTED_CLIENT_IP_HEADER is optional. Use it only for a proxy that overwrites the corresponding header with the actual client address and rejects direct origin access. Also set request limits on the hosting edge.

## Email and Google

### Brevo Free

1. In Brevo, enable transactional sending, complete sender verification and configure domain authentication for the sending domain. Use the [transactional email API](https://developers.brevo.com/reference/send-transac-email). Check the remaining daily quota in your account before inviting testers.
2. Create a server API key. Enter it in the hosting secrets panel or local .env. Use the bare verified sender address. Replace the examples below. Keep the key out of browser variables, screenshots and Git.
3. Restart the server. Register a test learner and verify the SkillBoost sender, subject, code and expiry in both HTML and plain text. Try a reset and check that the old browser session no longer works.

~~~dotenv
BREVO_API_KEY=replace-with-server-api-key
MAIL_FROM=accounts@example.org
REQUIRE_VERIFICATION=1
~~~

If the API key is empty, SMTP_URL is used instead. A Brevo error returns a delivery failure without retrying over SMTP. Check API permissions, sender verification, quota, transactional logs and delivery blocks. For local development use a test SMTP inbox. The verification override works only on HTTP localhost or 127.0.0.1 with REQUIRE_VERIFICATION=0. Keep verification enabled for real users.

### Google

1. Configure the [Google consent screen and web OAuth client](https://developers.google.com/identity/openid-connect/openid-connect). Add test accounts if the client is in testing.
2. Register the exact callback `http://localhost:3000/api/google` for local development or `https://your-domain.example/api/google` for hosting. APP_URL must match that origin without a trailing slash.
3. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server and restart. Keep passwords and codes available for administrators and learners who turned on two-step verification.
4. Test a fresh Google address, finish the profile within ten minutes and sign out. Sign in again with the same Google account. To connect an existing verified account, sign in normally and open Privacy → Link Google. Matching addresses alone never merge accounts.

A callback failure returns to Settings. Confirm the redirect URI, cookies, account verification, maintenance state and registration switch. Keep OAuth parameters out of access logs. Schedule `node migrate.mjs clean` to remove expired sessions, tickets and rate-limit records.

## Upgrade to 0.5

Use the [Hostinger checklist](HOSTINGER_DEPLOYMENT.md) for scheduling, Drive, Turnstile, cache permissions, email and recovery targets. Run npm ci, npm run db, npm run build and npm start. The npm start lifecycle also applies the migration. Add npm run worker to the scheduler with the same server environment. Never start it in automated tests against real data.
