<p align="center"><img src="public/logo.webp" width="320" alt="SkillBoost"></p>

# SkillBoost

A social learning workspace for turning notes into lessons, practising interview answers and planning study sessions around a deadline.

**0.4 · Development preview** · [Setup](SETUP.md) · [Authentication](SETUP.md#email-and-google) · [Feature matrix](FEATURE_MATRIX.md) · [Testing](TESTING.md)

![Desktop feed with a Docker lesson](docs/home.png)

## Who can do what?

| Access | Available actions |
| --- | --- |
| Guest | Read public posts, explore categories and find public profile information. Opening a protected workspace prompts sign-in. |
| Signed-in learner | Create notes, publish cards, follow people, comment, vote, upload documents, practise interviews and build a study plan. Feature switches and audience rules still apply. |
| Approved follower | Read followers-only posts and eligible shared materials until access is removed. A private profile requires approval. |
| Moderator, administrator and owner | Review public posts and reports. Administrators manage categories and switches. Only the owner role can assign roles. See [Admin](ADMIN_GUIDE.md). |

## Sign in or register

* **Email and password** — Select **Sign in → Create account**. Choose a username, profile category and primary field. Accounts start private. Enter the six-digit email code to verify and start a session.
* **Email code** — Verified learners can choose **Use email code** without a password. Each code lasts ten minutes. Requesting a replacement for the same action invalidates the previous one.
* **Google** — Choose **Continue with Google** when configured. First-time users finish their profile and accept the terms. Existing users with the same email must sign in first and link Google under Privacy.
* **Account protection** — Two-step and non-learner accounts use a password plus an email code. **Forgot password** sets a new password and revokes sessions. Google-only users can also use it to set their first password before disconnecting Google.

Brevo delivers SkillBoost-branded HTML and plain-text messages for verification, sign-in, two-step confirmation and recovery. See [provider setup](SETUP.md#email-and-google) before testing with a real inbox.

## Learning and community

| Workspace | What you can do |
| --- | --- |
| Feed and editor | Filter by field, technology, format and difficulty. Write Markdown lessons, commands, checklists and interview cards. Save drafts, review history or present a lesson. |
| Community | Approve requests, block accounts, post polls and 24-hour stories, invite coauthors, share credited posts and keep group notes. Mutual-follow messaging needs a server key and admin switch. |
| Learning | Start a ten-minute session, answer quizzes, revisit mistakes with spaced review and track streaks, points and weekly challenges. |
| Career preparation | Compare a résumé with a job description, schedule gaps against a deadline and rehearse interview answers. Matching uses keywords and self-review. |
| Admin | Search accounts, posts and events. Compare consecutive 7, 30 or 90-day periods, export activity CSV and import up to 100 technology topics per batch. |

<img src="docs/learning.png" width="300" alt="Daily study timer and weekly challenge on mobile">

## Study materials

Select **Materials → Upload**, choose a category and add a PDF, TXT or Markdown file. For scans, enable on-device English OCR for up to ten pages at a time. Review page excerpts and save selected cards privately. Shared files use access-checked downloads. See the [walkthrough](USER_GUIDE.md#study-materials).

![Categorized document library](docs/materials.png)

[Mobile card review](docs/pdf-cards.png)

## Try a learning workflow

1. Create a private account, choose a professional field and write a Markdown note.
2. Open the note menu, choose **Convert to card**, review the copy and choose an audience. Share the link with an approved follower.
3. Open **Study plans**, enter Linux, Docker and Kubernetes in that order and compare estimated minutes with available time.
4. Answer a mock question, compare your response with the example and revisit missed concepts in **Review**.

<img src="docs/mobile.png" width="285" alt="Mobile learning feed"> <img src="docs/plan.png" width="285" alt="Mobile study plan">

## Stack and local start

Next.js App Router, React and TypeScript serve the UI and API. MySQL stores accounts and learning data. Private media uses a persistent directory. PDF.js and Tesseract run in the browser. AI explanations, public ImgBB uploads, scanning and messaging are optional. [Architecture](ARCHITECTURE.md) describes the boundaries.


Use Node 24, npm and a new MySQL database. Configure the environment as described in [SETUP.md](SETUP.md).

~~~sh
git clone https://github.com/pkiran1004/SkillBoost.git
cd SkillBoost
npm ci
cp .env.example .env
# Set DATABASE_URL, APP_URL, MEDIA_DIR and mail settings before continuing
npm run db
npm run dev
~~~

Open [localhost:3000](http://localhost:3000) and check [health](http://localhost:3000/api/health). Windows Command Prompt users can run `copy .env.example .env`. Keep credentials out of Git.

**Upgrading from 0.3** — Back up the database and media. Keep the original keys and directory. Run `npm ci`, `npm run db`, `npm run check`, `npm test` and `npm run build`, then restart. The migration adds topic metadata and temporary Google registration tickets. Request fresh codes after upgrading. Run [browser tests](TESTING.md) only against a disposable database.

## Guides

| Area | Documentation |
| --- | --- |
| Learners and creators | [User guide](USER_GUIDE.md) |
| Operators | [Admin](ADMIN_GUIDE.md) · [Hostinger deployment](HOSTINGER_DEPLOYMENT.md) · [AI configuration](AI_PROVIDER_SETUP.md) |
| Engineering | [Architecture](ARCHITECTURE.md) · [Database](DATABASE.md) · [HTTP API](API_DOCUMENTATION.md) |
| Release | [Testing](TESTING.md) · [Progress](PROGRESS.md) · [Changelog](CHANGELOG.md) |
