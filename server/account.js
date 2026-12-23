import { randomUUID } from 'node:crypto';
import { requireUser } from './auth.js';
import {
  ACCOUNT_RETENTION_ISO,
  AVATARS_BUCKET,
  getAccountConfig,
  STORAGE_BUCKET
} from './config.js';
import { getQueryParam, isOriginAllowed, readJsonBody, respond } from './http.js';
import { getVapidConfig } from './push.js';
import { checkRateLimit } from './rateLimit.js';
import {
  UUID_REGEX,
  validateProfileUpdate,
  validatePushSubscription,
  validateRatingInput,
  validateRevisionInput,
  validateSignupInput,
  validateSupportMessage
} from './validation.js';

async function getSignedAvatarUrl(db, avatarPath) {
  if (!avatarPath) return null;
  try {
    const { data, error } = await db.storage
      .from(AVATARS_BUCKET)
      .createSignedUrl(avatarPath, 3600);
    return error ? null : data?.signedUrl || null;
  } catch {
    return null;
  }
}

export function createAccountHandler({
  getConfig = getAccountConfig,
  nowFn = () => new Date()
} = {}) {
  return async function accountHandler(req, res) {
    const config = getConfig();
    if (!config) return respond(res, 503, { error: 'service_unavailable' });

    if (req.method === 'POST' && !isOriginAllowed(req, config.allowedOrigins)) {
      return respond(res, 403, { error: 'forbidden_origin' });
    }

    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'me';
      if (action === 'push_key') {
        const vapid = getVapidConfig();
        return respond(res, 200, {
          enabled: Boolean(vapid),
          publicKey: vapid?.publicKey || null
        });
      }

      const auth = await requireUser(req, config.db);
      if (!auth.ok) return respond(res, auth.status, { error: auth.error });

      if (action === 'me') return handleGetMe(config, auth, res, nowFn);
      if (action === 'messages') return handleGetMessages(config, auth, res);
      if (action === 'file') return handleDownloadOwnFile(config, auth, req, res, nowFn);
      return respond(res, 400, { error: 'invalid_action' });
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req, 3_600_000);
      } catch (err) {
        return respond(res, err?.code === 'body_too_large' ? 413 : 400, {
          error: err?.code === 'body_too_large' ? 'body_too_large' : 'invalid_request'
        });
      }

      const action = body?.action || '';

      if (action === 'signup') {
        const rl = await checkRateLimit({
          db: config.db,
          req,
          action: 'account_signup',
          maxHits: 10,
          windowSeconds: 3600,
          salt: config.rateLimitSalt
        });
        if (!rl.allowed) return respond(res, 429, { error: 'rate_limited' });
        return handleSignup(config, body, res, nowFn);
      }

      const auth = await requireUser(req, config.db);
      if (!auth.ok) return respond(res, auth.status, { error: auth.error });

      if (action === 'update_profile') {
        return handleUpdateProfile(config, auth, body, res, nowFn);
      }

      if (action === 'send_message') {
        const rl = await checkRateLimit({
          db: config.db,
          req,
          action: 'support_message',
          maxHits: 30,
          windowSeconds: 900,
          salt: config.rateLimitSalt
        });
        if (!rl.allowed) return respond(res, 429, { error: 'rate_limited' });
        return handleSendMessage(config, auth, body, res, nowFn);
      }

      if (action === 'mark_read') {
        return handleMarkRead(config, auth, res);
      }

      if (action === 'rate_request') {
        return handleRateRequest(config, auth, body, res, nowFn);
      }

      if (action === 'request_revision') {
        return handleRequestRevision(config, auth, body, res, nowFn);
      }

      if (action === 'save_push_subscription') {
        return handleSavePushSubscription(config, auth, req, body, res, nowFn);
      }

      if (action === 'remove_push_subscription') {
        return handleRemovePushSubscription(config, auth, body, res);
      }

      return respond(res, 400, { error: 'invalid_action' });
    }

    return respond(res, 405, { error: 'method_not_allowed' });
  };
}

async function handleSignup(config, body, res, nowFn) {
  const parsed = validateSignupInput(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const data = parsed.data;
  const nowIso = nowFn().toISOString();

  // Check if a registered student already exists with this email
  const { data: existingStu } = await config.db
    .from('wi9ayah_students')
    .select('id, user_id')
    .eq('email_normalized', data.emailNormalized)
    .maybeSingle();

  if (existingStu?.user_id) {
    return respond(res, 409, { error: 'email_exists' });
  }

  // Create confirmed user directly via Admin API -> ZERO email confirmation needed!
  const { data: createdAuth, error: authErr } = await config.db.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    user_metadata: {
      first_name: data.first,
      last_name: data.last,
      terms_accepted: true
    }
  });

  if (authErr || !createdAuth?.user?.id) {
    const msg = String(authErr?.message || '').toLowerCase();
    if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
      return respond(res, 409, { error: 'email_exists' });
    }
    return respond(res, 502, { error: 'signup_failed' });
  }

  const userId = createdAuth.user.id;
  let avatarPath = null;

  if (data.avatar) {
    avatarPath = `${userId}/${randomUUID()}.${data.avatar.ext}`;
    const { error: upErr } = await config.db.storage
      .from(AVATARS_BUCKET)
      .upload(avatarPath, data.avatar.bytes, {
        contentType: data.avatar.contentType,
        upsert: false
      });
    if (upErr) {
      await config.db.auth.admin.deleteUser(userId).catch(() => {});
      return respond(res, 502, { error: 'avatar_upload_failed' });
    }
  }

  let student;
  let dbErr;
  if (existingStu && !existingStu.user_id) {
    const upd = await config.db
      .from('wi9ayah_students')
      .update({
        user_id: userId,
        email: data.email,
        first_name: data.first,
        last_name: data.last,
        avatar_path: avatarPath,
        terms_accepted: true,
        terms_accepted_at: nowIso,
        updated_at: nowIso,
        expires_at: ACCOUNT_RETENTION_ISO
      })
      .eq('id', existingStu.id)
      .select('id, user_id, email, first_name, last_name, avatar_path, terms_accepted, created_at')
      .single();
    student = upd.data;
    dbErr = upd.error;
  } else {
    const ins = await config.db
      .from('wi9ayah_students')
      .insert({
        user_id: userId,
        email: data.email,
        email_normalized: data.emailNormalized,
        first_name: data.first,
        last_name: data.last,
        avatar_path: avatarPath,
        terms_accepted: true,
        terms_accepted_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
        expires_at: ACCOUNT_RETENTION_ISO
      })
      .select('id, user_id, email, first_name, last_name, avatar_path, terms_accepted, created_at')
      .single();
    student = ins.data;
    dbErr = ins.error;
  }

  if (dbErr || !student) {
    if (avatarPath) await config.db.storage.from(AVATARS_BUCKET).remove([avatarPath]).catch(() => {});
    await config.db.auth.admin.deleteUser(userId).catch(() => {});
    return respond(res, 502, { error: 'signup_failed' });
  }

  return respond(res, 201, {
    ok: true,
    email: data.email,
    student: {
      id: student.id,
      userId: student.user_id,
      firstName: student.first_name,
      lastName: student.last_name,
      name: `${student.first_name} ${student.last_name}`.trim(),
      email: student.email
    }
  });
}

async function handleGetMe(config, auth, res, nowFn) {
  const { student } = auth;
  const nowMs = nowFn().getTime();

  const [avatarUrl, reqsRes, addsRes, filesRes, unreadRes] = await Promise.all([
    getSignedAvatarUrl(config.db, student.avatar_path),
    config.db
      .from('wi9ayah_requests')
      .select('*')
      .eq('student_id', student.id)
      .eq('upload_state', 'ready')
      .order('created_at', { ascending: false }),
    config.db
      .from('wi9ayah_additions')
      .select('*')
      .eq('student_id', student.id)
      .eq('upload_state', 'ready')
      .order('created_at', { ascending: true }),
    config.db
      .from('wi9ayah_files')
      .select('id, request_id, addition_id, role, original_name, content_type, size_bytes, created_at, expires_at')
      .eq('student_id', student.id)
      .eq('upload_state', 'ready')
      .order('created_at', { ascending: true }),
    config.db
      .from('wi9ayah_support_messages')
      .select('id')
      .eq('student_id', student.id)
      .eq('sender_role', 'admin')
      .eq('read_by_student', false)
  ]);

  if (reqsRes.error || addsRes.error || filesRes.error) {
    return respond(res, 502, { error: 'service_error' });
  }

  const activeReqs = (reqsRes.data || []).filter(r => Date.parse(r.expires_at) > nowMs);
  const filesByReqSub = new Map();
  const filesByReqDeliv = new Map();
  const filesByAdd = new Map();

  for (const f of filesRes.data || []) {
    if (Date.parse(f.expires_at) <= nowMs) continue;
    const dto = {
      id: f.id,
      name: f.original_name,
      role: f.role || (f.addition_id ? 'addition' : 'submission'),
      contentType: f.content_type,
      size: f.size_bytes,
      createdAt: f.created_at,
      expiresAt: f.expires_at
    };
    if (dto.role === 'deliverable') {
      if (!filesByReqDeliv.has(f.request_id)) filesByReqDeliv.set(f.request_id, []);
      filesByReqDeliv.get(f.request_id).push(dto);
    } else if (f.addition_id) {
      if (!filesByAdd.has(f.addition_id)) filesByAdd.set(f.addition_id, []);
      filesByAdd.get(f.addition_id).push(dto);
    } else {
      if (!filesByReqSub.has(f.request_id)) filesByReqSub.set(f.request_id, []);
      filesByReqSub.get(f.request_id).push(dto);
    }
  }

  const addsByReq = new Map();
  for (const a of addsRes.data || []) {
    if (!addsByReq.has(a.request_id)) addsByReq.set(a.request_id, []);
    addsByReq.get(a.request_id).push({
      id: a.id,
      text: a.text || '',
      createdAt: a.created_at,
      waitUntil: a.wait_until,
      files: filesByAdd.get(a.id) || []
    });
  }

  const requests = activeReqs.map(r => {
    const reqAdds = addsByReq.get(r.id) || [];
    const activeWaits = reqAdds
      .map(a => Date.parse(a.waitUntil))
      .filter(ms => Number.isFinite(ms) && ms > nowMs);

    return {
      id: r.id,
      code: r.tracking_code,
      service: r.service,
      status: r.status,
      text: r.text || '',
      docType: r.doc_type || 'other',
      citationStyle: r.citation_style || 'none',
      fontChoice: r.font_choice || 'default',
      lineSpacing: r.line_spacing || 'default',
      formattingNotes: r.formatting_notes || '',
      rating: r.rating ?? null,
      feedbackComment: r.feedback_comment || '',
      ratedAt: r.rated_at || null,
      revisionCount: r.revision_count || 0,
      revisionNote: r.revision_note || '',
      revisionRequestedAt: r.revision_requested_at || null,
      deliveryNote: r.delivery_note || '',
      deliveredAt: r.delivered_at || null,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      activeWaitUntil: activeWaits.length ? new Date(Math.max(...activeWaits)).toISOString() : null,
      files: filesByReqSub.get(r.id) || [],
      additions: reqAdds,
      deliverables: filesByReqDeliv.get(r.id) || []
    };
  });

  return respond(res, 200, {
    profile: {
      id: student.id,
      userId: student.user_id,
      firstName: student.first_name,
      lastName: student.last_name,
      name: `${student.first_name} ${student.last_name}`.trim(),
      email: student.email,
      avatarUrl,
      termsAccepted: student.terms_accepted === true,
      createdAt: student.created_at
    },
    requests,
    unreadSupportCount: unreadRes.data?.length || 0
  });
}

async function handleUpdateProfile(config, auth, body, res, nowFn) {
  const parsed = validateProfileUpdate(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const data = parsed.data;
  const { student, user } = auth;

  let nextAvatarPath = student.avatar_path || null;

  if (data.removeAvatar) {
    if (student.avatar_path) {
      await config.db.storage.from(AVATARS_BUCKET).remove([student.avatar_path]).catch(() => {});
    }
    nextAvatarPath = null;
  } else if (data.avatar) {
    const newPath = `${user.id}/${randomUUID()}.${data.avatar.ext}`;
    const { error: upErr } = await config.db.storage
      .from(AVATARS_BUCKET)
      .upload(newPath, data.avatar.bytes, {
        contentType: data.avatar.contentType,
        upsert: false
      });
    if (upErr) return respond(res, 502, { error: 'avatar_upload_failed' });
    if (student.avatar_path) {
      await config.db.storage.from(AVATARS_BUCKET).remove([student.avatar_path]).catch(() => {});
    }
    nextAvatarPath = newPath;
  }

  const { data: updated, error } = await config.db
    .from('wi9ayah_students')
    .update({
      first_name: data.first,
      last_name: data.last,
      avatar_path: nextAvatarPath,
      updated_at: nowFn().toISOString()
    })
    .eq('id', student.id)
    .select('*')
    .single();

  if (error || !updated) return respond(res, 502, { error: 'save_failed' });

  await config.db.auth.admin.updateUserById(user.id, {
    user_metadata: { ...(user.user_metadata || {}), first_name: data.first, last_name: data.last }
  }).catch(() => {});

  const avatarUrl = await getSignedAvatarUrl(config.db, updated.avatar_path);

  return respond(res, 200, {
    profile: {
      id: updated.id,
      userId: updated.user_id,
      firstName: updated.first_name,
      lastName: updated.last_name,
      name: `${updated.first_name} ${updated.last_name}`.trim(),
      email: updated.email,
      avatarUrl,
      termsAccepted: updated.terms_accepted === true,
      createdAt: updated.created_at
    }
  });
}

async function handleGetMessages(config, auth, res) {
  const { student } = auth;
  const { data, error } = await config.db
    .from('wi9ayah_support_messages')
    .select('id, sender_role, body, read_by_student, read_by_admin, created_at')
    .eq('student_id', student.id)
    .order('created_at', { ascending: true });

  if (error) return respond(res, 502, { error: 'service_error' });

  // Mark admin replies as read by student
  await config.db
    .from('wi9ayah_support_messages')
    .update({ read_by_student: true })
    .eq('student_id', student.id)
    .eq('sender_role', 'admin')
    .eq('read_by_student', false);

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

async function handleSendMessage(config, auth, body, res, nowFn) {
  const parsed = validateSupportMessage(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const { student, user } = auth;

  const { data, error } = await config.db
    .from('wi9ayah_support_messages')
    .insert({
      student_id: student.id,
      sender_role: 'student',
      sender_user_id: user.id,
      body: parsed.data.body,
      read_by_student: true,
      read_by_admin: false,
      created_at: nowFn().toISOString()
    })
    .select('id, sender_role, body, read_by_student, read_by_admin, created_at')
    .single();

  if (error || !data) return respond(res, 502, { error: 'save_failed' });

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

async function handleMarkRead(config, auth, res) {
  await config.db
    .from('wi9ayah_support_messages')
    .update({ read_by_student: true })
    .eq('student_id', auth.student.id)
    .eq('sender_role', 'admin')
    .eq('read_by_student', false);
  return respond(res, 200, { ok: true });
}

async function handleDownloadOwnFile(config, auth, req, res, nowFn) {
  const fileId = String(getQueryParam(req, 'id') || '').trim();
  const mode = String(getQueryParam(req, 'mode') || 'download').trim();
  if (!UUID_REGEX.test(fileId)) {
    return respond(res, 400, { error: 'invalid_file_id' });
  }

  const { data: file, error } = await config.db
    .from('wi9ayah_files')
    .select('id, student_id, original_name, storage_bucket, storage_path, content_type, size_bytes, upload_state, expires_at')
    .eq('id', fileId)
    .maybeSingle();

  if (error) return respond(res, 502, { error: 'service_error' });
  if (!file || file.upload_state !== 'ready' || Date.parse(file.expires_at) <= nowFn().getTime()) {
    return respond(res, 404, { error: 'not_found' });
  }
  if (file.student_id !== auth.student.id) {
    return respond(res, 403, { error: 'forbidden' });
  }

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

async function handleRateRequest(config, auth, body, res, nowFn) {
  const parsed = validateRatingInput(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const { requestId, rating, comment } = parsed.data;

  const { data: reqRow, error: findErr } = await config.db
    .from('wi9ayah_requests')
    .select('id, student_id, status')
    .eq('id', requestId)
    .maybeSingle();

  if (findErr) return respond(res, 502, { error: 'service_error' });
  if (!reqRow) return respond(res, 404, { error: 'not_found' });
  if (reqRow.student_id !== auth.student.id) return respond(res, 403, { error: 'forbidden' });
  if (reqRow.status !== 'completed') return respond(res, 400, { error: 'not_delivered' });

  const nowIso = nowFn().toISOString();
  const { data: updated, error } = await config.db
    .from('wi9ayah_requests')
    .update({
      rating,
      feedback_comment: comment,
      rated_at: nowIso
    })
    .eq('id', requestId)
    .select('id, rating, feedback_comment, rated_at')
    .single();

  if (error || !updated) return respond(res, 502, { error: 'save_failed' });
  return respond(res, 200, {
    ok: true,
    rating: updated.rating,
    feedbackComment: updated.feedback_comment,
    ratedAt: updated.rated_at
  });
}

async function handleRequestRevision(config, auth, body, res, nowFn) {
  const parsed = validateRevisionInput(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const { requestId, note } = parsed.data;

  const { data: reqRow, error: findErr } = await config.db
    .from('wi9ayah_requests')
    .select('id, student_id, status, revision_count, expires_at')
    .eq('id', requestId)
    .maybeSingle();

  if (findErr) return respond(res, 502, { error: 'service_error' });
  if (!reqRow || Date.parse(reqRow.expires_at) <= nowFn().getTime()) {
    return respond(res, 404, { error: 'not_found' });
  }
  if (reqRow.student_id !== auth.student.id) return respond(res, 403, { error: 'forbidden' });
  if (reqRow.status !== 'completed') return respond(res, 400, { error: 'not_delivered' });
  if ((reqRow.revision_count || 0) >= 1) return respond(res, 409, { error: 'revision_limit_reached' });

  const nowIso = nowFn().toISOString();
  const { data: updated, error } = await config.db
    .from('wi9ayah_requests')
    .update({
      status: 'in_progress',
      revision_count: 1,
      revision_note: note,
      revision_requested_at: nowIso
    })
    .eq('id', requestId)
    .select('id, status, revision_count, revision_note, revision_requested_at')
    .single();

  if (error || !updated) return respond(res, 502, { error: 'save_failed' });
  return respond(res, 200, {
    ok: true,
    status: updated.status,
    revisionCount: updated.revision_count,
    revisionNote: updated.revision_note,
    revisionRequestedAt: updated.revision_requested_at
  });
}

async function handleSavePushSubscription(config, auth, req, body, res, nowFn) {
  const parsed = validatePushSubscription(body);
  if (parsed.error) return respond(res, 400, { error: parsed.error });
  const { endpoint, p256dh, auth: authKey } = parsed.data;
  const nowIso = nowFn().toISOString();
  const ua = String(req.headers?.['user-agent'] || '').slice(0, 300);

  const { data: existing } = await config.db
    .from('wi9ayah_push_subscriptions')
    .select('id')
    .eq('endpoint', endpoint)
    .maybeSingle();

  if (existing?.id) {
    await config.db
      .from('wi9ayah_push_subscriptions')
      .update({
        student_id: auth.student.id,
        p256dh,
        auth: authKey,
        user_agent: ua,
        updated_at: nowIso
      })
      .eq('id', existing.id);
  } else {
    const { error } = await config.db.from('wi9ayah_push_subscriptions').insert({
      student_id: auth.student.id,
      endpoint,
      p256dh,
      auth: authKey,
      user_agent: ua,
      created_at: nowIso,
      updated_at: nowIso
    });
    if (error) return respond(res, 502, { error: 'save_failed' });
  }

  return respond(res, 200, { ok: true });
}

async function handleRemovePushSubscription(config, auth, body, res) {
  const endpoint = String(body?.endpoint ?? '').trim();
  if (endpoint) {
    await config.db
      .from('wi9ayah_push_subscriptions')
      .delete()
      .eq('student_id', auth.student.id)
      .eq('endpoint', endpoint);
  }
  return respond(res, 200, { ok: true });
}

export default createAccountHandler();
