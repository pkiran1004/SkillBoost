# Staging on Hostinger

No site has been deployed. Complete the release gates in FEATURE_MATRIX.md before admitting real users. Consult [Hostinger deployment](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) and [Node versions](https://www.hostinger.com/support/how-to-select-the-node-js-version-for-your-application/).

1. In hPanel choose Websites → Add website → I need a new site → Web app. Select a new staging subdomain. Leave existing websites, document roots, databases and DNS records untouched.
2. Create a separate MySQL database and dedicated user under Databases. Record the exact host, prefixed name and credentials. Check the engine version and utf8mb4 support. Back up this database before schema changes.
3. Through SSH create an account-private directory outside public_html and the app build tree with permissions 0700. Set MEDIA_DIR to its absolute path. Write a probe, redeploy and check that it survives and cannot be fetched over HTTP. Confirm backups cover it. If persistence is uncertain, turn images off and withhold launch.
4. Import pkiran1004/SkillBoost from GitHub only after authorizing the integration. Limit repository access to SkillBoost. Choose main, repository root, Next.js, Node 24, npm ci, npm run build and npm start. Use the platform port and Next.js preset. Disable automatic production deploys until staging checks pass.
5. Supply private environment values per SETUP.md. Set APP_URL to the exact HTTPS staging origin, REQUIRE_VERIFICATION=1, and configure Brevo or SMTP. Keep provider keys unset. Check SSL issuance and enforce HTTPS. Never place server secrets in public build variables.
6. From the checkout with the same environment, run npm run db before opening registration. If SSH does not inherit runtime variables, provision them via private shell configuration outside the web root. Check /api/health, verification email, privileged login, image access after unfollow, small-screen layout, memory and process counts.
7. Under Advanced → Cron Jobs add an hourly custom command using the actual absolute paths returned by pwd and command -v node. Load secrets from a restricted shell file. Example below.

~~~sh
cd /ABSOLUTE/APP && . /PRIVATE/skillboost-env.sh && /ABSOLUTE/node migrate.mjs clean
~~~

The job removes up to 500 expired sessions and rate buckets per table and 100 tracked local orphans older than a day. Look for cleanup in the admin audit list. Review failed deletions and untracked files separately.

## Backup and rollback

Before updating, pause writes. Record the commit, export only this database through phpMyAdmin or mysqldump --single-transaction, and copy protected media and environment configuration to separate encrypted storage. Test a restore into a new database and directory. Compare counts and a sample private image through an approved and a denied session.

For rollback, stop new writes, snapshot current state, redeploy the last verified commit and point it to the matching restored database and media. Reconcile intervening writes before reopening. Do not drop shared databases or restore the entire hosting account. Change to a custom production domain only after approval, DNS and SSL validation and updating APP_URL.

### Study files

Set MEDIA_DIR outside public_html. Preserve its materials subdirectory on redeploy and include it in encrypted backups. Confirm the Node runtime permits child processes, scripts/check-pdf.cjs is present, the PDF.js worker loads from /vendor/pdf.worker.min.mjs and the HTTP upload limit accommodates 5 MiB plus multipart headers. Run npm run db before switching versions. Check a two-page text PDF and revoke a follower's download in staging. The existing clean job retries up to 100 queued material deletions. Disable materials in Admin if protected storage or validation is unavailable.

## Scheduled encrypted backups

Configure independent keys and directories as described in SETUP.md. Test npm run backup interactively from the app directory. Schedule a quiet period with writes paused for a consistent database and media snapshot. If the host supports cron, adapt this daily 02:00 example to the host timezone and absolute paths. The private shell file should export the app variables and add Node to PATH.

~~~sh
0 2 * * * cd /ABSOLUTE/APP && . /PRIVATE/skillboost-env.sh && /ABSOLUTE/npm run backup
~~~

Monitor exit codes, keep a separate offsite copy and set retention based on available space. The command does not prune archives. Replace BACKUP_ID with the printed identifier in npm run verify-backup -- BACKUP_ID. To rehearse recovery, point DATABASE_URL at a new empty database and MEDIA_DIR at an empty private directory in an isolated environment. Run npm run restore -- BACKUP_ID before migrations. Restore the original messaging key separately. Check account access and sample media before switching traffic. Keep the original database and files for rollback.
