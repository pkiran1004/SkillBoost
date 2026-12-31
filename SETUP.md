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
