# Talko

**A production-oriented, real-time messaging and WebRTC communication platform built with TypeScript, React, Express, PostgreSQL, Drizzle ORM, and WebSockets.**

Talko transforms a legacy single-file chat prototype into a layered, security-hardened, private friendship-based messaging application supporting exact-username friend discovery, friend request workflows, private 1:1 threads, consent-based role-governed group channels, voice notes with waveform playback, file/media galleries, friend-scoped presence, read receipts, and peer-to-peer WebRTC calling.

---

## Screenshots

### Desktop Landing & Interactive Preview
![Talko Desktop Landing](docs/screenshots/talko-landing-desktop.png)

### Desktop Messaging Workspace & Private Onboarding
| Active Conversation & Inspector | Private Onboarding & Daily Thought | Friends & Requests View | Chat Wallpapers Settings |
| :---: | :---: | :---: | :---: |
| ![Workspace](docs/screenshots/talko-chat-desktop.png) | ![Welcome](docs/screenshots/talko-welcome-desktop.png) | ![Friends](docs/screenshots/talko-friends-desktop.png) | ![Wallpapers](docs/screenshots/talko-settings-wallpapers.png) |

### Tablet, Mobile & Authentication Views
| Tablet Workspace | Mobile Thread | Mobile Conversation List | Authentication |
| :---: | :---: | :---: | :---: |
| ![Tablet](docs/screenshots/talko-chat-tablet.png) | ![Mobile Thread](docs/screenshots/talko-chat-mobile-thread.png) | ![Mobile List](docs/screenshots/talko-chat-mobile-list.png) | ![Auth](docs/screenshots/talko-auth-desktop.png) |

---

## Key Features

### Private Friendship Social Graph & Real-Time Messaging
- **Zero Public Directory & Zero Default Global Room**: Newly registered accounts start in a private onboarding workspace with zero strangers, zero groups, and zero conversations. No `GET /api/users` directory or universal `General` channel is exposed (legacy `General` history is preserved read-only behind `is_legacy_archived = true`).
- **Exact-Username Friend Discovery**: Case-insensitive normalized username lookup (`GET /api/friends/search?username=...`) with rate limiting, full friend request lifecycle (accept, decline cooldowns, cancel, simultaneous mutual auto-accept), reciprocal canonical `friendships`, and persistent `notifications`.
- **Friendship-Gated DMs & Consent-Based Private Groups**: Private DMs require accepted non-blocked friendship (`dm_key` deduplication); groups invite accepted friends only (`group_invitations` with accept/decline), enforce `owner` / `admin` / `member` permissions, ownership transfer, leave, and owner-only group deletion.
- **Unfriend & Block Privacy Safeguards**: Unfriending transitions existing DMs to read-only while revoking new messages; blocking atomically unfriends, cancels pending requests/group invites, prevents new contact, and hides blocked users' messages locally in shared groups without altering shared DB history.
- **Multi-Device & Multi-Tab Sync**: Centralized WebSocket connection manager tracking per-user connections across browser tabs and sessions with silent `/api/auth/session` restoration and friend-scoped presence updates.
- **Idempotent Delivery & Missed-Message Recovery**: `clientMessageId` partial unique index prevents duplicate submissions across reconnects; exponential-backoff WebSocket reconnection triggers cursor-based `/api/conversations/sync` catch-up.
- **Rich Thread Interactions**: Contextual message replies, forwarding, in-place editing, per-user & global deletion, emoji reactions, message pinning, unread counters, and `sent` / `delivered` / `read` receipt progression.
- **Optional Horizontal Scaling**: Pluggable `RealtimeAdapter` running single-instance in memory by default, or multi-instance Redis Pub/Sub + shared presence when `REDIS_URL` is configured.

### Media & WebRTC Communication
- **Validated Media & Voice Uploads**: Drag-and-drop file uploads with XHR progress tracking, UUID randomized storage keys, strict MIME allowlist (blocking SVG/HTML/JS), and membership-checked downloads (`/api/attachments/:attachmentId`).
- **Voice Recorder & Waveform Player**: Browser microphone capture with generated amplitude waveforms persisted on `attachments.waveform_json` and interactive scrubbing playback.
- **Shared Media Gallery & Lightbox**: Per-conversation media index (`GET /api/conversations/:id/media`) and full-screen image lightbox.
- **1:1 Audio & Video Calling**: Authenticated WebRTC signaling (`call:offer`, `call:ringing`, `call:answer`, `call:ice-candidate`, `call:reject`, `call:hangup`) with configurable STUN/TURN servers and persisted `call_logs` history.

### Security & Operational Reliability
- **Zero `localStorage` Token Storage**: Short-lived JWT access tokens + rotating refresh tokens stored strictly in `HttpOnly`, `SameSite` cookies with token-family reuse revocation.
- **Defense-in-Depth**: Helmet CSP headers, double-submit CSRF tokens (`X-CSRF-Token`), strict origin validation, tiered auth/API rate limiting, Zod schema validation on HTTP and WebSocket payloads, and centralized secret/message redaction in structured JSON logs.
- **Observability & Graceful Lifecycle**: Liveness (`/api/health`), DB readiness (`/api/ready`), operational metrics (`/api/metrics`), transactional SHA-256 tracked migrations, and graceful `SIGINT`/`SIGTERM` pool/WS shutdown.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite (manual vendor + route code splitting), TanStack Query, Tailwind CSS, Wouter, Lucide Icons |
| **Backend** | Node.js, Express, TypeScript, `ws` WebSockets, Zod, Helmet, `express-rate-limit`, `cookie-parser`, `multer` v2, `bcrypt`, `jsonwebtoken` |
| **Database & Scaling** | PostgreSQL (Neon / Docker PG 16), `node-postgres` (`pg`), Drizzle ORM, optional Redis (`ioredis`) |
| **Quality & DevOps** | Vitest, Supertest, Playwright (`playwright-core`), k6 / custom TS load runner, Docker Multi-Stage, Docker Compose, GitHub Actions, Render Blueprint |

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["Browser Clients (Desktop / Tablet / Mobile)"]
    UI["React 18 SPA (Route-Split Lazy Pages)"]
    RQ["TanStack Query Cache + Cursor Timeline"]
    WSClient["TalkoWsClient (Backoff, Heartbeat, Outbox)"]
    WebRTC["WebRTC PeerConnection (Audio/Video)"]
  end

  subgraph Edge["Express Security & API Pipeline"]
    MW["Helmet + CookieParser + Origin + RateLimit + CSRF"]
    Ctrl["Controllers + Zod Validators"]
    Svc["Domain Services (Auth, Users, Conversations, Messages, Uploads, RTC)"]
    Repo["Drizzle Repositories (Transactions, Cursors, Indexes)"]
  end

  subgraph Realtime["WebSocket & Pub/Sub Layer"]
    WSS["WebSocketServer (/ws + Cookie Upgrade Auth + 25s Heartbeat)"]
    Pres["WsPresenceRegistry"]
    Adapter["RealtimeAdapter (In-Memory or Redis Pub/Sub)"]
  end

  subgraph Storage["Data & File Persistence"]
    PG[("PostgreSQL (Neon / PG 16)")]
    Redis[("Redis (Optional Multi-Instance)")]
    Disk[("Local / Persistent Disk (uploads/)")]
  end

  UI --> RQ --> MW
  UI --> WSClient --> WSS
  UI --> WebRTC --> WSClient
  MW --> Ctrl --> Svc --> Repo --> PG
  Svc --> Disk
  WSS --> Pres
  WSS --> Adapter
  Svc --> Adapter
  Adapter -. "REDIS_URL set" .-> Redis
```

---

## Database Schema (Entity-Relationship Diagram)

```mermaid
erDiagram
  users ||--o| user_profiles : "has profile"
  users ||--o{ sessions : "owns rotating sessions"
  users ||--o{ friend_requests : "sends / receives"
  users ||--o{ friendships : "connects reciprocally"
  users ||--o{ user_blocks : "blocks / blocked by"
  users ||--o{ notifications : "receives alerts"
  users ||--o{ conversation_members : "joins"
  conversations ||--o{ conversation_members : "contains"
  conversations ||--o{ group_invitations : "invites friends"
  conversations ||--o{ messages : "holds"
  users ||--o{ messages : "sends"
  messages ||--o{ attachments : "attaches"
  messages ||--o{ reactions : "receives"
  messages ||--o{ message_receipts : "tracks delivery/read"
  conversations ||--o{ call_logs : "records calls"

  users {
    serial id PK
    varchar username UK
    varchar username_normalized UK
    text password
    boolean is_active
    timestamptz created_at
  }

  friend_requests {
    serial id PK
    integer sender_id FK
    integer receiver_id FK
    varchar status "pending | accepted | declined | cancelled"
    timestamptz created_at
    timestamptz responded_at
  }

  friendships {
    serial id PK
    integer user_a_id FK
    integer user_b_id FK
    timestamptz created_at
  }

  group_invitations {
    serial id PK
    integer conversation_id FK
    integer inviter_id FK
    integer invited_user_id FK
    varchar status "pending | accepted | declined | cancelled"
    timestamptz created_at
  }

  notifications {
    serial id PK
    integer recipient_id FK
    integer actor_id FK
    varchar notification_type
    integer reference_id
    timestamptz read_at
    timestamptz created_at
  }

  user_profiles {
    integer user_id PK, FK
    varchar display_name
    varchar bio
    text avatar_url
    varchar status_text
    boolean show_online_status
    boolean show_last_seen
    boolean allow_read_receipts
    varchar allow_calls_from
  }

  sessions {
    uuid id PK
    integer user_id FK
    text refresh_token_hash UK
    uuid token_family
    timestamptz expires_at
    timestamptz revoked_at
  }

  conversations {
    serial id PK
    varchar type "private | group | saved"
    varchar name
    varchar dm_key UK
    integer created_by FK
    timestamptz last_message_at
  }

  conversation_members {
    serial id PK
    integer conversation_id FK
    integer user_id FK
    varchar role "owner | admin | member"
    integer last_read_message_id
    boolean is_pinned
    boolean is_archived
    timestamptz muted_until
  }

  messages {
    serial id PK
    integer conversation_id FK
    integer sender_id FK
    text text
    varchar message_type
    varchar client_message_id "partial unique with conv+sender"
    integer reply_to_message_id FK
    integer forwarded_from_message_id FK
    boolean is_pinned
    timestamptz edited_at
    timestamptz deleted_at
  }

  attachments {
    serial id PK
    integer message_id FK
    integer uploader_id FK
    varchar kind
    varchar file_name
    varchar mime_type
    text storage_key
  }

  reactions {
    serial id PK
    integer message_id FK
    integer user_id FK
    varchar emoji
  }

  message_receipts {
    serial id PK
    integer message_id FK
    integer user_id FK
    varchar status "sent | delivered | read"
  }

  call_logs {
    serial id PK
    varchar call_id UK
    integer conversation_id FK
    integer caller_id FK
    integer callee_id FK
    varchar media_kind
    varchar status
    integer duration_seconds
  }
```

---

## Real-Time Message Delivery Flow

```mermaid
sequenceDiagram
  autonumber
  participant AliceTab1 as Alice (Tab 1)
  participant AliceTab2 as Alice (Tab 2)
  participant WS as WS Server + MessagesService
  participant PG as PostgreSQL
  participant Bob as Bob (Recipient)

  AliceTab1->>WS: ws send message:send { conversationId, text, clientMessageId }
  WS->>PG: Validate membership & block status
  WS->>PG: Check idempotency key (conversationId, senderId, clientMessageId)
  WS->>PG: TX: INSERT messages + attachments + UPDATE last_message_at & last_read
  PG-->>WS: Committed row + DTO
  WS-->>AliceTab1: ws message:ack { clientMessageId, message, deduplicated: false }
  WS-->>AliceTab1: ws message:created { message }
  WS-->>AliceTab2: ws message:created { message } (multi-device sync)
  WS-->>Bob: ws message:created { message }
  Bob-->>WS: ws message:delivered { conversationId, messageId }
  WS->>PG: Upsert message_receipts (status='delivered')
  WS-->>AliceTab1: ws receipt:updated { messageId, status: 'delivered' }
  Bob->>WS: POST /api/conversations/:id/read { messageId }
  WS->>PG: Update last_read_message_id & receipts (status='read')
  WS-->>AliceTab1: ws conversation:read & receipt:updated
```

---

## Local Development Setup

### Prerequisites
- Node.js 20+
- PostgreSQL 16+ (local instance or Neon Serverless PostgreSQL)
- Optional: Docker Desktop & Docker Compose

### Quick Start (Local Node.js)

```bash
# 1. Clone and install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env with DATABASE_URL plus 32+ char JWT_ACCESS_SECRET & JWT_REFRESH_SECRET

# 3. Run transactional PostgreSQL migrations
npm run db:migrate

# 4. Start full-stack dev server (Vite HMR + Express + WebSockets on port 5000)
npm run dev
```

### Quick Start (Docker Compose)

```bash
# App + PostgreSQL 16
docker compose up --build

# App + PostgreSQL 16 + Redis Pub/Sub (multi-instance scaling mode)
docker compose --profile redis up --build
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Render + Neon production deployment instructions, migration verification, health probes, and `pg_dump` / Neon PITR backup procedures.

---

## API & WebSocket Reference

### HTTP API (`/api`)
All mutating routes (`/api/auth/*` except `/csrf`, plus `/users`, `/conversations`, `/uploads`, `/rtc`) require valid origin headers and double-submit `X-CSRF-Token` (`talko_csrf_token` cookie). Protected routes require authenticated `HttpOnly` cookie sessions (`talko_access_token`).

| Domain | Endpoints |
| :--- | :--- |
| **Health & Ops** | `GET /api/health`, `GET /api/ready`, `GET /api/metrics` |
| **Auth & Sessions** | `GET /api/auth/csrf`, `GET /api/auth/session`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/logout-all`, `GET /api/auth/me`, `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:sessionId`, `POST /api/auth/change-password`, `POST /api/auth/delete-account` |
| **Friends & Social Graph** | `GET /api/friends/search?username=...`, `GET /api/friends`, `GET /api/friends/requests/incoming`, `GET /api/friends/requests/outgoing`, `POST /api/friends/requests`, `POST /api/friends/requests/:requestId/accept`, `POST /api/friends/requests/:requestId/decline`, `DELETE /api/friends/requests/:requestId`, `DELETE /api/friends/:friendId` |
| **Users & Privacy** | `GET /api/users/:userId`, `PATCH /api/users/me/profile`, `PATCH /api/users/me/preferences`, `GET /api/users/blocks`, `POST /api/users/:userId/block`, `DELETE /api/users/:userId/block` |
| **Notifications** | `GET /api/notifications`, `POST /api/notifications/:notificationId/read`, `POST /api/notifications/read-all` |
| **Conversations & Groups** | `GET /api/conversations`, `GET /api/conversations/sync`, `POST /api/conversations/private`, `POST /api/conversations/saved`, `POST /api/conversations/group`, `GET /api/groups/invitations`, `POST /api/groups/invitations/:invitationId/accept`, `POST /api/groups/invitations/:invitationId/decline`, `POST /api/conversations/:conversationId/invitations`, `POST /api/conversations/:conversationId/transfer-ownership`, `POST /api/conversations/:conversationId/leave`, `DELETE /api/conversations/:conversationId/group`, `GET /api/conversations/:conversationId`, `GET /api/conversations/:conversationId/media`, `PATCH /api/conversations/:conversationId`, `PATCH /api/conversations/:conversationId/preferences`, `POST /api/conversations/:conversationId/read`, `POST /api/conversations/:conversationId/clear`, `DELETE /api/conversations/:conversationId`, `PATCH /api/conversations/:conversationId/members/:userId`, `DELETE /api/conversations/:conversationId/members/:userId` |
| **Messages & Search** | `GET /api/conversations/:conversationId/messages`, `GET /api/conversations/:conversationId/messages/search`, `GET /api/conversations/:conversationId/messages/pinned`, `POST /api/conversations/:conversationId/messages`, `POST /api/conversations/:conversationId/messages/forward`, `PATCH /api/conversations/:conversationId/messages/:messageId`, `DELETE /api/conversations/:conversationId/messages/:messageId?scope=me\|everyone`, `POST /api/conversations/:conversationId/messages/:messageId/pin`, `POST /api/conversations/:conversationId/messages/:messageId/reactions`, `POST /api/conversations/:conversationId/messages/:messageId/receipts`, `GET /api/search` |
| **Uploads & Media** | `POST /api/uploads`, `POST /api/uploads/avatar`, `GET /api/uploads/avatars/:filename`, `POST /api/uploads/wallpaper`, `GET /api/uploads/wallpapers/:filename`, `GET /api/attachments/:attachmentId` |
| **WebRTC** | `GET /api/rtc/config`, `GET /api/rtc/calls` |

### WebSocket Events (`ws(s)://<host>/ws`)
Authenticated via `talko_access_token` during HTTP Upgrade with 25-second ping/pong heartbeat monitoring.

- **Client -> Server**: `ping`, `typing`, `message:send`, `message:delivered`, `call:offer`, `call:ringing`, `call:answer`, `call:ice-candidate`, `call:reject`, `call:hangup`
- **Server -> Client**: `authenticated`, `pong`, `online_users` *(accepted friends only)*, `presence:update` *(accepted friends only)*, `friend.request.received`, `friend.request.accepted`, `friend.request.declined`, `friend.request.cancelled`, `friendship.removed`, `user.blocked`, `user.unblocked`, `group.invitation.received`, `group.invitation.accepted`, `group.member.joined`, `group.member.removed`, `group.updated`, `group.deleted`, `notification.created`, `message:ack`, `message:created`, `message:updated`, `message:deleted`, `message:hidden`, `message:pinned`, `reaction:updated`, `receipt:updated`, `conversation:read`, `conversation:created`, `conversation:updated`, `conversation:cleared`, `conversation:removed`, `typing`, `call:invite`, `call:ringing`, `call:answer`, `call:ice-candidate`, `call:reject`, `call:hangup`

---

## Testing & Verified Performance Results

### Automated Test Suites

| Command | Scope | Latest Verified Result |
| :--- | :--- | :--- |
| `npm run check` | Full TypeScript compilation (`tsc`) | Passed (exit code `0`) |
| `npm run build` | Vite client bundle + esbuild server bundle | Passed (`dist/index.js` `269.2kb`, code-split chunks) |
| `npm test` | Vitest unit (`16` tests) + API/WS integration (`8` tests) | **24 / 24 passed** (`0` failed, `0` skipped) |
| `npm run test:e2e` | 4-account Playwright E2E (Alice x2 tabs, Bob, Charlie, David; private onboarding, exact search, friend requests, DM/group consent, guessed IDs, member removal, unfriend/cooldown, blocking, offline reconnect recovery) | **Passed** (`[E2E] ALL 4-ACCOUNT PLAYWRIGHT SCENARIOS PASSED!`) |

### Measured Load Benchmark (`npm run test:load`)
Executed locally against the production Express + `ws` server backed by remote **Neon Cloud PostgreSQL (remote TLS)** on Node.js `v26.13.1` (`win32`) at **15 concurrent virtual users (VUs)**. (An equivalent `k6` script is provided in [tests/load/k6-talko.js](tests/load/k6-talko.js) for environments with `k6` installed.)

| Scenario | Requests | Successes | Failures | Error Rate | Throughput | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **HTTP `GET /api/conversations/:id/messages?limit=25` (15 VUs x 10)** | 150 | 150 | 0 | 0.00% | 8.96 req/s | 1619.66 | 1457.70 | 3127.38 | 3685.20 | 3687.63 |
| **WS `message:send` -> `message:ack` (15 VUs x 3 sequential ACKs)** | 45 | 44 | 1* | 2.22% | 1.50 msg/s | 7632.15 | 6731.17 | 16157.75 | 20675.58 | 20675.58 |

*\*Note on remote DB latency: End-to-end latency reflects cross-region TLS network RTT to serverless Neon Cloud PostgreSQL (~200–300 ms per SQL round-trip); eliminating redundant post-insert `hydrateMessage` queries cut WS write `p50` from 19.69 s down to 6.73 s under remote contention, with 1 VU hitting the benchmark's 30 s per-client total timeout on its 3rd message.*

---

## Engineering Challenges & Solutions

1. **Duplicate Private Threads & Concurrent Race Conditions**: Naive "check-then-insert" logic creates duplicate DM rooms when two users message simultaneously. Solved with a canonical sorted `dm_key` column (`minId:maxId`), database-level `UNIQUE` + `CHECK` constraints, and `INSERT ... ON CONFLICT DO UPDATE` upserts.
2. **Cookie-Only Auth with WebSockets & CSRF Protection**: Moving JWTs out of `localStorage` into `HttpOnly` cookies broke legacy bearer headers while exposing state-changing endpoints to CSRF risks. Implemented double-submit `X-CSRF-Token` validation, strict origin allowlisting, rotating refresh token families with reuse revocation, and HTTP-Upgrade cookie authentication for `/ws`.
3. **N+1 Unread Counts & Write-Path Fan-Out Over Remote PostgreSQL**: Initial unread calculation queried per-conversation message counts sequentially, and `sendMessage` ran a 4-way hydration scan after committing. Consolidated unread counting into a single SQL `GROUP BY` query and added a direct `buildCreatedMessageDto` path for newly committed messages, dropping WebSocket write `p50` latency by ~2.6x under remote Neon TLS load.
4. **Offline Missed-Message Gap Recovery**: Reconnecting solely to WebSocket leaves gaps during mobile/network drops. Combined persistent `clientMessageId` idempotency keys with an explicit cursor-based `GET /api/conversations/sync` step upon reconnect and `window` `online`/`offline` listeners.

---

## Known Limitations & Roadmap

- **Remote DB Write Throughput**: Current benchmarks ran against a single remote Neon serverless database without a local co-located read replica or connection pooler tuning for high-throughput bursts.
- **WebRTC NAT Traversal**: Authenticated signaling and ICE configuration (`/api/rtc/config`) are verified end-to-end; cross-NAT media relay in production requires configuring `TURN_URL`, `TURN_USERNAME`, and `TURN_CREDENTIAL`.
- **Attachment Storage Locality**: Media uploads are stored in `UPLOAD_DIR` (`uploads/`) with membership-gated streaming; horizontal multi-node deployments require mounting shared storage or swapping `uploads.service.ts` to S3/R2 object storage.
- **Major-Version Advisories**: `npm audit --omit=dev` shows zero non-breaking advisories; remaining `drizzle-orm` and `zod` advisories require breaking major upgrades (`0.45.x` / `zod v4`).
- **Roadmap**: End-to-end encrypted (E2EE) key exchange, S3/R2 pre-signed attachment storage, full-text PostgreSQL GIN `tsvector` search indexing, and Web Push (VAPID) notifications for backgrounded mobile tabs.
