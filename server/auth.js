import { ACCOUNT_RETENTION_ISO } from './config.js';
import { getBearerToken } from './http.js';
import { normalizeEmail } from './validation.js';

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

/**
 * Verifies a Supabase Auth Bearer JWT for any registered student account and
 * returns their linked wi9ayah_students profile row.
 */
export async function requireUser(req, db) {
  const token = getBearerToken(req);
  if (!token) {
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  let user;
  try {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user?.id || !data.user.email) {
      return { ok: false, status: 401, error: 'unauthorized' };
    }
    user = data.user;
  } catch {
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  // Prefer lookup by user_id
  let { data: student, error: stuErr } = await db
    .from('wi9ayah_students')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (stuErr) {
    return { ok: false, status: 503, error: 'service_unavailable' };
  }

  if (!student) {
    const emailNorm = normalizeEmail(user.email);
    const meta = user.user_metadata || {};
    const first = String(meta.first_name || user.email.split('@')[0] || 'Student').trim().slice(0, 100);
    const last = String(meta.last_name || '-').trim().slice(0, 100);
    const nowIso = new Date().toISOString();

    // Link existing legacy row with matching email if unlinked, otherwise insert new profile
    const { data: legacy } = await db
      .from('wi9ayah_students')
      .select('*')
      .eq('email_normalized', emailNorm)
      .maybeSingle();

    if (legacy && !legacy.user_id) {
      const { data: linked, error: linkErr } = await db
        .from('wi9ayah_students')
        .update({
          user_id: user.id,
          first_name: meta.first_name || legacy.first_name,
          last_name: meta.last_name || legacy.last_name,
          expires_at: ACCOUNT_RETENTION_ISO,
          updated_at: nowIso
        })
        .eq('id', legacy.id)
        .select('*')
        .single();
      if (!linkErr && linked) student = linked;
    } else if (!legacy) {
      const { data: created, error: insErr } = await db
        .from('wi9ayah_students')
        .insert({
          user_id: user.id,
          email: user.email,
          email_normalized: emailNorm,
          first_name: first,
          last_name: last,
          terms_accepted: meta.terms_accepted === true,
          terms_accepted_at: meta.terms_accepted === true ? nowIso : null,
          created_at: nowIso,
          updated_at: nowIso,
          expires_at: ACCOUNT_RETENTION_ISO
        })
        .select('*')
        .single();
      if (!insErr && created) student = created;
    }
  }

  if (!student) {
    return { ok: false, status: 403, error: 'profile_unavailable' };
  }

  return { ok: true, user, student };
}
