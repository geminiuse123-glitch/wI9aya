import { getBearerToken } from './http.js';

/**
 * Verifies a Supabase Auth Bearer JWT and confirms the user is listed in public.wi9ayah_admins.
 * Fails closed on any missing token, invalid signature, expired JWT, or non-staff user.
 */
export async function requireAdmin(req, db) {
  const token = getBearerToken(req);
  if (!token) {
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  let user;
  try {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user?.id) {
      return { ok: false, status: 401, error: 'unauthorized' };
    }
    user = data.user;
  } catch {
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  const { data: adminRow, error: adminErr } = await db
    .from('wi9ayah_admins')
    .select('user_id, email, role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (adminErr) {
    return { ok: false, status: 503, error: 'service_unavailable' };
  }
  if (!adminRow) {
    return { ok: false, status: 403, error: 'forbidden' };
  }

  return { ok: true, user, admin: adminRow };
}
