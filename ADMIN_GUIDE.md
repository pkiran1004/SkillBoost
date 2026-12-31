# Administration

1. Configure SMTP and register a unique owner account. Verify ownership of the mailbox and the exact handle in the dedicated database.
2. From trusted server shell access, run `node migrate.mjs promote owner@example.org` with the actual email. This grants super administrator and revokes all sessions of that account. There is no built-in administrative password.
3. Sign in with password and enter the single-use emailed code within 15 minutes. Administrators, moderators and super administrators require this second step even in local mode.
4. Open Admin. Check metrics, recent reports and public posts. Moderators may hide or restore public posts. Administrators may manage learner suspension, categories and feature switches. Only super administrators may change roles. Suspension and role changes expire existing sessions.
5. Keep video, ImgBB and AI switches off until reviewed. Video supports YouTube IDs only. Disable registration to stop new accounts. Disable sharing to suspend editor access. Turning a feature off does not delete existing records.
6. Review event history and cron outcomes regularly. The console displays the latest 80 accounts and public posts, and 40 events. The remaining role labels currently share learner permissions. Group ownership and individual plan invitations govern collaboration.

If email is unavailable restore SMTP configuration from the server. No web route bypasses the second step. Do not grant database access to moderators.

## Study files

The materials switch controls listing, upload, conversion and downloads. Manage categories in Categories. Deactivation prevents new categorization and does not delete historical files. Document limits and validation requirements are listed in SECURITY.md. No administrator override grants access to private study files.

## Operating 0.3

Use the operations view to check activity, storage, moderation and backup times. Review reported content, configure publishing approval and manage technology suggestions and creator badges. Check the public view with a learner account after changing announcements or platform settings. Keep messaging disabled until SB_DATA_KEY is installed. Configure and test scanning and recovery independently. An archive timestamp alone cannot confirm recoverability.
