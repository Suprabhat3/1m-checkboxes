# 1 Million Checkboxes

## Project Overview

1 Million Checkboxes is a real-time web application where users can browse a shared grid of 1,000,000 checkbox states. Anonymous users can view the grid and receive live updates, while authenticated users can toggle checkboxes. Updates are sent through WebSockets, stored compactly in Redis, and broadcast through Redis Pub/Sub so the design can work across multiple server instances.

The frontend renders the grid in chunks instead of placing all 1,000,000 checkboxes in the DOM at once. This keeps the page usable while still representing a very large shared state space.

## Tech Stack

- Node.js
- Express
- Native WebSockets using `ws`
- Redis for bitmap storage, Pub/Sub, and rate limiting
- PostgreSQL for users and sessions
- Prisma ORM
- Google OAuth / OIDC authentication
- Plain HTML, CSS, and JavaScript
- Docker Compose for local Redis and PostgreSQL

## Features Implemented

- Google OAuth login
- Server-side sessions stored in PostgreSQL through Prisma
- Anonymous read-only access
- Authenticated checkbox toggling
- Real-time checkbox updates over WebSockets
- Redis bitmap storage for 1,000,000 checkbox states
- Redis Pub/Sub broadcasting for multi-instance coordination
- Custom HTTP API rate limiting without external rate-limit packages
- Custom WebSocket toggle rate limiting without external rate-limit packages
- Connected viewer presence count
- Chunked frontend rendering with 1,000 visible checkboxes per page
- Jump-to-ID navigation for browsing the checkbox space
- Basic responsive UI

## How To Run Locally

Clone the project and enter the `first` folder:

```powershell
cd first
```

Install dependencies:

```powershell
pnpm install
```

Start Redis and PostgreSQL:

```powershell
docker compose up -d
```

Create a `.env` file from `.env.example` and fill in your values:

```powershell
copy .env.example .env
```

Generate Prisma Client:

```powershell
pnpm exec prisma generate
```

Sync the Prisma schema to PostgreSQL:

```powershell
pnpm exec prisma db push
```

Start the development server:

```powershell
pnpm dev
```

Open the app:

```text
http://localhost:3000
```

## Environment Variables Required

```env
PORT=3000
NODE_ENV=development
APP_BASE_URL=http://localhost:3000
SESSION_SECRET=replace-with-a-long-random-string

GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

DATABASE_URL=postgres://checkbox_user:checkbox_password@localhost:5432/checkboxes
REDIS_URL=redis://localhost:6379

CHECKBOX_TOTAL=1000000
CHECKBOX_CHUNK_SIZE=1000
HTTP_RATE_LIMIT_WINDOW_SECONDS=60
HTTP_RATE_LIMIT_MAX=120
SOCKET_RATE_LIMIT_WINDOW_SECONDS=10
SOCKET_RATE_LIMIT_MAX=35
```

Variable notes:

- `APP_BASE_URL`: Base URL of the running app.
- `SESSION_SECRET`: Secret used to sign Express session cookies.
- `GOOGLE_CLIENT_ID`: Google OAuth client ID.
- `GOOGLE_CLIENT_SECRET`: Google OAuth client secret.
- `GOOGLE_CALLBACK_URL`: Google OAuth redirect URL.
- `DATABASE_URL`: PostgreSQL connection string used by Prisma.
- `REDIS_URL`: Redis connection string.
- `CHECKBOX_TOTAL`: Total checkbox count.
- `CHECKBOX_CHUNK_SIZE`: Number of checkbox states loaded by the frontend at a time.
- `HTTP_RATE_LIMIT_*`: Fixed-window HTTP API rate limit settings.
- `SOCKET_RATE_LIMIT_*`: Fixed-window WebSocket toggle rate limit settings.

## Redis Setup Instructions

Redis is included in [docker-compose.yml](docker-compose.yml). Start it with:

```powershell
docker compose up -d redis
```

The default local Redis URL is:

```text
redis://localhost:6379
```

Redis is used for three things:

- Checkbox state storage with a bitmap key.
- Pub/Sub broadcasting for checkbox updates.
- Custom rate limiting counters with expiry.

The checkbox bitmap key is:

```text
checkboxes:bitmap:v1
```

Each checkbox ID maps directly to a Redis bit offset. For example:

```text
checkbox id 42 -> bit offset 42
```

A million checkboxes require roughly one million bits, which is about 125 KB before Redis overhead. This is much more compact than storing one Redis key per checkbox.

The Pub/Sub channel is:

```text
checkboxes:events:v1
```

When a checkbox changes, the server writes the bit using `SETBIT`, publishes a small update event, and all subscribed server instances broadcast that update to their connected WebSocket clients.

## Auth Flow Explanation

Google OAuth is used for login.

In Google Cloud Console, configure these values:

Authorized JavaScript origin:

```text
http://localhost:3000
```

Authorized redirect URI:

```text
http://localhost:3000/auth/google/callback
```

Login flow:

1. User clicks `Login with Google`.
2. Server creates a random OAuth `state` value and saves it in the session.
3. Server redirects the user to Google with `openid email profile` scopes.
4. Google redirects back to `/auth/google/callback` with a code and state.
5. Server verifies the returned state.
6. Server exchanges the code for Google tokens.
7. Server fetches the user profile from Google's OIDC userinfo endpoint.
8. Server upserts the user in PostgreSQL using Prisma.
9. Server stores the logged-in user in the session.
10. Browser returns to the checkbox page.

Anonymous users can read checkbox state and receive live updates, but they cannot toggle checkboxes. The WebSocket server checks the session before accepting any checkbox change event.

## WebSocket Flow Explanation

The browser connects to:

```text
/ws
```

Connection flow:

1. Browser opens a WebSocket connection.
2. The backend reuses the Express session middleware during the WebSocket upgrade.
3. The server reads the session and identifies whether the socket belongs to a logged-in user.
4. The server sends a `socket:ready` event to the browser.
5. If the user is logged in, the browser can send checkbox toggle events.
6. If the user is anonymous, toggle events are rejected.

Example client event:

```json
{
  "type": "checkbox:toggle",
  "id": 123,
  "checked": true
}
```

Server handling:

1. Validate the message type.
2. Verify the user is authenticated.
3. Validate the checkbox ID and checked value.
4. Apply WebSocket rate limiting.
5. Write the new state to Redis with `SETBIT`.
6. Publish an update to Redis Pub/Sub.
7. Broadcast the update to connected clients.

Example broadcast event:

```json
{
  "type": "checkbox:update",
  "id": 123,
  "checked": true,
  "previous": false,
  "user": {
    "id": 1,
    "name": "Example User",
    "email": "user@example.com"
  },
  "updatedAt": "2026-05-02T00:00:00.000Z"
}
```

## Rate Limiting Logic Explanation

Rate limiting is implemented manually with Redis counters and expiries. No package such as `express-rate-limit` is used.

HTTP API rate limit key format:

```text
rate:http-api:<user-id-or-ip>
```

WebSocket toggle rate limit key format:

```text
rate:socket-toggle:user:<user-id>
```

For fallback cases, the socket limiter can use socket ID and IP address.

How the limiter works:

1. Build a Redis key from the user ID or IP.
2. Increment the key with `INCR`.
3. If this is the first request in the window, set an expiry with `EXPIRE`.
4. Allow the action while the counter is under the configured maximum.
5. Reject the action when the counter exceeds the maximum.

This protects the HTTP APIs and prevents a logged-in user from spamming checkbox toggles too quickly.

## Screenshots Or Demo Link
Demo video link:
[![Demo video](https://img.youtube.com/vi/bMD_59vt7Lo/0.jpg)](https://www.youtube.com/watch?v=bMD_59vt7Lo)

Suggested screenshots:

- Logged-out read-only grid
- Google login screen
- Logged-in checkbox toggling
- Two browser windows showing real-time updates
