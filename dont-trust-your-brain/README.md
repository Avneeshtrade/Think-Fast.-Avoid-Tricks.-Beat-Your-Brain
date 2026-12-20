# Don't Trust Your Brain

> **Think Fast. Avoid Tricks. Beat Your Brain.**

A brain-teaser game with a **React + TypeScript + Vite + Phaser 3** frontend and a **Node.js 26 + Fastify + PostgreSQL** backend.

- Questions live in **PostgreSQL**. The backend picks each round and **checks every answer**, so the answer key never reaches the browser.
- **Accounts**: email + password sign-up, or **Sign in with Google**. Sessions use **JWT** access tokens plus rotating refresh tokens.
- **Admins** can generate new questions with **Google Gemini (free tier)**, review them, edit them and publish them.


> **Folder layout:** the backend now lives in a sibling folder, `gameplay2/server`, next to this frontend folder.
> It has its own copy of `shared/` in `server/src/shared/`. If you change game rules, types, scoring or
> question validation, update **both** copies. Wherever this README says `cd server`, use `cd ../server`.

---

## Project layout

```
dont-trust-your-brain/
├── src/                React + Phaser frontend
│   ├── pages/          Home, Game, Result, HowToPlay, Settings, Auth, Leaderboard, Admin
│   ├── components/     GameCanvas, Header, ScoreBoard, Timer, QuestionCard, Modal,
│   │                   GoogleSignInButton, QuestionEditor, AchievementIcon
│   ├── game/           Phaser scenes (Boot, Menu, Play), drawn visuals, timer, config
│   ├── hooks/          useAuth (session), useGame (game + profile state)
│   └── services/       apiClient (backend calls), storageService (LocalStorage cache), audioService
├── shared/             Code used by BOTH frontend and backend: types, rules, scoring,
│                       question selection, achievements, question validation
├── server/             Node.js backend
│   ├── src/index.ts            entry point (runs migrations + seeds questions on start)
│   ├── src/app.ts              Fastify setup, JWT middleware, error handling
│   ├── src/routes/             auth, me, games, leaderboard, admin
│   ├── src/services/           users, questions, games, leaderboard, admin questions
│   ├── src/auth/               password hashing, JWT/refresh tokens, Google ID-token check
│   ├── src/ai/gemini.ts        Gemini API client (structured JSON output)
│   ├── src/data/questions.ts   the 113 starter questions (loaded into PostgreSQL)
│   └── src/db/                 migrations (SQL), migrate/seed/make-admin scripts
├── docker-compose.yml  optional PostgreSQL in Docker
└── index.html, vite.config.ts, package.json, tsconfig.json
```

---

## Setup

### 1. Requirements
- **Node.js 22.12 or newer** (24 recommended, 26 also works) — https://nodejs.org
- **PostgreSQL 13+**: install it locally, or run `docker compose up -d` from the project folder if you have Docker Desktop

### 2. Create the database
With a local PostgreSQL install:
```bash
psql -U postgres -c "CREATE DATABASE dtby;"
```
(Docker creates the `dtby` database for you.)

### 3. Configure the backend
```bash
cd server
copy .env.example .env        # Windows   (macOS/Linux: cp .env.example .env)
```
Edit `server/.env`. You need at least:
```
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/dtby
JWT_SECRET=<a long random string, 32+ characters>
ADMIN_EMAILS=you@example.com
```
To generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`

### 4. Install and run (two terminals)
```bash
# Terminal 1: backend (http://localhost:3001)
cd server
npm install
npm run dev
```
```bash
# Terminal 2: frontend (http://localhost:5173)
npm install
npm run dev
```
On start, the backend creates every table and loads the 113 starter questions. Open http://localhost:5173 and sign up.

In development, Vite forwards `/api` to the backend, so no CORS setup is needed.

---

## Accounts and authentication

| Item | Details |
| --- | --- |
| Email sign-up | Password of 8+ characters with at least one letter and one number, hashed with scrypt |
| Google sign-in | Google Identity Services button → the backend verifies Google's signed ID token (signature, audience, expiry, verified email) |
| Access token | JWT (HS256), 15 minutes, kept **in memory only** and sent as `Authorization: Bearer …` |
| Refresh token | Random 256-bit value in an **httpOnly, SameSite=Strict cookie**, stored hashed in the database, **rotated on every use**. Reusing an old one logs that user out everywhere |
| Account linking | Signing in with Google using the same email as an existing password account links the two |
| Rate limiting | Login, sign-up and Google sign-in are limited to 10 attempts per minute per IP |

### Enabling "Sign in with Google"
1. Go to https://console.cloud.google.com → **APIs & Services → Credentials**.
2. Click **Create credentials → OAuth client ID → Web application**.
3. Under **Authorized JavaScript origins**, add `http://localhost:5173` (plus your production URL later). No redirect URI is needed.
4. Put the client ID in `server/.env` as `GOOGLE_CLIENT_ID=…apps.googleusercontent.com` and restart the backend.

The button appears automatically. The frontend reads the client ID from `/api/auth/config`.

---

## Admin and AI question generation (Gemini)

### Become an admin
Either list your email in `ADMIN_EMAILS` in `server/.env` (you're promoted when you sign in), or run:
```bash
cd server
npm run make-admin -- you@example.com
```
Log out and back in. An **Admin** button then appears on the home screen.

### Turn on Gemini
1. Get a free API key at https://aistudio.google.com/app/apikey
2. Add it to `server/.env` as `GEMINI_API_KEY=…` and restart the backend.

Models offered by default: `gemini-3.5-flash-lite` (default), `gemini-3.8-flash`, `gemini-3.6-flash` and `gemini-3.1-flash-lite`. The older 2.5 models only work for accounts that used them before. Change the list with `GEMINI_MODEL` and `GEMINI_MODELS`. Free-tier quotas are limited; if you hit one, the Admin page tells you to wait a minute or switch models. On the free tier, Google may use prompts to improve its products. The prompts here only contain quiz topics, never player data.

### The admin page
- **Generate**: choose a category, a difficulty, how many questions (1–10), a model, and an optional topic (for example "space" or "cricket"). Gemini returns structured JSON. The server rejects anything invalid (wrong option count, answer not among the options, too long) and any duplicate of an existing question. Valid questions are saved as **pending drafts**.
- **Review**: edit drafts (text, options, correct answer, explanation, memorize content), then **Approve** to publish or **Delete** to discard. **Pending drafts are never served to players.**
- **All questions**: search and filter the whole bank, see how often each question was played and how many players got it right, switch questions on or off, edit them, or add one by hand.

AI generation covers the text categories: math, logic, memory, general knowledge, word puzzles and unexpected questions. Visual Observation and Optical Illusion questions are drawn by the game engine, so they are hand-made.

Admin edits to starter questions are kept even when the server re-seeds the bank.

---

## Game rules

- 10 questions per round, 4 options each, 7 seconds per question
- +100 per correct answer, plus +50 for every 3 correct in a row (a perfect round scores 1,150)
- Difficulty ramps up within each round (Easy / Medium / Hard setting)
- **Daily Challenge**: everyone gets the same questions on the same date
- 7 achievements, lifetime stats, an all-time leaderboard and a daily leaderboard
- Keyboard: `1–4` / `A–D` to answer, `Enter` to continue, `Esc` to pause

---

## API reference

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | — | Server and database status |
| `GET /api/auth/config` | — | Google client ID for the login screen |
| `POST /api/auth/signup` / `login` / `google` | — | Create a session (returns an access token and sets the refresh cookie) |
| `POST /api/auth/refresh` / `logout` | cookie | Rotate or revoke the session (needs the `X-Requested-With: dtby` header) |
| `GET /api/me` · `PATCH /api/me` · `PUT /api/me/settings` · `DELETE /api/me/progress` | JWT | Profile, display name, settings, reset progress |
| `POST /api/games` | JWT | Start a round → 10 questions **without answers** |
| `POST /api/games/:id/answers` | JWT | Submit one answer → verdict, correct answer, explanation, score |
| `POST /api/games/:id/complete` | JWT | Finish → result, stats, achievements, best score |
| `POST /api/games/:id/abandon` · `GET /api/games` · `GET /api/games/:id` | JWT | Quit a round, game history, game review |
| `GET /api/leaderboard?scope=all\|daily` | optional | Top 20, plus your own rank when signed in |
| `GET/POST/PUT/DELETE /api/admin/questions…` | admin | Manage the question bank |
| `POST /api/admin/questions/generate` | admin | Generate drafts with Gemini |

## Database

The schema is in `server/src/db/migrations/`. Tables:
- `users`, `refresh_tokens`
- `user_settings`, `user_stats`, `user_achievements`, `daily_challenges`
- `questions`, which includes the source (seed / AI / manual) and review status
- `game_sessions` and `game_answers`: every answer of every round is stored

| Command (in `server/`) | What it does |
| --- | --- |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Reload the starter questions |
| `npm run make-admin -- <email>` | Grant the admin role |
| `DB_AUTO_SETUP=false` (in `.env`) | Stop migrations and seeding from running automatically on start |

## Production

1. `npm run build` in the project folder, which creates `dist/`.
2. In `server/.env`, set:
   - `NODE_ENV=production`
   - a strong `JWT_SECRET`
   - `SERVE_FRONTEND=true`, so the backend also serves `dist/`, giving one server on one origin
   - `CORS_ORIGIN`, only if the frontend is hosted elsewhere
3. `cd server && npm start`. Put it behind HTTPS: the refresh cookie is `Secure` in production.

LocalStorage keeps a cached copy of settings and stats (`dtby_settings`, `dtby_player_stats` and so on), so the home screen loads instantly. The backend is the source of truth.

---

## Publishing on CrazyGames

The game has a dedicated **CrazyGames build** that follows the CrazyGames account-integration rules:

| CrazyGames rule | How the game handles it |
|---|---|
| Guests can play | Anyone can start a round without logging in. Guest progress (best score, stats, achievements, daily record) is saved on the device. |
| No standalone username/avatar | Name and avatar come from the CrazyGames account and are refreshed on every login. No name editing in the CrazyGames build. |
| No extra login flows | Email/password and Google sign-in are not shown. The only login is **Login with CrazyGames**: a small button in the top-right corner that opens the SDK's auth prompt. It never opens by itself and never blocks play. |
| No in-game logout | No logout button in the CrazyGames build. Logging out on CrazyGames reloads the page. |
| Check the current user at every start | On every load the game calls `getUserToken()`. The server verifies the token (RS256, CrazyGames public key, `gameId` check) and finds or creates the account by the unique CrazyGames `userId`. |
| Detect login during play | An auth listener switches a guest to their account right away. A round started as a guest and finished after logging in is saved to the account. |
| Shared devices | No refresh cookie for CrazyGames sessions, and guest progress is stored apart from account data, so people sharing a device never see each other's progress. |
| Progress save | Logged-in players: your backend, linked to the CrazyGames userId. Guests: local storage. |

It also calls the SDK's `loadingStart/loadingStop` and `gameplayStart/gameplayStop` events.

### Steps

1. **Server** (your already-deployed backend): update the code and restart it. Migration `003_crazygames_and_guests.sql` runs automatically on start (unless `DB_AUTO_SETUP=false`; then run `npm run db:migrate`). Add to `server/.env`:
   ```
   CRAZYGAMES_GAME_ID=<your CrazyGames game id>
   ALLOW_GUEST_PLAY=true
   ALLOW_CRAZYGAMES_ORIGINS=true
   ```
   `ALLOW_CRAZYGAMES_ORIGINS` lets the game files hosted on `*.crazygames.com` call your API.
2. **Frontend**: in `.env.crazygames`, set `VITE_API_URL` to your server's public URL (https).
3. Build: `npm run build:crazygames` → output in `dist-crazygames/`.
4. Zip the **contents** of `dist-crazygames/` (with `index.html` at the top level) and upload it in the CrazyGames developer portal. Test it there with their preview/QA tool: logged out, logging in mid-game, and a second account.

`npm run build` still produces your normal website with email/password and Google login. Guests can now play there too (set `ALLOW_GUEST_PLAY=false` on the server to require login again).

**Local testing:** on `localhost` the SDK returns a demo token that cannot be verified. To test the login flow locally, set `CRAZYGAMES_INSECURE_DEV_TOKENS=true` in a *development* server's `.env` (it is ignored in production), and run `npx vite --mode crazygames`.
