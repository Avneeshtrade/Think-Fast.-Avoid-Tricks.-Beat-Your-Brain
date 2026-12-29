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
- **Fill all categories**: one button tops up every Gemini category to the number of questions per difficulty you choose. It paces itself, waits when the Gemini limit is hit, and continues where it stopped if you press it again. Keep the Admin page open while it runs.
- **Generate**: choose a category, a difficulty, how many questions (up to 1,000 per run, sent to Gemini in batches of 10), a model, and an optional topic (for example "space" or "cricket"). Gemini returns structured JSON. The server rejects anything invalid (wrong option count, answer not among the options, too long) and any duplicate of an existing question. Valid questions are saved as **pending drafts**.
- **Generate for exams & subjects**: choose a type, one exam or subject, or all of them, and how many questions each should have. Drafts are saved in the database. In **Review**, choose the category *Exams & Subjects* and then an exam to approve its drafts together.
- **Review**: edit drafts (text, options, correct answer, explanation, memorize content), then **Approve** to publish or **Delete** to discard. **Approve all** publishes every draft at once, or every draft in the chosen category. **Pending drafts are never served to players.**
- **Settings**: change the seconds to answer a question and the seconds to memorize. Saved in the database and used by every new game at once, with no restart or redeploy. Saved values replace `QUESTION_SECONDS` and `MEMORIZE_SECONDS` from `.env`.
- **Users**: search accounts, **Block** or **Unblock** them, or **Delete** them. Blocking signs the player out at once, stops them logging in and hides them from the leaderboard; their data is kept. Deleting erases the account and all its games. By default it also stops that email and Google account from registering again (undo this under *Deleted and blocked*). You cannot block or delete yourself or another admin.
- **All questions**: search and filter the whole bank, see how often each question was played and how many players got it right, switch questions on or off, edit them, or add one by hand.

AI generation covers the text categories: math, logic, memory, general knowledge, word puzzles, unexpected questions, science, history, geography, sports, technology, movies & music, animals & nature, and food & cooking. The last eight start empty. Visual Observation and Optical Illusion questions are drawn by the game engine, so they are hand-made.

Admin edits to starter questions are kept even when the server re-seeds the bank.

---

## Game rules

- 10 questions per round, 4 options each, 15 seconds per question by default (admins can change it)
- +100 per correct answer, plus +50 for every 3 correct in a row (a perfect round scores 1,150)
- Difficulty ramps up within each round (Easy / Medium / Hard setting)
- **Categories**: before a classic round, players choose one, several or all categories. A category is offered once it has 10 active questions. The choice is remembered in the browser
- **No repeats**: a player never gets the same question twice, even after *Reset progress*. When too few unseen questions are left, the server asks Gemini for more (needs `GEMINI_API_KEY`) and prepares the next round in the background. These questions are validated and checked for duplicates but **go live without admin review**. If none can be created, the player is asked to pick other categories or try again
- **Exam Practice**: players pick one of 369 exams and subjects (entrance, government, language, professional and school exams from around the world, plus 28 computer science subjects) and answer 10 questions with 60 seconds each. The result shows a readiness estimate (average of the last 5 tests, target 75%) and a score per section. These tests do not change stats, achievements or the leaderboard. Exam questions are **only served after an admin approved them**: an exam shows as *Coming soon* until it has 10 approved questions, and a player who has had them all is asked to choose another exam
- **Daily Challenge**: everyone gets the same questions on the same date (category choice does not apply). A question the player already had is swapped for an unseen one
- 7 achievements, lifetime stats, an all-time leaderboard and a daily leaderboard
- Keyboard: `1–4` / `A–D` to answer, `Enter` to continue, `Esc` to pause

---

## Adding an exam or subject

Add one line to `shared/exams.ts` in **both** copies: `id | short name | full name | country | section; section; …`. The picker, the Admin page and the server all read that list. Never change or reuse an id, because questions and results are stored under it. Timing and the readiness target are in `EXAM_RULES` in the same file.

---

## API reference

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | — | Server and database status |
| `GET /api/auth/config` | — | Google client ID for the login screen |
| `POST /api/auth/signup` / `login` / `google` | — | Create a session (returns an access token and sets the refresh cookie) |
| `POST /api/auth/refresh` / `logout` | cookie | Rotate or revoke the session (needs the `X-Requested-With: dtby` header) |
| `GET /api/me` · `PATCH /api/me` · `PUT /api/me/settings` · `DELETE /api/me/progress` | JWT | Profile, display name, settings, reset progress |
| `GET /api/games/categories` | JWT | Categories players can pick |
| `GET /api/games/exams` | JWT | Ids of the exams with at least 10 approved questions |
| `POST /api/games` | JWT | Start a round → 10 questions **without answers**. Optional `categories` array limits a classic round. `mode: "exam"` needs an `examId` |
| `POST /api/games/:id/answers` | JWT | Submit one answer → verdict, correct answer, explanation, score |
| `POST /api/games/:id/complete` | JWT | Finish → result, stats, achievements, best score |
| `POST /api/games/:id/abandon` · `GET /api/games` · `GET /api/games/:id` | JWT | Quit a round, game history, game review |
| `GET /api/leaderboard?scope=all\|daily` | optional | Top 20, plus your own rank when signed in |
| `GET /api/admin/users` · `POST /api/admin/users/:id/blocked` · `DELETE /api/admin/users/:id?blockLogin=true\|false` | admin | List, block or unblock, delete users |
| `GET /api/admin/blocked-logins` · `DELETE /api/admin/blocked-logins/:id` | admin | Emails of deleted users that may not register; allow one again |
| `GET/PUT /api/admin/settings` | admin | Read or change the question timing |
| `GET/POST/PUT/DELETE /api/admin/questions…` | admin | Manage the question bank |
| `POST /api/admin/questions/approve-all` | admin | Publish all drafts (optional `category`, `examId`) |
| `POST /api/admin/questions/generate` | admin | Generate drafts with Gemini. For exams: `category: "exam"` and an `examId` |

## Database

The schema is in `server/src/db/migrations/`. Tables:
- `users`, `refresh_tokens`, `blocked_logins`
- `user_settings`, `user_stats`, `user_achievements`, `daily_challenges`
- `user_seen_questions` (every question each player has been given) and `daily_sets` (each day's shared questions)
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

## Website pages and Google AdSense

`npm run build` also creates `about.html`, `contact.html`, `privacy.html`, `terms.html`, `guides.html` and the guide articles, plus `robots.txt`, `sitemap.xml` and `ads.txt`. Edit the text in `site/pages/`; add a page in `site/pages.ts`.

All settings are in `site.config.json`. Rebuild and redeploy after changing it.

| Setting | Value |
| --- | --- |
| `siteUrl` | Your live address, for example `https://www.example.com` |
| `ownerName`, `contactEmail` | Shown publicly on the About, Contact, Privacy and Terms pages |
| `adsense.publisherId` | `pub-` and 16 digits. Adds the ownership tag to every page, creates `ads.txt`, and loads the AdSense script on the guide pages only |
| `adsense.articleSlot` | Number of the display ad unit for guide pages |
| `adsense.resultSlot` | Optional: number of the ad unit below the results screen |

1. Fill in `siteUrl`, `ownerName` and `contactEmail`, build and deploy on your own domain with HTTPS.
2. Sign up at https://adsense.google.com, add the site, put your publisher ID in `publisherId`, then build and deploy again.
3. In AdSense, verify ownership (choose the meta tag or ads.txt method) and request a review.
4. In AdSense, open **Privacy & messaging** and publish the European regulations message.
5. After approval, create display ad units, fill in the slot numbers, then build and deploy.

### Staying within the AdSense Programme policies

- **Where ads may go:** guide pages and, if `resultSlot` is set, below the results. The script is deliberately not in `index.html`, which also holds the login, menu, admin and game screens. Do not add it there.
- **Keep Auto ads off.** The results ad loads the script inside the game app, so with Auto ads on, ads could then appear over the next round.
- **Never click your own ads**, ask others to click them, or reward anyone for viewing them. Do not buy traffic from paid-to-click or autosurf sites.
- **Label ads only** "Advertisements" or "Sponsored Links", and keep them away from buttons, menus and the game.
- **Consent:** publish the European regulations message in *Privacy & messaging* before showing ads. The privacy policy promises it.
- **Privacy policy:** update `site/pages/privacy.html` whenever you add an ad network, analytics or anything else that collects data.

LocalStorage keeps a cached copy of settings and stats (`dtby_settings`, `dtby_player_stats` and so on), so the home screen loads instantly. The backend is the source of truth.
