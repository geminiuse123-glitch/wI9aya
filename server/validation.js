import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  MAX_AVATAR_BYTES,
  MAX_DIRECT_BASE64_TOTAL_BYTES,
  MAX_FILES_PER_SUBMISSION,
  MAX_FILE_BYTES,
  MAX_MESSAGE_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_TOTAL_BYTES,
  UPLOAD_TOKEN_TTL_MS
} from './config.js';

export const ALLOWED_MIME_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp'
};

export const ALLOWED_IMAGE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp'
};

export const VALID_DOC_TYPES = ['university_research', 'report', 'thesis_plan', 'graduation_thesis', 'other'];
export const VALID_CITATION_STYLES = ['none', 'apa', 'mla', 'chicago', 'harvard'];
export const VALID_FONTS = ['default', 'traditional_arabic', 'amiri', 'cairo', 'times_new_roman', 'arial'];
export const VALID_SPACINGS = ['default', '1.0', '1.15', '1.5', '2.0'];
export const VALID_DEGREES = ['bachelor', 'master', 'phd'];

export const TRACKING_CODE_REGEX = /^WIQ-[A-Z0-9]{6}$/;
export const THESIS_CODE_REGEX = /^THS-[A-Z0-9]{6}$/;
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Unambiguous uppercase alphanumeric characters (excludes 0/O and 1/I for easier phone dictation/reading)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTrackingCode() {
  return 'WIQ-' + Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

export function generateThesisCode() {
  return 'THS-' + Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

export function normalizeTrackingCode(value) {
  return String(value ?? '').trim().toUpperCase();
}

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function sanitizeFilename(rawName) {
  const base = String(rawName ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .trim()
    .slice(0, 200);
  return cleaned;
}

export function getFileExtension(name) {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}

export function isValidExtension(ext) {
  return Object.prototype.hasOwnProperty.call(ALLOWED_MIME_TYPES, ext);
}

export function isValidImageExtension(ext) {
  return Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_TYPES, ext);
}

export function verifyFileMagicBytes(ext, bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buf.length < 4) return false;

  if (ext === 'pdf') {
    const head = buf.subarray(0, Math.min(buf.length, 1024));
    return head.includes(Buffer.from('%PDF-', 'ascii'));
  }

  if (ext === 'doc') {
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    return buf.length >= 8 && buf.subarray(0, 8).equals(ole);
  }

  if (ext === 'docx') {
    const b0 = buf[0], b1 = buf[1], b2 = buf[2], b3 = buf[3];
    if (b0 !== 0x50 || b1 !== 0x4b) return false;
    return (b2 === 0x03 && b3 === 0x04) || (b2 === 0x05 && b3 === 0x06) || (b2 === 0x07 && b3 === 0x08);
  }

  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') {
    return verifyImageMagicBytes(ext, buf);
  }

  return false;
}

export function verifyImageMagicBytes(ext, bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buf.length < 12) return false;

  if (ext === 'png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return buf.subarray(0, 8).equals(sig);
  }

  if (ext === 'jpg' || ext === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }

  if (ext === 'webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }

  return false;
}

export function validateAvatarBase64(rawAvatar) {
  if (!rawAvatar) return { avatar: null };
  if (typeof rawAvatar !== 'object' || typeof rawAvatar.name !== 'string' || typeof rawAvatar.content !== 'string') {
    return { error: 'invalid_avatar' };
  }
  const name = sanitizeFilename(rawAvatar.name);
  const ext = getFileExtension(name);
  if (!name || !isValidImageExtension(ext)) {
    return { error: 'unsupported_avatar_type' };
  }
  const content = rawAvatar.content.replace(/\s+/g, '');
  if (!content || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) {
    return { error: 'invalid_avatar' };
  }
  const bytes = Buffer.from(content, 'base64');
  if (!bytes.length) return { error: 'invalid_avatar' };
  if (bytes.length > MAX_AVATAR_BYTES) return { error: 'avatar_too_large' };
  if (!verifyImageMagicBytes(ext, bytes)) return { error: 'invalid_avatar' };

  return {
    avatar: {
      name,
      ext: ext === 'jpeg' ? 'jpg' : ext,
      bytes,
      size: bytes.length,
      contentType: ALLOWED_IMAGE_TYPES[ext]
    }
  };
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function signUploadToken(payload, secret, ttlMs = UPLOAD_TOKEN_TTL_MS) {
  const data = {
    ...payload,
    exp: Date.now() + ttlMs
  };
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUploadToken(token, secret, expectedScope) {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = createHmac('sha256', secret).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
    return null;
  }

  if (expectedScope) {
    for (const [k, v] of Object.entries(expectedScope)) {
      if (payload[k] !== v) return null;
    }
  }

  return payload;
}

export function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function validateFileManifest(rawFiles, hasText) {
  if (rawFiles === undefined || rawFiles === null) rawFiles = [];
  if (!Array.isArray(rawFiles)) return { error: 'invalid_files' };
  if (rawFiles.length > MAX_FILES_PER_SUBMISSION) return { error: 'too_many_files' };
  if (!hasText && rawFiles.length === 0) return { error: 'content_required' };

  const files = [];
  let total = 0;

  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') return { error: 'invalid_files' };
    const name = sanitizeFilename(item.name);
    const ext = getFileExtension(name);
    if (!name || !isValidExtension(ext)) return { error: 'unsupported_file_type' };

    const size = Number(item.size);
    if (!Number.isFinite(size) || !Number.isInteger(size) || size <= 0) {
      return { error: 'invalid_file_size' };
    }
    if (size > MAX_FILE_BYTES) {
      return { error: 'file_too_large' };
    }
    total += size;
    if (total > MAX_TOTAL_BYTES) {
      return { error: 'total_size_exceeded' };
    }

    files.push({
      name,
      ext,
      size,
      contentType: ALLOWED_MIME_TYPES[ext]
    });
  }

  return { files, totalBytes: total };
}

export function validateBase64Files(rawFiles, hasText) {
  if (rawFiles === undefined || rawFiles === null) rawFiles = [];
  if (!Array.isArray(rawFiles)) return { error: 'invalid_files' };
  if (rawFiles.length > MAX_FILES_PER_SUBMISSION) return { error: 'too_many_files' };
  if (!hasText && rawFiles.length === 0) return { error: 'content_required' };

  const files = [];
  let total = 0;

  for (const item of rawFiles) {
    if (!item || typeof item.name !== 'string' || typeof item.content !== 'string') {
      return { error: 'invalid_files' };
    }
    const name = sanitizeFilename(item.name);
    const ext = getFileExtension(name);
    if (!name || !isValidExtension(ext)) return { error: 'unsupported_file_type' };

    const content = item.content.replace(/\s+/g, '');
    if (!content || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) {
      return { error: 'invalid_file_content' };
    }

    const bytes = Buffer.from(content, 'base64');
    if (!bytes.length) return { error: 'invalid_file_size' };
    if (bytes.length > MAX_FILE_BYTES) return { error: 'file_too_large' };
    total += bytes.length;
    if (total > MAX_DIRECT_BASE64_TOTAL_BYTES) return { error: 'total_size_exceeded' };

    if (!verifyFileMagicBytes(ext, bytes)) {
      return { error: 'invalid_file_content' };
    }

    files.push({
      name,
      ext,
      size: bytes.length,
      bytes,
      contentType: ALLOWED_MIME_TYPES[ext],
      sha256: sha256Hex(bytes)
    });
  }

  return { files, totalBytes: total };
}

export function validateSignupInput(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'invalid_request' };
  }

  const first = String(body.first ?? '').trim();
  const last = String(body.last ?? '').trim();
  const email = String(body.email ?? '').trim();
  const password = String(body.password ?? '');
  const terms = body.terms === true;

  if (!first || !last) return { error: 'missing_name' };
  if (first.length > 100 || last.length > 100) return { error: 'invalid_name' };
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) return { error: 'invalid_email' };
  if (password.length < 8 || password.length > 128) return { error: 'weak_password' };
  if (!terms) return { error: 'terms_required' };

  const avatarCheck = validateAvatarBase64(body.avatar);
  if (avatarCheck.error) return { error: avatarCheck.error };
  if (!avatarCheck.avatar) return { error: 'avatar_required' };

  return {
    data: {
      first,
      last,
      email,
      emailNormalized: normalizeEmail(email),
      password,
      terms: true,
      avatar: avatarCheck.avatar
    }
  };
}

export function validateProfileUpdate(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  const first = String(body.first ?? '').trim();
  const last = String(body.last ?? '').trim();
  if (!first || !last) return { error: 'missing_name' };
  if (first.length > 100 || last.length > 100) return { error: 'invalid_name' };

  const removeAvatar = body.removeAvatar === true;
  const avatarCheck = removeAvatar ? { avatar: null } : validateAvatarBase64(body.avatar);
  if (avatarCheck.error) return { error: avatarCheck.error };

  return {
    data: { first, last, removeAvatar, avatar: avatarCheck.avatar }
  };
}

export function validateSupportMessage(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  const text = String(body.body ?? body.text ?? '').trim();
  if (!text) return { error: 'message_required' };
  if (text.length > MAX_MESSAGE_LENGTH) return { error: 'message_too_long' };
  return { data: { body: text } };
}

export function validateFormattingPrefs(body) {
  const docType = VALID_DOC_TYPES.includes(body?.docType) ? body.docType : 'other';
  const citationStyle = VALID_CITATION_STYLES.includes(body?.citationStyle) ? body.citationStyle : 'none';
  const fontChoice = VALID_FONTS.includes(body?.fontChoice) ? body.fontChoice : 'default';
  const lineSpacing = VALID_SPACINGS.includes(body?.lineSpacing) ? body.lineSpacing : 'default';
  const formattingNotes = String(body?.formattingNotes ?? '').trim().slice(0, 2000);
  return { docType, citationStyle, fontChoice, lineSpacing, formattingNotes };
}

export function validateRatingInput(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  const requestId = String(body.requestId ?? '').trim();
  const rating = Number(body.rating);
  const comment = String(body.comment ?? '').trim().slice(0, 1000);
  if (!UUID_REGEX.test(requestId)) return { error: 'invalid_request_id' };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: 'invalid_rating' };
  return { data: { requestId, rating, comment } };
}

export function validateRevisionInput(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  const requestId = String(body.requestId ?? '').trim();
  const note = String(body.note ?? '').trim();
  if (!UUID_REGEX.test(requestId)) return { error: 'invalid_request_id' };
  if (!note) return { error: 'revision_note_required' };
  if (note.length > 2000) return { error: 'text_too_long' };
  return { data: { requestId, note } };
}

export function validateThesisInquiry(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'invalid_request' };
  }
  const first = String(body.first ?? '').trim();
  const last = String(body.last ?? '').trim();
  const rawWhatsapp = String(body.whatsapp ?? '').trim();
  const cleanDigits = rawWhatsapp.replace(/[^\d+]/g, '');
  const digitsOnly = cleanDigits.replace(/\D/g, '');
  const degree = String(body.degree ?? '').trim();
  const topic = String(body.topic ?? '').trim();
  const notes = String(body.notes ?? '').trim().slice(0, 2000);
  const lang = body.lang === 'en' ? 'en' : 'ar';

  if (!first || !last) return { error: 'missing_name' };
  if (first.length > 100 || last.length > 100) return { error: 'invalid_name' };
  if (digitsOnly.length < 7 || digitsOnly.length > 16 || cleanDigits.length > 32) return { error: 'invalid_whatsapp' };
  if (!VALID_DEGREES.includes(degree)) return { error: 'invalid_degree' };
  if (topic.length < 3 || topic.length > 500) return { error: 'invalid_topic' };

  return {
    data: {
      first,
      last,
      whatsapp: cleanDigits,
      degree,
      topic,
      notes,
      lang
    }
  };
}

export function validatePushSubscription(body) {
  const sub = body?.subscription;
  if (!sub || typeof sub !== 'object') return { error: 'invalid_subscription' };
  const endpoint = String(sub.endpoint ?? '').trim();
  const p256dh = String(sub.keys?.p256dh ?? '').trim();
  const auth = String(sub.keys?.auth ?? '').trim();
  if (!endpoint.startsWith('https://') || endpoint.length > 2048) return { error: 'invalid_subscription' };
  if (p256dh.length < 10 || p256dh.length > 512) return { error: 'invalid_subscription' };
  if (auth.length < 6 || auth.length > 256) return { error: 'invalid_subscription' };
  return { data: { endpoint, p256dh, auth } };
}

export function validatePrepareRequest(body, { requireIdentity = true, allowPaid = false } = {}) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'invalid_request' };
  }

  const first = String(body.first ?? '').trim();
  const last = String(body.last ?? '').trim();
  const email = String(body.email ?? '').trim();
  const text = String(body.text ?? '').trim();
  const service = String(body.service ?? 'free').trim();
  const lang = body.lang === 'en' ? 'en' : 'ar';

  if (requireIdentity) {
    if (!first || !last) return { error: 'missing_name' };
    if (first.length > 100 || last.length > 100) return { error: 'invalid_name' };
    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) return { error: 'invalid_email' };
  }
  if (text.length > MAX_TEXT_LENGTH) return { error: 'text_too_long' };
  if (service === 'paid' && !allowPaid) return { error: 'service_coming_soon' };
  if (!['free', 'paid'].includes(service)) return { error: 'invalid_service' };
  if (body.consent !== true) return { error: 'consent_required' };

  const manifest = validateFileManifest(body.files, Boolean(text));
  if (manifest.error) return { error: manifest.error };

  const prefs = validateFormattingPrefs(body);

  return {
    data: {
      first,
      last,
      email,
      emailNormalized: email ? normalizeEmail(email) : '',
      text,
      service,
      lang,
      ...prefs,
      files: manifest.files
    }
  };
}

export function validateDirectRequest(body, { requireIdentity = true, allowPaid = false } = {}) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'invalid_request' };
  }

  const first = String(body.first ?? '').trim();
  const last = String(body.last ?? '').trim();
  const email = String(body.email ?? '').trim();
  const text = String(body.text ?? '').trim();
  const service = String(body.service ?? 'free').trim();
  const lang = body.lang === 'en' ? 'en' : 'ar';

  if (requireIdentity) {
    if (!first || !last) return { error: 'missing_name' };
    if (first.length > 100 || last.length > 100) return { error: 'invalid_name' };
    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) return { error: 'invalid_email' };
  }
  if (text.length > MAX_TEXT_LENGTH) return { error: 'text_too_long' };
  if (service === 'paid' && !allowPaid) return { error: 'service_coming_soon' };
  if (!['free', 'paid'].includes(service)) return { error: 'invalid_service' };
  if (body.consent !== true) return { error: 'consent_required' };

  const parsedFiles = validateBase64Files(body.files, Boolean(text));
  if (parsedFiles.error) return { error: parsedFiles.error };

  const prefs = validateFormattingPrefs(body);

  return {
    data: {
      first,
      last,
      email,
      emailNormalized: email ? normalizeEmail(email) : '',
      text,
      service,
      lang,
      ...prefs,
      files: parsedFiles.files
    }
  };
}

export function validatePrepareAddition(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'invalid_request' };
  }

  const code = normalizeTrackingCode(body.code);
  if (!TRACKING_CODE_REGEX.test(code)) return { error: 'invalid_tracking_code' };

  const text = String(body.text ?? '').trim();
  if (text.length > MAX_TEXT_LENGTH) return { error: 'text_too_long' };

  const manifest = validateFileManifest(body.files, Boolean(text));
  if (manifest.error) return { error: manifest.error };

  return { data: { code, text, files: manifest.files } };
}

export function validateDirectAddition(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_request' };
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { error: 'invalid_request' };
  }

  const code = normalizeTrackingCode(body.code);
  if (!TRACKING_CODE_REGEX.test(code)) return { error: 'invalid_tracking_code' };

  const text = String(body.text ?? '').trim();
  if (text.length > MAX_TEXT_LENGTH) return { error: 'text_too_long' };

  const parsedFiles = validateBase64Files(body.files, Boolean(text));
  if (parsedFiles.error) return { error: parsedFiles.error };

  return { data: { code, text, files: parsedFiles.files } };
}
