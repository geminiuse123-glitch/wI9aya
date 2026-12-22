-- =============================================================================
-- WI9AYAH PRO — 002_retention.sql
-- Retention monitoring & metadata cleanup helpers (48-hour SLA).
--
-- IMPORTANT:
-- Do NOT delete directly from storage.objects using SQL; Supabase Storage
-- requires binary removal through the Storage API so underlying S3 objects
-- are deleted. The primary automated purge MUST call GET/POST /api/cleanup
-- with Authorization: Bearer <CRON_SECRET>.
-- =============================================================================

-- Read-only retention health check for authorized staff/service_role.
create or replace function public.wi9ayah_admin_retention_status()
returns table (
  active_students bigint,
  expired_students bigint,
  active_requests bigint,
  expired_requests bigint,
  abandoned_pending_requests bigint,
  expired_additions bigint,
  expired_files bigint,
  expired_rate_limits bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*) from public.wi9ayah_students where expires_at > now()),
    (select count(*) from public.wi9ayah_students where expires_at <= now()),
    (select count(*) from public.wi9ayah_requests where expires_at > now() and upload_state = 'ready'),
    (select count(*) from public.wi9ayah_requests where expires_at <= now()),
    (select count(*) from public.wi9ayah_requests where upload_state = 'pending' and pending_expires_at <= now()),
    (select count(*) from public.wi9ayah_additions where expires_at <= now()),
    (select count(*) from public.wi9ayah_files where expires_at <= now()),
    (select count(*) from public.wi9ayah_rate_limits where expires_at <= now())
  where public.is_wi9ayah_admin()
    or coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '') = 'service_role';
$$;

revoke all on function public.wi9ayah_admin_retention_status() from public, anon;
grant execute on function public.wi9ayah_admin_retention_status() to authenticated, service_role;

-- Safe metadata-only purge (only deletes DB rows that have NO remaining files
-- or strictly rate-limit buckets). Storage binaries + associated rows are
-- removed by /api/cleanup so no orphaned objects remain in object storage.
create or replace function public.wi9ayah_purge_rate_limits_and_empty_students()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rate_limits integer := 0;
  v_students integer := 0;
begin
  delete from public.wi9ayah_rate_limits
  where expires_at <= now();
  get diagnostics v_rate_limits = row_count;

  delete from public.wi9ayah_students s
  where s.expires_at <= now()
    and not exists (
      select 1 from public.wi9ayah_requests r where r.student_id = s.id
    );
  get diagnostics v_students = row_count;

  return jsonb_build_object(
    'deleted_rate_limits', v_rate_limits,
    'deleted_empty_students', v_students,
    'checked_at', now()
  );
end;
$$;

revoke all on function public.wi9ayah_purge_rate_limits_and_empty_students() from public, anon, authenticated;
grant execute on function public.wi9ayah_purge_rate_limits_and_empty_students() to service_role;

-- -----------------------------------------------------------------------------
-- Optional: Hourly Supabase pg_cron + pg_net trigger to call /api/cleanup
-- (Recommended if deployed on Vercel Hobby, which only runs daily crons!)
--
-- Prerequisites in Supabase Dashboard:
--   1. Enable extensions: pg_cron and pg_net (Database -> Extensions).
--   2. Store your secret in Supabase Vault (never commit the secret to git):
--        select vault.create_secret('<YOUR_CRON_SECRET>', 'wi9ayah_cron_secret');
--        select vault.create_secret('https://wi9ayah.pro/api/cleanup', 'wi9ayah_cleanup_url');
--   3. Uncomment and run the schedule block below:
--
-- select cron.schedule(
--   'wi9ayah-hourly-retention-cleanup',
--   '15 * * * *',
--   $$
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'wi9ayah_cleanup_url'),
--     headers := jsonb_build_object(
--       'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'wi9ayah_cron_secret'),
--       'Content-Type', 'application/json'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
-- -----------------------------------------------------------------------------
