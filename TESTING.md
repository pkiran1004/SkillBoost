# Verification

Local verification on Node 24, Next.js 16, MariaDB 11.8.9 and headless Chromium. The local run used a fresh isolated database, test-only browser accounts and a loopback SMTP sink.

| Check | Result |
| --- | --- |
| npm run lint, npm run check | Passed |
| npm test | 14 passed. Brevo request and failure handling, quiz generation, matching, document validation, expiry, text splitting, capacity, rest days, infeasible dates, rescheduling, intervals and task splitting |
| npm run db twice | Passed. Studio seed available |
| npm run build and /api/health | Passed |
| Playwright | 13 passed in the main suite plus one separate verification-enabled test. OTP expiry policy is configured in SQL. Tests exercise code reuse, throttling, replacement, reset, protected writes, Google profile completion with a fixture ticket, scanned English PDF extraction, learning, points, community controls, search, session revocation, download policy, mobile PDF conversion, category filters, authenticated downloads and revocation, admin code and disabled registration, social access and media revocation, desktop and mobile UI, group conflicts and practice |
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

Restart the production build with a fresh disposable database after migration. Export DATABASE_URL in the test shell as well. Use the same loopback SMTP settings, leave BREVO_API_KEY empty, set REQUIRE_VERIFICATION=1 and TEST_VERIFIED=1 and set both Google variables to fixture values. Run `npx playwright test -g "verified registration"`. The test reads the loopback inbox and inserts a temporary test ticket directly in the disposable schema to exercise the profile form. Never enable this fixture on a deployed database.

The Brevo unit tests mock fetch. These checks do not send mail to external recipients or use a real Google OAuth consent screen. Test both separately with staging credentials.
