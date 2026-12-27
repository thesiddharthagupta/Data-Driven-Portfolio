-- ============================================================================
-- Phase 2a Schema Migration: public.settings (Additive & Idempotent)
-- Safe to run multiple times in Supabase SQL Editor.
-- Prerequisite: server/migration_security.sql (public.is_admin() helper).
-- ============================================================================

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

ALTER TABLE public.settings
    ADD COLUMN IF NOT EXISTS headline          TEXT,
    ADD COLUMN IF NOT EXISTS subheadline       TEXT,
    ADD COLUMN IF NOT EXISTS availability_text TEXT,
    ADD COLUMN IF NOT EXISTS resume_url        TEXT,
    ADD COLUMN IF NOT EXISTS location          TEXT,
    ADD COLUMN IF NOT EXISTS seo_title         TEXT,
    ADD COLUMN IF NOT EXISTS seo_description   TEXT,
    ADD COLUMN IF NOT EXISTS visible           BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS updated_at        TIMESTAMP WITH TIME ZONE DEFAULT now();

-- Seed default row id = 1 if absent (no-op if already present)
INSERT INTO public.settings (id, visible)
VALUES (1, true)
ON CONFLICT (id) DO NOTHING;

-- RLS: Public SELECT; Admin-only writes via public.is_admin()
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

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
