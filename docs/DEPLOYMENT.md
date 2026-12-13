# Talko Deployment, Operations & Backup Guide

## 1. Environment Variables
Copy `.env.example` to `.env` and populate all required values:
- `DATABASE_URL`: PostgreSQL connection string (`?sslmode=verify-full` for Neon).
- `JWT_ACCESS_SECRET`: Random 32+ character string (distinct from refresh secret).
- `JWT_REFRESH_SECRET`: Random 32+ character string.
- `CORS_ORIGIN`: Comma-separated allowed origins (e.g. `https://talko.yourdomain.com`).
- `COOKIE_SECURE`: Set `true` behind HTTPS in production, `false` for local `http://localhost:5000`.
- `TRUST_PROXY`: Set `1` when deployed behind Render/Nginx reverse proxy so rate limiting and client IP logging use `X-Forwarded-For` accurately.
- `REDIS_URL` *(optional)*: Enables multi-instance WebSocket Pub/Sub and shared presence via Redis. Leave blank for single-instance mode.
- `STUN_URLS` / `TURN_URL` / `TURN_USERNAME` / `TURN_CREDENTIAL` *(optional)*: WebRTC ICE servers for NAT traversal across restrictive networks.
- `FRIEND_REQUEST_COOLDOWN_SECONDS` *(default `300`)*: Cooldown window after a declined friend request before the sender can re-request the same recipient.

Generate cryptographically strong secrets:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## 2. Deploying to Render + Neon PostgreSQL

1. **Provision Neon PostgreSQL**
   - Create a Neon project and copy the pooled connection string with `?sslmode=verify-full`.
   - Note: Never commit `.env` or database credentials to Git.

2. **Deploy on Render**
   - Connect your GitHub repository to Render using the included [`render.yaml`](../render.yaml) Blueprint (or configure manually):
     - **Build Command**: `npm ci && npm run build`
     - **Start Command**: `npm run db:migrate && npm start`
     - **Health Check Path**: `/api/health` (liveness) and `/api/ready` (DB readiness)
   - Configure secret environment variables in Render Dashboard -> **Environment** (when not auto-synced via Blueprint, or when upgrading a service that only had legacy `JWT_SECRET`):
     - `DATABASE_URL` (Neon connection string)
     - `JWT_ACCESS_SECRET` (cryptographically random string, >= 32 chars)
     - `JWT_REFRESH_SECRET` (separate cryptographically random string, >= 32 chars, distinct from `JWT_ACCESS_SECRET`)
     - `CORS_ORIGIN` (`https://<your-service>.onrender.com`)
     - `COOKIE_SECURE=true`, `TRUST_PROXY=1`
     - Remove legacy `JWT_SECRET` if present (Talko v2+ ignores it and requires `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`).
     - Optional: `REDIS_URL` (Render Key Value / Upstash), `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`
   - **Persistent Media Disk**: Mount a Render Persistent Disk at `/opt/render/project/src/uploads` (matching `UPLOAD_DIR=uploads`) if storing uploaded attachments locally on the instance; for stateless multi-instance deployments, mount shared NFS or swap `uploads.service.ts` to object storage (S3/R2).

---

## 3. Running Locally with Docker Compose

```bash
# Single-instance app + PostgreSQL 16
docker compose up --build

# Horizontal scaling mode with Redis Pub/Sub + Presence
docker compose --profile redis up --build
```

---

## 4. Database Migrations & Legacy Archival Safety
- Migrations reside in `drizzle/` (`0001` through `0006`) and are tracked in `public.schema_migrations` with SHA-256 checksum verification.
- Each migration executes inside a PostgreSQL transaction (`BEGIN ... COMMIT`, automatic `ROLLBACK` on failure).
- Run manually anytime:
  ```bash
  npm run db:migrate
  ```
- **Legacy `General` Room Archival (`0006_talko_social_privacy.sql`)**:
  - Migration `0006` archives any legacy universal `General` conversation (`SET is_legacy_archived = true, is_default = false`) instead of deleting historical messages.
  - All active API queries (`GET /api/conversations`, `/sync`, `/search`, `/messages`) and WebSocket subscriptions strictly exclude `is_legacy_archived = true` rooms so newly registered accounts never see old global traffic.
  - Pre-existing private DMs without an accepted friendship row stay preserved as read-only historical conversations (`canMessage: false`) until both participants establish an accepted friendship.
  - **Controlled Export of Archived `General` History** (DBA / admin use only):
    ```sql
    SELECT m.id, m.created_at, u.username AS sender, m.text
    FROM public.messages m
    JOIN public.conversations c ON c.id = m.conversation_id
    JOIN public.users u ON u.id = m.sender_id
    WHERE c.is_legacy_archived = true
    ORDER BY m.id ASC;
    ```

---

## 5. Backup & Restoration Procedures

### Logical Backups (`pg_dump` / `pg_restore`)
```bash
# Create compressed custom-format backup
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "talko-backup-$(date +%Y%m%d-%H%M%S).dump"

# Restore into a clean target database
pg_restore --clean --if-exists --no-owner --no-privileges -d "$TARGET_DATABASE_URL" talko-backup-YYYYMMDD-HHMMSS.dump
```

### Neon Point-in-Time Recovery (PITR)
- Neon automatically retains WAL history according to your plan window.
- To recover without overwriting live traffic:
  1. Create a Neon **branch** at the target timestamp/LSN in the Neon Console.
  2. Point a staging Talko instance at the branched `DATABASE_URL` and verify `/api/ready`, user counts, and messages.
  3. Promote or swap `DATABASE_URL` once verified.

### Media (`uploads/`) Backups
- Archive the `UPLOAD_DIR` directory alongside database snapshots:
  ```bash
  tar -czf "talko-uploads-$(date +%Y%m%d-%H%M%S).tar.gz" uploads/
  ```

---

## 6. Operational Health & Metrics
- `GET /api/health` — Process liveness (`uptimeSeconds`, `status: "ok"`).
- `GET /api/ready` — Executes `SELECT 1` against PostgreSQL (`200` when ready, `503` when DB unreachable).
- `GET /api/metrics` — JSON telemetry (`http.requestsTotal`, `http.latencyMs.{avg,p50,p95,p99}`, `websocket.activeConnections`, `messaging.persistedMessagesTotal`, `memoryMb`).
- Structured JSON logs automatically redact `password`, `token`, `cookie`, `authorization`, and private message `text`.
