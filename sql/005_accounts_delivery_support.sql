-- =============================================================================
-- WI9AYAH PRO — 005_accounts_delivery_support.sql
-- Adds persistent student accounts (no email verification needed via server
-- admin signup), optional profile avatars, request deliverables (receive
-- finished files), waiting_merge status, and direct student-support chat.
--
-- Safe to re-run (idempotent). Run in Supabase SQL Editor on project
-- ocyqaixjnqryhigaefyo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend wi9ayah_students for persistent user accounts
-- -----------------------------------------------------------------------------
alter table public.wi9ayah_students
  add column if not exists user_id uuid unique references auth.users (id) on delete cascade,
  add column if not exists avatar_path text,
  add column if not exists terms_accepted boolean not null default false,
  add column if not exists terms_accepted_at timestamptz;

comment on column public.wi9ayah_students.user_id is
  'Links to auth.users.id for registered accounts. Rows with user_id IS NOT NULL persist past 48h request cleanup.';

-- -----------------------------------------------------------------------------
-- 2. Extend wi9ayah_requests for waiting_merge status & deliverable metadata
-- -----------------------------------------------------------------------------
alter table public.wi9ayah_requests
  add column if not exists delivery_note text not null default '' check (char_length(delivery_note) <= 5000),
  add column if not exists delivered_at timestamptz;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'wi9ayah_requests_status_check'
      and conrelid = 'public.wi9ayah_requests'::regclass
  ) then
    alter table public.wi9ayah_requests drop constraint wi9ayah_requests_status_check;
  end if;
end $$;

alter table public.wi9ayah_requests
  add constraint wi9ayah_requests_status_check
  check (status in ('in_progress', 'waiting_merge', 'completed', 'cancelled'));

-- -----------------------------------------------------------------------------
-- 3. Extend wi9ayah_files with file role (submission | addition | deliverable)
-- -----------------------------------------------------------------------------
alter table public.wi9ayah_files
  add column if not exists role text not null default 'submission';

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'wi9ayah_files_role_check'
      and conrelid = 'public.wi9ayah_files'::regclass
  ) then
    alter table public.wi9ayah_files drop constraint wi9ayah_files_role_check;
  end if;
end $$;

alter table public.wi9ayah_files
  add constraint wi9ayah_files_role_check
  check (role in ('submission', 'addition', 'deliverable'));

update public.wi9ayah_files
  set role = 'addition'
  where addition_id is not null and role = 'submission';

create index if not exists idx_wi9ayah_files_request_role
  on public.wi9ayah_files (request_id, role);

-- -----------------------------------------------------------------------------
-- 4. Direct Support Messages (student <-> admin)
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_support_messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.wi9ayah_students (id) on delete cascade,
  sender_role text not null check (sender_role in ('student', 'admin')),
  sender_user_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  read_by_student boolean not null default false,
  read_by_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_wi9ayah_support_student_created
  on public.wi9ayah_support_messages (student_id, created_at asc);

create index if not exists idx_wi9ayah_support_unread_admin
  on public.wi9ayah_support_messages (student_id)
  where sender_role = 'student' and read_by_admin = false;

alter table public.wi9ayah_support_messages enable row level security;
revoke all on public.wi9ayah_support_messages from anon, authenticated;
grant select on public.wi9ayah_support_messages to authenticated;

drop policy if exists wi9ayah_support_admin_select on public.wi9ayah_support_messages;
create policy wi9ayah_support_admin_select
  on public.wi9ayah_support_messages for select
  to authenticated
  using (public.is_wi9ayah_admin());

-- -----------------------------------------------------------------------------
-- 5. Private Storage Bucket for Profile Avatars (wi9ayah-avatars)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'wi9ayah-avatars',
  'wi9ayah-avatars',
  false,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists wi9ayah_avatars_admin_select on storage.objects;
create policy wi9ayah_avatars_admin_select
  on storage.objects for select
  to authenticated
  using (bucket_id = 'wi9ayah-avatars' and public.is_wi9ayah_admin());

-- -----------------------------------------------------------------------------
-- 6. Update retention helper so registered accounts are NEVER deleted
-- -----------------------------------------------------------------------------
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
  where s.user_id is null
    and s.expires_at <= now()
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
