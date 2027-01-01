# Administration

For a fresh site, use the [first-run wizard](SETUP.md#first-installation). It creates the first super administrator and closes automatically. The following trusted CLI procedure is for existing installations or recovery.

1. Configure Brevo or SMTP and register a unique owner account. Verify ownership of the mailbox and the exact handle in the dedicated database.
2. From trusted server shell access, run `node migrate.mjs promote owner@example.org` with the actual email. This grants super administrator and revokes all sessions of that account. There is no built-in administrative password.
3. Sign in with password and enter the single-use emailed code within 10 minutes. Administrators, moderators and super administrators require this second step even in local mode.
4. Open Admin. Check metrics, recent reports and public posts. Moderators may hide or restore public posts. Administrators may manage learner suspension, categories and feature switches. Only super administrators may change roles. Suspension and role changes expire existing sessions.
5. Keep video, ImgBB and AI switches off until reviewed. Video supports YouTube IDs only. Disable registration to stop new accounts. Disable sharing to suspend editor access. Turning a feature off does not delete existing records.
6. Review event history and cron outcomes regularly. The console displays up to 25 records per list per page. The remaining role labels currently share learner permissions. Group ownership and individual plan invitations govern collaboration.

If email is unavailable restore Brevo or SMTP configuration from the server. No web route bypasses the second step. Do not grant database access to moderators.

## Study files

The materials switch controls listing, upload, conversion and downloads. Manage categories in Categories. Deactivation prevents new categorization and does not delete historical files. Document limits and validation requirements are listed in SECURITY.md. No administrator override grants access to private study files.

## Operating 0.4

Use the operations view to check activity, storage, moderation and backup times. Review reported content, configure publishing approval and manage technology suggestions and creator badges. Check the public view with a learner account after changing announcements or platform settings. Keep messaging disabled until SB_DATA_KEY is installed. Configure and test scanning and recovery independently. An archive timestamp alone cannot confirm recoverability.

## Reports and topics

Choose 7, 30 or 90 days in Activity comparison. The current period includes today. The previous period covers the same number of calendar days immediately before it. Export comparison CSV downloads aggregate figures. The counts use the database calendar and reflect current lesson status.

For bulk topics, select a domain and paste up to 100 rows. Each row needs a technology and topic. The third field is an optional prerequisite. Review the confirmation before importing. Repeating a topic updates its prerequisite.

~~~text
Docker | Container logs | Linux shell
Docker | Multi-stage builds | Dockerfile basics
~~~

## Site controls in 0.5

Administrators and super administrators can review contact requests, schedule promotions, set the guest prompt, select opted-in recipients and purge brand assets. Moderators have no access to those operations. Backup scheduling, Drive transfers and restore jobs are exclusive to the super administrator. Configure the worker and protected storage before queuing jobs. [Open the operating guide](HOSTINGER_DEPLOYMENT.md).

For privacy, the broadcast selector returns handles, names and categories. It does not return email addresses. Filter by category and field, then search by name or handle. Changing a filter clears the selection. Select up to 50 accounts per batch. Check the delivery log before repeating a send. Do not use announcements to request credentials or one-time codes.
