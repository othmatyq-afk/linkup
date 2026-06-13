# LinkUp

**Stay close to the people who matter.**

LinkUp is a full-stack, real-time messaging platform — create an account, get a unique shareable ID, add friends by their ID, and talk instantly with text, photos, files, voice messages, and **voice/video calls**.

- **Frontend:** React 18 + Vite + React Router + Zustand (no global CSS framework — a hand-built design system).
- **Backend:** Node + Express + Socket.IO + SQLite (`node:sqlite`), with JWT auth and bcrypt.

---

## Quick start (development)

You run two processes: the API/realtime server and the Vite dev server. The Vite
server proxies `/api` and `/socket.io` to the backend, so the UI hot-reloads
while talking to the real backend.

```bash
cd linkup

# 1) install + start the backend (port 3000)
npm install
npm run dev          # or: npm start

# 2) in a second terminal: install + start the React client (port 5173)
cd client
npm install
npm run dev
```

Open **http://localhost:5173**.

> Requires **Node.js ≥ 22.5** (the backend uses the built-in `node:sqlite` module — no native build step, no external database).

### Try it instantly

Two demo accounts already exist and are friends with a conversation going:

| Username     | Password      |
|--------------|---------------|
| `alexrivera` | `password123` |
| `maya`       | `password123` |

Sign in as each in two browsers (or one normal + one private window) and message/call between them. Or register a fresh account and share your generated **LinkUp ID**.

---

## Production build & run (single server)

For deployment, the React app is compiled to static files and **served by the
Node backend** — one process, one port. No separate frontend host needed.

```bash
cd linkup
npm install
npm run build        # installs client deps + builds client/dist
npm start            # serves the built UI + API + Socket.IO on port 3000
```

Open **http://localhost:3000**. The server serves `client/dist` when it exists
(falling back to the legacy `public/` app otherwise) and routes all non-API
paths to the SPA.

### Deploy to Render (one service)

A static host like Netlify **cannot** run this app — it needs a Node server for
the API and Socket.IO. Use a Node host instead. A [`render.yaml`](render.yaml)
blueprint is included:

1. Push this repo to GitHub.
2. On [Render](https://render.com): **New + → Blueprint** → pick the repo.
3. It builds with `npm install && npm run build` and starts with `npm start`.

Set `LINKUP_JWT_SECRET` (the blueprint generates one) so sessions survive
restarts. On the free plan the SQLite DB and uploads are ephemeral — see the
note in `render.yaml` for durable storage options.

> **Splitting frontend & backend?** If you'd rather host the React build on a
> static host and the backend elsewhere, set `VITE_API_BASE` (see
> `client/.env.example`) to the backend URL at build time and enable CORS on the
> server. The default single-server setup needs neither.

---

## Feature tour

**Accounts & identity** — email + password (bcrypt) with JWT sessions, a unique
human-readable public ID per account (e.g. `LU-7K3F-9Q2X`), and a multi-step
onboarding (profile, avatar color/photo, your ID).

**Friends** — live lookup by ID as you type, send/accept/decline/cancel requests
(with mutual-request auto-accept), friends grouped by online status.

**Messaging** — real-time DMs over Socket.IO, delivery (✓✓) and read (colored ✓✓)
receipts, typing indicators, live presence + last-seen, replies, deletion, link
detection, jumbo emoji, a full emoji picker, and **image / file / voice-message**
sharing (record in-app; drag-drop & paste images). Optimistic send with
pending/failed states, day dividers, message grouping, and infinite-scroll history.

**Calls** — one-tap **voice & video** over WebRTC (peer-to-peer media, Socket.IO
signaling), with an incoming-call screen, ringtone, in-call mute/camera/hang-up,
call timer, and picture-in-picture self-view.

**Polish** — a landing page with a cinematic GSAP intro, search across friends and
messages, an activity feed, settings (light/dark/auto theme, reduce-motion,
sounds, desktop notifications, read-receipt & typing privacy, password change,
account deletion), full responsiveness (desktop nav rail + mobile bottom nav),
and accessibility (focus traps, keyboard nav, reduced-motion).

---

## Architecture

```
linkup/
├── server/                     Node + Express + Socket.IO backend (unchanged API)
│   ├── index.js                Wiring, static serving (client/dist), SPA fallback
│   ├── config.js               Paths/limits; serves client/dist when built
│   ├── db.js                   node:sqlite schema + query helpers
│   ├── auth.js                 bcrypt, JWT, requireAuth, public-ID generator
│   ├── realtime.js             Socket.IO: messaging, receipts, typing, presence, calls
│   └── routes/                 REST API (auth, users, friends, conversations, uploads, search)
├── client/                     React + Vite frontend
│   ├── vite.config.js          Dev proxy for /api, /socket.io, /uploads
│   └── src/
│       ├── main.jsx            Entry (theme + BrowserRouter)
│       ├── App.jsx             Routes, auth guards, boot, global hosts
│       ├── store.js            Zustand store (mirrors the server's realtime model)
│       ├── lib/                api, socket, call (WebRTC), theme, icons, emoji, utils
│       ├── components/         Avatar, Toaster, Modal, Menu, Lightbox, ProfileSheet, CallLayer…
│       └── pages/              Landing, Login, Register, Onboarding, AppShell
│           └── app/            Sidebar, ChatView, Composer, Message, Friends, Profile, Settings, Notifications
├── public/                     Legacy vanilla build (fallback only)
├── data/                       SQLite DB + uploaded media (created at runtime)
└── render.yaml                 One-service deploy blueprint
```

**State** lives in a Zustand store that the Socket.IO client keeps in sync with
server events (`message:new`, `receipt:update`, `typing`, `presence:update`,
`friend:accepted`, `notification:new`, and the `call:*` signaling family).

**Auth** — login/register returns a JWT stored in `localStorage`, sent as
`Authorization: Bearer` on every request and in the Socket.IO handshake. A 401
auto-logs-out the client.

---

## Notes & limitations

- **Calls** use public STUN servers (great on the same machine / most LANs).
  Crossing strict NATs in production needs a **TURN** server — add it to
  `ICE_SERVERS` in `client/src/lib/call.js`.
- Designed for **direct messages**; the schema models conversations generically,
  leaving room for group chats.
- Single-node by design (SQLite + in-process Socket.IO). Scaling out means
  Postgres + a Socket.IO Redis adapter + object storage for uploads — the code is
  organized to make those swaps localized.

---

Made for people who'd rather be talking. 💬
