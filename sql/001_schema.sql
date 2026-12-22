-- =============================================================================
-- WI9AYAH PRO — 001_schema.sql
-- Database schema, constraints, indexes, private storage bucket, and RLS.
-- Run this file first in the Supabase SQL Editor (or via supabase db push).
-- Safe to re-run (idempotent where possible).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Authorized staff allowlist (Admin Panel access control)
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  role text not null default 'staff' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now()
);

-- Helper function used in RLS policies (never exposes table contents).
create or replace function public.is_wi9ayah_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.wi9ayah_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_wi9ayah_admin() from public, anon;
grant execute on function public.is_wi9ayah_admin() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Students
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_students (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  email_normalized text not null unique,
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text not null check (char_length(last_name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_wi9ayah_students_expires_at
  on public.wi9ayah_students (expires_at);

-- -----------------------------------------------------------------------------
-- 3. Requests
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.wi9ayah_students (id) on delete cascade,
  tracking_code text not null unique check (tracking_code ~ '^WIQ-[A-Z0-9]{6}$'),
  service text not null check (service in ('free', 'paid')),
  text text not null default '' check (char_length(text) <= 50000),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'cancelled')),
  upload_state text not null default 'ready' check (upload_state in ('pending', 'ready', 'failed')),
  notification_state text not null default 'pending' check (notification_state in ('pending', 'sent', 'failed', 'skipped')),
  notification_error text,
  notification_attempts integer not null default 0,
  notified_at timestamptz,
  consent_accepted boolean not null default true check (consent_accepted = true),
  consent_accepted_at timestamptz not null default now(),
  client_language text not null default 'ar' check (client_language in ('ar', 'en')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  pending_expires_at timestamptz
);

create index if not exists idx_wi9ayah_requests_student_id
  on public.wi9ayah_requests (student_id);

create index if not exists idx_wi9ayah_requests_expires_at
  on public.wi9ayah_requests (expires_at);

create index if not exists idx_wi9ayah_requests_pending_expires
  on public.wi9ayah_requests (pending_expires_at)
  where upload_state = 'pending';

create index if not exists idx_wi9ayah_requests_created_at
  on public.wi9ayah_requests (created_at desc);

-- -----------------------------------------------------------------------------
-- 4. Additions (linked to both request and student owner)
--    Each addition starts a waiting period of up to 24 hours.
--    Retention strictly follows the parent request's 48-hour expiry.
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_additions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.wi9ayah_requests (id) on delete cascade,
  student_id uuid not null references public.wi9ayah_students (id) on delete cascade,
  text text not null default '' check (char_length(text) <= 50000),
  upload_state text not null default 'ready' check (upload_state in ('pending', 'ready', 'failed')),
  notification_state text not null default 'pending' check (notification_state in ('pending', 'sent', 'failed', 'skipped')),
  notification_error text,
  notification_attempts integer not null default 0,
  notified_at timestamptz,
  wait_until timestamptz not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  pending_expires_at timestamptz
);

create index if not exists idx_wi9ayah_additions_request_id
  on public.wi9ayah_additions (request_id);

create index if not exists idx_wi9ayah_additions_student_id
  on public.wi9ayah_additions (student_id);

create index if not exists idx_wi9ayah_additions_expires_at
  on public.wi9ayah_additions (expires_at);

create index if not exists idx_wi9ayah_additions_pending_expires
  on public.wi9ayah_additions (pending_expires_at)
  where upload_state = 'pending';

-- -----------------------------------------------------------------------------
-- 5. Files / Attachments (linked to student, request, and optional addition)
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_files (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.wi9ayah_students (id) on delete cascade,
  request_id uuid not null references public.wi9ayah_requests (id) on delete cascade,
  addition_id uuid references public.wi9ayah_additions (id) on delete cascade,
  storage_bucket text not null default 'wi9ayah-files',
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 200),
  content_type text not null check (
    content_type in (
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
  ),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256 text,
  upload_state text not null default 'pending' check (upload_state in ('pending', 'ready', 'failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_wi9ayah_files_student_id
  on public.wi9ayah_files (student_id);

create index if not exists idx_wi9ayah_files_request_id
  on public.wi9ayah_files (request_id);

create index if not exists idx_wi9ayah_files_addition_id
  on public.wi9ayah_files (addition_id)
  where addition_id is not null;

create index if not exists idx_wi9ayah_files_expires_at
  on public.wi9ayah_files (expires_at);

-- Ownership consistency triggers: guarantee every addition & file matches its parent request's student.
create or replace function public.wi9ayah_check_addition_owner()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_student_id uuid;
begin
  select student_id into v_student_id
  from public.wi9ayah_requests
  where id = new.request_id;

  if v_student_id is null then
    raise exception 'Parent request % does not exist', new.request_id;
  end if;

  if new.student_id <> v_student_id then
    raise exception 'Addition student_id does not match parent request owner';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_wi9ayah_addition_owner on public.wi9ayah_additions;
create trigger trg_wi9ayah_addition_owner
  before insert or update on public.wi9ayah_additions
  for each row execute function public.wi9ayah_check_addition_owner();

create or replace function public.wi9ayah_check_file_owner()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_req_student uuid;
  v_add_request uuid;
  v_add_student uuid;
begin
  select student_id into v_req_student
  from public.wi9ayah_requests
  where id = new.request_id;

  if v_req_student is null then
    raise exception 'Parent request % does not exist', new.request_id;
  end if;

  if new.student_id <> v_req_student then
    raise exception 'File student_id does not match parent request owner';
  end if;

  if new.addition_id is not null then
    select request_id, student_id into v_add_request, v_add_student
    from public.wi9ayah_additions
    where id = new.addition_id;

    if v_add_request is null or v_add_request <> new.request_id or v_add_student <> new.student_id then
      raise exception 'File addition_id does not belong to the same request and student';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_wi9ayah_file_owner on public.wi9ayah_files;
create trigger trg_wi9ayah_file_owner
  before insert or update on public.wi9ayah_files
  for each row execute function public.wi9ayah_check_file_owner();

-- -----------------------------------------------------------------------------
-- 6. Persistent rate-limiting table (stores salted SHA-256 keys only, no raw IP)
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_rate_limits (
  bucket_key text primary key,
  hits integer not null default 1 check (hits > 0),
  window_start timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_wi9ayah_rate_limits_expires_at
  on public.wi9ayah_rate_limits (expires_at);

create or replace function public.wi9ayah_check_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_hits integer;
begin
  insert into public.wi9ayah_rate_limits (bucket_key, hits, window_start, expires_at)
  values (p_bucket_key, 1, v_now, v_now + make_interval(secs => p_window_seconds))
  on conflict (bucket_key) do update
    set hits = case
      when public.wi9ayah_rate_limits.expires_at <= v_now then 1
      else public.wi9ayah_rate_limits.hits + 1
    end,
    window_start = case
      when public.wi9ayah_rate_limits.expires_at <= v_now then v_now
      else public.wi9ayah_rate_limits.window_start
    end,
    expires_at = case
      when public.wi9ayah_rate_limits.expires_at <= v_now then v_now + make_interval(secs => p_window_seconds)
      else public.wi9ayah_rate_limits.expires_at
    end
  returning hits into v_hits;

  return v_hits <= p_max_hits;
end;
$$;

revoke all on function public.wi9ayah_check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.wi9ayah_check_rate_limit(text, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- 7. Row-Level Security (strict fail-closed: zero anon/public access)
--    Server API routes use SUPABASE_SECRET_KEY (service_role) which bypasses RLS.
-- -----------------------------------------------------------------------------
alter table public.wi9ayah_admins enable row level security;
alter table public.wi9ayah_students enable row level security;
alter table public.wi9ayah_requests enable row level security;
alter table public.wi9ayah_additions enable row level security;
alter table public.wi9ayah_files enable row level security;
alter table public.wi9ayah_rate_limits enable row level security;

revoke all on public.wi9ayah_admins from anon, authenticated;
revoke all on public.wi9ayah_students from anon, authenticated;
revoke all on public.wi9ayah_requests from anon, authenticated;
revoke all on public.wi9ayah_additions from anon, authenticated;
revoke all on public.wi9ayah_files from anon, authenticated;
revoke all on public.wi9ayah_rate_limits from anon, authenticated;

-- Grant minimal staff access through RLS (admin UI also routes through /api/admin).
grant select on public.wi9ayah_admins to authenticated;
grant select on public.wi9ayah_students to authenticated;
grant select, update (status) on public.wi9ayah_requests to authenticated;
grant select on public.wi9ayah_additions to authenticated;
grant select on public.wi9ayah_files to authenticated;

drop policy if exists wi9ayah_admins_self_select on public.wi9ayah_admins;
create policy wi9ayah_admins_self_select
  on public.wi9ayah_admins for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists wi9ayah_students_admin_select on public.wi9ayah_students;
create policy wi9ayah_students_admin_select
  on public.wi9ayah_students for select
  to authenticated
  using (public.is_wi9ayah_admin());

drop policy if exists wi9ayah_requests_admin_select on public.wi9ayah_requests;
create policy wi9ayah_requests_admin_select
  on public.wi9ayah_requests for select
  to authenticated
  using (public.is_wi9ayah_admin());

drop policy if exists wi9ayah_requests_admin_update on public.wi9ayah_requests;
create policy wi9ayah_requests_admin_update
  on public.wi9ayah_requests for update
  to authenticated
  using (public.is_wi9ayah_admin())
  with check (public.is_wi9ayah_admin());

drop policy if exists wi9ayah_additions_admin_select on public.wi9ayah_additions;
create policy wi9ayah_additions_admin_select
  on public.wi9ayah_additions for select
  to authenticated
  using (public.is_wi9ayah_admin());

drop policy if exists wi9ayah_files_admin_select on public.wi9ayah_files;
create policy wi9ayah_files_admin_select
  on public.wi9ayah_files for select
  to authenticated
  using (public.is_wi9ayah_admin());

-- Rate limits table: no policies -> strictly service_role only.

-- -----------------------------------------------------------------------------
-- 8. Private Storage Bucket (wi9ayah-files)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'wi9ayah-files',
  'wi9ayah-files',
  false,
  10485760,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array[
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ];

-- Only authorized staff can read objects directly via Supabase client (if ever needed).
-- Public/anon uploads & reads are denied; client uploads use short-lived server-signed URLs.
drop policy if exists wi9ayah_storage_admin_select on storage.objects;
create policy wi9ayah_storage_admin_select
  on storage.objects for select
  to authenticated
  using (bucket_id = 'wi9ayah-files' and public.is_wi9ayah_admin());
