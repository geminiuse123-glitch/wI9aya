-- =============================================================================
-- WI9AYAH PRO — 006_prefs_feedback_thesis_push.sql
-- Adds:
--   1. Formatting preferences (doc type, citation style, font, spacing, notes)
--   2. Post-delivery rating & single minor revision request on wi9ayah_requests
--   3. Reference images (PNG/JPG/WebP) allowed in wi9ayah_files & storage bucket
--   4. Thesis preparation inquiries table (paid service: bachelor/master/phd)
--   5. Web Push subscriptions table (PWA push notifications for students)
--
-- Safe to re-run (idempotent). Run in Supabase SQL Editor on ocyqaixjnqryhigaefyo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Formatting preferences + rating + single revision on wi9ayah_requests
-- -----------------------------------------------------------------------------
alter table public.wi9ayah_requests
  add column if not exists doc_type text not null default 'other',
  add column if not exists citation_style text not null default 'none',
  add column if not exists font_choice text not null default 'default',
  add column if not exists line_spacing text not null default 'default',
  add column if not exists formatting_notes text not null default '',
  add column if not exists rating smallint,
  add column if not exists feedback_comment text not null default '',
  add column if not exists rated_at timestamptz,
  add column if not exists revision_count smallint not null default 0,
  add column if not exists revision_note text not null default '',
  add column if not exists revision_requested_at timestamptz;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'wi9ayah_requests_doc_type_check' and conrelid = 'public.wi9ayah_requests'::regclass) then
    alter table public.wi9ayah_requests drop constraint wi9ayah_requests_doc_type_check;
  end if;
  if exists (select 1 from pg_constraint where conname = 'wi9ayah_requests_citation_style_check' and conrelid = 'public.wi9ayah_requests'::regclass) then
    alter table public.wi9ayah_requests drop constraint wi9ayah_requests_citation_style_check;
  end if;
  if exists (select 1 from pg_constraint where conname = 'wi9ayah_requests_rating_check' and conrelid = 'public.wi9ayah_requests'::regclass) then
    alter table public.wi9ayah_requests drop constraint wi9ayah_requests_rating_check;
  end if;
  if exists (select 1 from pg_constraint where conname = 'wi9ayah_requests_revision_count_check' and conrelid = 'public.wi9ayah_requests'::regclass) then
    alter table public.wi9ayah_requests drop constraint wi9ayah_requests_revision_count_check;
  end if;
end $$;

alter table public.wi9ayah_requests
  add constraint wi9ayah_requests_doc_type_check
    check (doc_type in ('university_research', 'report', 'thesis_plan', 'graduation_thesis', 'other')),
  add constraint wi9ayah_requests_citation_style_check
    check (citation_style in ('none', 'apa', 'mla', 'chicago', 'harvard')),
  add constraint wi9ayah_requests_rating_check
    check (rating is null or (rating between 1 and 5)),
  add constraint wi9ayah_requests_revision_count_check
    check (revision_count between 0 and 1);

-- -----------------------------------------------------------------------------
-- 2. Allow PNG/JPG/WebP reference images in wi9ayah_files & Storage bucket
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'wi9ayah_files_content_type_check' and conrelid = 'public.wi9ayah_files'::regclass) then
    alter table public.wi9ayah_files drop constraint wi9ayah_files_content_type_check;
  end if;
end $$;

alter table public.wi9ayah_files
  add constraint wi9ayah_files_content_type_check check (
    content_type in (
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg',
      'image/webp'
    )
  );

update storage.buckets
  set allowed_mime_types = array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
  where id = 'wi9ayah-files';

-- -----------------------------------------------------------------------------
-- 3. Paid Thesis / Dissertation Preparation Inquiries
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_thesis_inquiries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.wi9ayah_students (id) on delete set null,
  reference_code text not null unique check (reference_code ~ '^THS-[A-Z0-9]{6}$'),
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text not null check (char_length(last_name) between 1 and 100),
  whatsapp text not null check (char_length(whatsapp) between 7 and 32),
  degree text not null check (degree in ('bachelor', 'master', 'phd')),
  topic text not null check (char_length(topic) between 3 and 500),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'in_progress', 'closed')),
  client_language text not null default 'ar' check (client_language in ('ar', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wi9ayah_thesis_created_at
  on public.wi9ayah_thesis_inquiries (created_at desc);

create index if not exists idx_wi9ayah_thesis_status
  on public.wi9ayah_thesis_inquiries (status);

alter table public.wi9ayah_thesis_inquiries enable row level security;
revoke all on public.wi9ayah_thesis_inquiries from anon, authenticated;
grant select, update (status, updated_at), delete on public.wi9ayah_thesis_inquiries to authenticated;

drop policy if exists wi9ayah_thesis_admin_select on public.wi9ayah_thesis_inquiries;
create policy wi9ayah_thesis_admin_select
  on public.wi9ayah_thesis_inquiries for select
  to authenticated
  using (public.is_wi9ayah_admin());

drop policy if exists wi9ayah_thesis_admin_update on public.wi9ayah_thesis_inquiries;
create policy wi9ayah_thesis_admin_update
  on public.wi9ayah_thesis_inquiries for update
  to authenticated
  using (public.is_wi9ayah_admin())
  with check (public.is_wi9ayah_admin());

drop policy if exists wi9ayah_thesis_admin_delete on public.wi9ayah_thesis_inquiries;
create policy wi9ayah_thesis_admin_delete
  on public.wi9ayah_thesis_inquiries for delete
  to authenticated
  using (public.is_wi9ayah_admin());

-- -----------------------------------------------------------------------------
-- 4. Web Push Subscriptions (PWA student push notifications)
-- -----------------------------------------------------------------------------
create table if not exists public.wi9ayah_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.wi9ayah_students (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 10 and 2048),
  p256dh text not null check (char_length(p256dh) between 10 and 512),
  auth text not null check (char_length(auth) between 6 and 256),
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wi9ayah_push_student_id
  on public.wi9ayah_push_subscriptions (student_id);

alter table public.wi9ayah_push_subscriptions enable row level security;
revoke all on public.wi9ayah_push_subscriptions from anon, authenticated;
