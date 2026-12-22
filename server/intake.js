import { randomUUID } from 'node:crypto';
import {
  getIntakeConfig,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  PENDING_UPLOAD_TTL_MS,
  RETENTION_MS,
  STORAGE_BUCKET
} from './config.js';
import { isOriginAllowed, readJsonBody, respond } from './http.js';
import { buildNotificationEmail, sendResendEmail } from './mailer.js';
import { checkRateLimit } from './rateLimit.js';
import { downloadAndVerifyFiles, removeStoragePaths, upsertStudent } from './storageHelpers.js';
import {
  generateTrackingCode,
  signUploadToken,
  UUID_REGEX,
  validateDirectRequest,
  validatePrepareRequest,
  verifyUploadToken
} from './validation.js';

async function insertRequestWithUniqueCode(db, rowBase) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateTrackingCode();
    const { data, error } = await db
      .from('wi9ayah_requests')
      .insert({ ...rowBase, tracking_code: code })
      .select('*')
      .single();

    if (!error) return { request: data };
    if (error.code !== '23505') return { error };
  }
  return { error: new Error('tracking_code_collision') };
}

export function createIntakeHandler({
  getConfig = getIntakeConfig,
  fetchImpl = globalThis.fetch,
  nowFn = () => new Date()
} = {}) {
  return async function intakeHandler(req, res) {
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

    const action = body?.action || 'submit';

    if (action === 'complete') {
      return handleCompleteRequest(config, body, res, fetchImpl, nowFn);
    }

    const rl = await checkRateLimit({
      db: config.db,
      req,
      action: 'request_submit',
      maxHits: 12,
      windowSeconds: 3600,
      salt: config.rateLimitSalt
    });
    if (!rl.allowed) {
      return respond(res, 429, { error: 'rate_limited' });
    }

    if (action === 'prepare') {
      return handlePrepareRequest(config, body, res, fetchImpl, nowFn);
    }

    if (action === 'submit') {
      return handleDirectRequest(config, body, res, fetchImpl, nowFn);
    }

    return respond(res, 400, { error: 'invalid_action' });
  };
}

async function handlePrepareRequest(config, body, res, fetchImpl, nowFn) {
  const parsed = validatePrepareRequest(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const data = parsed.data;

  const now = nowFn();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + RETENTION_MS).toISOString();
  const hasFiles = data.files.length > 0;
  const pendingExpiresAt = hasFiles ? new Date(now.getTime() + PENDING_UPLOAD_TTL_MS).toISOString() : null;

  try {
    const { student, error: stuErr } = await upsertStudent(config.db, {
      first: data.first,
      last: data.last,
      email: data.email,
      emailNormalized: data.emailNormalized,
      expiresAt
    });
    if (stuErr || !student) return respond(res, 502, { error: 'save_failed' });

    const { request, error: reqErr } = await insertRequestWithUniqueCode(config.db, {
      id: randomUUID(),
      student_id: student.id,
      service: data.service,
      text: data.text,
      status: 'in_progress',
      upload_state: hasFiles ? 'pending' : 'ready',
      notification_state: 'pending',
      notification_attempts: 0,
      consent_accepted: true,
      consent_accepted_at: createdAt,
      client_language: data.lang,
      created_at: createdAt,
      expires_at: expiresAt,
      pending_expires_at: pendingExpiresAt
    });
    if (reqErr || !request) return respond(res, 502, { error: 'save_failed' });

    // Text-only request: finalize and send email immediately.
    if (!hasFiles) {
      const emailPayload = buildNotificationEmail({
        kind: 'request',
        idempotencyKey: request.id,
        trackingCode: request.tracking_code,
        student,
        service: data.service,
        text: data.text,
        files: [],
        createdAt,
        expiresAt,
        clientLanguage: data.lang
      });

      const mailRes = await sendResendEmail({
        mailKey: config.mailKey,
        mailFrom: config.mailFrom,
        recipient: config.recipient,
        payload: emailPayload,
        fetchImpl
      });

      await config.db
        .from('wi9ayah_requests')
        .update({
          notification_state: mailRes.state,
          notification_error: mailRes.errorCode,
          notification_attempts: 1,
          notified_at: mailRes.ok ? nowFn().toISOString() : null
        })
        .eq('id', request.id);

      return respond(res, 201, {
        code: request.tracking_code,
        expiresAt,
        notification: mailRes.state,
        uploadRequired: false,
        filesCount: 0
      });
    }

    // Files present: create file rows + signed upload URLs.
    const fileRows = data.files.map(f => {
      const fileId = randomUUID();
      return {
        id: fileId,
        student_id: student.id,
        request_id: request.id,
        addition_id: null,
        storage_bucket: STORAGE_BUCKET,
        storage_path: `${request.id}/${fileId}.${f.ext}`,
        original_name: f.name,
        content_type: f.contentType,
        size_bytes: f.size,
        upload_state: 'pending',
        created_at: createdAt,
        expires_at: expiresAt
      };
    });

    const { error: fileInsErr } = await config.db.from('wi9ayah_files').insert(fileRows);
    if (fileInsErr) {
      await config.db.from('wi9ayah_requests').delete().eq('id', request.id);
      return respond(res, 502, { error: 'file_record_failed' });
    }

    const uploads = [];
    for (const row of fileRows) {
      const { data: signed, error: signErr } = await config.db.storage
        .from(STORAGE_BUCKET)
        .createSignedUploadUrl(row.storage_path, { upsert: false });

      if (signErr || !signed?.signedUrl) {
        await config.db.from('wi9ayah_requests').delete().eq('id', request.id);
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
      { scope: 'request_complete', requestId: request.id },
      config.tokenSecret
    );

    return respond(res, 201, {
      requestId: request.id,
      code: request.tracking_code,
      expiresAt,
      uploadToken,
      uploadRequired: true,
      uploads
    });
  } catch {
    return respond(res, 502, { error: 'service_error' });
  }
}

async function handleCompleteRequest(config, body, res, fetchImpl, nowFn) {
  const requestId = String(body?.requestId ?? '').trim();
  const uploadToken = String(body?.uploadToken ?? '').trim();
  if (!UUID_REGEX.test(requestId) || !uploadToken) {
    return respond(res, 400, { error: 'invalid_request' });
  }

  const verifiedToken = verifyUploadToken(uploadToken, config.tokenSecret, {
    scope: 'request_complete',
    requestId
  });
  if (!verifiedToken) {
    return respond(res, 403, { error: 'invalid_upload_token' });
  }

  try {
    const { data: request, error: reqErr } = await config.db
      .from('wi9ayah_requests')
      .select('*')
      .eq('id', requestId)
      .maybeSingle();

    if (reqErr) return respond(res, 502, { error: 'service_error' });
    if (!request || Date.parse(request.expires_at) <= nowFn().getTime()) {
      return respond(res, 404, { error: 'not_found' });
    }

    // Idempotent completion if client retried after network drop
    if (request.upload_state === 'ready') {
      return respond(res, 200, {
        code: request.tracking_code,
        expiresAt: request.expires_at,
        notification: request.notification_state
      });
    }

    const { data: student, error: stuErr } = await config.db
      .from('wi9ayah_students')
      .select('id, email, first_name, last_name')
      .eq('id', request.student_id)
      .single();

    if (stuErr || !student) return respond(res, 502, { error: 'service_error' });

    const { data: fileRows, error: filesErr } = await config.db
      .from('wi9ayah_files')
      .select('*')
      .eq('request_id', request.id)
      .is('addition_id', null);

    if (filesErr) return respond(res, 502, { error: 'service_error' });

    const verification = await downloadAndVerifyFiles(config.db, fileRows || [], {
      maxFileBytes: MAX_FILE_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      bucket: STORAGE_BUCKET
    });

    if (verification.error) {
      // Remove invalid uploaded objects & mark request failed cleanly
      const allPaths = (fileRows || []).map(f => f.storage_path);
      if (allPaths.length) await removeStoragePaths(config.db, allPaths, STORAGE_BUCKET);
      await config.db.from('wi9ayah_requests').delete().eq('id', request.id);
      return respond(res, 400, { error: verification.error, file: verification.failedFile });
    }

    for (const f of verification.files) {
      await config.db
        .from('wi9ayah_files')
        .update({ upload_state: 'ready', size_bytes: f.size, sha256: f.sha256 })
        .eq('id', f.id);
    }

    const { error: readyErr } = await config.db
      .from('wi9ayah_requests')
      .update({ upload_state: 'ready', pending_expires_at: null })
      .eq('id', request.id);

    if (readyErr) return respond(res, 502, { error: 'save_failed' });

    const emailPayload = buildNotificationEmail({
      kind: 'request',
      idempotencyKey: request.id,
      trackingCode: request.tracking_code,
      student,
      service: request.service,
      text: request.text,
      files: verification.files,
      createdAt: request.created_at,
      expiresAt: request.expires_at,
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
      .from('wi9ayah_requests')
      .update({
        notification_state: mailRes.state,
        notification_error: mailRes.errorCode,
        notification_attempts: (request.notification_attempts || 0) + 1,
        notified_at: mailRes.ok ? nowFn().toISOString() : null
      })
      .eq('id', request.id);

    return respond(res, 200, {
      code: request.tracking_code,
      expiresAt: request.expires_at,
      notification: mailRes.state,
      filesCount: verification.files.length
    });
  } catch {
    return respond(res, 502, { error: 'service_error' });
  }
}

async function handleDirectRequest(config, body, res, fetchImpl, nowFn) {
  const parsed = validateDirectRequest(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const data = parsed.data;

  const now = nowFn();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + RETENTION_MS).toISOString();
  const uploadedPaths = [];
  let createdRequestId = null;

  try {
    const { student, error: stuErr } = await upsertStudent(config.db, {
      first: data.first,
      last: data.last,
      email: data.email,
      emailNormalized: data.emailNormalized,
      expiresAt
    });
    if (stuErr || !student) return respond(res, 502, { error: 'save_failed' });

    const { request, error: reqErr } = await insertRequestWithUniqueCode(config.db, {
      id: randomUUID(),
      student_id: student.id,
      service: data.service,
      text: data.text,
      status: 'in_progress',
      upload_state: data.files.length ? 'pending' : 'ready',
      notification_state: 'pending',
      notification_attempts: 0,
      consent_accepted: true,
      consent_accepted_at: createdAt,
      client_language: data.lang,
      created_at: createdAt,
      expires_at: expiresAt,
      pending_expires_at: data.files.length ? new Date(now.getTime() + PENDING_UPLOAD_TTL_MS).toISOString() : null
    });
    if (reqErr || !request) return respond(res, 502, { error: 'save_failed' });
    createdRequestId = request.id;

    const entries = [];
    for (const file of data.files) {
      const fileId = randomUUID();
      const path = `${request.id}/${fileId}.${file.ext}`;
      const { error: uploadErr } = await config.db.storage
        .from(STORAGE_BUCKET)
        .upload(path, file.bytes, { contentType: file.contentType, upsert: false });

      if (uploadErr) {
        if (uploadedPaths.length) await removeStoragePaths(config.db, uploadedPaths, STORAGE_BUCKET);
        await config.db.from('wi9ayah_requests').delete().eq('id', request.id);
        return respond(res, 502, { error: 'file_save_failed' });
      }
      uploadedPaths.push(path);
      entries.push({
        id: fileId,
        student_id: student.id,
        request_id: request.id,
        addition_id: null,
        storage_bucket: STORAGE_BUCKET,
        storage_path: path,
        original_name: file.name,
        content_type: file.contentType,
        size_bytes: file.size,
        sha256: file.sha256,
        upload_state: 'ready',
        created_at: createdAt,
        expires_at: expiresAt
      });
    }

    if (entries.length) {
      const { error: fileInsErr } = await config.db.from('wi9ayah_files').insert(entries);
      if (fileInsErr) {
        await removeStoragePaths(config.db, uploadedPaths, STORAGE_BUCKET);
        await config.db.from('wi9ayah_requests').delete().eq('id', request.id);
        return respond(res, 502, { error: 'file_record_failed' });
      }

      await config.db
        .from('wi9ayah_requests')
        .update({ upload_state: 'ready', pending_expires_at: null })
        .eq('id', request.id);
    }

    const emailPayload = buildNotificationEmail({
      kind: 'request',
      idempotencyKey: request.id,
      trackingCode: request.tracking_code,
      student,
      service: data.service,
      text: data.text,
      files: data.files,
      createdAt,
      expiresAt,
      clientLanguage: data.lang
    });

    const mailRes = await sendResendEmail({
      mailKey: config.mailKey,
      mailFrom: config.mailFrom,
      recipient: config.recipient,
      payload: emailPayload,
      fetchImpl
    });

    await config.db
      .from('wi9ayah_requests')
      .update({
        notification_state: mailRes.state,
        notification_error: mailRes.errorCode,
        notification_attempts: 1,
        notified_at: mailRes.ok ? nowFn().toISOString() : null
      })
      .eq('id', request.id);

    return respond(res, 201, {
      code: request.tracking_code,
      expiresAt,
      notification: mailRes.state,
      filesCount: data.files.length
    });
  } catch {
    if (uploadedPaths.length) await removeStoragePaths(config.db, uploadedPaths, STORAGE_BUCKET);
    if (createdRequestId) await config.db.from('wi9ayah_requests').delete().eq('id', createdRequestId);
    return respond(res, 502, { error: 'service_error' });
  }
}

export default createIntakeHandler();
