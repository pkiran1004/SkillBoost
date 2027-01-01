# HTTP interface

GET /api/health probes the domains table and returns 200 or 503. GET /api/media?id=ID reads the authorized local image or returns 404.

POST /api expects application/json, an Origin matching APP_URL, and the HTTP-only sb cookie for authenticated operations. The action is the a field. For example, send the following from the same origin.

~~~json
{"a":"feed","mode":"Explore","domain":1,"search":"Docker","before":2147483647}
~~~

| Actions | Payload and result |
| --- | --- |
| init, register, googleRegister, login, otp, code, reset, logout | init returns me, domains and flags. Signup needs email, password, handle, name, category, domain, private and consent. Use otp or reset with email. For any challenge, submit code with challengeId and a six-digit code string. Include password only for reset. googleRegister uses the profile fields and consent plus an HTTP-only sbJoin ticket instead of email and password. |
| creator, people, profile, inbox | handle or search. Profile changes require the full editable profile and confirm when becoming private. |
| follow, cancel, approve, remove, block, unblock | handle identifies the other user |
| feed | mode or id. Optional domain, search, difficulty, kind, before. Use next as the next cursor. |
| write | title, body, kind, tech, domain, difficulty, audience, status. Updates require id and rev. Optional WebP data URI, alt and external opt-in. |
| history, delete, liked, saved, learned, review, comments, comment, report, attempt | card id plus success, body or response as applicable |
| plans, plan, task, reschedule, invite, removeEditor | Plan requires title, topics, start, deadline, weekday, weekend, level and interview. Mutations require id, rev and task index, dates or handle. |
| groups, group, workspace, member, kick, document, removeDoc | name and goal for creation. Use gid for membership and notes, plus handle or title, body, id and rev as needed. |
| summary | provider, consent and body. Returns summary and source. |
| admin, flag, moderate, role, suspend, domain, toggleDomain | Privileged account required. Specify target id or name and role where appropriate. |
| export, erase | Self only. Erase requires confirm equal to own handle. |

Successful writes generally return an empty object. Error responses contain error. Expect 400 for invalid input, 401 for sign-in, 403 for policy denial, 409 for a stale edit, 413 for size, 429 for throttling. The server checks permissions independently of the UI.

## Study files

All file operations require an active signed-in session. POST /api/materials accepts a same-origin multipart form with file, title, subject, domain (active numeric category), and audience (me, followers or public). Public means signed-in members here. Returns 201 with uuid. The following actions use JSON POST /api.

| Action | Payload |
| --- | --- |
| materials | Optional uuid, mine, domain, search, before. Returns items, used bytes and next cursor. |
| download | uuid. Fetch the returned relative GET /api/materials URL immediately with the same session. |
| editMaterial | uuid, rev and updated title, domain, subject and audience |
| importCards | Owner only. uuid, rev and 1–40 reviewed title/body pairs in cards. Returns count. |
| removeMaterial | Owner only. uuid and rev. Removes access immediately and queues disk cleanup. |

Share the /materials/UUID page only. Invalid, expired or unauthorized download URLs return 404. File storage identifiers are excluded from responses.

## Additional POST actions in 0.3

Use the same authenticated JSON envelope as existing actions. See app/api/route.ts for dispatch and the corresponding lib modules for payload validation.

| Module | Actions |
| --- | --- |
| learning | dashboard, quizBuild, quizAnswer, challengeAnswer, draft, organize |
| community | notifications, discover, thread, message, duel, poll, vote, repost, coauthor, respond |
| settings | preferences, settings, revoke, photo, slide, mfa, disconnect, ops, resolve, platform, verifyBadge, tech, toggleTech |
| materials | bookmarkFile, editMaterial, download |

GET /api/google starts Google registration, linking or sign-in and handles callbacks when configured. Avoid recording callback parameters in access logs.

## 0.4 examples

Send each request to POST /api with the exact configured Origin. The first response includes a challengeId even for an ineligible passwordless request. Keep the identifier in the requesting tab. Preserve leading zeros in the code.

~~~json
{"a":"otp","email":"learner@example.org"}
~~~

~~~json
{"a":"code","challengeId":"replace-with-returned-id","code":"012345"}
~~~

A successful sign-in sets the sb cookie. Recovering a password clears sessions and requires a new login. A protected write without a session returns 401. Invalid or used codes return 403, throttled attempts return 429 and delivery failures return 503.

Admin accepts page (zero-based), search and days (7, 30 or 90). The bulkTopics action accepts a domain ID and entries containing tech, topic and prerequisite strings. Send an empty string for no prerequisite.
