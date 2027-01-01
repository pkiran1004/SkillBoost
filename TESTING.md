# Verification

Local verification on Node 24, Next.js 16, MariaDB 11.8.9 and headless Chromium. The local run used a fresh isolated database, test-only browser accounts and a loopback SMTP sink.

| Check | Result |
| --- | --- |
| npm run lint, npm run check | Passed |
| npm test | 18 passed. Mocked Drive upload and download, Turnstile bounds, scoped purge, mail escaping, Brevo request and failure handling, quiz generation, matching, document validation, expiry, text splitting, capacity, rest days, infeasible dates, rescheduling, intervals and task splitting |
| npm run db twice | Passed. Studio seed available |
| npm run build and /api/health | Passed |
| Playwright | 15 passed in the main suite plus one separate verification-enabled test. OTP expiry policy is configured in SQL. Tests exercise code reuse, throttling, replacement, reset, protected writes, Google profile completion with a fixture ticket, scanned English PDF extraction, learning, points, community controls, search, session revocation, download policy, mobile PDF conversion, category filters, authenticated downloads and revocation, admin code and disabled registration, social access and media revocation, desktop and mobile UI, group conflicts and practice |
| npm audit --omit=dev | Reported zero known vulnerabilities during the local run |

## Reproduce

Use a fresh disposable database. These tests promote a fixture user, change registration settings and write files. Never run against a live service. Configure the same variables as the CI definition, with your isolated database URL and absolute temporary media directory. Ensure ports 2555 and 3000 are free. The SMTP sink is created by the admin test when TEST_SMTP=1. Export a fresh test-only SB_DATA_KEY using the CI example. Set SMTP_URL=smtp://127.0.0.1:2555, MAIL_FROM=test@example.org, REQUIRE_VERIFICATION=0 and APP_URL=http://localhost:3000 before starting Next.js.

~~~sh
npm ci
npm run lint
npm run check
npm test
npm run db
npm run db
npm run build
npx playwright install chromium
npm start
~~~

In another terminal with the same variables run npm run e2e. Set CHROMIUM_PATH only for an existing Chromium binary. Screenshots are regenerated in docs. Start over with an empty database for each suite run.

The suite uses API requests for many social transitions and browser checks for link access and revocation. It does not exhaust all combinations or devices. MySQL 8.4, live Hostinger, load limits, mail delivery, live AI and ImgBB, video playback, browser installation, external storage cleanup and production-scale recovery require separate verification.

## Local operations checks

Ran node scripts/smoke.mjs against the local production build with 20 requests at concurrency two. Median latency was 9 ms and p95 was 104 ms. This small run checks responsiveness only. Also created and verified an encrypted archive and restored seeded data into a separate empty MariaDB database. Repeat with representative media and check sample downloads on staging.

## Verification-enabled browser run

Start the production build against a disposable database. Complete the first installation test below before running the verified registration test. Export DATABASE_URL in the test shell as well. Use the same loopback SMTP settings, leave BREVO_API_KEY empty, set REQUIRE_VERIFICATION=1 and TEST_VERIFIED=1 and set both Google variables to fixture values. Run `npx playwright test -g "verified registration"`. The test reads the loopback inbox and inserts a temporary test ticket directly in the disposable schema to exercise the profile form. Never enable this fixture on a deployed database.

The Brevo unit tests mock fetch. These checks do not send mail to external recipients or use a real Google OAuth consent screen. Test both separately with staging credentials.

## 0.5 release testing

The primary suite uses a local SMTP sink and runs the worker for a selected opted-in recipient. It covers the owner dashboard, opting out, scheduling and cancelling a reminder, rejecting unsafe promotion URLs, cache revision, avatar selection, guest access, consent changes and public pages. Use a clean test environment with external mail, Cloudflare, scheduled backups and Drive credentials unset.

Both database and full backups were restored into separate empty MariaDB schemas. Checks included a corrupted copy, a populated target, a media probe and byte comparison of the restored dependency lock file. A full runtime snapshot including installed dependencies and Next build output started on a second port and returned a successful /api/health response. Repeat with your actual engine, representative private files and the host's filesystem limits.

Drive requests, Cloudflare responses and Brevo API delivery were mocked. Local verification does not certify the operator's DNS, OAuth grants, inbox delivery, retention policy or hosting configuration.


## First-install tests

Use a dedicated disposable empty MySQL schema with no real data. Export APP_URL=http://localhost:3000, a random temporary SB_INSTALL_TOKEN, REQUIRE_VERIFICATION=1, SMTP_URL=smtp://127.0.0.1:2555, MAIL_FROM=test@example.org, TEST_INSTALL=1 and a temporary private SB_CONFIG_DIR. Leave BREVO_API_KEY empty. Run the server and Playwright with the same settings. Use `npx playwright test -g "first install"` before the verification-enabled registration test.

Test both a configured DATABASE_URL and, on another fresh instance, an empty DATABASE_URL plus a test-only TEST_INSTALL_FORM MySQL URI for the browser fixture. Pin SB_DB_HOST and SB_DB_PORT for that instance. The second fixture requests database creation and therefore needs a disposable database grant. Check a restart and the worker with the same directory. Never run these fixtures on a live database.
