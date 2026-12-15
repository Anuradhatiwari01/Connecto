# CLAUDE.md

Main instructions for Claude Code working on **Connecto**, a video consultation application.

Read this file fully before doing anything. Follow it on every task.

---

## 1. Project in one paragraph

Connecto is a Zoom-style video consultation web app. Users sign in, schedule or join consultations, talk over live video, chat, and use session tools (notes, goals, transcriptions). A NestJS backend (control plane) handles auth, meetings, chat and history. LiveKit (media plane) handles all audio and video. The UI follows a purple and peach glassmorphism design.

## 2. Read these first

| File | What it defines |
|---|---|
| `docs/PRD.md` | What to build: features, user stories, acceptance criteria |
| `docs/TECH_STACK.md` | Technologies and architecture decisions (ADRs). Do not deviate without asking |
| `docs/DESIGN.md` | UI/UX spec: tokens, layout, components, states. The UI must match it |
| `README.md` | Setup and run instructions |

If a request conflicts with these documents, stop and ask. Do not silently pick one.

## 3. Tech stack (summary)

- **Web:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Lucide icons, Zustand, TanStack Query, React Hook Form + Zod
- **Media:** LiveKit (`livekit-client`, `@livekit/components-react`, `livekit-server-sdk`)
- **API:** NestJS on Fastify, TypeScript (strict), Prisma, PostgreSQL, Redis, BullMQ, WebSocket gateway
- **Storage:** S3-compatible object storage + CDN
- **Infra:** Docker, Kubernetes, Terraform, GitHub Actions
- **Testing:** Jest or Vitest, Supertest, Playwright
- **Package manager:** pnpm workspaces with Turborepo

## 4. Folder structure

Keep this structure. Put new code where it belongs. Do not create new top-level folders without asking.

```
connecto/
├── CLAUDE.md
├── README.md
├── docs/
│   ├── PRD.md
│   ├── TECH_STACK.md
│   └── DESIGN.md
├── apps/
│   ├── web/                          # Next.js client
│   │   └── src/
│   │       ├── app/                  # routes (App Router)
│   │       ├── features/             # one folder per feature (self-contained)
│   │       │   ├── auth/
│   │       │   ├── meetings/
│   │       │   ├── call/             # video grid, tiles, control bar
│   │       │   ├── chat/
│   │       │   ├── notes/
│   │       │   ├── goals/
│   │       │   └── transcripts/
│   │       ├── components/
│   │       │   ├── shell/            # AppShell, Sidebar, TopBar
│   │       │   └── ui/               # shared primitives (shadcn)
│   │       ├── lib/                  # api client, utils, constants
│   │       ├── hooks/                # shared hooks only
│   │       └── styles/               # tokens.css, globals.css
│   ├── api/                          # NestJS backend
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   └── src/
│   │       ├── main.ts
│   │       ├── app.module.ts
│   │       ├── common/               # guards, interceptors, filters, decorators
│   │       ├── config/               # typed, validated env config
│   │       ├── prisma/               # PrismaModule and service
│   │       └── modules/
│   │           ├── auth/
│   │           ├── users/
│   │           ├── organizations/
│   │           ├── meetings/
│   │           ├── livekit/
│   │           ├── chat/
│   │           ├── recordings/
│   │           ├── notes/
│   │           ├── goals/
│   │           ├── transcripts/
│   │           ├── notifications/
│   │           └── health/
│   └── mobile/                       # later phase
├── packages/
│   ├── shared/                       # Zod schemas, shared types, constants
│   └── config/                       # eslint, tsconfig, tailwind presets
├── infra/
│   ├── docker/                       # Dockerfiles, docker-compose.yml
│   ├── k8s/
│   └── terraform/
├── .github/
│   ├── workflows/                    # CI/CD
│   ├── ISSUE_TEMPLATE/
│   └── pull_request_template.md
├── .env.example                      # placeholders only, no real values
└── .gitignore
```

Each backend module contains its own `controller`, `service`, `dto/`, `entities` or Prisma access layer, `module` file and tests. Each web feature folder contains its own components, hooks, API calls, types and tests.

## 5. Git and GitHub guidelines (strict)

These rules override your defaults.

### 5.1 You do not run write operations on Git or GitHub

- **Do not run** `git add`, `git commit`, `git push`, `git merge`, `git rebase`, `git reset`, `git checkout -b`, `gh pr create`, `gh pr merge` or `gh issue create`.
- **Give me the commands** instead, in a copy-paste block, and I will run them manually.
- Read-only commands such as `git status`, `git diff`, `git log` and `git branch` are fine when you need context.
- I merge every pull request myself, manually, **after CI/CD is green**. Never merge, never auto-merge, never enable auto-merge.

### 5.2 Commands to give me after each piece of work

After finishing a task, output these in order:

```bash
# 1. Create the branch (before starting work, give this at the start of the task)
git checkout main && git pull origin main
git checkout -b feat/<issue-number>-<short-name>

# 2. After implementation: stage, commit, push
git add <specific files or folders>
git commit -m "feat(meetings): add join endpoint with room token"
git push -u origin feat/<issue-number>-<short-name>

# 3. Open the PR (title and body provided below)
gh pr create --base main --title "feat(meetings): add join endpoint" --body-file pr-body.md
```

Always list files explicitly in `git add`. Do not use `git add .` unless every changed file belongs in the commit.

### 5.3 No AI attribution, anywhere

Never add any of the following to commits, PR titles or bodies, issues, code comments, docs or file headers:

- "Generated by Claude", "Written with Claude", "Co-authored-by: Claude", or any `Co-Authored-By` trailer for an AI
- Mentions of Anthropic, Claude Code or any AI tool as the author
- Emoji or badges that advertise AI generation

Commit messages and PRs must read as normal human-authored work.

### 5.4 Commit message format

Conventional Commits:

```
<type>(<scope>): <summary in imperative mood, under 72 chars>

<optional body: what and why>

Refs #<issue-number>
```

Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `perf`, `build`.
Scope is the module or feature: `auth`, `meetings`, `call`, `chat`, `livekit`, `infra`, and so on.

Keep commits small and focused. One logical change per commit.

### 5.5 Branch naming

`<type>/<issue-number>-<short-kebab-description>`

Examples: `feat/12-meeting-join-token`, `fix/27-chat-scroll-jump`, `chore/3-ci-pipeline`.

One branch per feature or issue. Never work on `main` directly.

### 5.6 Pull requests

- One PR per issue. Keep it small enough to review.
- Provide the PR title and body to me in the response. The body must follow `.github/pull_request_template.md`:
  - **Summary:** what changed and why
  - **Linked issue:** `Closes #<number>`
  - **How to test:** exact steps
  - **Screenshots:** for UI changes
  - **Checklist:** tests added, docs updated, no secrets, no breaking changes to other modules
- CI must be green before I merge. If CI fails, fix it on the same branch and give me the new commit and push commands.

## 6. Issue-driven workflow

**Every task gets a GitHub issue before any code is written.**

1. Break the requested work into small tasks, each one deliverable in one PR.
2. For each task, write an issue and give it to me, with a `gh issue create` command for me to run:

```bash
gh issue create \
  --title "feat(meetings): join endpoint returns LiveKit token" \
  --label "feature,backend" \
  --body "$(cat <<'EOF'
## Goal
...
## Acceptance criteria
- [ ] ...
## Technical notes
...
## Out of scope
...
EOF
)"
```

3. Wait for me to confirm the issues exist and give you the issue numbers.
4. Implement **one issue at a time, in order**. Finish, test and hand over commands for one issue before starting the next.
5. Reference the issue in the branch name, commits and PR (`Closes #n`).

Issue contents: goal, acceptance criteria (checkboxes), technical notes, test plan, out of scope. Use the labels `feature`, `bug`, `chore`, `docs`, plus `frontend`, `backend`, `infra`, `media`.

## 7. Development workflow: plan, implement, test, review

Use this loop for every issue.

### Step 1: Plan
- Re-read the issue, the matching section of `docs/PRD.md`, and any relevant ADRs.
- State a short plan: files to create or change, data model changes, API contract, edge cases, risks.
- Ask me when requirements are unclear. Do not guess on anything that affects data, security or the public API.

### Step 2: Implement
- Branch for this issue (give me the branch command first).
- Make the smallest change that satisfies the acceptance criteria. No unrelated refactors.
- Follow the module boundaries in section 8.

### Step 3: Test
- Write tests alongside the code (section 10). Run lint, type-check and tests locally and report the results.
- Fix failures before handing over.

### Step 4: Review
- Review your own diff (`git diff`) as a strict reviewer before handing over: correctness, security, secrets, error handling, accessibility, naming, dead code, leftover debug logs.
- Check the acceptance criteria one by one.
- Confirm nothing outside the feature's module changed unless the issue requires it.
- Then give me: summary, files changed, test results, and the git add / commit / push / PR commands.

## 8. Modularity rules (one feature must not break another)

1. **Feature isolation.** Each backend module and each web feature folder owns its code and data access. No reaching into another module's internals or tables.
2. **Public surface only.** Modules talk to each other through exported services, typed interfaces or domain events. Export deliberately from each module's `index.ts` or Nest `exports`.
3. **No circular dependencies.** If two modules need each other, extract a shared interface or use events.
4. **Shared code lives in `packages/shared`.** Only truly shared types, Zod schemas and constants go there. Do not dump feature logic in it.
5. **Database changes are additive and backward compatible.** Use migrations. Add columns as nullable or with defaults. Never rename or drop in the same release. Each module only touches its own tables.
6. **API contracts are versioned and stable.** Do not change an existing response shape in a way that breaks clients. Add fields instead, or add a new version.
7. **Feature flags** for incomplete or risky features, so unfinished work can merge safely.
8. **Failure isolation.** A failure in an optional feature (transcription, notes, notifications, recording) must never break the call, chat or join flow. Catch, log and degrade gracefully.
9. **Dependencies point inward.** UI depends on feature hooks, features depend on the API client and shared types, never the reverse.
10. **Tests per module.** Each module has its own tests so a regression is caught where it happens.

## 9. Secrets and security (never hardcode secrets)

- **Never hardcode** secrets, API keys, tokens, passwords, connection strings, private URLs or credentials in source, tests, fixtures, Dockerfiles, CI files, docs or comments.
- Read all configuration from environment variables through the typed config module. The app must fail fast at startup if a required variable is missing.
- Commit `.env.example` with **placeholder names only**. Real values live in `.env` (git-ignored), the cloud secret manager and GitHub Actions secrets.
- Confirm `.gitignore` covers `.env*` (except `.env.example`), keys, certificates and local data volumes.
- Do not print secrets in logs or error messages. Redact tokens and personal data.
- If you notice a committed secret, stop and tell me immediately. It must be rotated, not just deleted.
- Security basics on every endpoint: authentication, role check, DTO validation, rate limiting where relevant.
- LiveKit tokens are server-issued, short-lived and room-scoped. Verify LiveKit webhook signatures.
- Never expose another user's or organization's data. Every tenant query is scoped by `organization_id`.
- Treat consultation data as sensitive. Do not log message content, transcripts or notes.
- No new dependency without a short justification. Prefer well-maintained packages.

## 10. Testing requirements

| Level | Required for |
|---|---|
| Unit | Services, guards, utilities, hooks |
| Integration | Every API endpoint against a real test database (Testcontainers) |
| End to end (Playwright) | Critical flows: sign in, create meeting, join, chat, leave |
| Accessibility | Core screens (axe) |

- New code needs tests. Bug fixes need a regression test.
- Do not weaken or delete tests to make them pass.
- Run before handing over: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` where relevant.

## 11. Coding standards

- TypeScript `strict` mode. No `any` without a comment explaining why.
- Validate all input at the edge (DTOs or Zod). Share schemas through `packages/shared`.
- Small functions, clear names, early returns. Prefer composition over inheritance.
- Handle errors explicitly. Use typed errors and Nest exception filters. Never swallow errors silently.
- Use Pino structured logging with request and meeting IDs. No `console.log` in committed code.
- Async work (email, calendar, post-processing) goes to BullMQ, not the request path.
- Webhook and job handlers must be idempotent.
- Database: use Prisma migrations, index foreign keys and common filters, paginate list endpoints with cursors.
- Comments explain why, not what. Remove dead code and commented-out code.
- Follow ESLint and Prettier config. Do not disable rules without a reason.

## 12. Frontend rules

- Match `docs/DESIGN.md`: layout (sidebar, top bar, consultation card with 3x2 video grid and control bar, quick tools row, chat panel), tokens, icons, states, motion and accessibility.
- Use design tokens from `styles/tokens.css` and Tailwind config. No ad hoc hex colors or magic numbers.
- Camera-off tiles use the purple gradient with a centered microphone icon and a bottom-left name tag.
- Glass effect only on the layers listed in `DESIGN.md`, with the solid fallback. Never on video tiles.
- Build custom video tiles and controls on LiveKit hooks. Do not use the prebuilt `VideoConference` UI for the main screen.
- Every icon-only button has an `aria-label`. Everything works by keyboard. Respect `prefers-reduced-motion`.
- Server state through TanStack Query, UI state through Zustand. Do not duplicate server data in client stores.

## 13. Backend rules

- Controllers are thin: parse input, call a service, return a DTO. Business logic lives in services.
- The meeting join endpoint checks the invite, passcode, waiting-room status and role **before** issuing a LiveKit token.
- Persist LiveKit webhook results idempotently. Reconcile with LiveKit's API when state looks wrong.
- Chat messages are validated, rate limited and persisted before fan-out.
- Document every endpoint with Swagger decorators. The OpenAPI spec is the contract.

## 14. Commands

```bash
pnpm install                 # install dependencies
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d   # postgres, redis, s3 (rustfs), livekit
pnpm --filter api prisma migrate dev                      # apply migrations
pnpm dev                     # run web and api
pnpm lint                    # lint all packages
pnpm typecheck               # type-check all packages
pnpm test                    # run unit and integration tests
pnpm test:e2e                # Playwright end-to-end tests
pnpm build                   # production build
```

If a command above does not exist yet, create it as part of the foundation issue and keep this list current.

## 15. How to respond on each task

Use this structure so I can act quickly:

1. **Plan:** short list of what you will do and any questions.
2. **Issue(s):** `gh issue create` commands (before coding).
3. **Branch:** the `git checkout -b` command.
4. **Implementation summary:** what changed, by file.
5. **Test results:** commands run and outcome.
6. **Review notes:** risks, trade-offs, follow-ups.
7. **Git commands:** `git add`, `git commit`, `git push`, `gh pr create` with title and body.

Keep explanations short and concrete. Flag anything that needs my decision.

## 16. Definition of done

A task is done only when all of these are true:

- [ ] Acceptance criteria in the issue are met
- [ ] Tests written and passing locally
- [ ] Lint, type-check and build pass
- [ ] No secrets, tokens or personal data in the diff
- [ ] No changes leaking into unrelated modules
- [ ] Docs updated (README, PRD, TECH_STACK or DESIGN) if behavior or setup changed
- [ ] UI matches `DESIGN.md` for UI changes, with screenshots in the PR
- [ ] Commit and PR text contain no AI attribution
- [ ] Git commands handed to me; CI green before I merge

## 17. Do not

- Do not commit, push, merge or open PRs yourself.
- Do not start coding before the issue exists.
- Do not batch several issues into one branch or PR.
- Do not hardcode secrets or commit `.env` files.
- Do not add AI attribution anywhere.
- Do not change the stack, folder structure or public API contracts without asking.
- Do not skip tests or the review step.
- Do not leave failing CI for me to discover. Fix it on the branch.
- Do not log or expose sensitive consultation data.
