import { PENDING_UPLOAD_TTL_MS, STORAGE_BUCKET } from './config.js';
import { removeStoragePaths } from './storageHelpers.js';

/**
 * Lists all objects in a Supabase Storage bucket (two-level folder layout:
 * `${requestId}/${fileName}` or nested paths).
 */
async function listAllBucketObjects(db, bucket = STORAGE_BUCKET, prefix = '') {
  const results = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit, offset });
    if (error) {
      return { objects: results, error: error.message || 'storage_list_failed' };
    }
    if (!data || !data.length) break;

    for (const entry of data) {
      const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      // Folders returned by Supabase list have id === null or no metadata
      if (!entry.id && !entry.metadata) {
        const nested = await listAllBucketObjects(db, bucket, fullPath);
        if (nested.error) return { objects: results.concat(nested.objects), error: nested.error };
        results.push(...nested.objects);
      } else {
        results.push({
          path: fullPath,
          createdAt: entry.created_at || entry.updated_at || null
        });
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return { objects: results, error: null };
}

/**
 * Deletes a single request (and its associated additions, files, and storage objects).
 * Removes Storage binaries first; if storage removal fails, keeps DB records so
 * cleanup can retry safely without leaving orphaned sensitive files.
 */
export async function purgeSingleRequest(db, requestId, bucket = STORAGE_BUCKET) {
  const { data: reqRow, error: reqErr } = await db
    .from('wi9ayah_requests')
    .select('id, student_id')
    .eq('id', requestId)
    .maybeSingle();

  if (reqErr) return { ok: false, error: 'db_error' };
  if (!reqRow) return { ok: false, error: 'not_found' };

  const { data: files, error: filesErr } = await db
    .from('wi9ayah_files')
    .select('id, storage_path')
    .eq('request_id', requestId);

  if (filesErr) return { ok: false, error: 'db_error' };

  const paths = (files || []).map(f => f.storage_path).filter(Boolean);
  let removedStorage = 0;

  if (paths.length) {
    const rm = await removeStoragePaths(db, paths, bucket);
    if (rm.failed.length) {
      return { ok: false, error: 'storage_remove_failed', failed: rm.failed };
    }
    removedStorage = rm.removed.length;
  }

  const { error: delReqErr } = await db
    .from('wi9ayah_requests')
    .delete()
    .eq('id', requestId);

  if (delReqErr) return { ok: false, error: 'db_error' };

  // Remove student row ONLY if it is an anonymous legacy record (user_id is null)
  // and no other requests remain for them. Registered accounts persist!
  const { data: stuRow } = await db
    .from('wi9ayah_students')
    .select('id, user_id')
    .eq('id', reqRow.student_id)
    .maybeSingle();

  let deletedStudent = 0;
  if (stuRow && !stuRow.user_id) {
    const { data: remaining } = await db
      .from('wi9ayah_requests')
      .select('id')
      .eq('student_id', reqRow.student_id)
      .limit(1);

    if (!remaining || remaining.length === 0) {
      const { error: delStuErr } = await db
        .from('wi9ayah_students')
        .delete()
        .eq('id', reqRow.student_id);
      if (!delStuErr) deletedStudent = 1;
    }
  }

  return {
    ok: true,
    deletedStorageObjects: removedStorage,
    deletedRequests: 1,
    deletedFiles: paths.length,
    deletedStudents: deletedStudent
  };
}

/**
 * Enforces the 1-year (365-day) retention policy across Supabase Storage and Database.
 *
 * Deletion ordering guarantee:
 *   1. Identify expired requests (> 365 days), expired additions, abandoned pending uploads (> 1h), and expired files.
 *   2. Remove real binary objects from Storage API FIRST.
 *   3. Only delete DB rows for requests/additions whose storage binaries were confirmed removed!
 *   4. Sweep any orphaned storage objects older than 1 hour not tracked in wi9ayah_files.
 *   5. Delete orphaned expired students (with zero remaining requests).
 *   6. Delete expired rate-limit buckets.
 */
export async function runRetentionCleanup({
  db,
  bucket = STORAGE_BUCKET,
  now = new Date(),
  dryRun = false
}) {
  const nowIso = now.toISOString();
  const orphanCutoffMs = now.getTime() - PENDING_UPLOAD_TTL_MS;

  const summary = {
    checkedAt: nowIso,
    dryRun,
    expiredRequestsFound: 0,
    abandonedRequestsFound: 0,
    abandonedAdditionsFound: 0,
    expiredFilesFound: 0,
    orphanStorageObjectsFound: 0,
    deletedStorageObjects: 0,
    deletedRequests: 0,
    deletedAdditions: 0,
    deletedFiles: 0,
    deletedStudents: 0,
    deletedRateLimits: 0,
    errors: []
  };

  // 1. Gather expired or abandoned requests
  const { data: expiredReqs, error: expReqErr } = await db
    .from('wi9ayah_requests')
    .select('id, student_id, upload_state, expires_at, pending_expires_at')
    .or(`expires_at.lte.${nowIso},and(upload_state.eq.pending,pending_expires_at.lte.${nowIso})`);

  if (expReqErr) {
    summary.errors.push(`query_requests: ${expReqErr.message || expReqErr.code}`);
    return summary;
  }

  const reqIdsToDelete = new Set((expiredReqs || []).map(r => r.id));
  summary.expiredRequestsFound = (expiredReqs || []).filter(r => Date.parse(r.expires_at) <= now.getTime()).length;
  summary.abandonedRequestsFound = (expiredReqs || []).filter(
    r => r.upload_state === 'pending' && r.pending_expires_at && Date.parse(r.pending_expires_at) <= now.getTime()
  ).length;

  // 2. Gather abandoned additions whose parent request is still active
  const { data: abandonedAdds, error: abAddErr } = await db
    .from('wi9ayah_additions')
    .select('id, request_id, upload_state, expires_at, pending_expires_at')
    .or(`expires_at.lte.${nowIso},and(upload_state.eq.pending,pending_expires_at.lte.${nowIso})`);

  if (abAddErr) {
    summary.errors.push(`query_additions: ${abAddErr.message || abAddErr.code}`);
    return summary;
  }

  const addIdsToDelete = new Set(
    (abandonedAdds || [])
      .filter(a => !reqIdsToDelete.has(a.request_id))
      .map(a => a.id)
  );
  summary.abandonedAdditionsFound = addIdsToDelete.size;

  // 3. Gather all files tied to those requests/additions OR individually expired
  const { data: allFiles, error: filesErr } = await db
    .from('wi9ayah_files')
    .select('id, request_id, addition_id, storage_path, expires_at, upload_state');

  if (filesErr) {
    summary.errors.push(`query_files: ${filesErr.message || filesErr.code}`);
    return summary;
  }

  const liveFiles = allFiles || [];
  const filesToDelete = liveFiles.filter(f =>
    reqIdsToDelete.has(f.request_id) ||
    (f.addition_id && addIdsToDelete.has(f.addition_id)) ||
    Date.parse(f.expires_at) <= now.getTime()
  );
  summary.expiredFilesFound = filesToDelete.length;

  // Track which requests/additions are blocked by storage removal failure
  const blockedReqIds = new Set();
  const blockedAddIds = new Set();
  const blockedFileIds = new Set();

  if (!dryRun && filesToDelete.length) {
    // Delete files per path batch; if a batch fails, mark affected requests/additions blocked for retry
    const paths = filesToDelete.map(f => f.storage_path).filter(Boolean);
    const rm = await removeStoragePaths(db, paths, bucket);
    summary.deletedStorageObjects += rm.removed.length;

    const failedPaths = new Set();
    for (const fail of rm.failed) {
      summary.errors.push(`storage_remove: ${fail.error}`);
      for (const p of fail.paths) failedPaths.add(p);
    }

    for (const f of filesToDelete) {
      if (failedPaths.has(f.storage_path)) {
        blockedFileIds.add(f.id);
        blockedReqIds.add(f.request_id);
        if (f.addition_id) blockedAddIds.add(f.addition_id);
      }
    }
  }

  const safeReqIds = [...reqIdsToDelete].filter(id => !blockedReqIds.has(id));
  const safeAddIds = [...addIdsToDelete].filter(id => !blockedAddIds.has(id));
  const standaloneFileIds = filesToDelete
    .filter(f =>
      !blockedFileIds.has(f.id) &&
      !safeReqIds.includes(f.request_id) &&
      !(f.addition_id && safeAddIds.includes(f.addition_id))
    )
    .map(f => f.id);

  if (!dryRun) {
    if (standaloneFileIds.length) {
      const { error } = await db.from('wi9ayah_files').delete().in('id', standaloneFileIds);
      if (error) summary.errors.push(`delete_files: ${error.message || error.code}`);
      else summary.deletedFiles += standaloneFileIds.length;
    }

    if (safeAddIds.length) {
      const addFileCount = filesToDelete.filter(f => f.addition_id && safeAddIds.includes(f.addition_id) && !blockedFileIds.has(f.id)).length;
      const { error } = await db.from('wi9ayah_additions').delete().in('id', safeAddIds);
      if (error) summary.errors.push(`delete_additions: ${error.message || error.code}`);
      else {
        summary.deletedAdditions += safeAddIds.length;
        summary.deletedFiles += addFileCount;
      }
    }

    if (safeReqIds.length) {
      const reqFileCount = filesToDelete.filter(f => safeReqIds.includes(f.request_id) && !blockedFileIds.has(f.id)).length;
      const reqAddCount = (abandonedAdds || []).filter(a => safeReqIds.includes(a.request_id)).length;
      const { error } = await db.from('wi9ayah_requests').delete().in('id', safeReqIds);
      if (error) summary.errors.push(`delete_requests: ${error.message || error.code}`);
      else {
        summary.deletedRequests += safeReqIds.length;
        summary.deletedFiles += reqFileCount;
        summary.deletedAdditions += reqAddCount;
      }
    }
  }

  // 4. Sweep orphaned storage objects (no DB record AND older than 1 hour)
  const { objects: bucketObjects, error: listErr } = await listAllBucketObjects(db, bucket);
  if (listErr) {
    summary.errors.push(`storage_list: ${listErr}`);
  } else {
    const deletedFileIds = new Set(
      dryRun ? [] : filesToDelete.filter(f => !blockedFileIds.has(f.id)).map(f => f.id)
    );
    const remainingDbPaths = new Set(
      liveFiles
        .filter(f => !deletedFileIds.has(f.id))
        .map(f => f.storage_path)
    );
    const orphanPaths = bucketObjects
      .filter(obj => {
        if (remainingDbPaths.has(obj.path)) return false;
        if (!obj.createdAt) return true;
        return Date.parse(obj.createdAt) <= orphanCutoffMs;
      })
      .map(obj => obj.path);

    summary.orphanStorageObjectsFound = orphanPaths.length;

    if (!dryRun && orphanPaths.length) {
      const rmOrphans = await removeStoragePaths(db, orphanPaths, bucket);
      summary.deletedStorageObjects += rmOrphans.removed.length;
      for (const fail of rmOrphans.failed) {
        summary.errors.push(`orphan_remove: ${fail.error}`);
      }
    }
  }

  // 5. Delete orphaned expired ANONYMOUS students (never delete registered user accounts!)
  const { data: expiredStudents, error: stuErr } = await db
    .from('wi9ayah_students')
    .select('id, user_id')
    .lte('expires_at', nowIso);

  if (stuErr) {
    summary.errors.push(`query_students: ${stuErr.message || stuErr.code}`);
  } else if (expiredStudents?.length) {
    const anonymousExpired = expiredStudents.filter(s => !s.user_id);
    const { data: activeReqs, error: actErr } = await db
      .from('wi9ayah_requests')
      .select('student_id');

    if (actErr) {
      summary.errors.push(`query_active_requests: ${actErr.message || actErr.code}`);
    } else {
      const studentsWithRequests = new Set((activeReqs || []).map(r => r.student_id));
      const orphanStudentIds = anonymousExpired
        .map(s => s.id)
        .filter(id => !studentsWithRequests.has(id));

      if (dryRun) {
        summary.deletedStudents = orphanStudentIds.length;
      } else if (orphanStudentIds.length) {
        const { error: delStuErr } = await db
          .from('wi9ayah_students')
          .delete()
          .in('id', orphanStudentIds);
        if (delStuErr) summary.errors.push(`delete_students: ${delStuErr.message || delStuErr.code}`);
        else summary.deletedStudents += orphanStudentIds.length;
      }
    }
  }

  // 6. Delete expired rate limit buckets
  if (!dryRun) {
    const { data: deletedBuckets, error: rlErr } = await db
      .from('wi9ayah_rate_limits')
      .delete()
      .lte('expires_at', nowIso)
      .select('bucket_key');

    if (rlErr) {
      summary.errors.push(`delete_rate_limits: ${rlErr.message || rlErr.code}`);
    } else {
      summary.deletedRateLimits = deletedBuckets?.length || 0;
    }
  }

  return summary;
}
