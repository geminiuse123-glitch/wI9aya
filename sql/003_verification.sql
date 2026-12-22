-- =============================================================================
-- WI9AYAH PRO — 003_verification.sql
-- Read-only verification queries after running 001_schema.sql and 002_retention.sql.
-- =============================================================================

-- 1. Verify tables exist and RLS is enabled on every wi9ayah_* table.
select
  schemaname,
  tablename,
  rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename like 'wi9ayah_%'
order by tablename;

-- 2. Verify policies (should show only authenticated admin policies, zero anon policies).
select
  tablename,
  policyname,
  roles,
  cmd
from pg_policies
where schemaname = 'public'
  and tablename like 'wi9ayah_%'
order by tablename, policyname;

-- 3. Verify private storage bucket configuration.
select
  id,
  public,
  file_size_limit,
  allowed_mime_types
from storage.buckets
where id = 'wi9ayah-files';

-- 4. Verify zero sample/demo data exists in operational tables.
select
  (select count(*) from public.wi9ayah_students) as students,
  (select count(*) from public.wi9ayah_requests) as requests,
  (select count(*) from public.wi9ayah_additions) as additions,
  (select count(*) from public.wi9ayah_files) as files,
  (select count(*) from public.wi9ayah_admins) as admins;

-- 5. Verify no WIQ-DEMO* requests exist.
select tracking_code, created_at
from public.wi9ayah_requests
where tracking_code like 'WIQ-DEMO%';
