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
| DATABASE_URL | mysql://USER:PASSWORD@HOST:3306/DATABASE, with URL-encoded credentials |
| APP_URL | http://localhost:3000 without a trailing slash. Open this exact origin. |
| MEDIA_DIR | Absolute writable directory outside the checkout and web root. Windows example C:\SkillBoostData\media |
| SMTP_URL | Authenticated TLS mail transport URL. Use a test mail sink locally. |
| MAIL_FROM | Authorized sender address |
| REQUIRE_VERIFICATION | 1 for email verification. Only for isolated local tests, 0 permits learner signup without mail. Privileged login always requires mail. |

~~~sh
npm run db
npm run dev
~~~

Open http://localhost:3000 and check /api/health. Choose Sign in → Create account. Use at least 12 characters for the password. Enter the emailed code and then sign in. Stop development before running a production build.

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
* To configure Google, create a web OAuth client with the exact redirect URI APP_URL/api/google. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and restart. A verified learner signs in with a password first, then links a verified Google account with the same address under Privacy. The callback checks state, nonce, audience and account identity. Linked sign-in is restricted to learners without email second factor. Admin and protected users continue to sign in with password and email code. See [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
