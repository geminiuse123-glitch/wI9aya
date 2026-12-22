import { randomUUID } from 'node:crypto';
import { requireUser } from './auth.js';
import {
  ADDITION_WAIT_MS,
  getTrackConfig,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  PENDING_UPLOAD_TTL_MS,
  STORAGE_BUCKET
} from './config.js';
import { isOriginAllowed, readJsonBody, respond } from './http.js';
import { buildNotificationEmail, sendResendEmail } from './mailer.js';
import { checkRateLimit } from './rateLimit.js';
import { downloadAndVerifyFiles, removeStoragePaths } from './storageHelpers.js';
import {
  normalizeTrackingCode,
  signUploadToken,
  TRACKING_CODE_REGEX,
  UUID_REGEX,
  validateDirectAddition,
  validatePrepareAddition,
  verifyUploadToken
} from './validation.js';

export function createTrackHandler({
  getConfig = getTrackConfig,
  fetchImpl = globalThis.fetch,
  nowFn = () => new Date()
} = {}) {
  return async function trackHandler(req, res) {
    if (req.method !== 'POST') {
      return respond(res, 405, { error: 'method_not_allowed' });
    }

    let config;
    try {
      config = getConfig();
    } catch {
      return respond(res, 503, { error: 'service_unavailable' });
    }
    if (!config) {
      return respond(res, 503, { error: 'service_unavailable' });
    }

    if (!isOriginAllowed(req, config.allowedOrigins)) {
      return respond(res, 403, { error: 'forbidden_origin' });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return respond(res, err?.code === 'body_too_large' ? 413 : 400, {
        error: err?.code === 'body_too_large' ? 'body_too_large' : 'invalid_request'
      });
    }

    const action = body?.action || 'lookup';

    if (action === 'lookup') {
      const rl = await checkRateLimit({
        db: config.db,
        req,
        action: 'track_lookup',
        maxHits: 40,
        windowSeconds: 900,
        salt: config.rateLimitSalt
      });
      if (!rl.allowed) return respond(res, 429, { error: 'rate_limited' });
      return handleLookup(config, body, res, nowFn);
    }

    // Additions require authenticated account ownership!
    const auth = await requireUser(req, config.db);
    if (!auth.ok) {
      return respond(res, auth.status, { error: auth.error });
    }

    if (action === 'complete_addition') {
      return handleCompleteAddition(config, auth, body, res, fetchImpl, nowFn);
    }

    if (action === 'prepare_addition' || action === 'add') {
      const rl = await checkRateLimit({
        db: config.db,
        req,
        action: 'addition_submit',
        maxHits: 15,
        windowSeconds: 3600,
        salt: config.rateLimitSalt
      });
      if (!rl.allowed) return respond(res, 429, { error: 'rate_limited' });
      if (action === 'prepare_addition') {
        return handlePrepareAddition(config, auth, body, res, fetchImpl, nowFn);
      }
      return handleDirectAddition(config, auth, body, res, fetchImpl, nowFn);
    }

    return respond(res, 400, { error: 'invalid_action' });
  };
}

/**
 * Returns strictly non-PII status info for cross-device tracking.
 */
async function handleLookup(config, body, res, nowFn) {
  const code = normalizeTrackingCode(body?.code);
  if (!TRACKING_CODE_REGEX.test(code)) {
    return respond(res, 200, { found: false });
  }

  try {
    const { data: request, error } = await config.db
      .from('wi9ayah_requests')
      .select('id, tracking_code, service, status, upload_state, created_at, expires_at')
      .eq('tracking_code', code)
      .maybeSingle();

    if (error) return respond(res, 503, { error: 'service_unavailable' });
    const nowMs = nowFn().getTime();
    if (!request || request.upload_state !== 'ready' || Date.parse(request.expires_at) <= nowMs) {
      return respond(res, 200, { found: false });
    }

    const { data: additions } = await config.db
      .from('wi9ayah_additions')
      .select('id, wait_until, upload_state')
      .eq('request_id', request.id)
      .eq('upload_state', 'ready');

    const readyAdditions = additions || [];
    const activeWaits = readyAdditions
      .map(a => Date.parse(a.wait_until))
      .filter(ms => Number.isFinite(ms) && ms > nowMs);
    const activeWaitUntil = activeWaits.length
      ? new Date(Math.max(...activeWaits)).toISOString()
      : null;

    const { data: files } = await config.db
      .from('wi9ayah_files')
      .select('id, role')
      .eq('request_id', request.id)
      .eq('upload_state', 'ready');

    const allFiles = files || [];
    const deliverablesCount = allFiles.filter(f => f.role === 'deliverable').length;

    return respond(res, 200, {
      found: true,
      code: request.tracking_code,
      status: request.status,
      service: request.service,
      createdAt: request.created_at,
      expiresAt: request.expires_at,
      additionsCount: readyAdditions.length,
      filesCount: allFiles.filter(f => f.role !== 'deliverable').length,
      deliverablesCount,
      activeWaitUntil
    });
  } catch {
    return respond(res, 503, { error: 'service_unavailable' });
  }
}

async function handlePrepareAddition(config, auth, body, res, fetchImpl, nowFn) {
  const parsed = validatePrepareAddition(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const data = parsed.data;
  const student = auth.student;

  try {
    const { data: request, error: reqErr } = await config.db
      .from('wi9ayah_requests')
      .select('*')
      .eq('tracking_code', data.code)
      .maybeSingle();

    if (reqErr) return respond(res, 503, { error: 'service_unavailable' });
    const now = nowFn();
    if (!request || request.upload_state !== 'ready' || Date.parse(request.expires_at) <= now.getTime()) {
      return respond(res, 404, { error: 'not_found' });
    }
    if (request.student_id !== student.id) {
      return respond(res, 403, { error: 'forbidden' });
    }

    const createdAt = now.toISOString();
    const waitUntil = new Date(now.getTime() + ADDITION_WAIT_MS).toISOString();
    const hasFiles = data.files.length > 0;
    const additionId = randomUUID();

    const { data: addition, error: addErr } = await config.db
      .from('wi9ayah_additions')
      .insert({
        id: additionId,
        request_id: request.id,
        student_id: student.id,
        text: data.text,
        upload_state: hasFiles ? 'pending' : 'ready',
        notification_state: 'pending',
        notification_attempts: 0,
        wait_until: waitUntil,
        created_at: createdAt,
        expires_at: request.expires_at,
        pending_expires_at: hasFiles ? new Date(now.getTime() + PENDING_UPLOAD_TTL_MS).toISOString() : null
      })
      .select('*')
      .single();

    if (addErr || !addition) return respond(res, 502, { error: 'save_failed' });

    if (!hasFiles) {
      // Transition request into waiting_merge status immediately!
      await config.db
        .from('wi9ayah_requests')
        .update({ status: 'waiting_merge' })
        .eq('id', request.id);

      const emailPayload = buildNotificationEmail({
        kind: 'addition',
        idempotencyKey: addition.id,
        trackingCode: request.tracking_code,
        student,
        service: request.service,
        text: data.text,
        files: [],
        createdAt,
        expiresAt: request.expires_at,
        waitUntil,
        clientLanguage: request.client_language || 'ar'
      });

      const mailRes = await sendResendEmail({
        mailKey: config.mailKey,
        mailFrom: config.mailFrom,
        recipient: config.recipient,
        payload: emailPayload,
        fetchImpl
      });

      await config.db
        .from('wi9ayah_additions')
        .update({
          notification_state: mailRes.state,
          notification_error: mailRes.errorCode,
          notification_attempts: 1,
          notified_at: mailRes.ok ? nowFn().toISOString() : null
        })
        .eq('id', addition.id);

      return respond(res, 201, {
        code: request.tracking_code,
        additionId: addition.id,
        waitUntil,
        expiresAt: request.expires_at,
        notification: mailRes.state,
        uploadRequired: false,
        filesCount: 0
      });
    }

    const fileRows = data.files.map(f => {
      const fileId = randomUUID();
      return {
        id: fileId,
        student_id: student.id,
        request_id: request.id,
        addition_id: addition.id,
        role: 'addition',
        storage_bucket: STORAGE_BUCKET,
        storage_path: `${request.id}/additions/${addition.id}/${fileId}.${f.ext}`,
        original_name: f.name,
        content_type: f.contentType,
        size_bytes: f.size,
        upload_state: 'pending',
        created_at: createdAt,
        expires_at: request.expires_at
      };
    });

    const { error: fileInsErr } = await config.db.from('wi9ayah_files').insert(fileRows);
    if (fileInsErr) {
      await config.db.from('wi9ayah_additions').delete().eq('id', addition.id);
      return respond(res, 502, { error: 'file_record_failed' });
    }

    const uploads = [];
    for (const row of fileRows) {
      const { data: signed, error: signErr } = await config.db.storage
        .from(STORAGE_BUCKET)
        .createSignedUploadUrl(row.storage_path, { upsert: false });

      if (signErr || !signed?.signedUrl) {
        await config.db.from('wi9ayah_additions').delete().eq('id', addition.id);
        return respond(res, 502, { error: 'upload_init_failed' });
      }

      uploads.push({
        fileId: row.id,
        name: row.original_name,
        path: row.storage_path,
        token: signed.token || null,
        signedUrl: signed.signedUrl,
        contentType: row.content_type,
        size: row.size_bytes
      });
    }

    const uploadToken = signUploadToken(
      { scope: 'addition_complete', additionId: addition.id, requestId: request.id, studentId: student.id },
      config.tokenSecret
    );

    return respond(res, 201, {
      code: request.tracking_code,
      additionId: addition.id,
      waitUntil,
      expiresAt: request.expires_at,
      uploadToken,
      uploadRequired: true,
      uploads
    });
  } catch {
    return respond(res, 502, { error: 'service_error' });
  }
}

async function handleCompleteAddition(config, auth, body, res, fetchImpl, nowFn) {
  const additionId = String(body?.additionId ?? '').trim();
  const uploadToken = String(body?.uploadToken ?? '').trim();
  if (!UUID_REGEX.test(additionId) || !uploadToken) {
    return respond(res, 400, { error: 'invalid_request' });
  }

  const verifiedToken = verifyUploadToken(uploadToken, config.tokenSecret, {
    scope: 'addition_complete',
    additionId,
    studentId: auth.student.id
  });
  if (!verifiedToken) {
    return respond(res, 403, { error: 'invalid_upload_token' });
  }

  try {
    const { data: addition, error: addErr } = await config.db
      .from('wi9ayah_additions')
      .select('*')
      .eq('id', additionId)
      .maybeSingle();

    if (addErr) return respond(res, 502, { error: 'service_error' });
    if (!addition || addition.student_id !== auth.student.id || Date.parse(addition.expires_at) <= nowFn().getTime()) {
      return respond(res, 404, { error: 'not_found' });
    }

    const { data: request, error: reqErr } = await config.db
      .from('wi9ayah_requests')
      .select('*')
      .eq('id', addition.request_id)
      .single();

    if (reqErr || !request) return respond(res, 404, { error: 'not_found' });

    if (addition.upload_state === 'ready') {
      return respond(res, 200, {
        code: request.tracking_code,
        waitUntil: addition.wait_until,
        expiresAt: request.expires_at,
        notification: addition.notification_state
      });
    }

    const student = auth.student;
    const { data: fileRows, error: filesErr } = await config.db
      .from('wi9ayah_files')
      .select('*')
      .eq('addition_id', addition.id);

    if (filesErr) return respond(res, 502, { error: 'service_error' });

    const verification = await downloadAndVerifyFiles(config.db, fileRows || [], {
      maxFileBytes: MAX_FILE_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      bucket: STORAGE_BUCKET
    });

    if (verification.error) {
      const paths = (fileRows || []).map(f => f.storage_path);
      if (paths.length) await removeStoragePaths(config.db, paths, STORAGE_BUCKET);
      await config.db.from('wi9ayah_additions').delete().eq('id', addition.id);
      return respond(res, 400, { error: verification.error, file: verification.failedFile });
    }

    for (const f of verification.files) {
      await config.db
        .from('wi9ayah_files')
        .update({ upload_state: 'ready', size_bytes: f.size, sha256: f.sha256 })
        .eq('id', f.id);
    }

    await config.db
      .from('wi9ayah_additions')
      .update({ upload_state: 'ready', pending_expires_at: null })
      .eq('id', addition.id);

    await config.db
      .from('wi9ayah_requests')
      .update({ status: 'waiting_merge' })
      .eq('id', request.id);

    const emailPayload = buildNotificationEmail({
      kind: 'addition',
      idempotencyKey: addition.id,
      trackingCode: request.tracking_code,
      student,
      service: request.service,
      text: addition.text,
      files: verification.files,
      createdAt: addition.created_at,
      expiresAt: request.expires_at,
      waitUntil: addition.wait_until,
      clientLanguage: request.client_language || 'ar'
    });

    const mailRes = await sendResendEmail({
      mailKey: config.mailKey,
      mailFrom: config.mailFrom,
      recipient: config.recipient,
      payload: emailPayload,
      fetchImpl
    });

    await config.db
      .from('wi9ayah_additions')
      .update({
        notification_state: mailRes.state,
        notification_error: mailRes.errorCode,
        notification_attempts: (addition.notification_attempts || 0) + 1,
        notified_at: mailRes.ok ? nowFn().toISOString() : null
      })
      .eq('id', addition.id);

    return respond(res, 200, {
      code: request.tracking_code,
      additionId: addition.id,
      waitUntil: addition.wait_until,
      expiresAt: request.expires_at,
      notification: mailRes.state,
      filesCount: verification.files.length
    });
  } catch {
    return respond(res, 502, { error: 'service_error' });
  }
}

async function handleDirectAddition(config, auth, body, res, fetchImpl, nowFn) {
  const parsed = validateDirectAddition(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const data = parsed.data;
  const student = auth.student;
  const uploadedPaths = [];
  let createdAdditionId = null;

  try {
    const { data: request, error: reqErr } = await config.db
      .from('wi9ayah_requests')
      .select('*')
      .eq('tracking_code', data.code)
      .maybeSingle();

    if (reqErr) return respond(res, 503, { error: 'service_unavailable' });
    const now = nowFn();
    if (!request || request.upload_state !== 'ready' || Date.parse(request.expires_at) <= now.getTime()) {
      return respond(res, 404, { error: 'not_found' });
    }
    if (request.student_id !== student.id) {
      return respond(res, 403, { error: 'forbidden' });
    }

    const createdAt = now.toISOString();
    const waitUntil = new Date(now.getTime() + ADDITION_WAIT_MS).toISOString();
    const additionId = randomUUID();

    const { data: addition, error: addErr } = await config.db
      .from('wi9ayah_additions')
      .insert({
        id: additionId,
        request_id: request.id,
        student_id: student.id,
        text: data.text,
        upload_state: data.files.length ? 'pending' : 'ready',
        notification_state: 'pending',
        notification_attempts: 0,
        wait_until: waitUntil,
        created_at: createdAt,
        expires_at: request.expires_at,
        pending_expires_at: data.files.length ? new Date(now.getTime() + PENDING_UPLOAD_TTL_MS).toISOString() : null
      })
      .select('*')
      .single();

    if (addErr || !addition) return respond(res, 502, { error: 'save_failed' });
    createdAdditionId = addition.id;

    const entries = [];
    for (const file of data.files) {
      const fileId = randomUUID();
      const path = `${request.id}/additions/${addition.id}/${fileId}.${file.ext}`;
      const { error: uploadErr } = await config.db.storage
        .from(STORAGE_BUCKET)
        .upload(path, file.bytes, { contentType: file.contentType, upsert: false });

      if (uploadErr) {
        if (uploadedPaths.length) await removeStoragePaths(config.db, uploadedPaths, STORAGE_BUCKET);
        await config.db.from('wi9ayah_additions').delete().eq('id', addition.id);
        return respond(res, 502, { error: 'file_save_failed' });
      }
      uploadedPaths.push(path);
      entries.push({
        id: fileId,
        student_id: student.id,
        request_id: request.id,
        addition_id: addition.id,
        role: 'addition',
        storage_bucket: STORAGE_BUCKET,
        storage_path: path,
        original_name: file.name,
        content_type: file.contentType,
        size_bytes: file.size,
        sha256: file.sha256,
        upload_state: 'ready',
        created_at: createdAt,
        expires_at: request.expires_at
      });
    }

    if (entries.length) {
      const { error: fileInsErr } = await config.db.from('wi9ayah_files').insert(entries);
      if (fileInsErr) {
        await removeStoragePaths(config.db, uploadedPaths, STORAGE_BUCKET);
        await config.db.from('wi9ayah_additions').delete().eq('id', addition.id);
        return respond(res, 502, { error: 'file_record_failed' });
      }

      await config.db
        .from('wi9ayah_additions')
        .update({ upload_state: 'ready', pending_expires_at: null })
        .eq('id', addition.id);
    }

    await config.db
      .from('wi9ayah_requests')
      .update({ status: 'waiting_merge' })
      .eq('id', request.id);

    const emailPayload = buildNotificationEmail({
      kind: 'addition',
      idempotencyKey: addition.id,
      trackingCode: request.tracking_code,
      student,
      service: request.service,
      text: data.text,
      files: data.files,
      createdAt,
      expiresAt: request.expires_at,
      waitUntil,
      clientLanguage: request.client_language || 'ar'
    });

    const mailRes = await sendResendEmail({
      mailKey: config.mailKey,
      mailFrom: config.mailFrom,
      recipient: config.recipient,
      payload: emailPayload,
      fetchImpl
    });

    await config.db
      .from('wi9ayah_additions')
      .update({
        notification_state: mailRes.state,
        notification_error: mailRes.errorCode,
        notification_attempts: 1,
        notified_at: mailRes.ok ? nowFn().toISOString() : null
      })
      .eq('id', addition.id);

    return respond(res, 201, {
      code: request.tracking_code,
      additionId: addition.id,
      waitUntil,
      expiresAt: request.expires_at,
      notification: mailRes.state,
      filesCount: data.files.length
    });
  } catch {
    if (uploadedPaths.length) await removeStoragePaths(config.db, uploadedPaths, STORAGE_BUCKET);
    if (createdAdditionId) await config.db.from('wi9ayah_additions').delete().eq('id', createdAdditionId);
    return respond(res, 502, { error: 'service_error' });
  }
}

export default createTrackHandler();
