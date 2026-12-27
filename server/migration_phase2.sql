-- ============================================================================
-- Phase 2 Data Model Extension (Additive & Idempotent)
-- Safe to run multiple times in Supabase SQL Editor.
-- Prerequisite: server/migration_security.sql (public.is_admin() helper).
-- ============================================================================

-- 1. Extend public.projects with case-study, visibility, and missing AUDIT columns
ALTER TABLE public.projects
    ADD COLUMN IF NOT EXISTS slug          TEXT,
    ADD COLUMN IF NOT EXISTS summary       TEXT,
    ADD COLUMN IF NOT EXISTS overview      TEXT,
    ADD COLUMN IF NOT EXISTS problem       TEXT,
    ADD COLUMN IF NOT EXISTS solution      TEXT,
    ADD COLUMN IF NOT EXISTS architecture  TEXT,
    ADD COLUMN IF NOT EXISTS tech_stack    TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS algorithms    TEXT,
    ADD COLUMN IF NOT EXISTS challenges    TEXT,
    ADD COLUMN IF NOT EXISTS outcome       TEXT,
    ADD COLUMN IF NOT EXISTS repo_url      TEXT,
    ADD COLUMN IF NOT EXISTS demo_url      TEXT,
    ADD COLUMN IF NOT EXISTS status        TEXT DEFAULT 'completed',
    ADD COLUMN IF NOT EXISTS featured      BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS visible       BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS sort_order    INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS screenshots   TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS language      TEXT,
    ADD COLUMN IF NOT EXISTS is_github     BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS description   TEXT,
    ADD COLUMN IF NOT EXISTS github_url    TEXT,
    ADD COLUMN IF NOT EXISTS homepage_url  TEXT,
    ADD COLUMN IF NOT EXISTS link          TEXT,
    ADD COLUMN IF NOT EXISTS is_featured   BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS display_order INTEGER DEFAULT 0;

-- Ensure defaults on tech_stack and screenshots even if columns pre-existed without defaults
ALTER TABLE public.projects
    ALTER COLUMN tech_stack SET DEFAULT '{}',
    ALTER COLUMN screenshots SET DEFAULT '{}',
    ALTER COLUMN visible SET DEFAULT true;

-- 2. Safe backfill for existing rows (before constraints/indexes)
UPDATE public.projects
SET
    summary     = COALESCE(summary, description),
    repo_url    = COALESCE(repo_url, github_url),
    demo_url    = COALESCE(demo_url, link, homepage_url),
    featured    = COALESCE(featured, is_featured, false),
    visible     = COALESCE(visible, (display_order IS DISTINCT FROM -1), true),
    sort_order  = COALESCE(sort_order, CASE WHEN display_order = -1 THEN 0 ELSE COALESCE(display_order, 0) END),
    status      = CASE
                    WHEN status IN ('completed', 'in-progress', 'prototype') THEN status
                    ELSE 'completed'
                  END,
    tech_stack  = COALESCE(tech_stack, '{}'),
    screenshots = COALESCE(screenshots, '{}')
WHERE
    summary IS NULL
    OR repo_url IS NULL
    OR demo_url IS NULL
    OR featured IS NULL
    OR visible IS NULL
    OR sort_order IS NULL
    OR status IS NULL
    OR status NOT IN ('completed', 'in-progress', 'prototype')
    OR tech_stack IS NULL
    OR screenshots IS NULL;

-- Enforce NOT NULL on visible after backfill
ALTER TABLE public.projects
    ALTER COLUMN visible SET NOT NULL;

-- Backfill unique slugs from title for rows missing a slug
WITH candidates AS (
    SELECT
        id,
        COALESCE(
            NULLIF(trim(both '-' from regexp_replace(lower(COALESCE(title, '')), '[^a-z0-9]+', '-', 'g')), ''),
            'project'
        ) AS base_slug,
        created_at
    FROM public.projects
    WHERE slug IS NULL OR btrim(slug) = ''
),
ranked AS (
    SELECT
        id,
        base_slug,
        ROW_NUMBER() OVER (PARTITION BY base_slug ORDER BY created_at NULLS LAST, id) AS rn
    FROM candidates
)
UPDATE public.projects p
SET slug = CASE
    WHEN r.rn = 1 AND NOT EXISTS (
        SELECT 1 FROM public.projects existing
        WHERE existing.slug = r.base_slug AND existing.id <> p.id
    ) THEN r.base_slug
    WHEN NOT EXISTS (
        SELECT 1 FROM public.projects existing
        WHERE existing.slug = r.base_slug || '-' || r.rn AND existing.id <> p.id
    ) THEN r.base_slug || '-' || r.rn
    ELSE r.base_slug || '-' || substr(p.id::text, 1, 8)
END
FROM ranked r
WHERE p.id = r.id;

-- Unique index on slug (after backfill)
CREATE UNIQUE INDEX IF NOT EXISTS projects_slug_unique_idx
    ON public.projects (slug)
    WHERE slug IS NOT NULL;

-- Idempotent status CHECK constraint (after status normalization)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_status_check'
          AND conrelid = 'public.projects'::regclass
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_status_check
            CHECK (status IN ('completed', 'in-progress', 'prototype'));
    END IF;
END
$$;

-- 3. Create public.settings table
CREATE TABLE IF NOT EXISTS public.settings (
    id                INTEGER PRIMARY KEY DEFAULT 1,
    headline          TEXT,
    subheadline       TEXT,
    availability_text TEXT,
    resume_url        TEXT,
    location          TEXT,
    seo_title         TEXT,
    seo_description   TEXT,
    visible           BOOLEAN NOT NULL DEFAULT true,
    updated_at        TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 4. RLS Policies (Public SELECT only where visible = true; writes via public.is_admin())
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- Projects RLS
DROP POLICY IF EXISTS "projects_public_read"  ON public.projects;
DROP POLICY IF EXISTS "projects_admin_select" ON public.projects;
DROP POLICY IF EXISTS "projects_auth_all"     ON public.projects;
DROP POLICY IF EXISTS "projects_insert_admin" ON public.projects;
DROP POLICY IF EXISTS "projects_update_admin" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_admin" ON public.projects;

CREATE POLICY "projects_public_read" ON public.projects
    FOR SELECT USING (visible = true);

CREATE POLICY "projects_admin_select" ON public.projects
    FOR SELECT USING (public.is_admin());

CREATE POLICY "projects_insert_admin" ON public.projects
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "projects_update_admin" ON public.projects
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "projects_delete_admin" ON public.projects
    FOR DELETE USING (public.is_admin());

-- Settings RLS
DROP POLICY IF EXISTS "settings_public_read"  ON public.settings;
DROP POLICY IF EXISTS "settings_admin_select" ON public.settings;
DROP POLICY IF EXISTS "settings_insert_admin" ON public.settings;
DROP POLICY IF EXISTS "settings_update_admin" ON public.settings;
DROP POLICY IF EXISTS "settings_delete_admin" ON public.settings;

CREATE POLICY "settings_public_read" ON public.settings
    FOR SELECT USING (visible = true);

CREATE POLICY "settings_admin_select" ON public.settings
    FOR SELECT USING (public.is_admin());

CREATE POLICY "settings_insert_admin" ON public.settings
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "settings_update_admin" ON public.settings
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "settings_delete_admin" ON public.settings
    FOR DELETE USING (public.is_admin());
