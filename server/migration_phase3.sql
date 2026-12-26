-- ============================================================================
-- Phase 3 Schema Migration: github_repos & github_stats (Additive & Idempotent)
-- Safe to run multiple times in Supabase SQL Editor.
-- Prerequisite: server/migration_security.sql (public.is_admin() helper).
-- ============================================================================

-- 1. public.github_repos
CREATE TABLE IF NOT EXISTS public.github_repos (
    id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    repo_id     BIGINT UNIQUE NOT NULL,
    name        TEXT NOT NULL,
    description TEXT,
    html_url    TEXT NOT NULL,
    language    TEXT,
    languages   JSONB NOT NULL DEFAULT '{}'::jsonb,
    stars       INTEGER NOT NULL DEFAULT 0,
    forks       INTEGER NOT NULL DEFAULT 0,
    topics      TEXT[] NOT NULL DEFAULT '{}',
    pushed_at   TIMESTAMP WITH TIME ZONE,
    is_fork     BOOLEAN NOT NULL DEFAULT false,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    synced_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.github_repos
    ADD COLUMN IF NOT EXISTS repo_id     BIGINT,
    ADD COLUMN IF NOT EXISTS name        TEXT,
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS html_url    TEXT,
    ADD COLUMN IF NOT EXISTS language    TEXT,
    ADD COLUMN IF NOT EXISTS languages   JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS stars       INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS forks       INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS topics      TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS pushed_at   TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS is_fork     BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS synced_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS github_repos_repo_id_unique_idx
    ON public.github_repos (repo_id);

-- 2. public.github_stats (Single-row table enforced by CHECK (id = 1))
CREATE TABLE IF NOT EXISTS public.github_stats (
    id                    INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    public_repos          INTEGER NOT NULL DEFAULT 0,
    total_contributions   INTEGER NOT NULL DEFAULT 0,
    contribution_calendar JSONB NOT NULL DEFAULT '{}'::jsonb,
    top_languages         JSONB NOT NULL DEFAULT '[]'::jsonb,
    synced_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.github_stats
    ADD COLUMN IF NOT EXISTS public_repos          INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_contributions   INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS contribution_calendar JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS top_languages         JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS synced_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now();

-- Seed single row id = 1 if absent
INSERT INTO public.github_stats (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 3. RLS Policies (Public SELECT; writes via public.is_admin(); service role bypasses RLS)
ALTER TABLE public.github_repos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.github_stats ENABLE ROW LEVEL SECURITY;

-- github_repos RLS
DROP POLICY IF EXISTS "github_repos_public_read"  ON public.github_repos;
DROP POLICY IF EXISTS "github_repos_insert_admin" ON public.github_repos;
DROP POLICY IF EXISTS "github_repos_update_admin" ON public.github_repos;
DROP POLICY IF EXISTS "github_repos_delete_admin" ON public.github_repos;

CREATE POLICY "github_repos_public_read" ON public.github_repos
    FOR SELECT USING (true);

CREATE POLICY "github_repos_insert_admin" ON public.github_repos
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "github_repos_update_admin" ON public.github_repos
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "github_repos_delete_admin" ON public.github_repos
    FOR DELETE USING (public.is_admin());

-- github_stats RLS
DROP POLICY IF EXISTS "github_stats_public_read"  ON public.github_stats;
DROP POLICY IF EXISTS "github_stats_insert_admin" ON public.github_stats;
DROP POLICY IF EXISTS "github_stats_update_admin" ON public.github_stats;
DROP POLICY IF EXISTS "github_stats_delete_admin" ON public.github_stats;

CREATE POLICY "github_stats_public_read" ON public.github_stats
    FOR SELECT USING (true);

CREATE POLICY "github_stats_insert_admin" ON public.github_stats
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "github_stats_update_admin" ON public.github_stats
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "github_stats_delete_admin" ON public.github_stats
    FOR DELETE USING (public.is_admin());
