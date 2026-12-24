import { createClient } from '@supabase/supabase-js';

export const STORAGE_BUCKET = 'wi9ayah-files';
export const AVATARS_BUCKET = 'wi9ayah-avatars';
export const RETENTION_DAYS = 365;
export const RETENTION_HOURS = RETENTION_DAYS * 24;
export const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const ADDITION_WAIT_HOURS = 24;
export const ADDITION_WAIT_MS = ADDITION_WAIT_HOURS * 60 * 60 * 1000;
export const PENDING_UPLOAD_TTL_MS = 60 * 60 * 1000; // 1 hour
export const UPLOAD_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const MAX_TEXT_LENGTH = 50_000;
export const MAX_MESSAGE_LENGTH = 5_000;
export const MAX_FILES_PER_SUBMISSION = 10;
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file (signed direct upload)
export const MAX_TOTAL_BYTES = 18 * 1024 * 1024; // 18 MB total
export const MAX_DIRECT_BASE64_TOTAL_BYTES = 2.5 * 1024 * 1024; // 2.5 MB for legacy single-POST JSON flow
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB max avatar image
// Far-future sentinel for registered account rows so periodic storage cleanup never removes them.
export const ACCOUNT_RETENTION_ISO = '2099-12-31T23:59:59.000Z';

export function getSupabaseSecretKey(env = process.env) {
  return env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVER_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function getSupabaseUrl(env = process.env) {
  return (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
}

export function createSupabaseAdmin(env = process.env) {
  const url = getSupabaseUrl(env);
  const key = getSupabaseSecretKey(env);
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
}

export function getAccountConfig(env = process.env) {
  const supabaseUrl = getSupabaseUrl(env);
  const supabaseKey = getSupabaseSecretKey(env);
  if (!supabaseUrl || !supabaseKey) return null;

  return {
    db: createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }),
    supabaseUrl,
    supabaseKey,
    tokenSecret: env.UPLOAD_TOKEN_SECRET || supabaseKey,
    rateLimitSalt: env.RATE_LIMIT_SALT || supabaseKey,
    allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS)
  };
}

export function getIntakeConfig(env = process.env) {
  const supabaseUrl = getSupabaseUrl(env);
  const supabaseKey = getSupabaseSecretKey(env);
  const mailKey = env.RESEND_API_KEY || '';
  const mailFrom = env.MAIL_FROM || '';
  const recipient = env.REQUEST_RECIPIENT_EMAIL || '';
  const enabled = env.WI9AYAH_INTAKE_ENABLED === 'true';

  if (!enabled || !supabaseUrl || !supabaseKey) {
    return null;
  }

  return {
    db: createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }),
    supabaseUrl,
    supabaseKey,
    mailKey,
    mailFrom,
    recipient,
    mailConfigured: Boolean(mailKey && mailFrom && recipient),
    tokenSecret: env.UPLOAD_TOKEN_SECRET || supabaseKey,
    rateLimitSalt: env.RATE_LIMIT_SALT || supabaseKey,
    allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS)
  };
}

export function getTrackConfig(env = process.env) {
  const supabaseUrl = getSupabaseUrl(env);
  const supabaseKey = getSupabaseSecretKey(env);
  const enabled = env.WI9AYAH_INTAKE_ENABLED === 'true';

  if (!enabled || !supabaseUrl || !supabaseKey) {
    return null;
  }

  return {
    db: createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }),
    supabaseUrl,
    supabaseKey,
    mailKey: env.RESEND_API_KEY || '',
    mailFrom: env.MAIL_FROM || '',
    recipient: env.REQUEST_RECIPIENT_EMAIL || '',
    tokenSecret: env.UPLOAD_TOKEN_SECRET || supabaseKey,
    rateLimitSalt: env.RATE_LIMIT_SALT || supabaseKey,
    allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS)
  };
}

export function getAdminConfig(env = process.env) {
  const supabaseUrl = getSupabaseUrl(env);
  const supabaseKey = getSupabaseSecretKey(env);
  if (!supabaseUrl || !supabaseKey) return null;
  return {
    db: createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }),
    supabaseUrl,
    supabaseKey,
    mailKey: env.RESEND_API_KEY || '',
    mailFrom: env.MAIL_FROM || '',
    recipient: env.REQUEST_RECIPIENT_EMAIL || '',
    tokenSecret: env.UPLOAD_TOKEN_SECRET || supabaseKey,
    rateLimitSalt: env.RATE_LIMIT_SALT || supabaseKey
  };
}

function parseAllowedOrigins(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}
