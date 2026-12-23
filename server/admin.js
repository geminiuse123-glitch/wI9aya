import { randomUUID } from 'node:crypto';
import { requireAdmin } from './auth.js';
import {
  AVATARS_BUCKET,
  getAdminConfig,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  RETENTION_MS,
  STORAGE_BUCKET
} from './config.js';
import { getQueryParam, readJsonBody, respond } from './http.js';
import { buildNotificationEmail, sendResendEmail } from './mailer.js';
import { sendPushToStudent } from './push.js';
import { purgeSingleRequest, runRetentionCleanup } from './retention.js';
import { downloadAndVerifyFiles, removeStoragePaths } from './storageHelpers.js';
import {
  signUploadToken,
  UUID_REGEX,
  validateFileManifest,
  validateSupportMessage,
  verifyUploadToken
} from './validation.js';

const VALID_STATUSES = new Set(['in_progress', 'waiting_merge', 'completed', 'cancelled']);
const VALID_THESIS_STATUSES = new Set(['new', 'contacted', 'in_progress', 'closed']);

function firePush(db, payload) {
  sendPushToStudent({ db, ...payload }).catch(() => {});
}

async function getSignedAvatarUrl(db, avatarPath) {
  if (!avatarPath) return null;
  try {
    const { data, error } = await db.storage.from(AVATARS_BUCKET).createSignedUrl(avatarPath, 3600);
    return error ? null : data?.signedUrl || null;
  } catch {
    return null;
  }
}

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
      if (action === 'messages') {
        return handleGetSupportMessages(config, req, res);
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
      if (body?.action === 'reply_support') {
        return handleReplySupport(config, auth, body, res, nowFn);
      }
      if (body?.action === 'mark_support_read') {
        return handleMarkSupportRead(config, body, res);
      }
      if (body?.action === 'prepare_deliverable') {
        return handlePrepareDeliverable(config, body, res, nowFn);
      }
      if (body?.action === 'complete_deliverable') {
        return handleCompleteDeliverable(config, body, res, nowFn);
      }
      if (body?.action === 'update_thesis_status') {
        return handleUpdateThesisStatus(config, body, res, nowFn);
      }
      if (body?.action === 'delete_thesis') {
        return handleDeleteThesis(config, body, res);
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

async function handleGetSupportMessages(config, req, res) {
  const studentId = String(getQueryParam(req, 'studentId') || '').trim();
  if (!UUID_REGEX.test(studentId)) return respond(res, 400, { error: 'invalid_student_id' });

  const { data, error } = await config.db
    .from('wi9ayah_support_messages')
    .select('id, sender_role, body, read_by_student, read_by_admin, created_at')
    .eq('student_id', studentId)
    .order('created_at', { ascending: true });

  if (error) return respond(res, 502, { error: 'service_error' });

  await config.db
    .from('wi9ayah_support_messages')
    .update({ read_by_admin: true })
    .eq('student_id', studentId)
    .eq('sender_role', 'student')
    .eq('read_by_admin', false);

  return respond(res, 200, {
    messages: (data || []).map(m => ({
      id: m.id,
      senderRole: m.sender_role,
      body: m.body,
      readByStudent: m.read_by_student,
      readByAdmin: m.read_by_admin,
      createdAt: m.created_at
    }))
  });
}

async function handleReplySupport(config, auth, body, res, nowFn) {
  const studentId = String(body?.studentId || '').trim();
  if (!UUID_REGEX.test(studentId)) return respond(res, 400, { error: 'invalid_student_id' });

  const parsed = validateSupportMessage(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });

  const { data: student } = await config.db
    .from('wi9ayah_students')
    .select('id')
    .eq('id', studentId)
    .maybeSingle();
  if (!student) return respond(res, 404, { error: 'not_found' });

  // Mark student messages as read when staff replies
  await config.db
    .from('wi9ayah_support_messages')
    .update({ read_by_admin: true })
    .eq('student_id', studentId)
    .eq('sender_role', 'student')
    .eq('read_by_admin', false);

  const { data, error } = await config.db
    .from('wi9ayah_support_messages')
    .insert({
      student_id: studentId,
      sender_role: 'admin',
      sender_user_id: auth.user.id,
      body: parsed.data.body,
      read_by_student: false,
      read_by_admin: true,
      created_at: nowFn().toISOString()
    })
    .select('id, sender_role, body, read_by_student, read_by_admin, created_at')
    .single();

  if (error || !data) return respond(res, 502, { error: 'save_failed' });

  const preview = parsed.data.body.length > 90 ? `${parsed.data.body.slice(0, 90)}…` : parsed.data.body;
  firePush(config.db, {
    studentId,
    title: 'رد جديد من دعم وقاية برو',
    body: preview,
    url: '/account',
    tag: `support-${studentId}`
  });

  return respond(res, 201, {
    message: {
      id: data.id,
      senderRole: data.sender_role,
      body: data.body,
      readByStudent: data.read_by_student,
      readByAdmin: data.read_by_admin,
      createdAt: data.created_at
    }
  });
}

async function handleMarkSupportRead(config, body, res) {
  const studentId = String(body?.studentId || '').trim();
  if (!UUID_REGEX.test(studentId)) return respond(res, 400, { error: 'invalid_student_id' });
  await config.db
    .from('wi9ayah_support_messages')
    .update({ read_by_admin: true })
    .eq('student_id', studentId)
    .eq('sender_role', 'student')
    .eq('read_by_admin', false);
  return respond(res, 200, { ok: true });
}

async function handlePrepareDeliverable(config, body, res, nowFn) {
  const requestId = String(body?.requestId || '').trim();
  const deliveryNote = String(body?.deliveryNote || '').trim().slice(0, 5000);
  if (!UUID_REGEX.test(requestId)) return respond(res, 400, { error: 'invalid_request_id' });

  const manifest = validateFileManifest(body?.files, Boolean(deliveryNote));
  if (manifest.error) return respond(res, 400, { error: manifest.error });

  const { data: request, error: reqErr } = await config.db
    .from('wi9ayah_requests')
    .select('id, student_id, tracking_code, expires_at')
    .eq('id', requestId)
    .maybeSingle();

  if (reqErr) return respond(res, 502, { error: 'service_error' });
  if (!request) return respond(res, 404, { error: 'not_found' });

  const now = nowFn();
  const createdAt = now.toISOString();
  const nextExpiryMs = Math.max(Date.parse(request.expires_at), now.getTime() + RETENTION_MS);
  const nextExpiresAt = new Date(nextExpiryMs).toISOString();

  if (!manifest.files.length) {
    // Note-only delivery
    const { error: updErr } = await config.db
      .from('wi9ayah_requests')
      .update({
        status: 'completed',
        delivery_note: deliveryNote,
        delivered_at: createdAt,
        expires_at: nextExpiresAt
      })
      .eq('id', requestId);
    if (updErr) return respond(res, 502, { error: 'save_failed' });
    firePush(config.db, {
      studentId: request.student_id,
      title: `تم تحديث طلبك ${request.tracking_code || ''}`.trim(),
      body: 'أرسل الفريق ملاحظة تسليم جديدة داخل حسابك في وقاية برو.',
      url: '/account',
      tag: `deliver-${request.id}`
    });
    return respond(res, 200, { ok: true, uploadRequired: false, expiresAt: nextExpiresAt });
  }

  const fileRows = manifest.files.map(f => {
    const fileId = randomUUID();
    return {
      id: fileId,
      student_id: request.student_id,
      request_id: request.id,
      addition_id: null,
      role: 'deliverable',
      storage_bucket: STORAGE_BUCKET,
      storage_path: `${request.id}/deliverables/${fileId}.${f.ext}`,
      original_name: f.name,
      content_type: f.contentType,
      size_bytes: f.size,
      upload_state: 'pending',
      created_at: createdAt,
      expires_at: nextExpiresAt
    };
  });

  const { error: insErr } = await config.db.from('wi9ayah_files').insert(fileRows);
  if (insErr) return respond(res, 502, { error: 'file_record_failed' });

  const uploads = [];
  for (const row of fileRows) {
    const { data: signed, error: signErr } = await config.db.storage
      .from(STORAGE_BUCKET)
      .createSignedUploadUrl(row.storage_path, { upsert: false });

    if (signErr || !signed?.signedUrl) {
      await config.db.from('wi9ayah_files').delete().in('id', fileRows.map(r => r.id));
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
    { scope: 'deliverable_complete', requestId: request.id, fileIds: fileRows.map(r => r.id) },
    config.tokenSecret
  );

  return respond(res, 201, {
    ok: true,
    uploadRequired: true,
    requestId: request.id,
    uploadToken,
    uploads,
    expiresAt: nextExpiresAt
  });
}

async function handleCompleteDeliverable(config, body, res, nowFn) {
  const requestId = String(body?.requestId || '').trim();
  const uploadToken = String(body?.uploadToken || '').trim();
  const deliveryNote = String(body?.deliveryNote || '').trim().slice(0, 5000);
  if (!UUID_REGEX.test(requestId) || !uploadToken) {
    return respond(res, 400, { error: 'invalid_request' });
  }

  const verified = verifyUploadToken(uploadToken, config.tokenSecret, {
    scope: 'deliverable_complete',
    requestId
  });
  if (!verified || !Array.isArray(verified.fileIds)) {
    return respond(res, 403, { error: 'invalid_upload_token' });
  }

  const { data: fileRows, error: filesErr } = await config.db
    .from('wi9ayah_files')
    .select('*')
    .in('id', verified.fileIds)
    .eq('request_id', requestId);

  if (filesErr || !fileRows?.length) return respond(res, 404, { error: 'not_found' });

  const verification = await downloadAndVerifyFiles(config.db, fileRows, {
    maxFileBytes: MAX_FILE_BYTES,
    maxTotalBytes: MAX_TOTAL_BYTES,
    bucket: STORAGE_BUCKET
  });

  if (verification.error) {
    await removeStoragePaths(config.db, fileRows.map(f => f.storage_path), STORAGE_BUCKET);
    await config.db.from('wi9ayah_files').delete().in('id', fileRows.map(f => f.id));
    return respond(res, 400, { error: verification.error, file: verification.failedFile });
  }

  const now = nowFn();
  const deliveredAt = now.toISOString();
  const { data: request } = await config.db
    .from('wi9ayah_requests')
    .select('student_id, tracking_code, expires_at, delivery_note')
    .eq('id', requestId)
    .single();
  const nextExpiresAt = new Date(
    Math.max(Date.parse(request?.expires_at || deliveredAt), now.getTime() + RETENTION_MS)
  ).toISOString();

  for (const f of verification.files) {
    await config.db
      .from('wi9ayah_files')
      .update({ upload_state: 'ready', size_bytes: f.size, sha256: f.sha256, expires_at: nextExpiresAt })
      .eq('id', f.id);
  }

  await config.db
    .from('wi9ayah_requests')
    .update({
      status: 'completed',
      delivery_note: deliveryNote || request?.delivery_note || '',
      delivered_at: deliveredAt,
      expires_at: nextExpiresAt
    })
    .eq('id', requestId);

  if (request?.student_id) {
    firePush(config.db, {
      studentId: request.student_id,
      title: `تم تسليم طلبك ${request.tracking_code || ''}`.trim(),
      body: 'ملفاتك المنسّقة جاهزة للعرض والتنزيل الآن داخل حسابك. تذكّر التنزيل قبل 48 ساعة.',
      url: '/account',
      tag: `deliver-${requestId}`
    });
  }

  return respond(res, 200, {
    ok: true,
    filesCount: verification.files.length,
    expiresAt: nextExpiresAt,
    deliveredAt
  });
}

async function handleListStudents(config, req, res, nowFn) {
  const query = String(getQueryParam(req, 'q') || '').trim().toLowerCase();
  const statusFilter = String(getQueryParam(req, 'status') || 'all').trim();
  const nowMs = nowFn().getTime();

  try {
    const [studentsRes, requestsRes, additionsRes, filesRes, msgsRes, thesisRes] = await Promise.all([
      config.db
        .from('wi9ayah_students')
        .select('id, user_id, email, first_name, last_name, avatar_path, terms_accepted, created_at, updated_at, expires_at'),
      config.db.from('wi9ayah_requests').select('*').eq('upload_state', 'ready').order('created_at', { ascending: false }),
      config.db.from('wi9ayah_additions').select('*').eq('upload_state', 'ready').order('created_at', { ascending: true }),
      config.db
        .from('wi9ayah_files')
        .select('id, student_id, request_id, addition_id, role, original_name, content_type, size_bytes, created_at, expires_at')
        .eq('upload_state', 'ready')
        .order('created_at', { ascending: true }),
      config.db
        .from('wi9ayah_support_messages')
        .select('id, student_id, sender_role, read_by_admin, created_at')
        .order('created_at', { ascending: false }),
      config.db
        .from('wi9ayah_thesis_inquiries')
        .select('id, student_id, reference_code, first_name, last_name, whatsapp, degree, topic, notes, status, client_language, created_at, updated_at')
        .order('created_at', { ascending: false })
    ]);

    if (studentsRes.error || requestsRes.error || additionsRes.error || filesRes.error) {
      return respond(res, 502, { error: 'service_error' });
    }
    const rawThesis = !thesisRes.error && Array.isArray(thesisRes.data) ? thesisRes.data : [];

    const unreadByStudent = new Map();
    const totalMsgsByStudent = new Map();
    const lastMsgAtByStudent = new Map();
    for (const m of msgsRes.data || []) {
      totalMsgsByStudent.set(m.student_id, (totalMsgsByStudent.get(m.student_id) || 0) + 1);
      if (m.sender_role === 'student' && !m.read_by_admin) {
        unreadByStudent.set(m.student_id, (unreadByStudent.get(m.student_id) || 0) + 1);
      }
      if (!lastMsgAtByStudent.has(m.student_id)) {
        lastMsgAtByStudent.set(m.student_id, m.created_at);
      }
    }

    const studentsMap = new Map();
    const avatarPromises = [];
    for (const s of studentsRes.data || []) {
      const entry = {
        id: s.id,
        userId: s.user_id || null,
        hasAccount: Boolean(s.user_id),
        firstName: s.first_name,
        lastName: s.last_name,
        name: `${s.first_name} ${s.last_name}`.trim(),
        email: s.email,
        avatarUrl: null,
        termsAccepted: Boolean(s.terms_accepted),
        createdAt: s.created_at,
        expiresAt: s.expires_at,
        unreadSupport: unreadByStudent.get(s.id) || 0,
        supportCount: totalMsgsByStudent.get(s.id) || 0,
        lastMessageAt: lastMsgAtByStudent.get(s.id) || null,
        requests: []
      };
      studentsMap.set(s.id, entry);
      if (s.avatar_path) {
        avatarPromises.push(
          getSignedAvatarUrl(config.db, s.avatar_path).then(u => {
            entry.avatarUrl = u;
          })
        );
      }
    }
    if (avatarPromises.length) await Promise.all(avatarPromises);

    const filesByRequestSub = new Map();
    const filesByRequestDeliv = new Map();
    const filesByAddition = new Map();
    for (const f of filesRes.data || []) {
      const role = f.role || (f.addition_id ? 'addition' : 'submission');
      const dto = {
        id: f.id,
        name: f.original_name,
        role,
        contentType: f.content_type,
        size: f.size_bytes,
        createdAt: f.created_at,
        expiresAt: f.expires_at
      };
      if (role === 'deliverable') {
        if (!filesByRequestDeliv.has(f.request_id)) filesByRequestDeliv.set(f.request_id, []);
        filesByRequestDeliv.get(f.request_id).push(dto);
      } else if (f.addition_id) {
        if (!filesByAddition.has(f.addition_id)) filesByAddition.set(f.addition_id, []);
        filesByAddition.get(f.addition_id).push(dto);
      } else {
        if (!filesByRequestSub.has(f.request_id)) filesByRequestSub.set(f.request_id, []);
        filesByRequestSub.get(f.request_id).push(dto);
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

      if (statusFilter !== 'all' && statusFilter !== 'unread_support' && VALID_STATUSES.has(statusFilter) && r.status !== statusFilter) {
        continue;
      }

      student.requests.push({
        id: r.id,
        code: r.tracking_code,
        service: r.service,
        status: r.status,
        text: r.text || '',
        deliveryNote: r.delivery_note || '',
        deliveredAt: r.delivered_at || null,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        isExpired: Date.parse(r.expires_at) <= nowMs,
        notificationState: r.notification_state,
        notificationError: r.notification_error || null,
        notificationAttempts: r.notification_attempts || 0,
        clientLanguage: r.client_language || 'ar',
        docType: r.doc_type || 'other',
        citationStyle: r.citation_style || 'none',
        fontChoice: r.font_choice || 'default',
        lineSpacing: r.line_spacing || 'default',
        formattingNotes: r.formatting_notes || '',
        rating: typeof r.rating === 'number' ? r.rating : null,
        feedbackComment: r.feedback_comment || '',
        ratedAt: r.rated_at || null,
        revisionCount: Number(r.revision_count || 0),
        revisionNote: r.revision_note || '',
        revisionRequestedAt: r.revision_requested_at || null,
        files: filesByRequestSub.get(r.id) || [],
        additions: additionsByRequest.get(r.id) || [],
        deliverables: filesByRequestDeliv.get(r.id) || []
      });
    }

    let students = [...studentsMap.values()].filter(s => {
      if (statusFilter === 'unread_support') return s.unreadSupport > 0;
      if (statusFilter !== 'all') return s.requests.length > 0;
      // Show students who have requests, messages, OR a registered account
      return s.requests.length > 0 || s.supportCount > 0 || s.hasAccount;
    });

    students.sort((a, b) => {
      if (a.unreadSupport !== b.unreadSupport) return b.unreadSupport - a.unreadSupport;
      const aTime = Math.max(
        a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0,
        ...a.requests.map(r => Date.parse(r.createdAt)),
        Date.parse(a.createdAt || '1970-01-01')
      );
      const bTime = Math.max(
        b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0,
        ...b.requests.map(r => Date.parse(r.createdAt)),
        Date.parse(b.createdAt || '1970-01-01')
      );
      return bTime - aTime;
    });

    if (query) {
      students = students.filter(s => {
        const haystack = [
          s.name,
          s.email,
          ...s.requests.flatMap(r => [
            r.code,
            r.text,
            r.deliveryNote,
            r.formattingNotes,
            r.revisionNote,
            ...r.files.map(f => f.name),
            ...r.deliverables.map(f => f.name),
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
    let unreadSupportCount = 0;
    for (const s of students) {
      requestsCount += s.requests.length;
      unreadSupportCount += s.unreadSupport;
      for (const r of s.requests) {
        filesCount += r.files.length + r.deliverables.length;
        additionsCount += r.additions.length;
        for (const a of r.additions) {
          filesCount += a.files.length;
        }
      }
    }

    const notifications = [];
    for (const s of studentsMap.values()) {
      for (const r of s.requests) {
        if (!r.isExpired) {
          notifications.push({
            id: `req:${r.id}`,
            kind: 'new_request',
            studentId: s.id,
            studentName: s.name,
            requestId: r.id,
            trackingCode: r.code,
            filesCount: r.files.length,
            createdAt: r.createdAt
          });
          for (const a of r.additions) {
            notifications.push({
              id: `add:${a.id}`,
              kind: 'new_addition',
              studentId: s.id,
              studentName: s.name,
              requestId: r.id,
              trackingCode: r.code,
              filesCount: a.files.length,
              createdAt: a.createdAt
            });
          }
          if (r.revisionCount > 0 && r.status === 'in_progress' && r.revisionRequestedAt) {
            notifications.push({
              id: `rev:${r.id}`,
              kind: 'revision_requested',
              studentId: s.id,
              studentName: s.name,
              requestId: r.id,
              trackingCode: r.code,
              filesCount: 0,
              createdAt: r.revisionRequestedAt
            });
          }
        }
      }
    }
    const thesisInquiries = rawThesis.map(t => ({
      id: t.id,
      studentId: t.student_id || null,
      code: t.reference_code,
      firstName: t.first_name,
      lastName: t.last_name,
      name: `${t.first_name} ${t.last_name}`.trim(),
      whatsapp: t.whatsapp,
      degree: t.degree,
      topic: t.topic,
      notes: t.notes || '',
      status: t.status || 'new',
      clientLanguage: t.client_language || 'ar',
      createdAt: t.created_at,
      updatedAt: t.updated_at || t.created_at
    }));
    const thesisNewCount = thesisInquiries.filter(t => t.status === 'new').length;
    for (const t of thesisInquiries) {
      if (t.status === 'new') {
        notifications.push({
          id: `ths:${t.id}`,
          kind: 'thesis_inquiry',
          studentId: t.studentId || t.id,
          studentName: t.name,
          requestId: t.id,
          trackingCode: t.code,
          filesCount: 0,
          createdAt: t.createdAt
        });
      }
    }
    for (const m of msgsRes.data || []) {
      if (m.sender_role === 'student' && !m.read_by_admin) {
        const s = studentsMap.get(m.student_id);
        if (s) {
          notifications.push({
            id: `msg:${m.id}`,
            kind: 'support_message',
            studentId: s.id,
            studentName: s.name,
            requestId: null,
            trackingCode: null,
            filesCount: 0,
            createdAt: m.created_at
          });
        }
      }
    }
    notifications.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return respond(res, 200, {
      students,
      thesisInquiries,
      notifications: notifications.slice(0, 60),
      mailConfigured: Boolean(config.mailKey && config.mailFrom && config.recipient),
      stats: {
        students: students.length,
        requests: requestsCount,
        files: filesCount,
        additions: additionsCount,
        unreadSupport: unreadSupportCount,
        overdueExpired: overdueExpiredCount,
        thesisNew: thesisNewCount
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
    .select('id, status, student_id, tracking_code')
    .maybeSingle();

  if (error) return respond(res, 502, { error: 'service_error' });
  if (!data) return respond(res, 404, { error: 'not_found' });

  if (data.student_id && (status === 'completed' || status === 'waiting_merge')) {
    const label = status === 'completed'
      ? 'تم إنهاء طلبك وهو جاهز للمراجعة داخل حسابك.'
      : 'حالة طلبك أصبحت: في انتظار الدمج (حتى 24 ساعة).';
    firePush(config.db, {
      studentId: data.student_id,
      title: `تحديث حالة الطلب ${data.tracking_code || ''}`.trim(),
      body: label,
      url: '/account',
      tag: `status-${data.id}`
    });
  }

  return respond(res, 200, { id: data.id, status: data.status });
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
    const { data: request } = await config.db.from('wi9ayah_requests').select('*').eq('id', targetId).maybeSingle();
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
      .eq('role', 'submission')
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

  const { data: addition } = await config.db.from('wi9ayah_additions').select('*').eq('id', targetId).maybeSingle();
  if (!addition) return respond(res, 404, { error: 'not_found' });

  const { data: request } = await config.db.from('wi9ayah_requests').select('*').eq('id', addition.request_id).single();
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

async function handleUpdateThesisStatus(config, body, res, nowFn) {
  const thesisId = String(body?.thesisId || '').trim();
  const status = String(body?.status || '').trim();
  if (!UUID_REGEX.test(thesisId) || !VALID_THESIS_STATUSES.has(status)) {
    return respond(res, 400, { error: 'invalid_request' });
  }
  const { data, error } = await config.db
    .from('wi9ayah_thesis_inquiries')
    .update({ status, updated_at: nowFn().toISOString() })
    .eq('id', thesisId)
    .select('id, status, updated_at')
    .maybeSingle();
  if (error) return respond(res, 502, { error: 'service_error' });
  if (!data) return respond(res, 404, { error: 'not_found' });
  return respond(res, 200, { ok: true, id: data.id, status: data.status, updatedAt: data.updated_at });
}

async function handleDeleteThesis(config, body, res) {
  const thesisId = String(body?.thesisId || '').trim();
  if (!UUID_REGEX.test(thesisId)) {
    return respond(res, 400, { error: 'invalid_request' });
  }
  const { error } = await config.db
    .from('wi9ayah_thesis_inquiries')
    .delete()
    .eq('id', thesisId);
  if (error) return respond(res, 502, { error: 'service_error' });
  return respond(res, 200, { ok: true, id: thesisId });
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
