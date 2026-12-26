-- ============================================================================
-- Cleanup Duplicate portfolio_data Rows (Manual Execution Only)
-- IMPORTANT: Export the public.portfolio_data table to CSV from Supabase
-- Dashboard (Table Editor -> portfolio_data -> Export -> CSV) BEFORE running!
-- ============================================================================

-- Row count before cleanup
SELECT count(*) AS before_count FROM public.portfolio_data;

-- Keep only the row with the highest id and delete all older rows
DELETE FROM public.portfolio_data
WHERE id <> (SELECT MAX(id) FROM public.portfolio_data);

-- Row count after cleanup (should be 1)
SELECT count(*) AS after_count FROM public.portfolio_data;
