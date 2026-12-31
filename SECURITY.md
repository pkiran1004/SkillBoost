# Security and privacy notes

Use a private staging environment. Never commit .env or real data. Keep keys restricted, rotate on exposure, and report security concerns privately to the maintainer without posting personal content publicly.

Accounts use salted scrypt digests, opaque hashed server sessions, same-site HTTP-only cookies, and Secure cookies on HTTPS. Privileged login requires a second email code. Password reset revokes sessions. Use verified email in production. Configure an exact APP_URL and enforce request body and IP limits at the hosting edge. Application throttles alone do not cover distributed abuse.

Only public live posts on public profiles may be sent to ImgBB with explicit permission and the admin flag. Keep IMGBB_API_KEY server-side. When the provider fails the display falls back to local storage. Private, followers-only and draft files go to protected storage. Access is rechecked on each local media request. An already viewed copy cannot be recalled. Public URLs can persist after privacy changes or account deletion. This version does not automate external deletion. Leave ImgBB off for revocable media and until a deletion procedure has been reviewed.

Client preprocessing accepts JPEG, PNG and WebP up to 8 MB. It resizes to 1600 px and uploads WebP. The server bounds the encoded request, verifies the decoder format and pixel limit, and re-encodes. Current upload gates check prior usage against 25 per day, 50 MB per user and 1 GB overall. The last file can exceed the threshold. Track remaining disk space separately. Failed transactions may leave files without ledger entries. Reconcile storage and backups manually.

Before public release add a strict nonce policy in place of inline script allowances, complete abuse monitoring, test account recovery against a real mail system, conduct independent authorization review and evaluate data retention, moderation and consent obligations. Do not assume the current short consent text meets local policy requirements.
