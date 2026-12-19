# TECH_STACK.md

Technologies and architecture decisions for the **Connecto** video consultation application.

This document records what we build with, why we chose it, what we rejected, and when to revisit each choice. It pairs with `DESIGN.md`, which covers the UI.

---

## 1. Summary

| Layer | Choice |
|---|---|
| Web frontend | Next.js (React) + TypeScript |
| Styling and UI | Tailwind CSS, shadcn/ui primitives, Lucide icons |
| Client state | Zustand (UI state), TanStack Query (server state) |
| Real-time media | WebRTC through **LiveKit** (SFU, TURN, egress) |
| Backend | **NestJS** (TypeScript) on **Fastify**, modular monolith |
| Realtime messaging | WebSocket gateway (NestJS) with Redis adapter |
| Primary database | PostgreSQL with Prisma ORM |
| Cache, presence, queues | Redis, BullMQ |
| Object storage | S3-compatible storage + CDN |
| Auth | Keycloak (self-hosted, OIDC), JWT sessions |
| Mobile | Flutter or React Native (phase 3) |
| Infrastructure | Docker, Kubernetes, Terraform |
| CI/CD | GitHub Actions |
| Observability | OpenTelemetry, Prometheus, Grafana, Sentry, Pino logs |
| Testing | Vitest/Jest, Supertest, Playwright |

## 2. Guiding principles

1. **Buy the hard part, build the product.** Media routing is a specialist problem. Use LiveKit. Spend our time on meetings, chat, tools and experience.
2. **One language end to end.** TypeScript across web, API and media SDKs, so types and validation schemas are shared and one team can work across the stack.
3. **Modular monolith first.** Clear module boundaries now, separate services only when a measurement demands it.
4. **Boring data layer.** PostgreSQL, Redis and S3 cover the first versions. Add other stores only when we hit real limits.
5. **Stateless services.** Anything that must survive a restart or be shared between instances lives in Redis or Postgres.
6. **Tokens are access control.** Users get short-lived, room-scoped media tokens from our API after we check permission.
7. **Measure before scaling.** Every scaling step in section 11 has a trigger.

## 3. Architecture at a glance

```
Clients (Web / iOS / Android / Desktop)
   │ HTTPS + WebSocket                       │ WebRTC (UDP/TCP)
   ▼                                         ▼
Edge (CDN, WAF, load balancer)          TURN / STUN
   │                                         │
   ▼                                         ▼
┌──────────────── Control plane ───────────┐  ┌───── Media plane (LiveKit) ─────┐
│ NestJS modular monolith                  │  │ SFU cluster                     │
│  auth · users · meetings · chat          │◄►│ Egress (recording)              │
│  webhooks · recordings · notifications   │  │ SIP / RTMP (later)              │
└───────┬───────────────┬──────────────────┘  └──────────────┬──────────────────┘
        │               │                                    │
   PostgreSQL     Redis + BullMQ                      S3 object storage + CDN
```

- **Control plane:** everything except live audio and video.
- **Media plane:** LiveKit handles all audio and video routing, TURN and recording.
- The two planes scale independently. The control plane scales on requests and open connections. The media plane scales on participants and bandwidth.

## 4. Stack by layer

### 4.1 Frontend

| Concern | Choice | Notes |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript | Server rendering for marketing and dashboard pages. The call screen is a client component |
| Styling | Tailwind CSS with the tokens in `DESIGN.md` | Glass and gradient utilities defined once in `tokens.css` |
| Components | shadcn/ui (Dialog, Tooltip, DropdownMenu, Sheet) | Restyled to the design system. We own the code |
| Icons | Lucide React | Matches the icon map in `DESIGN.md` |
| Video | `@livekit/components-react` hooks and `livekit-client` | Custom tiles and control bar for the purple design. We do not use the default prebuilt UI |
| Client state | Zustand | Layout mode, open panels, device selection |
| Server state | TanStack Query | Meetings, history, profile data with caching |
| Forms and validation | React Hook Form + Zod | Zod schemas are shared with the backend |
| Realtime chat client | Socket.IO client | Matches the gateway (ADR-014) |
| Testing | Vitest, Testing Library, Playwright | Playwright runs call flows with fake media devices |

**Media features on the client**

- Device selection and a pre-join screen with camera and microphone preview
- Active speaker detection, pinning, spotlight layout
- Screen share through `getDisplayMedia`
- Background blur and virtual backgrounds with MediaPipe (phase 3)

### 4.2 Real-time media (LiveKit)

| Concern | Choice |
|---|---|
| Topology | SFU (Selective Forwarding Unit) |
| Adaptive quality | Simulcast and dynacast, so each viewer gets the layer that fits their bandwidth and tile size |
| Audio codec | Opus |
| Video codecs | VP8 and H.264 for compatibility, VP9 or AV1 where supported |
| NAT traversal | STUN plus TURN (LiveKit built-in TURN, or coturn) |
| Recording | LiveKit Egress (room composite to MP4, upload to S3) |
| Audio processing | Browser echo cancellation, noise suppression, automatic gain. Optional RNNoise or Krisp later |
| Webinars | RTMP or HLS egress through a CDN (phase 4) |
| Phone dial-in | LiveKit SIP (phase 4) |
| Hosting | LiveKit Cloud first, then self-hosted regional clusters |

**Network requirements when self-hosting**

- Public IPs and an open UDP port range on media nodes
- A TCP/TLS fallback for restrictive networks, which is a meaningful share of real-world connections
- Media nodes run outside the normal HTTP ingress, on their own node pool or VMs

### 4.3 Backend

| Concern | Choice | Notes |
|---|---|---|
| Runtime and language | Node.js LTS, TypeScript (strict) | |
| Framework | NestJS | Modules, dependency injection, guards, interceptors |
| HTTP adapter | Fastify (`@nestjs/platform-fastify`) | Faster than Express, drop-in |
| Validation | `class-validator` + `class-transformer` or Zod | DTO validation on every endpoint |
| Config | `@nestjs/config` with schema validation | App refuses to start with missing config |
| API docs | `@nestjs/swagger` (OpenAPI) | Generates the typed client used by the web app |
| Realtime | `@nestjs/websockets` with Redis adapter | Chat, presence, in-meeting events |
| Jobs | BullMQ | Emails, calendar invites, recording post-processing, cleanup |
| Media SDK | `livekit-server-sdk` | Token creation, room control, webhook verification |
| Rate limiting | `@nestjs/throttler` | Strict limits on auth and join endpoints |
| Logging | Pino | Structured JSON with request and meeting IDs |

**Backend modules**

| Module | Responsibility |
|---|---|
| `auth` | Session verification, refresh, role guards, SSO later |
| `users` | Profiles and settings |
| `organizations` | Teams, roles, tenant data |
| `meetings` | Create, schedule and join consultations, waiting room, host controls |
| `livekit` | Token service, room service, webhook handler |
| `chat` | Message persistence, history API, WebSocket gateway |
| `recordings` | Egress jobs, storage metadata, signed playback URLs |
| `notifications` | Email, push, calendar invites |
| `notes` and `goals` | Session notes, goal tracker (from the quick tools row in `DESIGN.md`) |
| `transcripts` | Live captions and stored transcripts |
| `billing` | Stripe (later) |
| `health` | Liveness and readiness probes |

Each module owns its controller, service, DTOs and data access. Modules talk to each other through exported services or domain events, never through each other's tables.

### 4.4 Data stores

| Data | Store | Reason |
|---|---|---|
| Users, orgs, meetings, participants, messages, notes, goals, recording metadata | PostgreSQL | Relational, transactional, reliable |
| Presence, waiting-room state, rate limits, pub/sub fan-out, job queues | Redis | Fast and ephemeral |
| Recordings, attachments, avatars | S3-compatible storage + CDN | Cheap, durable, signed URLs |
| Full-text search (chat, transcripts) | PostgreSQL full-text first, OpenSearch later | Avoid a new system until search is a real need |
| Call quality analytics | PostgreSQL first, ClickHouse or TimescaleDB later | Time-series volume grows with usage |

**ORM:** Prisma for schema, migrations and typed queries. Raw SQL is allowed for hot paths and reports.

**Core entities (initial)**

```
Organization ─┬─ User (role)
              ├─ Meeting ─┬─ MeetingParticipant
              │           ├─ Message
              │           ├─ Recording
              │           ├─ Transcript
              │           ├─ Note
              │           └─ Goal
              └─ AuditLog
```

Every tenant table carries `organization_id`. Add it from day one, because retrofitting multi-tenancy is painful.

### 4.5 Authentication and authorization

- **Provider:** Keycloak (ADR-009), so we never build credential storage ourselves. The API only verifies standard OIDC tokens, so another provider could replace it by changing `AUTH_*` values.
- **Sessions (web):** the Next.js server runs the OIDC authorization code flow with PKCE and keeps the session in an encrypted, HTTP-only, SameSite=Lax cookie that holds the refresh token (ADR-015). The short-lived access token (5 minutes) lives only in the browser's memory and is fetched from the web server with that cookie. Nothing is stored in `localStorage` or `sessionStorage`.
- **Authorization:** role-based (patient or participant, host or professional, org admin), checked in NestJS guards and again when issuing media tokens.
- **API verification:** a global guard requires a bearer token on every route unless it is marked `@Public()`. It checks signature (asymmetric algorithms only, keys from `AUTH_JWKS_URL`), issuer, audience and expiry, then loads the caller's account from our database to get their organization and role. The provider only needs to issue the standard claims (`sub`, `email`, `email_verified`, `name`), and a role change applies on the next request. An identity with no account yet can reach only routes marked `@AllowUnprovisioned()` (to create or join an organization); everything else answers 403. Refusals never say why. An unreachable key set answers 503, not 401.
- **Onboarding:** nobody is a member until they create an organization (`POST /organizations`, which makes them its first admin) or sign in with a verified email that has a pending invitation (accepted automatically on the first request; invitations last 14 days and are not emailed yet). Email is never matched for an unverified address, and an invitation never attaches to an existing account.
- **Media access:** the join endpoint verifies invite, passcode, waiting-room approval and role, then returns a LiveKit token that expires in minutes and is limited to one room.
- **MFA and SSO (SAML/OIDC):** enabled through the provider for organizations that need it.

### 4.6 Infrastructure and delivery

| Concern | Choice |
|---|---|
| Containers | Docker |
| Orchestration | Kubernetes with separate node pools for API, workers and (if self-hosted) media |
| Infrastructure as code | Terraform |
| Cloud | AWS, GCP or Azure. Bare-metal hosts can be much cheaper for media bandwidth |
| Managed data | Managed PostgreSQL and Redis |
| Edge | CDN and WAF (Cloudflare or cloud-native), TLS everywhere |
| CI/CD | GitHub Actions: lint, type-check, test, build images, deploy to staging, manual promotion to production |
| Environments | `local`, `staging`, `production`, each with its own LiveKit project and keys |
| Secrets | Cloud secret manager. No secrets in the repository or images |

**Regional note:** if most users are in India, place the API and database in a nearby region (for example Mumbai) and use media clusters close to users. Cross-region media latency is the most visible quality problem.

### 4.7 Observability

- **Logs:** Pino JSON logs shipped to a central store
- **Metrics:** Prometheus and Grafana (request rate, latency, queue depth, active rooms, participants)
- **Tracing:** OpenTelemetry across API, gateway and workers
- **Errors:** Sentry for web and backend
- **Call quality:** collect WebRTC `getStats()` (packet loss, jitter, RTT, bitrate) per participant and store it with the meeting. This is how we answer "the call was bad"
- **Alerts:** error rate, p95 latency, queue backlog, webhook failures, media node CPU and bandwidth

### 4.8 Testing

| Level | Tools | Scope |
|---|---|---|
| Unit | Jest or Vitest | Services, guards, utilities |
| Integration | Jest + Supertest + Testcontainers (Postgres, Redis) | Controllers with a real database |
| End to end | Playwright with fake media devices | Sign in, create meeting, join, chat, leave |
| Load | LiveKit load-test CLI, k6 | Concurrent rooms and participants, API throughput |
| Accessibility | axe in Playwright | Core screens |

### 4.9 AI and extras (later phases)

| Feature | Approach |
|---|---|
| Live captions and transcripts | Deepgram, AssemblyAI or self-hosted Whisper, fed from LiveKit audio tracks |
| Session summaries | LLM call over the stored transcript, run as a background job |
| Background blur | MediaPipe or TensorFlow.js segmentation in the browser |
| Noise suppression | RNNoise or Krisp |

AI features run as separate workers (Python is acceptable here) and are never in the call's critical path.

## 5. Architecture decisions

Each record lists the decision, the reasoning, what we rejected, and the trigger to reconsider.

### ADR-001: Use WebRTC with an SFU

- **Decision:** All meeting media goes through a Selective Forwarding Unit.
- **Why:** Peer-to-peer mesh breaks beyond about four participants. An MCU mixes streams on the server, which is CPU-heavy and expensive. An SFU forwards streams without decoding, and with simulcast it adapts to each viewer.
- **Rejected:** Mesh, MCU.
- **Revisit when:** We need server-side mixed layouts as a primary feature. Recording composites are handled by egress, not an MCU.

### ADR-002: Use LiveKit instead of building or choosing another media server

- **Decision:** LiveKit, starting on LiveKit Cloud, self-hosting later.
- **Why:** Open source, written in Go, ships SDKs for web, iOS, Android, Flutter and React Native, and includes TURN, egress, SIP and agents. A custom SFU is a multi-year effort.
- **Rejected:** mediasoup (more control, much more to build), Jitsi and Janus (older architecture, harder to extend), managed APIs such as Agora, Twilio, Daily and Vonage (fast start, costs rise quickly with scale and we lose control).
- **Revisit when:** Cloud bandwidth costs exceed the cost of running our own clusters, which is the trigger to self-host. The application code does not change, only the endpoint and keys.

### ADR-003: NestJS modular monolith for the backend

- **Decision:** One NestJS codebase with strict module boundaries, deployed as a few processes (REST API, WebSocket gateway, workers).
- **Why:** The backend is mostly auth, CRUD, tokens, webhooks and chat, so performance is not the deciding factor. NestJS gives structure, built-in WebSocket support and shared TypeScript types with the frontend. It fits an 8-week MVP and a wide hiring pool.
- **Rejected:** Go (better raw concurrency, more boilerplate, slower initial development), Java or Kotlin (heavier iteration), Python (better as a companion for AI work), Elixir (small talent pool).
- **Revisit when:** A module has a measured bottleneck, such as presence or signaling at very high connection counts. Extract it as a small service, possibly in Go, behind the message bus.

### ADR-004: Fastify as the HTTP adapter

- **Decision:** Use `@nestjs/platform-fastify`.
- **Why:** Higher throughput than Express with no change to application code.
- **Rejected:** Express adapter (more middleware ecosystem, slower).
- **Revisit when:** A required library only works with Express middleware.

### ADR-005: PostgreSQL with Prisma

- **Decision:** PostgreSQL is the system of record. Prisma manages schema and migrations.
- **Why:** Our data is relational (users, orgs, meetings, participants) and needs transactions. Prisma gives typed queries and easy migrations.
- **Rejected:** MongoDB as the main store (weaker relational integrity for this domain), TypeORM (less type-safe), Drizzle (valid alternative, lighter and closer to SQL).
- **Revisit when:** Prisma limits a performance-critical query. Use raw SQL for that path, or move to Drizzle if the pattern repeats.

### ADR-005b: Chat messages start in PostgreSQL

- **Decision:** Store chat in a partitioned `messages` table in PostgreSQL.
- **Why:** One fewer system to run. Postgres handles substantial write volume when indexed by `(meeting_id, created_at)` and partitioned by month.
- **Rejected:** Cassandra or ScyllaDB on day one (operational cost without need).
- **Status:** the table starts unpartitioned with an index on `(meeting_id, created_at, id)`. Monthly partitioning is deferred until volume needs it, because Prisma does not model partitioned tables and the change is additive later.
- **Revisit when:** Message volume causes write contention or storage cost becomes a problem. Then migrate to ScyllaDB or similar behind the same chat service interface.

### ADR-006: Redis for ephemeral state and BullMQ for jobs

- **Decision:** Redis holds presence, waiting-room state, rate limits, WebSocket pub/sub and job queues.
- **Why:** One tool covers several needs, and BullMQ is simple to operate for background work.
- **Rejected:** Kafka or RabbitMQ as the first queue (more infrastructure than the MVP needs).
- **Revisit when:** We need durable, replayable event streams across many services. Then introduce NATS or Kafka for domain events.
- **In the code:** the `jobs` module (`apps/api/src/modules/jobs`) owns the queues. A feature defines its queue with `defineQueue<Data>(name)`, adds work with `JobsService.enqueue` (or `enqueueSafely` where the work is optional), and registers one processor with `JobsService.process`. A `jobId` makes an enqueue idempotent for 24 hours after the job finishes. Failed jobs are retried with exponential backoff (5 tries, 5 s first delay by default) and then kept 7 days in the failed set. Delayed and repeating jobs use `delayMs` and `schedule`. Queue connections are separate from the cache connection, because BullMQ workers need commands to wait for Redis. Logs carry the queue, job id and attempt, never job data. `/health/ready` reports the queue as `jobs` but a queue outage does not make the API unready.

### ADR-007: Next.js for the web client

- **Decision:** Next.js with the App Router and TypeScript.
- **Why:** Good routing, server rendering for public pages, strong ecosystem, and first-class LiveKit React support.
- **Rejected:** Plain Vite SPA (fine for the call screen, weaker for SEO and public pages), Angular or Vue (smaller LiveKit component support).
- **Revisit when:** Server rendering adds complexity without benefit and the product is entirely behind login.

### ADR-008: Tailwind and shadcn/ui, with a custom video UI

- **Decision:** Tailwind tokens mapped from `DESIGN.md`, shadcn/ui primitives, custom components for video tiles and controls.
- **Why:** The design is highly custom (glass, gradients, pill controls). Prebuilt kits would be fought rather than used. shadcn gives accessible primitives that we own.
- **Rejected:** Heavy component libraries such as MUI or Ant Design, and LiveKit's prebuilt `VideoConference` component for the main screen.
- **Revisit when:** The design system grows and needs a published package shared across apps.
- **Implementation notes:** Tailwind v4 is configured in CSS, not `tailwind.config.ts`: `styles/tokens.css` holds the `DESIGN.md` values and `styles/globals.css` maps them into utilities with `@theme`. A test compares every token with `DESIGN.md`. The font is self-hosted through `@fontsource-variable/plus-jakarta-sans`, so builds and users make no request to a font CDN. The active nav item uses `--grad-nav-active`, a slightly deeper version of `--grad-purple-soft`, because white text on the original is under the 4.5:1 AA contrast.

### ADR-009: Keycloak as the identity provider

- **Decision:** Use self-hosted Keycloak (OIDC) rather than custom credential handling.
- **Why:** Password storage, MFA, SSO and account recovery are security-critical and easy to get wrong. Consultation data is sensitive, so keeping identities on infrastructure we control avoids sharing user data with a third party. Keycloak has no per-user pricing, supports MFA, SAML and OIDC SSO, social login and email verification, and runs in the local Docker Compose, so development and tests use real tokens.
- **Rejected:** Building auth in-house with Passport only. Clerk and Auth0: hosted, priced per user, and they need an external account to even develop against.
- **Cost:** we run and patch it ourselves. Production runs `start` (not `start-dev`) with its own PostgreSQL, TLS and an SMTP server for verification and reset emails.
- **Portability:** the API depends only on standard claims (`sub`, `email`, `email_verified`, `name`) and the `aud` claim, so switching to a hosted provider later is configuration, not code.
- **Revisit when:** running Keycloak costs more than a hosted provider would.

### ADR-010: Server-issued, short-lived, room-scoped media tokens

- **Decision:** The API issues LiveKit tokens (TTL of minutes) after checking permission. Host abilities (mute, remove, record) are grants or server-side API calls.
- **Why:** Keeps access control in our code and lets us revoke or limit access per meeting.
- **Rejected:** Long-lived tokens or letting clients connect with static keys.
- **Revisit when:** Never for the principle. TTL and grants may change with features.

### ADR-011: Multi-tenancy by `organization_id`

- **Decision:** Shared database, shared schema, `organization_id` on every tenant row, enforced in the data access layer and with PostgreSQL row-level security where practical.
- **Why:** Simple to operate and cheap. Enterprise customers can be moved to a dedicated database later if needed.
- **Rejected:** Database per tenant at the start.
- **Revisit when:** A customer requires data isolation or residency that a shared schema cannot meet.

### ADR-012: End-to-end encryption is optional, not default

- **Decision:** Media is encrypted in transit by default (DTLS-SRTP). E2EE (Insertable Streams or SFrame) is an opt-in mode for specific meetings.
- **Why:** E2EE disables server-side recording, transcription and captions, which are core features of this product.
- **Rejected:** E2EE as the default.
- **Revisit when:** A customer segment requires it and accepts the trade-off.

### ADR-013: Control plane and media plane deploy separately

- **Decision:** API, gateway and workers run on standard Kubernetes. Media servers run on dedicated nodes with public networking.
- **Why:** Media needs UDP port ranges and public IPs, and scales on bandwidth rather than requests.
- **Rejected:** Putting media behind the HTTP ingress.
- **Revisit when:** Using LiveKit Cloud, where this is handled for us.

### ADR-014: Socket.IO for real-time chat

- **Decision:** Chat events use Socket.IO (`@nestjs/websockets` with the Socket.IO adapter and `@socket.io/redis-adapter`), served at `/ws` by the same API process.
- **Why:** Rooms (one per meeting), acknowledgements (every event answers success or failure), automatic reconnection and a fallback transport are built in, and the Redis adapter carries messages between API instances. With plain WebSocket we would build all four ourselves.
- **Rejected:** Plain `ws` (rooms, acknowledgements and cross-instance fan-out would be our code to maintain).
- **Trade-offs:** Clients must use the Socket.IO client, not a bare WebSocket. Socket.IO starts with HTTP long polling and upgrades to WebSocket; clients should set `transports: ['websocket']` unless they are behind a proxy that blocks WebSocket.
- **Revisit when:** Connection counts make a separate gateway deployment worthwhile (the module already isolates the gateway, so it can move).

### ADR-015: Web sign-in through the Next.js server

- **Decision:** The Next.js server is a thin backend for the browser ("BFF-lite"). It runs the OIDC authorization code flow with PKCE and S256 against Keycloak (`/auth/login`, `/auth/callback`, `/auth/token`, `/auth/logout`) and stores the session as a JWE (`jose`, `dir` with `A256GCM`) in the `connecto_session` cookie: HTTP-only, SameSite=Lax, Secure when `APP_BASE_URL` is https. The cookie holds the refresh token, and the ID token while it fits. The access token is never put in a cookie: the browser asks `/auth/token` for one and keeps it in memory, so a reload costs one request. `src/proxy.ts` redirects people with no session cookie to sign in; the API still does the real validation on every call.
- **Why:** A single-page app that keeps tokens in `localStorage` exposes them to any script injected into the page, and consultation data is sensitive. With the refresh token behind an HTTP-only cookie, a script can at worst use an access token for a few minutes. Revoking the session at Keycloak on sign out stops refreshes.
- **API access without CORS:** the browser calls the web app's own `/api/*`, and Next rewrites it to the API (`API_URL`, fixed at build time). The API therefore serves no CORS for REST, and the API address stays out of the browser. The Socket.IO gateway (`/ws`, ADR-014) is reached directly and allows only `APP_BASE_URL`.
- **Rejected:** Tokens in `localStorage` (readable by scripts). A fully server-side session store such as Redis (one more moving part for no gain at this size). Enabling CORS on the API (more surface to get wrong).
- **Trade-offs:** The web server must hold `WEB_SESSION_SECRET` (at least 32 random characters; rotating it signs everyone out). The session cookie is about 2.7 KB, under the 4 KB browser limit. `/auth/logout` accepts only POST from the app's own origin. The web package scripts load the root `.env` with Node's `--env-file-if-exists` (Node 22.9 or newer), because setting `process.env` from `next.config.ts` does not reach request handlers.
- **Revisit when:** Another client (mobile) needs the same sign in, or the realm moves to a provider that cannot issue refresh tokens to a public client.

### ADR-016: Guests join one meeting with an invite link

- **Decision:** An invitee with no account can join through a link. The host (or an organization admin) makes the link for an existing invitee with `POST /meetings/:id/guest-invites`; it returns a 256-bit random invite token **once**, and only its SHA-256 hash is stored on the `meeting_participants` row, with an expiry (24 hours after the scheduled start, or after it is made if that is later) and a revoked-at time. Making a new link replaces the old one. `POST /meetings/join/guest` takes the token and a display name and applies exactly the checks a member's join faces (cancelled, ended, too early, passcode, waiting room). On success it returns a LiveKit token and a **guest credential**.
- **The guest credential** is a separate short-lived JWT: HS256, signed with `GUEST_TOKEN_SECRET`, issuer `connecto-api`, audience `connecto-guest`, lifetime 2 hours, carrying only the invitee row id and the meeting id. It is never the invite token. Member tokens must use an asymmetric algorithm, so a guest credential can never pass as a member token, and the guard hands a token to the guest verifier only on routes marked `@AllowGuest()` and only when it is HS256.
- **What a guest can reach:** the chat of the one meeting the link was for, read and write, over REST (`GET` and `POST /meetings/:id/messages`) and the chat socket. Nothing else: every other route, and the chat of any other meeting, answers 401 or 404. Every request resolves the credential against the database, so revoking the link, removing the invitee, or the invitee getting an account (the row is then linked to a user) ends access at the next request or message, and a socket is refused at the handshake. A guest's chat messages are stored with `sender_id` null, a `guest_participant_id` and a `guest_name`, and are shown as `guest:<id>` with `guest: true`.
- **The web page:** `/join/guest/<token>` is a public route (no session needed, no app shell). It asks for a name, shows the normal pre-join check, then the same call screen with chat only. The room token and the guest credential stay in the component's memory, never in storage or the address, and the chat reads them through a `ChatTransport` the guest page supplies. A link that is wrong, expired or revoked is only found out when the guest presses Join, because there is no endpoint that checks a link without using it; the page then explains it and says to ask the host for a new one.
- **The media room:** the guest's LiveKit identity is the invitee row id (a UUID, so presence webhooks update it like a member's). The room token is valid for 5 minutes like any other, and revoking does not disconnect a guest who is already in the room; removing someone from the call is the host controls work (later in phase 3).
- **Why:** Consultations often include someone who should not need an account. Making the credential a separate, narrow token, rather than creating a user, means a leaked link can reach one meeting's chat and nothing in any member's data. Storing only a hash means a database read does not give anyone a working link. Wrong, expired, revoked and used-by-an-account tokens all answer the same 404 as an unknown meeting, and the endpoint is rate limited to 10 attempts a minute per address.
- **Rejected:** Creating throwaway user accounts for guests (they would carry a role and an organization membership). Using the invite token itself as the session credential (it would sit in URLs and logs). A shared meeting-wide link (cannot be revoked per person and cannot say who joined).
- **Trade-offs:** `GUEST_TOKEN_SECRET` is a new required variable; changing it ends every guest session. Replacing a link does not end a session already open with the old credential (it lasts until it expires, 2 hours, or until the link is revoked). The link itself (a URL) is built by the web app, and sending it by email comes with the invitation email work.
- **Revisit when:** Guests need more than chat (notes, goals), which would widen `@AllowGuest()` deliberately, or when the host controls can remove a guest from the room.

### ADR-017: The waiting room

- **Decision:** A host can switch the waiting room on for a meeting (`waitingRoomEnabled`, set when creating or editing it, off by default). It applies only while `FEATURE_WAITING_ROOM` is on for the deployment, which stays the global kill switch. With both on, an invitee who is not admitted yet is put in the waiting list instead of getting a media token. The join answers **202 with `status: "waiting"`** for both: for a member with the meeting and participant ids, for a guest with the guest credential too (the credential is what lets them listen for the decision). Neither gets a media token. A successful join carries `status: "admitted"`, so a client tells the two apart by that field and not by guessing from the shape. The host reads `GET /meetings/:id/waiting` and decides with `POST .../waiting/:participantId/admit` or `/deny`. Both are idempotent, host only (an invitee gets 403, anyone else 404), and an admitted person who has not joined yet simply joins again and gets a normal token. A denied person gets the usual 403 from then on; the host can admit them later. Denying someone already admitted is a 409.
- **Realtime (on the chat socket, ADR-014):** the host sends `waiting.watch {meetingId}` and then hears `waiting.joined` (who, when) and `waiting.left` (`outcome`: `admitted`, `denied` or `left`). A waiter sends `waiting.enter {meetingId}`, which answers with their current status (so a decision made before they connected is not missed), and then hears `waiting.admitted` or `waiting.denied`. Waiting people are in neither the host's room nor the meeting's chat room, so the list is not visible to anyone but the host, and waiters cannot read or write chat. Events are sent only for a change that really happened, so repeating a decision says nothing twice.
- **Leaving:** when they send `waiting.leave`, and they are still waiting, they go back to no status and `waiting.left` (`left`) goes to the host. When the last socket of a waiter closes, the same happens only after a grace period (15 seconds), so a dropped connection that comes back keeps the waiter's place in line, with the same `waiting_since`. They wait again the next time they ask to join. Switching the waiting room off admits everyone who is waiting.
- **How it is built:** the meetings module owns the state (`admission_status`, with `waiting_since` for the order) and changes it with conditional updates, so a host and a leaving waiter cannot contradict each other. It announces each change as a domain event; the chat gateway, which owns the socket, turns the events into socket events. The meetings module never imports chat.
- **Why:** A consultation host often wants to see who is at the door before anyone is in the room, and a guest has no account to check. Making a decision an idempotent, conditional update keeps two open tabs and slow networks from producing odd states.
- **The web screens:** a member's page opens with the join check, which puts them on the list, and shows "Waiting for the host" (a state, not an error). On admission it moves to the normal pre-join device check and then the call. A guest does the device check first, as before, and presses Join; if that answers 202 the page keeps their choices in memory, releases the devices, shows the same waiting screen, and on admission joins again and goes straight into the call. A refusal is shown as "The host did not let you in", with no retry. The waiter's page asks to wait again every time the socket connects, and joins again over HTTP if the server no longer knows it. The host sees the list in the Participants panel (name, how long, Admit and Deny), a polite screen-reader announcement and a count on the Participants button, all fed by `waiting.watch`. The socket connection and its retry rules are shared with chat in `lib/realtime/open-socket.ts`.
- **Rejected:** Keeping waiters in the meeting's chat room (they would read chat). Polling the list from the client (slow, and wasteful at scale). Treating the host's open page as the only record (a reload would lose who is waiting).
- **Trade-offs:** A waiter who loses their connection for a moment drops off the list and has to ask to join again (the web app does it for them). The toggle can only be changed before the meeting starts, with the rest of the meeting's settings. Org admins who are not the host cannot manage the list.
- **Revisit when:** Hosts need to change the setting during a call, or lock a meeting.

### ADR-018: Goals belong to a host and a participant, not to a meeting

- **Decision:** A goal is identified by the pair (the host who set it, the participant it is for). The meeting it was set in is recorded (`meeting_id`) so history can show where it came from, but the goal outlives that meeting, and the participant sees one list across all sessions. The host sets a goal with `POST /meetings/:id/goals`, naming the invitee row of that meeting; the invitee needs an account (a guest by link has none, and an email invitee who has an account but has not joined yet is found by the email they were invited with). Both people can change the status; only the host can change the title (`PATCH /goals/:goalId`, 403 for the participant). `GET /goals` returns the goals set for the caller, or with `participantId` (any invitee row of the host's meetings) the ones the caller set for that person, newest first, with the meeting each came from.
- **Visibility:** exactly the host who set it and the participant. Every query filters by organization and by those two ids; a goal of someone else's answers 404, like one that does not exist. Another host in the same organization does not see goals a colleague set for the same person.
- **Realtime:** the goals module announces each saved change as a domain event (`goal.changed`); the chat gateway, which owns the sockets, sends it to a per-member room (`user:<id>`) that a member's connection joins at the handshake, so it reaches the other side on any open tab without the client asking, and never reaches a guest. A repeat of what is already true changes and announces nothing.
- **Why:** The issue's requirement is that progress carries over to later sessions, which a per-meeting goal cannot do. Naming the participant by the invitee row, which the web already has from the meeting, avoids exposing user ids first.
- **Rejected:** Goals per meeting (history would be a set of unrelated lists). Letting any host of the organization see a participant's goals (a goal can be health information).
- **Trade-offs:** Goal text is consultation data, so it is stored and sent only to the two people and is never logged. There is no delete or archive yet. The cursor helper is a third copy (chat, meetings, goals) and can move to `common/` when it is next touched.
- **Revisit when:** A participant works with several hosts and wants one view per host, or goals need sharing with a care team.

## 6. API design

### 6.1 REST (control plane)

| Method and path | Purpose |
|---|---|
| `POST /auth/session` | Exchange provider token for an app session |
| `GET /me` | Current user and organization (both null before onboarding) |
| `POST /organizations` | Create your organization and become its admin |
| `POST/GET /organizations/me/invitations`, `DELETE .../:id` | Admin: invite by email, list pending, revoke |
| `GET /organizations/me/members`, `PATCH .../:userId` | Admin: list members, change a role |
| `POST /meetings` | Create or schedule a consultation |
| `GET /meetings` | List meetings (`when=upcoming` or `when=past`, cursor pagination). Each item has start and end times, duration and attendance (names, first join, last leave), so `when=past` is the meeting history |
| `GET /meetings/:id` | Meeting details, with the same times, duration and attendance. The host sees everyone; an invitee sees only their own entry |
| `POST /meetings/:code/join` | Check permission, return LiveKit token and room info. 202 `{status: "waiting"}` while the host has not admitted the caller (ADR-017) |
| `POST /meetings/:id/guest-invites`, `.../revoke` | Host: make or revoke the guest link for an invitee without an account (ADR-016) |
| `POST /meetings/join/guest` | Public: join with a guest invite token and a display name (ADR-016). 202 while the guest waits for the host (ADR-017) |
| `GET /meetings/:id/waiting`, `POST .../waiting/:participantId/admit`, `.../deny` | Host: see who is waiting, let them in or refuse them (ADR-017) |
| `POST /meetings/:id/end` | Host ends the meeting for everyone |
| `POST /meetings/:id/messages` | Send a chat message (1 to 2000 characters, 30 a minute per person) |
| `GET /meetings/:id/messages` | Chat history, oldest first (cursor pagination) |
| `POST /meetings/:id/recording` | Start or stop recording |
| `GET /recordings/:id/playback` | Signed playback URL |
| `GET/POST /meetings/:id/notes` | Session notes |
| `POST /meetings/:id/goals` | Host: set a goal for an invitee who has an account (ADR-018) |
| `GET /goals` | Goals set for you across sessions, or with `participantId` (host) the ones you set for that person. Cursor pagination, newest first |
| `PATCH /goals/:goalId` | The host changes title and status; the participant changes only the status |
| `GET /meetings/:id/transcript` | Transcript |
| `POST /webhooks/livekit` | Signed LiveKit webhooks (internal only) |

The OpenAPI spec is generated from the code, and the web client uses a typed client generated from it.

### 6.2 WebSocket events (chat and presence)

| Event | Direction | Payload |
|---|---|---|
| `meeting.join` | client to server | `{ meetingId }`. Acknowledged. Joins the meeting's room if the caller is the host or an admitted invitee |
| `meeting.leave` | client to server | `{ meetingId }`. Acknowledged |
| `chat.send` | client to server | `{ meetingId, text }`. Acknowledged with the saved message |
| `chat.message` | server to client | Message with sender, timestamp, id. Sent to everyone in the room, whether it was sent over the socket or the REST endpoint |
| `auth.expired` | server to client | The token ran out. The server disconnects; reconnect with a fresh token |
| `chat.read` | both | Read receipt for message ids (later) |
| `chat.typing` | both | Typing indicator (later) |
| `presence.update` | server to client | Participant joined, left, hand raised (later) |
| `meeting.event` | server to client | Recording started, host ended meeting, admitted (later) |
| `goal.changed` | server to client | A goal (same shape as the REST goal) was created or changed. Sent to the host who set it and the participant, on every connection of theirs, and to nobody else (ADR-018) |

Connect to path `/ws` with the bearer token in the handshake (`auth: { token }` or an `Authorization` header). The token is verified once, the account is loaded, and the connection ends when the token expires. Every acknowledgement is `{ ok: true, data }` or `{ ok: false, error: { status, message } }`, with the same status codes as the REST endpoints. Messages are validated, rate limited (one limit shared with REST) and persisted before fan-out, and access is re-checked on every send. Redis pub/sub connects API instances, so a message sent through one reaches clients on any other.

### 6.3 Webhooks from LiveKit

| LiveKit event | Our action |
|---|---|
| `room_started` | Meeting becomes `live` and gets its start time |
| `participant_joined` and `participant_left` | First join, latest join and latest leave per participant |
| `room_finished` | Meeting becomes `ended` with its end time |
| `egress_ended` | Save the recording file path, notify the host |
| `track_published` | Optional analytics |

Webhook signatures are verified before anything in the body is used, and the endpoint (`POST /webhooks/livekit`) needs the raw body, so it accepts `application/webhook+json` as a string. Handlers are idempotent and order independent: each update keeps the earliest or latest time (`LEAST` and `GREATEST`), so a redelivered or late event cannot move a value the wrong way. The livekit module only verifies and publishes room events; the meetings module subscribes and owns the meeting tables.

## 7. Repository and project structure

A monorepo with pnpm workspaces and Turborepo, so web and API share types and schemas.

```
connecto/
├── apps/
│   ├── web/                 # Next.js client
│   ├── api/                 # NestJS (REST + gateway + workers entrypoints)
│   └── mobile/              # Flutter or React Native (later)
├── packages/
│   ├── shared/              # Zod schemas, DTO types, constants
│   ├── ui/                  # Shared UI tokens and components (optional)
│   └── config/              # ESLint, TypeScript, Tailwind presets
├── infra/
│   ├── terraform/
│   ├── k8s/                 # Helm charts or manifests
│   └── docker/              # Dockerfiles, docker-compose for local dev
├── docs/
│   ├── DESIGN.md
│   └── TECH_STACK.md
└── .github/workflows/
```

Backend module layout:

```
apps/api/src/
├── main.ts
├── app.module.ts
├── common/        # guards, interceptors, filters, decorators
├── config/
├── prisma/
└── modules/
    ├── auth/  users/  organizations/  onboarding/  meetings/  livekit/
    ├── chat/  recordings/  notifications/  notes/  goals/
    ├── transcripts/  billing/  health/
```

## 8. Configuration

Environment variables (validated at startup):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `REDIS_URL` | Redis connection |
| `LIVEKIT_URL` | LiveKit server URL (client-facing) |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Token signing and server API (secret at least 32 characters) |
| `GUEST_TOKEN_SECRET` | Signs the guest session credential (ADR-016), at least 32 characters |
| `LIVEKIT_TOKEN_TTL_SECONDS` | Media token lifetime, 30 to 3600 seconds, default 300 |
| `FEATURE_MEETING_PASSCODE`, `FEATURE_WAITING_ROOM` | Feature flags for P1 join checks, default off |
| `LIVEKIT_WEBHOOK_URL` | Compose only: where the local LiveKit posts webhooks. They are signed with the LiveKit API key pair |
| `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_JWKS_URL` | Identity provider verification |
| `AUTH_WEB_CLIENT_ID`, `WEB_SESSION_SECRET` | Web app only: the public Keycloak client (default `connecto-web`) and the key that encrypts the session cookie |
| `API_URL` | Web app only: where `/api/*` is forwarded. Read at build time |
| `NEXT_PUBLIC_REALTIME_URL` | Web app only: where the browser opens the chat Socket.IO connection (`/ws`), straight to the API. Read at build time |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` | Object storage |
| `CDN_BASE_URL` | Signed asset delivery |
| `SMTP_*` or provider key | Email |
| `SENTRY_DSN` | Error reporting |
| `APP_BASE_URL` | Invite and join links, sign-in redirects and cookie flags (Secure when https), and the allowed Socket.IO origin |

Local development runs through Docker Compose: PostgreSQL, Redis, an S3-compatible store (RustFS, because MinIO no longer publishes community images) and a local LiveKit server.

## 9. Security and compliance

**Baseline controls**

- TLS everywhere, HSTS, secure cookies
- Input validation on every endpoint, output encoding on the client
- Rate limiting on auth, join and chat
- Short-lived tokens, rotating refresh tokens
- Least-privilege cloud roles, secrets in a manager
- Dependency scanning and image scanning in CI
- Audit log for sensitive actions (join, admit, remove, record, download)
- Signed, expiring URLs for recordings and files
- Backups with restore tests

**If the product handles health information**

The reference design is a video consultation for patients. If we handle personal health data, we need to plan for the regulations that apply to our users and regions, for example HIPAA (US), GDPR (EU) and India's Digital Personal Data Protection Act. Practical implications:

- Data residency: choose regions deliberately, and document where recordings and transcripts live
- Consent: explicit, logged consent before recording or transcription, and a visible recording indicator (see `DESIGN.md`)
- Retention and deletion: configurable retention, deletion on request, and deletion that includes backups and derived data such as transcripts
- Vendor agreements: any third party that touches the data (LiveKit Cloud, transcription providers, email, hosting) must be covered by suitable agreements
- Access logging: who viewed which recording or note
- Encryption at rest for databases and object storage

This is an engineering view, not legal advice. Get legal review for compliance before launch.

## 10. Performance and scaling

### 10.1 Sizing guidance

- A single tuned SFU node handles on the order of a few hundred to a couple thousand media streams, depending on hardware and bitrate. Load test with the LiveKit CLI before committing to numbers.
- Bandwidth is the main recurring cost. Model it early: participants x bitrate x meeting hours.
- Keep one-to-one consultations cheap: lower default resolution for small tiles, subscribe to lower simulcast layers, and pause video for off-screen tiles.

### 10.2 Scaling triggers

| Symptom | Response |
|---|---|
| API CPU or latency rises | Add API replicas (stateless) |
| WebSocket connections saturate pods | Scale the gateway independently with the Redis adapter |
| Chat writes slow PostgreSQL | Partition and index, then consider ScyllaDB |
| Slow history or analytics queries | Read replica, then ClickHouse or TimescaleDB for metrics |
| Users far from the SFU report lag | Regional SFU clusters with geo-routing |
| LiveKit Cloud bill outgrows self-hosting | Self-host media clusters |
| Webinars with hundreds or thousands of viewers | RTMP or HLS egress via CDN |
| Search needs outgrow Postgres | Add OpenSearch |
| A module blocks team velocity or scaling | Extract as a service behind the message bus |

## 11. Phased roadmap

| Phase | Scope | Stack additions |
|---|---|---|
| 1. Foundation (weeks 1 to 2) | Monorepo, Docker Compose, Prisma schema, auth, meetings API, token endpoint | NestJS, Fastify, Prisma, PostgreSQL, Redis |
| 2. MVP (weeks 3 to 6, complete) | Web client with the `DESIGN.md` layout, join flow, video grid, controls, chat, webhooks, meeting history, end-to-end and accessibility tests | Next.js, Tailwind, LiveKit Cloud, WebSocket gateway, Playwright, axe |
| 3. Product (weeks 7 to 12) | Scheduling (edit, reschedule, cancel), guest join, waiting room, recording, host controls, notes, goal tracker, transcriptions, notifications, mobile app | BullMQ workers, S3, egress, Flutter or React Native |
| Feature Improvement Release 1 (after phase 3) | Phase 2 items left out on purpose: chat read receipts, typing indicator, emoji, attachments and rich text, pin and spotlight, raise hand and reactions, background blur, passcode creation, history search and filter. See PRD section 10.1 | Emoji picker, MediaPipe |
| 4. Scale | Self-hosted multi-region media, admin analytics, SSO, SIP, webinar mode, optional E2EE, AI summaries | Kubernetes media pools, ClickHouse, OpenSearch, transcription workers |

## 12. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Bandwidth cost grows faster than revenue | Margin pressure | Cost model early, simulcast, lower default quality, plan to self-host |
| Poor call quality on restrictive networks | Failed consultations | TURN over TCP/TLS, pre-join device and network check, quality dashboard |
| Compliance gaps with health data | Legal and trust risk | Early legal review, consent flows, audit logs, regional hosting |
| Vendor lock-in to the media provider | Switching cost | LiveKit is open source and self-hostable |
| Glassmorphism hurts performance on low-end devices | Janky UI | Limit blur to a few layers, solid fallback, test on mid-range phones |
| Single-language team shortage | Delivery risk | Common stack (TypeScript), clear module boundaries |
| Webhook loss or duplication | Wrong history or recording state | Idempotent handlers, signature checks, reconciliation job against LiveKit's API |

## 13. Open questions

1. ~~Which identity provider?~~ Resolved: self-hosted Keycloak (ADR-009).
2. Target regions and data residency requirements?
3. Expected scale at launch and in 12 months (concurrent meetings, participants per meeting)?
4. Is recording on by default, or always opt-in by the host?
5. Which transcription provider, and is on-device or self-hosted processing required for privacy?
6. Mobile approach: Flutter or React Native?
7. Is billing needed at launch (Stripe), or later?

Answers to these may change ADR-009, ADR-011, ADR-012 and the phase 3 scope.
