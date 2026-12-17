# Connecto

A video consultation platform with live HD video, in-call chat and session tools, built with a calm purple and peach glassmorphism interface.

Host a consultation, invite a participant with a link, talk face to face, chat, take notes, track goals and review transcripts afterwards.

---

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Deployment](#deployment)
- [Development workflow](#development-workflow)
- [Documentation](#documentation)

## Features

- Sign in and account management
- Schedule and join video consultations with a shareable link
- Pre-join screen with camera and microphone preview
- Video grid with active speaker highlight and camera-off tiles
- Microphone, camera, screen share, record, participants and chat controls
- In-call chat with history and read receipts
- Waiting room and host controls
- Session tools: note pad, goal tracker, transcriptions
- Recording with a visible recording indicator and timer
- Meeting history and recordings playback
- Responsive layouts for desktop, tablet and mobile web

See [`docs/PRD.md`](docs/PRD.md) for the full list, priorities and acceptance criteria.

## Tech stack

| Layer | Technology |
|---|---|
| Web | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide |
| Real-time media | WebRTC with LiveKit (SFU, TURN, egress) |
| API | NestJS on Fastify, TypeScript |
| Database | PostgreSQL with Prisma |
| Cache and queues | Redis, BullMQ |
| Storage | S3-compatible object storage + CDN |
| Auth | Managed identity provider with JWT sessions |
| Infra | Docker, Kubernetes, Terraform, GitHub Actions |
| Testing | Jest or Vitest, Supertest, Playwright |

Reasons behind each choice are in [`docs/TECH_STACK.md`](docs/TECH_STACK.md).

## Architecture

```
Clients (Web / Mobile)
   │ HTTPS + WebSocket                   │ WebRTC
   ▼                                     ▼
Control plane (NestJS)  ◄──────►  Media plane (LiveKit SFU, TURN, Egress)
   │            │                          │
PostgreSQL   Redis + BullMQ         S3 storage + CDN
```

- The **control plane** handles auth, meetings, chat, notes, goals and webhooks.
- The **media plane** handles all audio and video. The API never touches media packets.
- Users join a call with a short-lived, room-scoped token issued by the API after permission checks.

## Prerequisites

- Node.js 22.9 or newer (the web scripts load the root `.env` with `--env-file-if-exists`)
- pnpm
- Docker and Docker Compose
- Git
- A modern browser with camera and microphone access

For cloud media you also need a LiveKit Cloud project, or you can run LiveKit locally through Docker Compose (included).

## Getting started

### 1. Clone and install

```bash
git clone <your-repository-url> connecto
cd connecto
pnpm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in every value. See [Environment variables](#environment-variables). Never commit `.env`.

### 3. Start local services

```bash
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d
```

This starts PostgreSQL, Redis, an S3-compatible object store (RustFS, since MinIO no longer publishes community images), a local LiveKit server and Keycloak (the identity provider). All ports bind to localhost only. Compose refuses to start if a required value is missing from `.env`.

| Service | Local address |
|---|---|
| PostgreSQL | `localhost:5432` |
| Redis | `localhost:6379` |
| S3 API / console | `localhost:9000` / `localhost:9001` |
| LiveKit | `ws://localhost:7880` (TCP 7881, UDP 7882 for media) |
| Keycloak | `http://localhost:8080` (admin console, realm `connecto`) |

Use at least 3 characters for `S3_ACCESS_KEY` and at least 8 for `S3_SECRET_KEY`, or the S3 container refuses to start. Check that every service reports healthy with `docker compose -f infra/docker/docker-compose.yml --env-file .env ps`.

#### Signing in locally

Keycloak imports the `connecto` realm from `infra/docker/keycloak/connecto-realm.json` when its container is created: email and password sign-up with required email verification, a 12 character password policy, brute-force protection, a public `connecto-web` client (authorization code with PKCE) and a `connecto-dev-cli` client for scripts. Set `KEYCLOAK_ADMIN` and `KEYCLOAK_ADMIN_PASSWORD` in `.env`, and point the API at the realm:

```
AUTH_ISSUER=http://localhost:8080/realms/connecto
AUTH_AUDIENCE=connecto-api
AUTH_JWKS_URL=http://localhost:8080/realms/connecto/protocol/openid-connect/certs
```

To call the API without the web app, create a verified user and get a token (the password is random and never printed):

```bash
node --env-file=.env infra/docker/keycloak/dev-token.mjs alice@example.com "Alice Example"
curl -H "Authorization: Bearer $(node --env-file=.env infra/docker/keycloak/dev-token.mjs alice@example.com)" http://localhost:4000/me
```

A new person has no organization yet: `GET /me` returns `user: null`, and `POST /organizations` creates one and makes them its admin. After that an admin can invite others with `POST /organizations/me/invitations`. Users and realm edits live in the container, so `docker compose down` resets them. The dev client and the development-mode database are for local use only. For production run Keycloak with `start`, its own PostgreSQL and HTTPS, delete `connecto-dev-cli`, and set the redirect URIs to the real web address.

Stop with `docker compose -f infra/docker/docker-compose.yml --env-file .env down`. Add `-v` to also delete the data volumes.

### 4. Set up the database

```bash
pnpm --filter api prisma migrate dev
pnpm --filter api prisma db seed   # optional demo data
```

### 5. Run the apps

```bash
pnpm dev
```

| App | Default URL |
|---|---|
| Web | http://localhost:3000 (sign in goes through Keycloak and back; a new person is asked to create an organization) |
| API | http://localhost:4000 |
| API docs (Swagger) | http://localhost:4000/docs |

### 6. Try a call

1. Open the web app and sign in.
2. Create a consultation.
3. Open the join link in a second browser window (or an incognito window) with another account.
4. Allow camera and microphone access.

## Environment variables

All configuration comes from environment variables. The API validates them at startup and refuses to run if a required value is missing. `.env.example` lists the names only.

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `LIVEKIT_URL` | LiveKit server URL used by the client |
| `LIVEKIT_API_KEY` | LiveKit API key (server side only) |
| `LIVEKIT_API_SECRET` | LiveKit API secret (server side only, at least 32 characters) |
| `GUEST_TOKEN_SECRET` | Signs the credential a guest gets after joining with an invite link. Random, at least 32 characters, for example `openssl rand -base64 32`. Changing it ends guest sessions and nothing else |
| `LIVEKIT_TOKEN_TTL_SECONDS` | Lifetime of media tokens in seconds. Default 300 |
| `FEATURE_MEETING_PASSCODE`, `FEATURE_WAITING_ROOM` | Feature flags for unfinished work (`true` or `false`). Default `false` |
| `LIVEKIT_WEBHOOK_URL` | Optional, read by Compose only. Where the local LiveKit sends webhooks. Default `http://host.docker.internal:4000/webhooks/livekit`. Webhooks are signed with `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`, so there is no separate webhook key |
| `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD` | Local Keycloak admin account (read by Compose and the dev token script). Pick your own values |
| `AUTH_ISSUER` | Identity provider issuer URL, for Keycloak `<base>/realms/connecto` |
| `AUTH_AUDIENCE` | Expected token audience. The realm adds `connecto-api` |
| `AUTH_JWKS_URL` | Identity provider signing keys URL (https required in production) |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` | Object storage settings |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Object storage credentials |
| `CDN_BASE_URL` | Base URL for signed asset delivery |
| `SMTP_URL` | Email delivery (or provider API key) |
| `SENTRY_DSN` | Error reporting (optional locally) |
| `AUTH_WEB_CLIENT_ID` | Keycloak client the web app signs in with. Default `connecto-web` |
| `WEB_SESSION_SECRET` | Encrypts the web session cookie. Random, at least 32 characters, for example `openssl rand -base64 32`. Changing it signs everyone out |
| `API_URL` | Where the web app forwards `/api` calls. Default `http://localhost:4000`. Read when the web app is built |
| `NEXT_PUBLIC_REALTIME_URL` | Where the browser connects for live chat (Socket.IO, path `/ws`). Default `http://localhost:4000`. Must be reachable from the browser. Read when the web app is built |
| `APP_BASE_URL` | Public web URL used in invite links, sign-in redirects and cookie flags (cookies are Secure when it is https) |

**Security:** never commit real values, and never paste secrets into issues, pull requests or logs. Use your cloud secret manager and GitHub Actions secrets for staging and production.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run web and API in watch mode |
| `pnpm build` | Production build of all packages |
| `pnpm lint` | Lint all packages |
| `pnpm typecheck` | Type-check all packages |
| `pnpm test` | Unit and integration tests |
| `pnpm test:e2e` | Playwright end-to-end tests and accessibility checks (needs `pnpm build` and the Docker stack) |
| `pnpm --filter api prisma migrate dev` | Create and apply a migration |
| `pnpm --filter api prisma studio` | Browse the database |

## Project structure

```
connecto/
├── docs/                 # PRD, TECH_STACK, DESIGN
├── apps/
│   ├── web/              # Next.js client
│   │   └── src/{app, features, components, lib, hooks, styles}
│   ├── api/              # NestJS backend
│   │   ├── prisma/       # schema and migrations
│   │   └── src/{common, config, prisma, modules}
│   └── mobile/           # later phase
├── packages/
│   ├── shared/           # shared Zod schemas, types, constants
│   └── config/           # eslint, tsconfig, tailwind presets
├── infra/
│   ├── docker/           # Dockerfiles, docker-compose
│   ├── k8s/
│   └── terraform/
├── .github/              # CI/CD workflows, issue and PR templates
├── CLAUDE.md             # instructions for Claude Code
└── .env.example
```

Each feature (web) and module (API) is self-contained, so a change in one does not break another. The full folder breakdown is in [`CLAUDE.md`](CLAUDE.md).

## Testing

```bash
pnpm test        # unit and integration (uses a real test database)
pnpm test:e2e    # browser tests with fake camera and microphone
pnpm lint
pnpm typecheck
```

Integration tests start throwaway PostgreSQL and Redis containers with Testcontainers, apply the real migrations and boot the real app, so **Docker must be running**. They never touch your development database. For a quick loop without Docker use `pnpm --filter api test:unit`; `pnpm --filter api test:integration` runs only the container-backed tests.

`pnpm test:e2e` drives a real browser (Chromium with generated camera and microphone) through sign in, creating a meeting, joining, chat, leaving and the history, and runs axe (WCAG A and AA) on the core screens. It needs the Docker stack from the setup above and a build of the apps (`pnpm build`). It starts the API and the web app itself, or reuses them if they are already running, and it creates a throwaway Keycloak user that it deletes afterwards. It refuses to run against an identity provider that is not on localhost. The organization it creates stays in your development database, so use a database you can clear.

CI runs lint, type-check, tests and build on every pull request, and a separate E2E job runs `pnpm test:e2e` against a fresh Compose stack. A pull request is merged only after all checks pass.

## Deployment

- **Containers:** each app has a Dockerfile in `infra/docker`.
- **Orchestration:** Kubernetes manifests or Helm charts in `infra/k8s`. API, WebSocket gateway and workers deploy separately.
- **Infrastructure:** Terraform in `infra/terraform`.
- **Media:** start with LiveKit Cloud, and self-host regional media clusters when usage justifies it. Media nodes need public IPs and open UDP ports.
- **Environments:** `local`, `staging` and `production`, each with its own LiveKit project, database and secrets.

Pipeline: GitHub Actions runs checks on every pull request, builds images on merge to `main`, deploys to staging automatically, and promotes to production manually.

## Development workflow

1. Every task starts as a GitHub issue.
2. One branch per issue: `feat/<issue-number>-<short-name>`.
3. Work follows **plan, implement, test, review**.
4. Commits use Conventional Commits, for example `feat(meetings): add join endpoint`.
5. One pull request per issue, linked with `Closes #<number>`.
6. CI must be green, then the pull request is merged manually.

Details for contributors and for Claude Code are in [`CLAUDE.md`](CLAUDE.md).

## Documentation

| Document | Purpose |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Product requirements and features |
| [`docs/TECH_STACK.md`](docs/TECH_STACK.md) | Technologies and architecture decisions |
| [`docs/DESIGN.md`](docs/DESIGN.md) | UI and UX specification |
| [`CLAUDE.md`](CLAUDE.md) | Instructions for Claude Code |

## License

To be decided. Add a `LICENSE` file before publishing.
