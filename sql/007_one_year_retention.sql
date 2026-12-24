-- =============================================================================
-- WI9AYAH PRO — 007_one_year_retention.sql
-- Replaces the 48-hour retention policy with 1 full year (365 days) storage
-- for student requests, additions, and files so students can access their
-- academic work year-round.
--
-- Safe to re-run (idempotent). Run in Supabase SQL Editor on ocyqaixjnqryhigaefyo.
-- =============================================================================

update public.wi9ayah_requests
  set expires_at = greatest(
    coalesce(delivered_at, created_at) + interval '365 days',
    now() + interval '365 days'
  )
  where expires_at < now() + interval '300 days';

update public.wi9ayah_additions
  set expires_at = greatest(
    created_at + interval '365 days',
    now() + interval '365 days'
  )
  where expires_at < now() + interval '300 days';

update public.wi9ayah_files
  set expires_at = greatest(
    created_at + interval '365 days',
    now() + interval '365 days'
  )
  where expires_at < now() + interval '300 days';
