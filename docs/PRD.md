# PRD.md

Product requirements for **Connecto**, a video consultation application.

| | |
|---|---|
| Status | Draft v1 |
| Related docs | `DESIGN.md` (UI/UX), `TECH_STACK.md` (architecture), `CLAUDE.md` (build instructions) |

---

## 1. Overview

### 1.1 Vision

Make a video consultation feel calm, simple and personal. A person joins with one click, sees and hears the professional clearly, and has the tools they need (chat, notes, goals, transcripts) in the same screen.

### 1.2 Problem

General-purpose meeting tools are cluttered and built for business meetings. For consultations (coaching, therapy-style sessions, medical or wellness advice), people need a reassuring interface, session tools next to the video, and a record of what was discussed. Many participants are not technical and get anxious when setup is hard.

### 1.3 Goals

1. A participant can join a consultation in under 30 seconds with no installation.
2. Call quality is reliable on ordinary home networks and phones.
3. Session tools (notes, goals, chat, transcripts) are one click away without leaving the call.
4. Professionals can run, record and review their sessions easily.
5. The product feels calm and polished, matching `DESIGN.md`.

### 1.4 Non-goals (for the first release)

- Large webinars with thousands of viewers
- Phone dial-in (SIP)
- Payments and billing
- Native mobile apps (responsive web only at launch)
- End-to-end encrypted calls as a default (optional later)
- Electronic health record integrations

## 2. Users

| Persona | Description | Needs |
|---|---|---|
| **Participant** (for example Steve) | Joins consultations, often on a phone or laptop, not technical | One-click join, clear audio and video, simple controls, chat, reassurance |
| **Professional** (host) | Runs sessions, shares guidance, tracks progress | Scheduling, host controls, notes, goals, recording, history |
| **Organization admin** | Manages a clinic, practice or team | Add users, assign roles, see usage, audit activity |

## 3. Scope and priorities

Priorities: **P0** launch blocker, **P1** needed soon after launch, **P2** later.

| ID | Epic | Priority | Phase |
|---|---|---|---|
| E1 | Foundation and accounts | P0 | 1 |
| E2 | Meetings and joining | P0 | 1 to 3, FIR-1 |
| E3 | Video call experience | P0 | 2, FIR-1 |
| E4 | In-call chat | P0 | 2 to 3, FIR-1 |
| E5 | Host controls and waiting room | P1 | 3 |
| E6 | Recording | P1 | 3 |
| E7 | Session tools (notes, goals, transcriptions, tools menu) | P1 | 3 |
| E8 | Meeting history | P1 | 2 to 3, FIR-1 |
| E9 | Notifications and scheduling | P1 | 3 |
| E10 | Organizations and admin | P2 | 4 |
| E11 | Quality, analytics and reliability | P1 | ongoing |
| E12 | Accessibility and responsive design | P0 | ongoing |

Each epic breaks into small issues, one per pull request.

## 4. Functional requirements

### E1. Foundation and accounts

| ID | Requirement | Priority |
|---|---|---|
| FR-1.1 | Users can sign up and sign in through the identity provider (email and password, and at least one social login) | P0 |
| FR-1.2 | Users have a profile with name, photo and timezone | P0 |
| FR-1.3 | Sessions are secure, with token refresh and sign out | P0 |
| FR-1.4 | Roles: participant, host, organization admin | P0 |
| FR-1.5 | Account settings: notifications, default camera and microphone | P1 |
| FR-1.6 | Multi-factor authentication option | P2 |

**Acceptance (FR-1.1):** a new user can create an account, land on the Home screen, sign out and sign back in. Invalid credentials show a clear error.

### E2. Meetings and joining

| ID | Requirement | Priority |
|---|---|---|
| FR-2.1 | A host can create an instant consultation or schedule one with title, date, time and invitees | P0 |
| FR-2.2 | Each meeting has a unique join link and code | P0 |
| FR-2.3 | A pre-join screen lets the user preview video, choose camera and microphone, and enter their name if not signed in | P0 |
| FR-2.4 | The join endpoint checks invite, passcode and waiting-room status, then returns a short-lived room token | P0 |
| FR-2.5 | Users can join from desktop and mobile browsers with no install | P0 |
| FR-2.6 | Meetings can be edited, cancelled and rescheduled by the host | P1 |
| FR-2.7 | Optional passcode on a meeting | P1 |
| FR-2.8 | Guest join (no account) for invited participants | P1 |

**Acceptance (FR-2.3):** before joining, the user sees their own video, can switch devices, sees a microphone level meter, and can join muted or with camera off. If permissions are denied, a helpful message explains how to enable them.

### E3. Video call experience

Matches the layout and components in `DESIGN.md`.

| ID | Requirement | Priority |
|---|---|---|
| FR-3.1 | A grid of up to 6 participants per page (3 x 2), with paging for more | P0 |
| FR-3.2 | Camera-off participants show a purple gradient tile with a centered microphone icon and a name tag | P0 |
| FR-3.3 | Control bar: microphone, camera, screen share, record, participants, chat, more, and a red end-call button | P0 |
| FR-3.4 | Active speaker is highlighted | P0 |
| FR-3.5 | Screen sharing, with the shared screen as the main view and participants in a side strip | P0 |
| FR-3.6 | Muted, camera-off and reconnecting states are visible on tiles | P0 |
| FR-3.7 | Pin and spotlight a participant | P1 |
| FR-3.8 | Raise hand and reactions | P1 |
| FR-3.9 | Adaptive video quality that adjusts to bandwidth | P0 |
| FR-3.10 | Automatic reconnect after short network drops, with clear status | P0 |
| FR-3.11 | Background blur and virtual backgrounds | P2 |
| FR-3.12 | Participants list panel with per-participant status | P1 |

**Acceptance (FR-3.2):** when a participant turns off their camera, their tile switches to the purple gradient with the centered microphone icon within one second. When they turn the camera on, video returns without a layout shift.

### E4. In-call chat

| ID | Requirement | Priority |
|---|---|---|
| FR-4.1 | Real-time text chat inside the call, in the right-hand panel | P0 |
| FR-4.2 | Messages show sender, avatar, timestamp. Own messages are purple and right aligned, others neutral and left aligned | P0 |
| FR-4.3 | Message history is saved and available after the call | P0 |
| FR-4.4 | Read receipts and typing indicator | P1 |
| FR-4.5 | Emoji picker | P1 |
| FR-4.6 | Image and file attachments with size and type limits | P1 |
| FR-4.7 | Unread count badge on the Chat item and top bar | P1 |
| FR-4.8 | Lists, bold and links render correctly in messages | P1 |
| FR-4.9 | Basic rate limiting and message length limits | P0 |

**Acceptance (FR-4.3):** after the call ends, the host and the participant can open the meeting and read the full chat in order.

### E5. Host controls and waiting room

| ID | Requirement | Priority |
|---|---|---|
| FR-5.1 | Waiting room: participants wait until the host admits them | P1 |
| FR-5.2 | Host can mute a participant, turn off a camera request, and remove a participant | P1 |
| FR-5.3 | Host can end the meeting for everyone | P0 |
| FR-5.4 | Host can lock a meeting | P2 |
| FR-5.5 | Co-host role | P2 |

### E6. Recording

| ID | Requirement | Priority |
|---|---|---|
| FR-6.1 | Host can start and stop cloud recording | P1 |
| FR-6.2 | A recording pill with a pulsing red dot and a running timer is visible to all participants while recording | P1 |
| FR-6.3 | All participants are notified when recording starts, and consent is logged | P1 |
| FR-6.4 | Recordings are saved to storage, processed and available to the host through a secure link | P1 |
| FR-6.5 | Recording retention settings and deletion | P1 |

**Acceptance (FR-6.2):** the moment recording starts, every participant sees the indicator and a notice. The recording appears in meeting history after processing.

### E7. Session tools

These correspond to the quick tools row under the video area.

| ID | Requirement | Priority |
|---|---|---|
| FR-7.1 | **Note pad:** private notes per session, autosaved, available afterwards. Host notes are private to the host by default | P1 |
| FR-7.2 | **Share screen:** shortcut to start screen share (same action as the control bar) | P0 |
| FR-7.3 | **Transcriptions:** live captions and a saved transcript, started with consent | P1 |
| FR-7.4 | **Goal tracker:** shared goals with status, created by the host, viewable by the participant | P1 |
| FR-7.5 | **Tools menu:** extensible menu, first tool is a breathing exercise timer (for example 4 counts in, hold, out) | P2 |
| FR-7.6 | Tool panels open as a side sheet and never shift the video layout | P1 |

**Acceptance (FR-7.4):** the host adds a goal during a session, the participant sees it, marks progress, and both see the history on later sessions.

### E8. Meeting history

| ID | Requirement | Priority |
|---|---|---|
| FR-8.1 | List of past and upcoming meetings with date, duration and participants | P0 |
| FR-8.2 | Meeting detail page with chat, notes, goals, transcript and recording | P1 |
| FR-8.3 | Search and filter meetings | P2 |
| FR-8.4 | Meeting history is recorded from LiveKit webhooks (join, leave, end) | P0 |

### E9. Notifications and scheduling

| ID | Requirement | Priority |
|---|---|---|
| FR-9.1 | Email invitation with join link and calendar file | P1 |
| FR-9.2 | Reminder before a meeting (for example 24 hours and 15 minutes) | P1 |
| FR-9.3 | In-app notifications (bell icon) and badge for new chat messages | P1 |
| FR-9.4 | Calendar integration (Google, Outlook) | P2 |
| FR-9.5 | Schedule screen with a calendar view | P1 |

### E10. Organizations and admin

| ID | Requirement | Priority |
|---|---|---|
| FR-10.1 | Organization workspace with members and roles | P2 |
| FR-10.2 | Admin can invite, deactivate and change roles | P2 |
| FR-10.3 | Usage and quality dashboard | P2 |
| FR-10.4 | Audit log of sensitive actions (join, admit, remove, record, download) | P1 |
| FR-10.5 | Single sign-on (SAML or OIDC) | P2 |

### E11. Quality and reliability

| ID | Requirement | Priority |
|---|---|---|
| FR-11.1 | Capture call quality stats (packet loss, jitter, round trip time) per participant | P1 |
| FR-11.2 | Pre-join network and device check | P1 |
| FR-11.3 | Error reporting and alerting | P0 |
| FR-11.4 | Support and FAQ screens reachable from the sidebar | P1 |

### E12. Accessibility and responsive design

| ID | Requirement | Priority |
|---|---|---|
| FR-12.1 | Layouts for 1440px and up, 1100px, 768px and mobile, as defined in `DESIGN.md` | P0 |
| FR-12.2 | WCAG AA contrast, full keyboard navigation, screen reader labels | P0 |
| FR-12.3 | Respect reduced motion preference | P0 |
| FR-12.4 | Captions available during calls | P1 |

## 5. Screens

| Screen | Purpose |
|---|---|
| Sign in and sign up | Account access |
| Home | Upcoming consultations, quick start, recent activity |
| Schedule | Calendar and list of meetings, create and edit |
| Pre-join | Device preview and checks |
| Consultation (call) | Video grid, control bar, quick tools, chat panel |
| Chat | Conversations and unread messages |
| Meeting detail | Past session: chat, notes, goals, transcript, recording |
| Settings | Account, devices, notifications |
| Profile | Name, photo, timezone |
| Support and FAQ | Help content and contact |

## 6. Key user flows

### 6.1 Host starts a consultation
1. Host signs in and opens Schedule.
2. Host creates a meeting and invites a participant by email.
3. At the scheduled time the host opens the meeting, passes the pre-join screen and enters the call.
4. The participant waits in the waiting room (if enabled) until admitted.
5. Host ends the call. The meeting moves to history with chat, notes and any recording.

### 6.2 Participant joins from a link
1. Participant opens the link from the email.
2. They sign in or continue as a guest.
3. Pre-join: allow camera and microphone, check devices, enter name.
4. They join, or wait until admitted.
5. During the call they use the control bar, chat and the goal tracker.
6. They leave, and the session appears in their history.

### 6.3 Recording with consent
1. Host presses the record button.
2. All participants see a notice and the recording pill with the timer.
3. Consent is logged.
4. Host stops recording. The file is processed and becomes available in meeting history.

## 7. Non-functional requirements

| Area | Requirement |
|---|---|
| Join time | Under 5 seconds from pressing Join to first remote video on a typical broadband connection |
| Media latency | Target under 300 ms end to end within a region |
| Call quality | Adaptive bitrate. Audio is prioritized over video on weak networks |
| Capacity | MVP: up to 12 participants per meeting. Design to extend later |
| Availability | 99.5% monthly at launch, with an improvement plan |
| Browsers | Latest two versions of Chrome, Edge, Safari and Firefox. Mobile Safari and Chrome |
| Performance | UI stays smooth at 30 fps on mid-range devices. Glass effects degrade gracefully |
| Security | TLS everywhere, short-lived tokens, role checks on every endpoint, rate limiting, audit log |
| Privacy | Data scoped per organization. Recording and transcription require consent. Retention and deletion controls |
| Accessibility | WCAG 2.1 AA |
| Observability | Logs, metrics, traces and call quality data for every meeting |
| Maintainability | Modular code, tests for each module, one feature must not break another |

## 8. Privacy and compliance

The product handles personal and possibly health-related conversations. Before launch:

- Decide which regulations apply to our users and regions (for example HIPAA, GDPR and India's DPDP Act) and get legal review.
- Choose data regions for the database, recordings and transcripts.
- Make recording and transcription opt-in with logged consent and a visible indicator.
- Provide retention settings and deletion that covers recordings, transcripts, notes and chat.
- Sign data processing agreements with every third-party vendor that touches data.
- Log who accessed which recording or note.

## 9. Success metrics

| Metric | Target (initial) |
|---|---|
| Time from link click to in-call | Under 30 seconds for 90% of joins |
| Join success rate | Above 98% |
| Calls with good quality (low packet loss and freeze) | Above 90% |
| Call completion without technical interruption | Above 95% |
| Chat used in sessions | Above 40% of sessions |
| Session tools used (notes, goals or transcript) | Above 30% of sessions |
| Weekly active hosts | Growth target set after launch |
| Support tickets per 100 sessions | Below 3 |

## 10. Release plan

| Phase | Weeks | Scope |
|---|---|---|
| 1. Foundation | 1 to 2 | Monorepo, CI/CD, database schema, auth, meetings API, token endpoint |
| 2. MVP (complete) | 3 to 6 | Web app shell from `DESIGN.md`, join flow, video grid, controls, chat, meeting history, LiveKit webhooks, end-to-end and accessibility tests |
| 3. Product | 7 to 12 | Scheduling (edit, reschedule, cancel, schedule screen), guest join, waiting room, host controls, recording, notes, goal tracker, transcriptions, notifications |
| FIR-1. Feature Improvement Release | After 3 | The Phase 2 items listed below that were deliberately left out |
| 4. Scale | After 12 | Organizations and admin, SSO, analytics, self-hosted multi-region media, optional E2EE, mobile apps |

Each phase ships behind feature flags where work is incomplete.

### 10.1 Feature Improvement Release 1 (FIR-1)

Phase 2 shipped its P0 scope. These P1 and P2 requirements were left out on purpose and are planned
after Phase 3. Nothing in Phase 3 depends on them. Their priority in section 4 does not change.

| ID | Item |
|---|---|
| FR-4.4 | Read receipts and typing indicator |
| FR-4.5 | Emoji picker |
| FR-4.6 | Image and file attachments |
| FR-4.8 | Lists, bold and links in messages |
| FR-3.7 | Pin and spotlight a participant |
| FR-3.8 | Raise hand and reactions |
| FR-3.11 | Background blur and virtual backgrounds |
| FR-2.7 | Passcode: setting one when creating a meeting. The join check already exists behind `FEATURE_MEETING_PASSCODE` |
| FR-8.3 | Search and filter meetings |
| (design) | A History entry in the sidebar, which needs a change to `DESIGN.md` section 5.1 |
| (chore) | `.gitattributes` for line endings, and a typed API client generated from the OpenAPI spec |

Pulled into Phase 3 because Phase 3 depends on them:

| ID | Why it is in Phase 3 |
|---|---|
| FR-2.6 | Edit, reschedule and cancel. Reminders, updated invitations and the schedule screen need meetings to change after creation |
| FR-2.8 | Guest join. Meetings are scoped to the host's organization, so invitees outside it cannot join without it. Invitation emails and the waiting room need it |
| FR-4.7 | Unread count badge. FR-9.3 asks for a badge for new chat messages |

The notes, goals, transcript and recording sections of FR-8.2 arrive with the Phase 3 feature each one shows.

## 11. Dependencies and assumptions

- LiveKit (cloud first, then self-hosted) for media.
- A managed identity provider for authentication.
- An email provider for invitations and reminders.
- A transcription provider for captions and transcripts.
- Users have a camera, microphone and a modern browser.
- Design follows `DESIGN.md`. Architecture follows `TECH_STACK.md`.

## 12. Risks

| Risk | Mitigation |
|---|---|
| Poor calls on restrictive networks | TURN over TCP/TLS, pre-join check, quality dashboard |
| Bandwidth cost grows fast | Simulcast, lower default quality, plan to self-host |
| Compliance gaps with health data | Early legal review, consent flows, audit logs, regional hosting |
| Camera and microphone permission problems | Clear permission guidance on the pre-join screen |
| Scope creep from session tools | Ship the core call first, tools behind feature flags |
| Glass effect slows low-end devices | Limit blur layers, provide solid fallback |

## 13. Open questions

1. Which social logins at launch? (The identity provider is Keycloak, see ADR-009 in `docs/TECH_STACK.md`.)
2. What regions must data stay in?
3. Is recording on by default or always opt-in by the host?
4. Maximum participants per meeting at launch beyond 12?
5. Can participants join as guests without any account?
6. What is the first set of tools under the Tools menu beyond the breathing timer?
7. Is billing needed at launch?
8. Who owns the transcript and notes: host, participant or both?

## 14. Out of scope for now

- Webinar mode and live streaming
- Phone dial-in
- Billing and subscriptions
- Native iOS and Android apps
- Third-party health record integrations
- AI-generated summaries (planned for a later phase)
