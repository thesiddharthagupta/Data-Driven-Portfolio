# Phase 3 Plan: Server-Side GitHub Sync via GitHub Actions + Supabase

## Assumptions
- The production site is deployed as a static site on Cloudflare Pages; no persistent Express server (`server/index.js`) runs in production.
- Public visitors must never trigger calls to `api.github.com` or `github-contributions-api.jogruber.de`.
- `public.is_admin()` and `public.admins` from `server/migration_security.sql` are already applied.
- Existing `projects`, `settings`, and `portfolio_data` tables and public design remain intact.

---

## 1. Existing Sync Paths & Consolidation Decision

| Existing Path | Location | Current Behavior | Phase 3 Disposition |
| :--- | :--- | :--- | :--- |
| **Client-side repo sync** | `github-sync.js` + `admin.js` (`triggerSync` fallback, `showDashboard` auto-sync) | Calls `api.github.com` from the browser without a token (after PAT removal), hits 60 req/hr rate limits, writes `projects` directly from browser. | **Remove** after Phase 3 verification. |
| **Express server sync** | `server/githubSync.js`, `server/routes.js`, `server/index.js` (`node-cron`) | Polls GitHub every 10 minutes via `axios` and serves `/api/sync-now`. Unused on Cloudflare Pages; diverges from Phase 2 `projects` columns (`is_pinned`, `is_hidden`, `homepage_url`). | **Remove** (or archive) after Phase 3 verification. |
| **Client-side stats fetch** | `script.js` (`fetchGitHubStats`, `applyGitHubStats`, `gh_stats_cache`) | Fires 3 unauthenticated requests (`api.github.com/users/...`, `github-contributions-api.jogruber.de`, `api.github.com/users/.../repos`) on page load; displays `"Some live stats unavailable — using cached data"` on any timeout/rate limit. | **Replace** with a single Supabase read from `github_stats`. |
| **Client-side canvas thumbnails** | `thumbnail-service.js` | Generates base64 WebP thumbnails in memory when `thumbnail_url` is missing. | **Keep as optional local fallback** for projects without `thumbnail_url`, with `persist = false` (no DB writes). |
| **GitHub Actions Scheduled Sync (NEW)** | `.github/workflows/github-sync.yml` + `scripts/sync-github.mjs` | Runs every 6 hours (`cron`) + `workflow_dispatch`, fetches repos & GraphQL contribution calendar using `GH_SYNC_TOKEN`, upserts `github_repos`, `github_stats`, and facts-only updates on `projects`. | **KEEP — Single Canonical Sync Path.** |

---

## 2. Target Architecture

1. **Scheduled GitHub Actions Workflow (`.github/workflows/github-sync.yml`)**:
   - Triggers on `schedule: - cron: '0 */6 * * *'` (every 6 hours) and `workflow_dispatch` (manual run from GitHub Actions UI).
   - Runs `node scripts/sync-github.mjs` (Node 20+, native `fetch` + `@supabase/supabase-js`).
2. **GitHub Actions Secrets (Zero Secrets in Repo or Browser)**:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (used only inside GitHub Actions; bypasses RLS for sync writes)
   - `GH_SYNC_TOKEN` (fine-grained PAT with minimum read-only scope: public repositories + `read:user` for GraphQL `contributionsCollection`)
3. **GitHub GraphQL + REST Data Fetch**:
   - Fetches public repositories (metadata, primary language, language byte breakdown, topics, stars, forks, `pushedAt`, `isFork`, `isArchived`) and `contributionsCollection.contributionCalendar` in a minimal set of GraphQL queries.
4. **Frontend Reads Only From Supabase**:
   - `index.html` / `script.js` reads `github_stats` (`id = 1`) and `projects` (`visible = true`) from Supabase via the anon key.
   - `my-projects.html` reads `projects` (`visible = true`) and optionally `github_repos` (for archive view).
   - Zero browser requests to `api.github.com` or `github-contributions-api.jogruber.de`.

---

## 3. Database Schema (`server/migration_phase3.sql`)

### `public.github_repos`
- `id` (`UUID PRIMARY KEY DEFAULT gen_random_uuid()`)
- `repo_id` (`BIGINT UNIQUE NOT NULL`)
- `name` (`TEXT NOT NULL`)
- `description` (`TEXT`)
- `html_url` (`TEXT NOT NULL`)
- `language` (`TEXT`)
- `languages` (`JSONB NOT NULL DEFAULT '{}'::jsonb`) — e.g. `{"Python": 12450, "C": 3200}`
- `stars` (`INTEGER NOT NULL DEFAULT 0`)
- `forks` (`INTEGER NOT NULL DEFAULT 0`)
- `topics` (`TEXT[] NOT NULL DEFAULT '{}'`)
- `pushed_at` (`TIMESTAMP WITH TIME ZONE`)
- `is_fork` (`BOOLEAN NOT NULL DEFAULT false`)
- `is_archived` (`BOOLEAN NOT NULL DEFAULT false`)
- `synced_at` (`TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)

### `public.github_stats`
- Single-row enforced: `id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1)`
- `public_repos` (`INTEGER NOT NULL DEFAULT 0`)
- `total_contributions` (`INTEGER NOT NULL DEFAULT 0`)
- `contribution_calendar` (`JSONB NOT NULL DEFAULT '{}'::jsonb`) — `{ weeks: [...], totalContributions: N }`
- `top_languages` (`JSONB NOT NULL DEFAULT '[]'::jsonb`) — `[{"name": "Python", "bytes": ..., "percent": ...}]`
- `synced_at` (`TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)

### RLS Policies
- Public `SELECT` (`USING (true)`) on both `github_repos` and `github_stats`.
- All `INSERT` / `UPDATE` / `DELETE` policies gated by `public.is_admin()` (never `auth.role()`).
- The GitHub Actions script authenticates with `SUPABASE_SERVICE_ROLE_KEY`, which bypasses RLS safely on the server.

---

## 4. Merge Rules with `public.projects`

1. **Matching Key**: Match each `github_repos` row to `public.projects` by normalizing `repo_url` or `github_url` (trimmed, case-insensitive, trailing `.git` or `/` stripped) against `github_repos.html_url`, falling back to `projects.github_id = github_repos.repo_id`.
2. **Facts-Only Updates on Matched Projects**:
   - **Allowed to update**: `description` (only when `projects.description` is `NULL` or empty), `language`, `stars`, `forks`, `updated_at` / `pushed_at` metadata, and `is_github = true`.
   - **NEVER overwritten**: `title`, `summary`, `overview`, `problem`, `solution`, `architecture`, `algorithms`, `challenges`, `outcome`, `featured`, `visible`, `slug`, `sort_order`, `status`, `thumbnail_url`, `screenshots`, `demo_url`, `manual_override`.
3. **Recommendation for Unmatched New Repos**:
   - **Recommendation:** Insert unmatched non-fork, non-archived repos into `github_repos` **only** (and optionally into `projects` with `visible = false`, `status = 'completed'`, `is_github = true`)—specifically, **keep `projects` strictly curated (`visible = false` if auto-inserted, or read unmatched repos from `github_repos` on the archive page)**.
   - **Why:** Auto-publishing every experimental or coursework repo onto the main portfolio (`visible = true`) dilutes recruiter focus in the first 30 seconds. Inserting into `github_repos` (and/or `projects` with `visible = false`) keeps the archive complete while requiring explicit admin approval (`visible = true`) before a repo appears as a featured/public project.

---

## 5. Replacing Third-Party Stat Images

- Previously (`index.html` pre-redesign), external widgets (`github-readme-stats.vercel.app`, `github-readme-streak-stats.herokuapp.com`) were used, which frequently 503/rate-limit and clash with the editorial theme.
- **Phase 3 Replacement**:
  1. **Contribution Heatmap**: Lightweight, accessible SVG/CSS grid rendered from `github_stats.contribution_calendar` (`weeks` array), styled in the editorial dark/light palette with `--accent` (`#ff5a1f`) intensity levels.
  2. **Top Languages Bar**: Clean horizontal segmented bar + legend rendered from `github_stats.top_languages` (top 5 languages by byte share, no external images).

---

## 6. Stale Data & Error Handling UX

- Display a subtle, factual timestamp from `github_stats.synced_at`:
  - `"Last synced <relative time>"` (e.g., `"Last synced 2 hours ago"`).
- **Never** display raw API error strings, stack traces, or `"GitHub API unavailable"` / `"Some live stats unavailable"` banners to visitors.
- If `github_stats` has not been synced yet (`synced_at` is `NULL`), show the fallback counts from `portfolio_data.stats` silently without an error banner.

---

## 7. Post-Verification Removal List

Only execute these removals **after** the GitHub Actions workflow has run cleanly and `github_stats` + `github_repos` are verified in production:

1. `localStorage` `gh_sync_username` reads/writes in `admin.js` (`showDashboard`, `loadDashboard`, `saveGitHubCredentials`).
2. `sessionStorage` `gh_stats_cache` and `fetchGitHubStats()` / `applyGitHubStats()` in `script.js`.
3. `github-sync.js` and its `<script src="../github-sync.js">` tag in `admin/index.html` (replace Admin Sync section with a read-only status viewer for `github_stats.synced_at` + link to GitHub Actions `workflow_dispatch`).
4. `server/githubSync.js`, `server/routes.js`, and the `node-cron` sync job in `server/index.js` (if no longer running a Node backend).

---

## 8. Risks & Rollback Steps

### Risks
- **Token Expiration**: Fine-grained `GH_SYNC_TOKEN` expires if given a short TTL → set a calendar reminder or use a non-expiring/long-lived fine-grained read-only token and monitor workflow failures via GitHub email notifications.
- **Accidental Overwrite of Curated Fields**: Mitigated by explicitly restricting the `UPDATE` payload in `scripts/sync-github.mjs` to facts-only columns (`language`, `stars`, `forks`, `is_github`, plus `description` only when empty).
- **GitHub GraphQL Rate Limits**: A single scheduled run every 6 hours uses < 10 GraphQL points (limit is 5,000/hr).

### Rollback Steps
1. Disable `.github/workflows/github-sync.yml` in GitHub Actions UI.
2. Restore the previous `script.js` `fetchGitHubStats()` function from git history if needed.
3. Database tables `github_repos` and `github_stats` are purely additive; if rollback is required, run:
   ```sql
   DROP TABLE IF EXISTS public.github_repos;
   DROP TABLE IF EXISTS public.github_stats;
   ```
