import { createHash } from 'node:crypto';
import { getClientIp } from './http.js';

/**
 * Privacy-preserving rate limit check using salted SHA-256 of client IP + action.
 * No raw IP addresses are ever stored in Supabase.
 */
export async function checkRateLimit({ db, req, action, maxHits, windowSeconds, salt }) {
  const ip = getClientIp(req);
  const bucketKey = createHash('sha256')
    .update(`${salt}:${action}:${ip}`)
    .digest('hex');

  try {
    const { data, error } = await db.rpc('wi9ayah_check_rate_limit', {
      p_bucket_key: bucketKey,
      p_max_hits: maxHits,
      p_window_seconds: windowSeconds
    });

    if (error) {
      // Fail open only if rate-limit RPC is missing or temporarily unavailable
      // so legitimate students aren't locked out by a missing optional RPC.
      console.error('[rate-limit] RPC error:', error.code || error.message);
      return { allowed: true, degraded: true };
    }

    return { allowed: data === true, degraded: false };
  } catch (err) {
    console.error('[rate-limit] Unexpected error:', err?.message || err);
    return { allowed: true, degraded: true };
  }
}
