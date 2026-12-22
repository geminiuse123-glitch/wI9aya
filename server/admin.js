import { requireAdmin } from './auth.js';
import { getAdminConfig, MAX_FILE_BYTES, MAX_TOTAL_BYTES, STORAGE_BUCKET } from './config.js';
import { getQueryParam, readJsonBody, respond } from './http.js';
import { buildNotificationEmail, sendResendEmail } from './mailer.js';
import { purgeSingleRequest, runRetentionCleanup } from './retention.js';
import { downloadAndVerifyFiles } from './storageHelpers.js';
import { UUID_REGEX } from './validation.js';

const VALID_STATUSES = new Set(['in_progress', 'completed', 'cancelled']);

export function createAdminHandler({
  getConfig = getAdminConfig,
  fetchImpl = globalThis.fetch,
  nowFn = () => new Date()
} = {}) {
  return async function adminHandler(req, res) {
    const config = getConfig();
    if (!config) return respond(res, 503, { error: 'service_unavailable' });

    const auth = await requireAdmin(req, config.db);
    if (!auth.ok) return respond(res, auth.status, { error: auth.error });

    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action');
      if (action === 'session') {
        return respond(res, 200, {
          authorized: true,
          email: auth.admin.email,
          role: auth.admin.role,
          mailConfigured: Boolean(config.mailKey && config.mailFrom && config.recipient)
        });
      }
      if (action === 'file') {
        return handleSignedDownload(config, req, res);
      }
      return handleListStudents(config, req, res, nowFn);
    }

    if (req.method === 'PATCH') {
      return handlePatch(config, req, res, fetchImpl, nowFn);
    }

    if (req.method === 'DELETE') {
      return handleDelete(config, req, res);
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return respond(res, 400, { error: 'invalid_request' });
      }
      if (body?.action === 'run_cleanup') {
        const summary = await runRetentionCleanup({
          db: config.db,
          bucket: STORAGE_BUCKET,
          now: nowFn(),
          dryRun: body?.dryRun === true
        });
        return respond(res, 200, summary);
      }
      return respond(res, 400, { error: 'invalid_action' });
    }

    return respond(res, 405, { error: 'method_not_allowed' });
  };
}

async function handleSignedDownload(config, req, res) {
  const fileId = String(getQueryParam(req, 'id') || '').trim();
  const mode = String(getQueryParam(req, 'mode') || 'download').trim();
  if (!UUID_REGEX.test(fileId)) {
    return respond(res, 400, { error: 'invalid_file_id' });
  }

  const { data: file, error } = await config.db
    .from('wi9ayah_files')
    .select('id, original_name, storage_bucket, storage_path, content_type, size_bytes, upload_state')
    .eq('id', fileId)
    .maybeSingle();

  if (error) return respond(res, 502, { error: 'service_error' });
  if (!file || file.upload_state !== 'ready') return respond(res, 404, { error: 'not_found' });

  const bucket = file.storage_bucket || STORAGE_BUCKET;
  const opts = mode === 'view' ? undefined : { download: file.original_name };
  const { data: signed, error: signErr } = await config.db.storage
    .from(bucket)
    .createSignedUrl(file.storage_path, 60, opts);

  if (signErr || !signed?.signedUrl) {
    return respond(res, 502, { error: 'download_unavailable' });
  }

  return respond(res, 200, {
    url: signed.signedUrl,
    name: file.original_name,
    contentType: file.content_type,
    size: file.size_bytes,
    expiresIn: 60
  });
}

async function handleListStudents(config, req, res, nowFn) {
  const query = String(getQueryParam(req, 'q') || '').trim().toLowerCase();
  const statusFilter = String(getQueryParam(req, 'status') || 'all').trim();
  const nowMs = nowFn().getTime();

  try {
    const [studentsRes, requestsRes, additionsRes, filesRes] = await Promise.all([
      config.db.from('wi9ayah_students').select('id, email, first_name, last_name, created_at, updated_at, expires_at'),
      config.db.from('wi9ayah_requests').select('*').eq('upload_state', 'ready').order('created_at', { ascending: false }),
      config.db.from('wi9ayah_additions').select('*').eq('upload_state', 'ready').order('created_at', { ascending: true }),
      config.db
        .from('wi9ayah_files')
        .select('id, student_id, request_id, addition_id, original_name, content_type, size_bytes, created_at, expires_at')
        .eq('upload_state', 'ready')
        .order('created_at', { ascending: true })
    ]);

    if (studentsRes.error || requestsRes.error || additionsRes.error || filesRes.error) {
      return respond(res, 502, { error: 'service_error' });
    }

    const studentsMap = new Map();
    for (const s of studentsRes.data || []) {
      studentsMap.set(s.id, {
        id: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        name: `${s.first_name} ${s.last_name}`.trim(),
        email: s.email,
        expiresAt: s.expires_at,
        requests: []
      });
    }

    const filesByRequest = new Map();
    const filesByAddition = new Map();
    for (const f of filesRes.data || []) {
      const dto = {
        id: f.id,
        name: f.original_name,
        contentType: f.content_type,
        size: f.size_bytes,
        createdAt: f.created_at,
        expiresAt: f.expires_at
      };
      if (f.addition_id) {
        if (!filesByAddition.has(f.addition_id)) filesByAddition.set(f.addition_id, []);
        filesByAddition.get(f.addition_id).push(dto);
      } else {
        if (!filesByRequest.has(f.request_id)) filesByRequest.set(f.request_id, []);
        filesByRequest.get(f.request_id).push(dto);
      }
    }

    const additionsByRequest = new Map();
    for (const a of additionsRes.data || []) {
      if (!additionsByRequest.has(a.request_id)) additionsByRequest.set(a.request_id, []);
      additionsByRequest.get(a.request_id).push({
        id: a.id,
        text: a.text || '',
        createdAt: a.created_at,
        waitUntil: a.wait_until,
        expiresAt: a.expires_at,
        notificationState: a.notification_state,
        notificationError: a.notification_error || null,
        files: filesByAddition.get(a.id) || []
      });
    }

    let overdueExpiredCount = 0;

    for (const r of requestsRes.data || []) {
      const student = studentsMap.get(r.student_id);
      if (!student) continue;

      if (Date.parse(r.expires_at) <= nowMs) {
        overdueExpiredCount++;
      }

      if (statusFilter !== 'all' && VALID_STATUSES.has(statusFilter) && r.status !== statusFilter) {
        continue;
      }

      student.requests.push({
        id: r.id,
        code: r.tracking_code,
        service: r.service,
        status: r.status,
        text: r.text || '',
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        isExpired: Date.parse(r.expires_at) <= nowMs,
        notificationState: r.notification_state,
        notificationError: r.notification_error || null,
        notificationAttempts: r.notification_attempts || 0,
        clientLanguage: r.client_language || 'ar',
        files: filesByRequest.get(r.id) || [],
        additions: additionsByRequest.get(r.id) || []
      });
    }

    let students = [...studentsMap.values()]
      .filter(s => s.requests.length > 0)
      .sort((a, b) => {
        const aLatest = Math.max(...a.requests.map(r => Date.parse(r.createdAt)));
        const bLatest = Math.max(...b.requests.map(r => Date.parse(r.createdAt)));
        return bLatest - aLatest;
      });

    if (query) {
      students = students.filter(s => {
        const haystack = [
          s.name,
          s.email,
          ...s.requests.flatMap(r => [
            r.code,
            r.text,
            ...r.files.map(f => f.name),
            ...r.additions.flatMap(a => [a.text, ...a.files.map(f => f.name)])
          ])
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      });
    }

    let requestsCount = 0;
    let filesCount = 0;
    let additionsCount = 0;
    for (const s of students) {
      requestsCount += s.requests.length;
      for (const r of s.requests) {
        filesCount += r.files.length;
        additionsCount += r.additions.length;
        for (const a of r.additions) {
          filesCount += a.files.length;
        }
      }
    }

    return respond(res, 200, {
      students,
      mailConfigured: Boolean(config.mailKey && config.mailFrom && config.recipient),
      stats: {
        students: students.length,
        requests: requestsCount,
        files: filesCount,
        additions: additionsCount,
        overdueExpired: overdueExpiredCount
      },
      generatedAt: nowFn().toISOString()
    });
  } catch {
    return respond(res, 502, { error: 'service_error' });
  }
}

async function handlePatch(config, req, res, fetchImpl, nowFn) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return respond(res, 400, { error: 'invalid_request' });
  }

  if (body?.action === 'retry_notification') {
    return handleRetryNotification(config, body, res, fetchImpl, nowFn);
  }

  const requestId = String(body?.requestId ?? '').trim();
  const status = String(body?.status ?? '').trim();
  if (!UUID_REGEX.test(requestId) || !VALID_STATUSES.has(status)) {
    return respond(res, 400, { error: 'invalid_request' });
  }

  const { data, error } = await config.db
    .from('wi9ayah_requests')
    .update({ status })
    .eq('id', requestId)
    .select('id, status')
    .maybeSingle();

  if (error) return respond(res, 502, { error: 'service_error' });
  if (!data) return respond(res, 404, { error: 'not_found' });
  return respond(res, 200, data);
}

async function handleRetryNotification(config, body, res, fetchImpl, nowFn) {
  const kind = body?.kind === 'addition' ? 'addition' : 'request';
  const targetId = String(body?.id ?? '').trim();
  if (!UUID_REGEX.test(targetId)) {
    return respond(res, 400, { error: 'invalid_request' });
  }

  if (!config.mailKey || !config.mailFrom || !config.recipient) {
    return respond(res, 503, { error: 'mail_not_configured' });
  }

  if (kind === 'request') {
    const { data: request } = await config.db
      .from('wi9ayah_requests')
      .select('*')
      .eq('id', targetId)
      .maybeSingle();
    if (!request) return respond(res, 404, { error: 'not_found' });

    const { data: student } = await config.db
      .from('wi9ayah_students')
      .select('id, email, first_name, last_name')
      .eq('id', request.student_id)
      .single();

    const { data: fileRows } = await config.db
      .from('wi9ayah_files')
      .select('*')
      .eq('request_id', request.id)
      .is('addition_id', null)
      .eq('upload_state', 'ready');

    const verified = await downloadAndVerifyFiles(config.db, fileRows || [], {
      maxFileBytes: MAX_FILE_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      bucket: STORAGE_BUCKET
    });

    const payload = buildNotificationEmail({
      kind: 'request',
      idempotencyKey: `${request.id}-retry-${(request.notification_attempts || 0) + 1}`,
      trackingCode: request.tracking_code,
      student,
      service: request.service,
      text: request.text,
      files: verified.files || [],
      createdAt: request.created_at,
      expiresAt: request.expires_at,
      clientLanguage: request.client_language || 'ar',
      attachmentsNote: verified.error ? `Attachment reload warning: ${verified.error}` : ''
    });

    const mailRes = await sendResendEmail({
      mailKey: config.mailKey,
      mailFrom: config.mailFrom,
      recipient: config.recipient,
      payload,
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

    return respond(res, mailRes.ok ? 200 : 502, {
      ok: mailRes.ok,
      notificationState: mailRes.state,
      error: mailRes.errorCode
    });
  }

  // Addition retry
  const { data: addition } = await config.db
    .from('wi9ayah_additions')
    .select('*')
    .eq('id', targetId)
    .maybeSingle();
  if (!addition) return respond(res, 404, { error: 'not_found' });

  const { data: request } = await config.db
    .from('wi9ayah_requests')
    .select('*')
    .eq('id', addition.request_id)
    .single();
  const { data: student } = await config.db
    .from('wi9ayah_students')
    .select('id, email, first_name, last_name')
    .eq('id', addition.student_id)
    .single();
  const { data: fileRows } = await config.db
    .from('wi9ayah_files')
    .select('*')
    .eq('addition_id', addition.id)
    .eq('upload_state', 'ready');

  const verified = await downloadAndVerifyFiles(config.db, fileRows || [], {
    maxFileBytes: MAX_FILE_BYTES,
    maxTotalBytes: MAX_TOTAL_BYTES,
    bucket: STORAGE_BUCKET
  });

  const payload = buildNotificationEmail({
    kind: 'addition',
    idempotencyKey: `${addition.id}-retry-${(addition.notification_attempts || 0) + 1}`,
    trackingCode: request.tracking_code,
    student,
    service: request.service,
    text: addition.text,
    files: verified.files || [],
    createdAt: addition.created_at,
    expiresAt: request.expires_at,
    waitUntil: addition.wait_until,
    clientLanguage: request.client_language || 'ar',
    attachmentsNote: verified.error ? `Attachment reload warning: ${verified.error}` : ''
  });

  const mailRes = await sendResendEmail({
    mailKey: config.mailKey,
    mailFrom: config.mailFrom,
    recipient: config.recipient,
    payload,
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

  return respond(res, mailRes.ok ? 200 : 502, {
    ok: mailRes.ok,
    notificationState: mailRes.state,
    error: mailRes.errorCode
  });
}

async function handleDelete(config, req, res) {
  const requestId = String(getQueryParam(req, 'requestId') || '').trim();
  if (!UUID_REGEX.test(requestId)) {
    return respond(res, 400, { error: 'invalid_request_id' });
  }

  const result = await purgeSingleRequest(config.db, requestId, STORAGE_BUCKET);
  if (!result.ok) {
    return respond(res, result.error === 'not_found' ? 404 : 502, result);
  }
  return respond(res, 200, result);
}

export default createAdminHandler();
