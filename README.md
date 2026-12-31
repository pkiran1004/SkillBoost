<p align="center"><img src="public/logo.webp" width="320" alt="SkillBoost"></p>

# SkillBoost

A social learning workspace for turning notes into lessons, practising interview answers and planning study sessions around a deadline.

**Development preview.** Run against a dedicated test database first. External integrations start disabled. Review [the acceptance matrix](FEATURE_MATRIX.md) and [security notes](SECURITY.md) before deploying.

![Desktop feed with a Docker lesson](docs/home.png)

## New in 0.3

Start a ten-minute session in **Learning**, review missed questions and compare your skills with a job description. Turn the gaps into a dated study plan, then rehearse a mock interview. Explore study partners, polls and shared lessons from your feed.

<img src="docs/learning.png" width="300" alt="Daily study timer and weekly challenge on mobile">

See [upgrade instructions](SETUP.md#upgrade-to-03) before migrating. Messaging, external providers, file scanning and automated backups need operator configuration.

## Study materials

Select **Materials → Upload**, choose a category and add a PDF, TXT or Markdown file. Review page excerpts and save selected cards privately. Shared files use access-checked downloads. See the [walkthrough](USER_GUIDE.md#study-materials).

![Categorized document library](docs/materials.png)

[Mobile card review](docs/pdf-cards.png)

## Try a learning workflow

1. Create a private account, choose a professional field and write a Markdown note.
2. Open the note menu, choose **Convert to card**, review the copy and choose an audience. Share the link with an approved follower.
3. Open **Study plans**, enter Linux, Docker and Kubernetes in that order and compare estimated minutes with available time.
4. Answer a mock question, compare your response with the example and revisit missed concepts in **Review**.

<img src="docs/mobile.png" width="285" alt="Mobile learning feed"> <img src="docs/plan.png" width="285" alt="Mobile study plan">

## Local start

Use Node 24, npm and a new MySQL database. Configure the environment as described in [SETUP.md](SETUP.md).

~~~sh
npm ci
cp .env.example .env
# Set DATABASE_URL, APP_URL, MEDIA_DIR and mail settings before continuing
npm run db
npm run dev
~~~

## Guides

| Area | Documentation |
| --- | --- |
| Learners and creators | [User guide](USER_GUIDE.md) |
| Operators | [Admin](ADMIN_GUIDE.md) · [Hostinger deployment](HOSTINGER_DEPLOYMENT.md) · [AI configuration](AI_PROVIDER_SETUP.md) |
| Engineering | [Architecture](ARCHITECTURE.md) · [Database](DATABASE.md) · [HTTP API](API_DOCUMENTATION.md) |
| Release | [Testing](TESTING.md) · [Progress](PROGRESS.md) · [Changelog](CHANGELOG.md) |
