# Repository Audit — `Data-Driven-Portfolio`

> **Scope:** Full read-only audit of `thesiddharthagupta/Data-Driven-Portfolio` as of current HEAD. No code was modified during this audit.

---

## 1. File Map

### Public Frontend
| File | Purpose |
| :--- | :--- |
| `index.html` | Main single-page portfolio entry point (Hero, Selected Work, About, Skills, Experience/Education/Achievements, Contact form, Footer, Cover Letter modal). Loads Supabase SDK, `config.js`, `supabase-init.js`, EmailJS SDK, `data.js`, `thumbnail-service.js`, and `script.js`. |
| `my-projects.html` | Dedicated archive page displaying all non-hidden projects from Supabase with live client-side search (`/` shortcut). |
| `style.css` | Editorial dark/light design system, typography (`Outfit`, `Inter`, `JetBrains Mono`), hero entrance/parallax animations, scroll-reveal styles, responsive breakpoints, and `prefers-reduced-motion` rules. |
| `script.js` | Public portfolio renderer: reads `portfolio_data` and `projects` from Supabase, fetches live GitHub stats, handles hero parallax, scroll reveals, theme toggle, cover letter modal, and EmailJS + Supabase contact form submission. |
| `data.js` | Data access layer (`DEFAULT_DATA` fallback, `getData()`, `saveData()`, `deepMerge()`, `hardReset()`, `exportPortfolioData()`, `importData()`). |
| `config.js` | Frontend Supabase configuration (`CONFIG.SUPABASE_URL` and `CONFIG.SUPABASE_ANON_KEY`). |
| `supabase-init.js` | Initializes global `_supabase` client using `sessionStorage` for auth persistence and exposes `getSupabase()`. |
| `thumbnail-service.js` | Canvas-based project thumbnail generator (`generateThumbnail`, `resolveThumbnail`, `bulkGenerateThumbnails`) that draws a code-snippet card and persists a base64 WebP data URL to `projects.thumbnail`. |

### Admin Panel (`/admin`)
| File | Purpose |
| :--- | :--- |
| `admin/index.html` | Admin SPA dashboard UI with Supabase email/password login, 16 sidebar sections, Cropper.js modal, project edit modal, and reset confirmation modal. |
| `admin.js` | Admin controller: auth session management, 15-minute inactivity logout, CRUD for `portfolio_data` and `projects`, Storage uploads (`portfolio-assets`), GitHub sync trigger (server-first with client fallback), contact message inbox, activity logging with snapshot undo/revert, and bulk thumbnail generation. |
| `admin.css` | Stylesheet for the admin login screen and dashboard. |
| `github-sync.js` | Client-side GitHub REST API sync runner (`fetchAllRepos`, `detectTechStack`, `fetchRepoLanguages`, `runGitHubSync`, `getSyncStatus`, `saveSyncStatus`) used by `admin.js`. |

### Backend & Database (`/server`)
| File | Purpose |
| :--- | :--- |
| `server/index.js` | Express 5 server (default port `3001`) serving static files, blocking sensitive paths (`.env`, `package.json`, `migration.sql`, `/server/`, `/.git/`), mounting `/api`, and running a `node-cron` GitHub sync every 10 minutes. |
| `server/routes.js` | Authenticated Express API routes (`/api/sync-status`, `/api/sync-now`, `/api/projects`, `PATCH /api/projects/:id`, `DELETE /api/projects/:id`) using `SUPABASE_SERVICE_ROLE_KEY` and validating bearer JWTs via `supabase.auth.getUser(token)`. |
| `server/githubSync.js` | Server-side `GitHubSyncService` class using `axios` + `GITHUB_TOKEN` + `SUPABASE_SERVICE_ROLE_KEY` to upsert repositories into `projects` and update `sync_status`. |
| `server/migration.sql` | Idempotent Postgres schema & RLS setup for `projects`, `sync_status`, `portfolio_data`, `admin_logs`, and `contact_messages`. |

### Assets, Config & Legacy/Unused Files
| File | Purpose |
| :--- | :--- |
| `assets/hero-keyboard.jpg` | Close-up dark mechanical keyboard photograph used in the hero background. |
| `assets/neural-earth-hero.png` | Legacy hero artwork (currently unused by `index.html`). |
| `neural-grid.js` | Legacy full-page 2D canvas particle/globe background (currently unused; no longer initialized in `script.js`). |
| `components/background/DigitalEarth/*` | Modularized legacy 3D globe canvas files (`AnimationLoop.js`, `GlobeCanvas.js`, `GlobeConfig.js`, `GlobeConnections.js`, `GlobeMath.js`, `GlobeNodes.js`, `GlobeRenderer.js`, `MouseController.js`, `Projection.js`, `index.js`) — currently unused by any HTML page. |
| `package.json` / `package-lock.json` | Node dependencies (`@supabase/supabase-js`, `axios`, `cors`, `dotenv`, `express`, `lodash`, `node-cron`). |
| `.env` / `.env.example` / `.gitignore` | Environment variables (`GITHUB_TOKEN`, `GITHUB_USERNAME`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `PORT`, `NODE_ENV`) and git ignore rules. |
| `README.md` | Project documentation. |

---

## 2. Data Flow

| Content | Source | Details & Fallback Behavior |
| :--- | :--- | :--- |
| **Hero headline, section kickers, nav structure** | Hardcoded (`index.html`, `my-projects.html`) | Static HTML structure; `#hero-name`, `#hero-tagline`, and `#typewriter` are hydrated from Supabase `portfolio_data`. |
| **Profile, Bio, Skills, Education, Experience, Achievements, Socials, Footer, Resume URL** | Supabase (`portfolio_data.content` JSONB) | Fetched via `getData()` in `data.js`. Deep-merged over `DEFAULT_DATA`. If Supabase fails or returns no rows, falls back to `DEFAULT_DATA` in `data.js`. |
| **Projects (Featured & Archive)** | Supabase (`projects` table) | `script.js` queries `projects` where `display_order != -1`, ordered by `is_featured DESC, updated_at DESC`, and renders the top 3. `my-projects.html` renders all matching rows. Falls back to `DEFAULT_DATA.projects` if Supabase fails or returns 0 rows. |
| **Project Thumbnails** | Supabase (`projects.thumbnail`) or Client Canvas | If `projects.thumbnail` is empty, `resolveThumbnail()` in `thumbnail-service.js` generates a `data:image/webp` canvas image and attempts an anonymous `UPDATE` on `projects` (blocked by RLS for public visitors, succeeds when logged in as admin). |
| **Live GitHub Stats Bar** | GitHub REST API + 3rd-party API | `fetchGitHubStats()` in `script.js` calls GitHub `/users/{user}`, `github-contributions-api.jogruber.de/v4/{user}?y=last`, and GitHub `/users/{user}/repos?per_page=100&type=public`. Cached in `sessionStorage` (`gh_stats_cache`) for 15 minutes. Falls back to `data.stats` (`DEFAULT_DATA.stats`) on failure. |
| **Contact Messages** | Supabase (`contact_messages`) + EmailJS | Public form in `script.js` inserts into `contact_messages`, then sends an email via EmailJS (`service_j0wbcon`, `template_kpujbj8`, public key `y37YuRFS_RbmnQlRz`). |
| **Uploaded Media (Avatar, Resume PDF, Achievement Photos, Project Thumbnails)** | Supabase Storage (`portfolio-assets` bucket) | Uploaded via `admin.js` `uploadFile()` and referenced by public URL inside `portfolio_data` or `projects`. |

---

## 3. Supabase Schema & RLS Policies (Inferred from `server/migration.sql` & Queries)

### `projects`
- **Columns in `migration.sql`**: `id` (`UUID PK`), `github_id` (`BIGINT UNIQUE NOT NULL`), `title` (`TEXT NOT NULL`), `description` (`TEXT`), `tech_stack` (`TEXT[]`), `github_url` (`TEXT`), `homepage_url` (`TEXT`), `readme_url` (`TEXT`), `languages` (`TEXT[]`), `stars` (`INTEGER`), `forks` (`INTEGER`), `display_order` (`INTEGER`), `updated_at` (`TIMESTAMPTZ`), `is_featured` (`BOOLEAN`), `gradient` (`TEXT`), `is_pinned` (`BOOLEAN`), `is_hidden` (`BOOLEAN`), `manual_override` (`BOOLEAN`), `created_at` (`TIMESTAMPTZ`), `thumbnail` (`TEXT`), `link` (`TEXT`).
- **Columns queried/written in JS but MISSING from `migration.sql`**: `language` (`TEXT`), `is_github` (`BOOLEAN`) — written by `github-sync.js` and read by `script.js` / `my-projects.html`.
- **RLS**:
  - `projects_public_read`: `FOR SELECT USING (true)`
  - `projects_auth_all`: `FOR ALL USING (auth.role() = 'authenticated')`

### `portfolio_data`
- **Columns**: `id` (`INTEGER PK DEFAULT 1`), `content` (`JSONB NOT NULL`), `updated_at` (`TIMESTAMPTZ`).
- **RLS**:
  - `portfolio_data_select_public`: `FOR SELECT USING (true)`
  - `portfolio_data_update_admin`: `FOR UPDATE USING (auth.role() = 'authenticated')`
  - `portfolio_data_insert_admin`: `FOR INSERT WITH CHECK (auth.role() = 'authenticated')`
  - **Gap**: No `DELETE` policy exists, so `hardReset()` in `data.js` will fail under RLS.

### `sync_status`
- **Columns**: `id` (`INTEGER PK DEFAULT 1`), `last_sync` (`TIMESTAMPTZ`), `status` (`TEXT`), `error_message` (`TEXT`).
- **RLS**:
  - `syncstatus_public_read`: `FOR SELECT USING (true)`
  - `syncstatus_auth_all`: `FOR ALL USING (auth.role() = 'authenticated')`

### `admin_logs`
- **Columns**: `id` (`UUID PK`), `action` (`TEXT NOT NULL`), `details` (`JSONB`), `created_at` (`TIMESTAMPTZ`).
- **RLS**:
  - `admin_logs_auth_all`: `FOR ALL USING (auth.role() = 'authenticated')`

### `contact_messages`
- **Columns**: `id` (`UUID PK`), `name` (`TEXT NOT NULL`), `email` (`TEXT NOT NULL`), `message` (`TEXT NOT NULL`), `created_at` (`TIMESTAMPTZ`).
- **RLS**:
  - `contact_insert_public`: `FOR INSERT WITH CHECK (true)`
  - `contact_read_auth`: `FOR SELECT USING (auth.role() = 'authenticated')`
  - **Gap**: No `DELETE` policy exists, so `deleteMessage()` in `admin.js` will fail under RLS.

### Storage
- Bucket `portfolio-assets` (public read URLs via `getPublicUrl()`, authenticated uploads from `admin.js`).

---

## 4. How GitHub Sync & Stats Work Today (and Why They Fail)

### A. Why `"GitHub API unavailable"` / `"Some live stats unavailable — using cached data"` Appears
In `script.js`, `fetchGitHubStats(username)` runs on every public page load (unless `gh_stats_cache` in `sessionStorage` is < 15 minutes old) and performs **3 unauthenticated client-side requests**:
1. `GET https://api.github.com/users/{username}`
2. `GET https://github-contributions-api.jogruber.de/v4/{username}?y=last` (8-second `AbortSignal.timeout`)
3. `GET https://api.github.com/users/{username}/repos?per_page=100&type=public`

In `applyGitHubStats(stats)`, if **any** of `repos`, `contributions`, or `languages` is `null`, `anyFailed` is set to `true` and `#stats-error` becomes visible. Common failure causes:
- **Unauthenticated GitHub IP Rate Limit (60 requests/hour)**: Shared IPs, mobile carriers, or repeated refreshes exhaust the 60 req/hr limit across `/users/{user}` and `/repos`.
- **Third-Party Contributions API Instability**: `github-contributions-api.jogruber.de` frequently times out (> 8s), returns 5xx, or blocks requests, turning `contributions` to `null` and triggering the error banner even when GitHub itself succeeded.

### B. How Repository Sync Works & Where It Fails
There are **two separate sync implementations** with diverging schemas:
1. **Server-Side (`server/githubSync.js`)**: Runs via `node-cron` every 10 minutes and `POST /api/sync-now`. Uses `GITHUB_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY`.
   - **Failure on Cloudflare Pages**: Static deployments have no Express server, so `POST /api/sync-now` in `admin.js` fails and falls back to client-side sync.
   - **Field Mismatch**: Writes `is_pinned`, `is_hidden`, and `homepage_url`, whereas `script.js` and `my-projects.html` query `is_featured`, `display_order != -1`, and `link`! It also omits `language` and `is_github`.
2. **Client-Side (`github-sync.js`)**: Called by `admin.js` when server sync is unavailable **and** automatically on every `showDashboard()` load if `gh_sync_username` is in `localStorage`.
   - **Auto-Sync Bug (`admin.js:49-60`)**: `showDashboard()` calls `setGitHubCredentials(savedUser, '')` with an **empty token** before `loadDashboard()` reads `gh_sync_token`, then immediately invokes `runGitHubSync()`. Every admin login/refresh fires dozens of unauthenticated GitHub requests (`/repos`, `/languages`, `/contents`), hitting the 60 req/hr rate limit.
   - **Schema Mismatch**: Writes `language` and `is_github`, which do not exist in `server/migration.sql`.

---

## 5. Admin Panel Capabilities & Gaps

### Capabilities
- Supabase Auth login + 15-minute inactivity auto-logout.
- Full editing of `portfolio_data` (General, Profile/Cropper.js photo/hide/restore, Resume PDF upload or URL, About, Education, Experience, Achievements + photos, Skills, Contact, Socials, Footer).
- Project management: GitHub sync trigger, manual project creation, edit modal (title, description, live link, thumbnail upload), pin/unpin (`is_featured`), hide/unhide (`display_order = -1`), delete, and bulk canvas thumbnail generation.
- Visitor messages viewer & delete (`contact_messages`).
- Activity log (`admin_logs`) storing full `portfolio_data` JSON snapshots with one-click Undo/Revert.
- Data export/import JSON, hard reset, and admin password update.

### Gaps
1. **Broken Project Filter (`admin.js:703-717`)**: `filterProjects('hidden')` checks `card.style.opacity === '0.5'`, but `loadProjects()` sets `opacity:0.6;`. Also relies on implicit global `event.target`.
2. **Plaintext PAT in `localStorage`**: `admin.js` stores `gh_sync_token` in `localStorage`, exposing a GitHub Personal Access Token to any XSS or browser extension.
3. **Database Bloat from Thumbnails**: `bulkGenerateThumbnails()` stores base64 `data:image/webp` strings in `projects.thumbnail` rather than uploading to Supabase Storage.
4. **Missing RLS `DELETE` Policies**: Deleting messages (`contact_messages`) and `hardReset()` (`portfolio_data`) lack `DELETE` policies in `migration.sql`.

---

## 6. Bugs, Security Issues & Performance Problems

### Security Issues
1. **Stored/DOM XSS via `innerHTML` (High)**:
   - `my-projects.html` (`renderProjects`) injects `project.title`, `project.description`, `project.link`, `project.github_url`, `mainLang`, and `tech_stack` directly into `innerHTML` **without HTML escaping**.
   - `script.js` (`renderPortfolio`) escapes text fields, but injects `cert.image`, `thumbnail`, and `liveLink` without validating URL schemes (`javascript:` URLs in `href` or `window.open('${escapeHTML(liveLink)}')`).
   - `admin.js` injects `edu.*`, `exp.*`, `skill.*`, `proj.github_url`, `proj.tech_stack`, and `log.details` into `innerHTML` without escaping, and embeds raw JSON inside inline `onclick='openProjectEditModal(${projJson})'` attributes.
2. **Overly Broad Admin RLS Policies (High)**:
   - `migration.sql` uses `auth.role() = 'authenticated'` for write access on `projects`, `portfolio_data`, `sync_status`, `admin_logs`, and read access on `contact_messages`. If Supabase user signups are not disabled, any newly registered user gains full admin write/read access.
3. **Exposed GitHub Token in `localStorage` (Medium)**:
   - `gh_sync_token` is persisted in `localStorage` in `admin.js`.
4. **Unprotected Public `contact_messages` Insert (Low/Medium)**:
   - `contact_insert_public` allows unlimited anonymous inserts with no CAPTCHA, honeypot, or rate limit.
5. **Key Hygiene**:
   - `config.js` contains only `SUPABASE_URL` and `SUPABASE_ANON_KEY` (appropriate for frontend, provided RLS is tightened). `.env` is gitignored, and `server/index.js` blocks `.env` from static serving.

### Bugs
1. `data.js` `getData()` calls `saveData(DEFAULT_DATA)` when `portfolio_data` is empty—even for unauthenticated public visitors, causing a guaranteed RLS 401/403 error.
2. `server/githubSync.js` vs `github-sync.js` vs `script.js` field mismatch (`is_pinned`/`is_hidden` vs `is_featured`/`display_order`, `homepage_url` vs `link`, missing `language`/`is_github` in `migration.sql`).
3. `admin.js` `showDashboard()` auto-runs `runGitHubSync()` with an empty token before `loadDashboard()` loads `gh_sync_token`.
4. `admin.js` `filterProjects()` checks `opacity === '0.5'` instead of `'0.6'` and uses implicit global `event`.
5. `script.js` `renderPortfolio()` binds `#contact-email-display`, which works, while `#about-email-meta` falls back to `about.email` (may be empty if not set in `DEFAULT_DATA.about`).

### Performance Problems
1. **Render-Blocking Head Scripts**: `index.html` and `my-projects.html` load Supabase SDK, `config.js`, `supabase-init.js`, and EmailJS SDK synchronously in `<head>` without `defer`.
2. **Base64 Thumbnails in Postgres**: `thumbnail-service.js` stores `data:image/webp` strings in `projects.thumbnail`, inflating `SELECT * FROM projects` network payloads.
3. **Unused Legacy Assets**: `neural-grid.js` (526 lines), `components/background/DigitalEarth/*` (10 files), and `assets/neural-earth-hero.png` remain in the repository.
4. **Unauthenticated Client GitHub Fan-Out**: `fetchGitHubStats()` makes 3 external HTTP requests on first visit per session.

---

## 7. Prioritized Fix List

### Critical (Do First)
1. **Eliminate XSS Vectors**:
   - Add `escapeHTML()` to all template interpolations in `my-projects.html` and `admin.js`.
   - Validate all external URLs (`link`, `github_url`, `cert.link`, `socials.*`) with a `safeUrl()` helper allowing only `http:` / `https:` / `mailto:`.
   - Replace inline `onclick='openProjectEditModal(${projJson})'` in `admin.js` with `data-project-id` event delegation.
2. **Harden Supabase Schema & RLS (`server/migration.sql`, additive & idempotent)**:
   - Add `IF NOT EXISTS` columns `language TEXT` and `is_github BOOLEAN DEFAULT false` to `projects`.
   - Add `DELETE` RLS policies for `contact_messages` and `portfolio_data`.
   - Restrict admin RLS policies to your specific admin user (`auth.uid() = '<ADMIN_UUID>'` or `auth.jwt() ->> 'email' = '<ADMIN_EMAIL>'`) and disable public signups in Supabase Auth.
3. **Remove GitHub PAT from `localStorage`**:
   - Move GitHub sync to a Supabase Edge Function or a scheduled GitHub Actions workflow using `GITHUB_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` in secrets.

### Important
4. **Unify Sync & Query Columns**:
   - Align `server/githubSync.js`, `github-sync.js`, `script.js`, and `my-projects.html` on one canonical set of columns (`is_featured`, `display_order`, `link`, `language`).
5. **Fix `admin.js` Auto-Sync & Filter Bugs**:
   - Remove automatic `runGitHubSync()` on `showDashboard()` (or load token first and make sync manual).
   - Fix `filterProjects()` opacity check (`0.6` or a `data-hidden="true"` attribute) and pass `(type, btn)` explicitly instead of relying on `event.target`.
6. **Prevent Unauthenticated `saveData()` in `data.js`**:
   - Only seed `DEFAULT_DATA` in `getData()` if the user has an active authenticated session; otherwise return `DEFAULT_DATA` in memory.

### Nice-to-Have
7. **Eliminate `"GitHub API unavailable"` Banner**:
   - Cache GitHub stats (repos, languages, contributions) in `portfolio_data` or `sync_status` via a scheduled GitHub Action / Edge Function so public visitors never hit GitHub/third-party rate limits.
8. **Optimize Assets & Scripts**:
   - Add `defer` to `<head>` scripts (`supabase-js`, `emailjs`, `config.js`, `supabase-init.js`).
   - Upload generated project thumbnails to Supabase Storage (`portfolio-assets`) instead of storing base64 in Postgres `projects.thumbnail`.
   - Archive or remove unused `neural-grid.js`, `components/background/DigitalEarth/`, and `assets/neural-earth-hero.png`.
