# Security and privacy notes

Use a private staging environment. Never commit .env or real data. Keep keys restricted, rotate on exposure, and report security concerns privately to the maintainer without posting personal content publicly.

Accounts use salted scrypt digests, opaque hashed server sessions, same-site HTTP-only cookies, and Secure cookies on HTTPS. Privileged login requires a second email code. Password reset revokes sessions. Use verified email in production. Configure an exact APP_URL and enforce request body and IP limits at the hosting edge. Application throttles alone do not cover distributed abuse.

Only public live posts on public profiles may be sent to ImgBB with explicit permission and the admin flag. Keep IMGBB_API_KEY server-side. When the provider fails the display falls back to local storage. Private, followers-only and draft files go to protected storage. Access is rechecked on each local media request. An already viewed copy cannot be recalled. Public URLs can persist after privacy changes or account deletion. This version does not automate external deletion. Leave ImgBB off for revocable media and until a deletion procedure has been reviewed.

Client preprocessing accepts JPEG, PNG and WebP up to 8 MB. It resizes to 1600 px and uploads WebP. The server bounds the encoded request, verifies the decoder format and pixel limit, and re-encodes. Current upload gates check prior usage against 25 per day, 50 MB per user and 1 GB overall. The last file can exceed the threshold. Track remaining disk space separately. Failed transactions may leave files without ledger entries. Reconcile storage and backups manually.

Before public release complete abuse monitoring, test account recovery against a real mail system, conduct independent authorization review and evaluate data retention, moderation and consent obligations. Do not assume the current short consent text meets local policy requirements.

## Document protections in 0.2

The HTML proxy issues a per-response script nonce. The document route uses attachment disposition, a sandboxed response policy, nosniff and private no-store caching. A download ticket is bound to the authenticated session, material UUID, revision and a five-minute expiry. The server rechecks the audience and blocks on every request. Do not log query strings or cookies. A shared material page is only a pointer and confers no permissions.

Only authenticated accounts can upload. The limits are 5 MiB per file, 30 attempts per hour per account, 100 MiB per user and 2 GiB across tracked documents. A separate Node process checks PDF structure with a time and heap limit and rejects encrypted files and common active content. Text must decode as UTF-8. These checks cannot detect every malicious file. Enable malware scanning or quarantine before opening uploads to untrusted communities. Download files only from sources you trust. Enforce HTTPS and origin-aware request limits at the hosting edge. Previously downloaded files, independent cards and backups survive changes to a source document.

## Optional protections

Set CLAMSCAN_PATH to a trusted scanner with current definitions to reject uploads when scanning fails. Test this on staging. Watermarks discourage redistribution. Anyone able to read a file can still capture content.

Messaging uses server-side AES-GCM. The server can decrypt messages. Database backups require a separate key. Restrict access to host secrets, database, logs, media and copies. Preserve keys separately during recovery. Other content can remain readable to database operators.

Email codes depend on mailbox security. New browser alerts rely on client headers and can miss a device. Review active sessions and revoke unfamiliar ones. Configure HTTPS, verified mail and the exact Google redirect URI before testing linked sign-in.

## Email and Google safeguards

Codes are six digits, single use, tied to a random challenge and valid for ten minutes. The API accepts five submissions per challenge and up to three requests per address per ten-minute window for each of recovery and passwordless login. Configure an edge IP limit and provider quota monitoring before public access. Keep the trusted proxy header unset unless the proxy overwrites it. Use test-only mail and database credentials for automated tests.

A Google callback validates state, browser cookie, ID token, nonce and verified email. Existing accounts must link deliberately. A pending registration ticket cannot authorize posting. Restrict logs for request bodies, cookies and OAuth query strings. Protect the sender mailbox and monitor account recovery requests.

## 0.5 operator safeguards

Guest discovery excludes private accounts. Public author cards expose names and handles. Profile photos, covers and detailed profile data require a session and profile authorization. The optional announcement queue rechecks account status and consent at send time. Review access to contact and email records and define a retention policy for your deployment.

Backup jobs are restricted to the super administrator. Restoration and local deletion require password re-entry and explicit filename confirmation. Store recovery credentials outside the app, rotate them after a rehearsal, and make sure the recovery database user cannot modify the primary schema. Keep archive folders inaccessible over HTTP. Restore only your own authenticated archives. A restored application contains executable files. Use a trusted clean checkout for recovery if the original host may have been compromised.

The public contact form is closed without Turnstile keys. Administrative promotions allow plain text and HTTPS destinations. Review sponsors and destination links regularly. Configure Cloudflare with the narrowest permissions described in HOSTINGER_DEPLOYMENT.md.
