import { STORAGE_BUCKET } from './config.js';
import { sha256Hex, verifyFileMagicBytes } from './validation.js';

/**
 * Upserts a student record by normalized email and extends expires_at so the
 * student row remains valid for as long as any active request belongs to them.
 */
export async function upsertStudent(db, { first, last, email, emailNormalized, expiresAt }) {
  const { data: existing, error: findErr } = await db
    .from('wi9ayah_students')
    .select('id, expires_at')
    .eq('email_normalized', emailNormalized)
    .maybeSingle();

  if (findErr) {
    return { error: findErr };
  }

  const nowIso = new Date().toISOString();

  if (existing) {
    const nextExpiry = Date.parse(existing.expires_at) > Date.parse(expiresAt)
      ? existing.expires_at
      : expiresAt;

    const { data: updated, error: updErr } = await db
      .from('wi9ayah_students')
      .update({
        email,
        first_name: first,
        last_name: last,
        updated_at: nowIso,
        expires_at: nextExpiry
      })
      .eq('id', existing.id)
      .select('id, email, first_name, last_name, expires_at')
      .single();

    return updErr ? { error: updErr } : { student: updated };
  }

  const { data: created, error: insErr } = await db
    .from('wi9ayah_students')
    .insert({
      email,
      email_normalized: emailNormalized,
      first_name: first,
      last_name: last,
      created_at: nowIso,
      updated_at: nowIso,
      expires_at: expiresAt
    })
    .select('id, email, first_name, last_name, expires_at')
    .single();

  if (!insErr) return { student: created };

  // Handle race condition where two concurrent requests inserted the same email.
  if (insErr.code === '23505') {
    const { data: retryRow, error: retryErr } = await db
      .from('wi9ayah_students')
      .select('id, email, first_name, last_name, expires_at')
      .eq('email_normalized', emailNormalized)
      .single();
    return retryErr ? { error: retryErr } : { student: retryRow };
  }

  return { error: insErr };
}

/**
 * Safely removes storage paths in batches of 100.
 */
export async function removeStoragePaths(db, paths, bucket = STORAGE_BUCKET) {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  const removed = [];
  const failed = [];

  for (let i = 0; i < uniquePaths.length; i += 100) {
    const batch = uniquePaths.slice(i, i + 100);
    const { error } = await db.storage.from(bucket).remove(batch);
    if (error) {
      failed.push({ paths: batch, error: error.message || 'storage_remove_failed' });
    } else {
      removed.push(...batch);
    }
  }

  return { removed, failed };
}

/**
 * Downloads uploaded objects from private Storage, verifies size limits and
 * magic bytes, and returns Buffers ready for hashing & email attachment.
 */
export async function downloadAndVerifyFiles(db, fileRows, { maxFileBytes, maxTotalBytes, bucket = STORAGE_BUCKET }) {
  const verified = [];
  let totalBytes = 0;

  for (const row of fileRows) {
    const { data: blob, error } = await db.storage.from(bucket).download(row.storage_path);
    if (error || !blob) {
      return { error: 'missing_uploaded_file', failedFile: row.original_name };
    }

    const arrayBuffer = await blob.arrayBuffer();
    const bytes = Buffer.from(arrayBuffer);

    if (!bytes.length) {
      return { error: 'invalid_file_size', failedFile: row.original_name };
    }
    if (bytes.length > maxFileBytes) {
      return { error: 'file_too_large', failedFile: row.original_name };
    }
    totalBytes += bytes.length;
    if (totalBytes > maxTotalBytes) {
      return { error: 'total_size_exceeded', failedFile: row.original_name };
    }

    const dotIdx = row.original_name.lastIndexOf('.');
    const ext = dotIdx > 0 ? row.original_name.slice(dotIdx + 1).toLowerCase() : '';
    if (!verifyFileMagicBytes(ext, bytes)) {
      return { error: 'invalid_file_content', failedFile: row.original_name };
    }

    verified.push({
      id: row.id,
      name: row.original_name,
      storagePath: row.storage_path,
      contentType: row.content_type,
      size: bytes.length,
      sha256: sha256Hex(bytes),
      bytes
    });
  }

  return { files: verified };
}
