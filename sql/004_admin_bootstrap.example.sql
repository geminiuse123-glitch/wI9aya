-- =============================================================================
-- WI9AYAH PRO — 004_admin_bootstrap.example.sql
-- Template to grant admin dashboard access to an existing Supabase Auth user.
--
-- Steps:
--   1. In Supabase Dashboard -> Authentication -> Users -> Add user
--      Create the owner/staff account with a strong password & confirmed email.
--   2. In Authentication -> Sign In / Providers -> Email:
--      Recommended: disable public "Enable Sign Ups" so strangers cannot register.
--   3. Replace 'owner@example.com' below with the exact email of that Auth user,
--      then run this query in the SQL Editor. Do NOT commit real staff emails.
-- =============================================================================

insert into public.wi9ayah_admins (user_id, email, role)
select id, email, 'owner'
from auth.users
where lower(email) = lower('owner@example.com')
on conflict (user_id) do update
  set email = excluded.email,
      role = excluded.role;

-- To add a staff member later:
-- insert into public.wi9ayah_admins (user_id, email, role)
-- select id, email, 'staff'
-- from auth.users
-- where lower(email) = lower('staff@example.com')
-- on conflict (user_id) do update set email = excluded.email, role = excluded.role;
