-- ============================================================================
-- Critical Security Migration: Admin-Only RLS & Missing DELETE Policies
-- Safe / Idempotent: Can be run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 1. Admins allowlist table
CREATE TABLE IF NOT EXISTS public.admins (
    user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

-- Allow an authenticated user to check only their own admin row (optional read-only)
DROP POLICY IF EXISTS "admins_self_select" ON public.admins;
CREATE POLICY "admins_self_select" ON public.admins
    FOR SELECT USING (auth.uid() = user_id);

-- 2. Admin check helper function (SECURITY DEFINER, STABLE)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.admins
        WHERE user_id = auth.uid()
    );
$$;

-- 3. portfolio_data RLS (Public SELECT; Admin-only INSERT / UPDATE / DELETE)
ALTER TABLE public.portfolio_data ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portfolio_data_select_public" ON public.portfolio_data;
DROP POLICY IF EXISTS "portfolio_data_update_admin"  ON public.portfolio_data;
DROP POLICY IF EXISTS "portfolio_data_insert_admin"  ON public.portfolio_data;
DROP POLICY IF EXISTS "portfolio_data_delete_admin"  ON public.portfolio_data;

CREATE POLICY "portfolio_data_select_public" ON public.portfolio_data
    FOR SELECT USING (true);

CREATE POLICY "portfolio_data_insert_admin" ON public.portfolio_data
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "portfolio_data_update_admin" ON public.portfolio_data
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "portfolio_data_delete_admin" ON public.portfolio_data
    FOR DELETE USING (public.is_admin());

-- 4. projects RLS (Public SELECT; Admin-only INSERT / UPDATE / DELETE)
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "projects_public_read"  ON public.projects;
DROP POLICY IF EXISTS "projects_auth_all"     ON public.projects;
DROP POLICY IF EXISTS "projects_insert_admin" ON public.projects;
DROP POLICY IF EXISTS "projects_update_admin" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_admin" ON public.projects;

CREATE POLICY "projects_public_read" ON public.projects
    FOR SELECT USING (true);

CREATE POLICY "projects_insert_admin" ON public.projects
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "projects_update_admin" ON public.projects
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "projects_delete_admin" ON public.projects
    FOR DELETE USING (public.is_admin());

-- 5. contact_messages RLS (Anon INSERT only; Admin-only SELECT / UPDATE / DELETE)
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contact_insert_public" ON public.contact_messages;
DROP POLICY IF EXISTS "contact_read_auth"     ON public.contact_messages;
DROP POLICY IF EXISTS "contact_select_admin"  ON public.contact_messages;
DROP POLICY IF EXISTS "contact_update_admin"  ON public.contact_messages;
DROP POLICY IF EXISTS "contact_delete_admin"  ON public.contact_messages;

CREATE POLICY "contact_insert_public" ON public.contact_messages
    FOR INSERT WITH CHECK (true);

CREATE POLICY "contact_select_admin" ON public.contact_messages
    FOR SELECT USING (public.is_admin());

CREATE POLICY "contact_update_admin" ON public.contact_messages
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "contact_delete_admin" ON public.contact_messages
    FOR DELETE USING (public.is_admin());

-- 6. sync_status & admin_logs RLS (Replace auth.role() = 'authenticated' with is_admin())
ALTER TABLE public.sync_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "syncstatus_public_read"  ON public.sync_status;
DROP POLICY IF EXISTS "syncstatus_auth_all"     ON public.sync_status;
DROP POLICY IF EXISTS "syncstatus_insert_admin" ON public.sync_status;
DROP POLICY IF EXISTS "syncstatus_update_admin" ON public.sync_status;
DROP POLICY IF EXISTS "syncstatus_delete_admin" ON public.sync_status;

CREATE POLICY "syncstatus_public_read" ON public.sync_status
    FOR SELECT USING (true);

CREATE POLICY "syncstatus_insert_admin" ON public.sync_status
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "syncstatus_update_admin" ON public.sync_status
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "syncstatus_delete_admin" ON public.sync_status
    FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "admin_logs_auth_all"     ON public.admin_logs;
DROP POLICY IF EXISTS "admin_logs_select_admin" ON public.admin_logs;
DROP POLICY IF EXISTS "admin_logs_insert_admin" ON public.admin_logs;
DROP POLICY IF EXISTS "admin_logs_delete_admin" ON public.admin_logs;

CREATE POLICY "admin_logs_select_admin" ON public.admin_logs
    FOR SELECT USING (public.is_admin());

CREATE POLICY "admin_logs_insert_admin" ON public.admin_logs
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "admin_logs_delete_admin" ON public.admin_logs
    FOR DELETE USING (public.is_admin());

-- 7. storage.objects RLS for portfolio-assets bucket (Public SELECT; Admin-only INSERT / UPDATE / DELETE)
DROP POLICY IF EXISTS "Public Access"                       ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Upload"                ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Update"                ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Delete"                ON storage.objects;
DROP POLICY IF EXISTS "portfolio_assets_public_select"      ON storage.objects;
DROP POLICY IF EXISTS "portfolio_assets_admin_insert"       ON storage.objects;
DROP POLICY IF EXISTS "portfolio_assets_admin_update"       ON storage.objects;
DROP POLICY IF EXISTS "portfolio_assets_admin_delete"       ON storage.objects;

CREATE POLICY "portfolio_assets_public_select" ON storage.objects
    FOR SELECT USING (bucket_id = 'portfolio-assets');

CREATE POLICY "portfolio_assets_admin_insert" ON storage.objects
    FOR INSERT WITH CHECK (bucket_id = 'portfolio-assets' AND public.is_admin());

CREATE POLICY "portfolio_assets_admin_update" ON storage.objects
    FOR UPDATE USING (bucket_id = 'portfolio-assets' AND public.is_admin())
    WITH CHECK (bucket_id = 'portfolio-assets' AND public.is_admin());

CREATE POLICY "portfolio_assets_admin_delete" ON storage.objects
    FOR DELETE USING (bucket_id = 'portfolio-assets' AND public.is_admin());

-- ============================================================================
-- MANUAL STEP: Insert your Supabase Auth user UUID into public.admins:
--   INSERT INTO public.admins (user_id)
--   VALUES ('YOUR-SUPABASE-AUTH-USER-UUID')
--   ON CONFLICT (user_id) DO NOTHING;
-- ============================================================================
