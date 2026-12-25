-- ============================================================================
-- Additive Column for Base64 Thumbnail Migration (Safe / Idempotent)
-- Keeps the existing `thumbnail` column untouched until migration is confirmed.
-- ============================================================================

ALTER TABLE public.projects
    ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
