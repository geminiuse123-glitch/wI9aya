import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createAdminHandler } from '../server/admin.js';
import { createCleanupHandler } from '../server/cleanup.js';
import { createIntakeHandler } from '../server/intake.js';
import { runRetentionCleanup } from '../server/retention.js';
import { createTrackHandler } from '../server/track.js';

const PDF_BYTES = Buffer.from('%PDF-1.7\n%mock pdf\n', 'ascii');
const DOC_BYTES = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x01, 0x02]);
const DOCX_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
const PRIVATE_RECIPIENT = 'private-owner-inbox@internal.example';

function createMockSupabase() {
  const tables = {
    wi9ayah_admins: [],
    wi9ayah_students: [],
    wi9ayah_requests: [],
    wi9ayah_additions: [],
    wi9ayah_files: [],
    wi9ayah_rate_limits: []
  };
  const storage = new Map(); // path -> { bytes, contentType, created_at }
  const users = new Map(); // token -> { id, email }
  const rateHits = new Map();
  let failStorageRemoveFor = null;

  function applyCascadeDelete(table, rows) {
    if (table === 'wi9ayah_requests') {
      const reqIds = new Set(rows.map(r => r.id));
      tables.wi9ayah_additions = tables.wi9ayah_additions.filter(a => !reqIds.has(a.request_id));
      tables.wi9ayah_files = tables.wi9ayah_files.filter(f => !reqIds.has(f.request_id));
    } else if (table === 'wi9ayah_additions') {
      const addIds = new Set(rows.map(a => a.id));
      tables.wi9ayah_files = tables.wi9ayah_files.filter(f => !addIds.has(f.addition_id));
    }
  }

  function matchOrClause(row, clause) {
    // Handles: expires_at.lte.<iso>,and(upload_state.eq.pending,pending_expires_at.lte.<iso>)
    const andMatch = clause.match(/,and\((.+)\)$/);
    const firstPart = andMatch ? clause.slice(0, andMatch.index) : clause;
    const matchCond = (cond) => {
      const [col, op, ...rest] = cond.split('.');
      const val = rest.join('.');
      if (op === 'eq') return String(row[col]) === val;
      if (op === 'lte') return row[col] != null && Date.parse(row[col]) <= Date.parse(val);
      return false;
    };
    if (matchCond(firstPart)) return true;
    if (andMatch) {
      return andMatch[1].split(',').every(matchCond);
    }
    return false;
  }

  class Query {
    constructor(table) {
      this.table = table;
      this.op = 'select';
      this.payload = null;
      this.filters = [];
      this.orderBy = null;
      this.limitN = null;
      this.wantSingle = false;
      this.wantMaybeSingle = false;
    }
    select() { return this; }
    insert(data) { this.op = 'insert'; this.payload = Array.isArray(data) ? data : [data]; return this; }
    update(data) { this.op = 'update'; this.payload = data; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(col, val) { this.filters.push(r => r[col] === val); return this; }
    is(col, val) { this.filters.push(r => (val === null ? r[col] == null : r[col] === val)); return this; }
    in(col, vals) { const set = new Set(vals); this.filters.push(r => set.has(r[col])); return this; }
    lte(col, val) { this.filters.push(r => r[col] != null && Date.parse(r[col]) <= Date.parse(val)); return this; }
    or(clause) { this.filters.push(r => matchOrClause(r, clause)); return this; }
    order(col, opts = {}) { this.orderBy = { col, asc: opts.ascending !== false }; return this; }
    limit(n) { this.limitN = n; return this; }
    single() { this.wantSingle = true; return this._exec(); }
    maybeSingle() { this.wantMaybeSingle = true; return this._exec(); }
    then(resolve, reject) { return this._exec().then(resolve, reject); }

    async _exec() {
      const rows = tables[this.table];
      if (!rows) return { data: null, error: { message: `unknown table ${this.table}` } };

      if (this.op === 'insert') {
        const inserted = [];
        for (const item of this.payload) {
          const rec = { id: item.id || randomUUID(), ...item };
          if (this.table === 'wi9ayah_students' && rows.some(r => r.email_normalized === rec.email_normalized)) {
            return { data: null, error: { code: '23505', message: 'duplicate email' } };
          }
          if (this.table === 'wi9ayah_requests' && rows.some(r => r.tracking_code === rec.tracking_code)) {
            return { data: null, error: { code: '23505', message: 'duplicate tracking code' } };
          }
          rows.push(rec);
          inserted.push({ ...rec });
        }
        if (this.wantSingle || this.wantMaybeSingle) return { data: inserted[0], error: null };
        return { data: inserted, error: null };
      }

      let matched = rows.filter(r => this.filters.every(fn => fn(r)));

      if (this.op === 'update') {
        const updated = [];
        for (const r of matched) {
          Object.assign(r, this.payload);
          updated.push({ ...r });
        }
        if (this.wantSingle) return updated.length ? { data: updated[0], error: null } : { data: null, error: { message: 'not found' } };
        if (this.wantMaybeSingle) return { data: updated[0] || null, error: null };
        return { data: updated, error: null };
      }

      if (this.op === 'delete') {
        const matchedSet = new Set(matched);
        tables[this.table] = rows.filter(r => !matchedSet.has(r));
        applyCascadeDelete(this.table, matched);
        return { data: matched.map(r => ({ ...r })), error: null };
      }

      // select
      if (this.orderBy) {
        const { col, asc } = this.orderBy;
        matched = [...matched].sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (this.limitN != null) matched = matched.slice(0, this.limitN);
      const copy = matched.map(r => ({ ...r }));
      if (this.wantSingle) return copy.length ? { data: copy[0], error: null } : { data: null, error: { message: 'not found' } };
      if (this.wantMaybeSingle) return { data: copy[0] || null, error: null };
      return { data: copy, error: null };
    }
  }

  return {
    tables,
    storageMap: storage,
    users,
    setFailStorageRemoveFor(path) { failStorageRemoveFor = path; },
    from(table) { return new Query(table); },
    async rpc(name, args) {
      if (name === 'wi9ayah_check_rate_limit') {
        const n = (rateHits.get(args.p_bucket_key) || 0) + 1;
        rateHits.set(args.p_bucket_key, n);
        return { data: n <= args.p_max_hits, error: null };
      }
      return { data: null, error: { message: 'unknown rpc' } };
    },
    auth: {
      async getUser(token) {
        const u = users.get(token);
        return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid token' } };
      }
    },
    storage: {
      from() {
        return {
          async createSignedUploadUrl(path) {
            return {
              data: { signedUrl: `https://mock-storage.local/upload/${path}`, token: `tok-${path}`, path },
              error: null
            };
          },
          async createSignedUrl(path, expiresIn, opts = {}) {
            if (!storage.has(path)) return { data: null, error: { message: 'not found' } };
            return {
              data: { signedUrl: `https://mock-storage.local/download/${path}?exp=${expiresIn}&dl=${encodeURIComponent(opts.download || '')}` },
              error: null
            };
          },
          async upload(path, bytes, opts = {}) {
            storage.set(path, {
              bytes: Buffer.from(bytes),
              contentType: opts.contentType || 'application/octet-stream',
              created_at: new Date().toISOString()
            });
            return { data: { path }, error: null };
          },
          async download(path) {
            const obj = storage.get(path);
            if (!obj) return { data: null, error: { message: 'not found' } };
            return { data: new Blob([obj.bytes], { type: obj.contentType }), error: null };
          },
          async remove(paths) {
            if (failStorageRemoveFor && paths.includes(failStorageRemoveFor)) {
              return { data: null, error: { message: 'simulated_storage_failure' } };
            }
            for (const p of paths) storage.delete(p);
            return { data: paths, error: null };
          },
          async list(prefix = '') {
            const seenDirs = new Set();
            const entries = [];
            for (const [key, val] of storage.entries()) {
              if (prefix && !key.startsWith(prefix + '/')) continue;
              const rel = prefix ? key.slice(prefix.length + 1) : key;
              const slash = rel.indexOf('/');
              if (slash > 0) {
                const dir = rel.slice(0, slash);
                if (!seenDirs.has(dir)) {
                  seenDirs.add(dir);
                  entries.push({ name: dir, id: null, metadata: null });
                }
              } else {
                entries.push({ name: rel, id: key, metadata: { size: val.bytes.length }, created_at: val.created_at });
              }
            }
            return { data: entries, error: null };
          }
        };
      }
    }
  };
}

function invokeHandler(handler, { method = 'POST', body = undefined, headers = {}, query = {} }) {
  return new Promise(resolve => {
    let statusCode = 200;
    const res = {
      status(code) { statusCode = code; return this; },
      setHeader() {},
      json(data) { resolve({ status: statusCode, body: data }); },
      writeHead(code) { statusCode = code; },
      end(raw) { resolve({ status: statusCode, body: JSON.parse(raw) }); }
    };
    const req = {
      method,
      body,
      headers,
      query,
      url: '/' + (Object.keys(query).length ? '?' + new URLSearchParams(query).toString() : ''),
      socket: { remoteAddress: '127.0.0.1' }
    };
    Promise.resolve(handler(req, res));
  });
}

test('full lifecycle: multi-file intake, tracking, addition, admin authz, and 48h retention', async () => {
  const db = createMockSupabase();
  let clockMs = Date.UTC(2026, 11, 22, 12, 0, 0);
  const nowFn = () => new Date(clockMs);

  const sentEmails = [];
  let failMail = false;
  const mockFetch = async (_url, init) => {
    if (failMail) return { ok: false, status: 500 };
    sentEmails.push(JSON.parse(init.body));
    return { ok: true, status: 200 };
  };

  const config = {
    db,
    mailKey: 're_test_123',
    mailFrom: 'WI9AYAH PRO <noreply@wi9ayah.pro>',
    recipient: PRIVATE_RECIPIENT,
    tokenSecret: 'upload-hmac-secret',
    rateLimitSalt: 'salt-123',
    allowedOrigins: []
  };

  const intake = createIntakeHandler({ getConfig: () => config, fetchImpl: mockFetch, nowFn });
  const track = createTrackHandler({ getConfig: () => config, fetchImpl: mockFetch, nowFn });
  const admin = createAdminHandler({ getConfig: () => config, fetchImpl: mockFetch, nowFn });
  const cleanup = createCleanupHandler({ getDb: () => db, getCronSecret: () => 'cron-secret-xyz', nowFn });

  // Seed one authorized admin and one non-admin authenticated user
  db.users.set('admin-jwt', { id: 'admin-1', email: 'owner@wi9ayah.pro' });
  db.users.set('stranger-jwt', { id: 'user-2', email: 'stranger@example.com' });
  db.tables.wi9ayah_admins.push({ user_id: 'admin-1', email: 'owner@wi9ayah.pro', role: 'owner' });

  // 1. Prepare multi-file request (PDF + DOC + DOCX)
  const prep = await invokeHandler(intake, {
    body: {
      action: 'prepare',
      first: 'أحمد',
      last: 'محمد',
      email: 'ahmed@student.edu',
      service: 'free',
      lang: 'ar',
      consent: true,
      text: 'ملخص البحث التجريبي',
      files: [
        { name: 'بحث.pdf', size: PDF_BYTES.length },
        { name: 'مقدمة.doc', size: DOC_BYTES.length },
        { name: 'فصل.docx', size: DOCX_BYTES.length }
      ]
    }
  });
  assert.equal(prep.status, 201);
  assert.match(prep.body.code, /^WIQ-[A-Z0-9]{6}$/);
  assert.equal(prep.body.uploadRequired, true);
  assert.equal(prep.body.uploads.length, 3);
  assert.equal(JSON.stringify(prep.body).includes(PRIVATE_RECIPIENT), false);

  // Upload bytes directly into mock Supabase Storage
  const fileBufs = [PDF_BYTES, DOC_BYTES, DOCX_BYTES];
  for (let i = 0; i < 3; i++) {
    await db.storage.from('wi9ayah-files').upload(prep.body.uploads[i].path, fileBufs[i], {
      contentType: prep.body.uploads[i].contentType
    });
  }

  // Tampered uploadToken rejected
  const badComplete = await invokeHandler(intake, {
    body: { action: 'complete', requestId: prep.body.requestId, uploadToken: 'invalid.token' }
  });
  assert.equal(badComplete.status, 403);

  // Complete request -> verifies magic bytes, links files to student & request, sends email with 3 attachments
  const done = await invokeHandler(intake, {
    body: { action: 'complete', requestId: prep.body.requestId, uploadToken: prep.body.uploadToken }
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.notification, 'sent');
  assert.equal(done.body.filesCount, 3);
  assert.equal(sentEmails.length, 1);
  assert.deepEqual(sentEmails[0].to, [PRIVATE_RECIPIENT]);
  assert.equal(sentEmails[0].attachments.length, 3);
  assert.equal(db.tables.wi9ayah_files.every(f => f.student_id && f.request_id === prep.body.requestId), true);

  // 2. Spoofed file rejected & rolled back cleanly
  const spoofPrep = await invokeHandler(intake, {
    body: {
      action: 'prepare',
      first: 'منى',
      last: 'سعيد',
      email: 'mona@student.edu',
      service: 'paid',
      consent: true,
      text: '',
      files: [{ name: 'not_really.pdf', size: 12 }]
    }
  });
  await db.storage.from('wi9ayah-files').upload(spoofPrep.body.uploads[0].path, Buffer.from('plain text!!'), {
    contentType: 'application/pdf'
  });
  const spoofDone = await invokeHandler(intake, {
    body: { action: 'complete', requestId: spoofPrep.body.requestId, uploadToken: spoofPrep.body.uploadToken }
  });
  assert.equal(spoofDone.status, 400);
  assert.equal(spoofDone.body.error, 'invalid_file_content');
  assert.equal(db.tables.wi9ayah_requests.some(r => r.id === spoofPrep.body.requestId), false);
  assert.equal(db.storageMap.has(spoofPrep.body.uploads[0].path), false);

  // 3. Cross-device tracking returns strictly non-PII info
  const lookup = await invokeHandler(track, { body: { action: 'lookup', code: prep.body.code } });
  assert.equal(lookup.status, 200);
  assert.equal(lookup.body.found, true);
  assert.equal(lookup.body.status, 'in_progress');
  assert.equal(lookup.body.filesCount, 3);
  const lookupJson = JSON.stringify(lookup.body);
  assert.equal(lookupJson.includes('ahmed@student.edu'), false);
  assert.equal(lookupJson.includes('بحث.pdf'), false);
  assert.equal(lookupJson.includes('ملخص البحث'), false);

  // 4. Cross-device addition with 24h wait period
  clockMs += 2 * 60 * 60 * 1000; // +2 hours
  const addRes = await invokeHandler(track, {
    body: {
      action: 'add',
      code: prep.body.code,
      text: 'ملحق إضافي',
      files: [{ name: 'ملحق.pdf', content: PDF_BYTES.toString('base64') }]
    }
  });
  assert.equal(addRes.status, 201);
  assert.equal(addRes.body.notification, 'sent');
  assert.equal(Date.parse(addRes.body.waitUntil) - clockMs, 24 * 60 * 60 * 1000);
  assert.equal(sentEmails.length, 2);
  assert.match(sentEmails[1].subject, /Addition/);

  // 5. Email failure never silently hides failure
  failMail = true;
  const mailFailReq = await invokeHandler(intake, {
    body: {
      action: 'prepare',
      first: 'أحمد',
      last: 'محمد',
      email: 'AHMED@student.edu',
      service: 'paid',
      consent: true,
      text: 'طلب ثانٍ عند تعطل البريد',
      files: []
    }
  });
  assert.equal(mailFailReq.status, 201);
  assert.equal(mailFailReq.body.notification, 'failed');
  failMail = false;

  // 6. Admin authz & student card grouping (zero sample records!)
  assert.equal((await invokeHandler(admin, { method: 'GET' })).status, 401);
  assert.equal((await invokeHandler(admin, { method: 'GET', headers: { authorization: 'Bearer stranger-jwt' } })).status, 403);

  const adminList = await invokeHandler(admin, { method: 'GET', headers: { authorization: 'Bearer admin-jwt' } });
  assert.equal(adminList.status, 200);
  // Both requests belong to أحمد محمد -> 1 student card with 2 requests!
  assert.equal(adminList.body.stats.students, 1);
  assert.equal(adminList.body.stats.requests, 2);
  assert.equal(adminList.body.stats.files, 4);
  assert.equal(adminList.body.stats.additions, 1);
  assert.equal(JSON.stringify(adminList.body).includes('WIQ-DEMO'), false);

  // Admin signed download URL
  const firstFileId = adminList.body.students[0].requests.find(r => r.code === prep.body.code).files[0].id;
  const dl = await invokeHandler(admin, {
    method: 'GET',
    headers: { authorization: 'Bearer admin-jwt' },
    query: { action: 'file', id: firstFileId }
  });
  assert.equal(dl.status, 200);
  assert.match(dl.body.url, /download/);

  // Admin retry failed email
  const secondReq = adminList.body.students[0].requests.find(r => r.code === mailFailReq.body.code);
  const retry = await invokeHandler(admin, {
    method: 'PATCH',
    headers: { authorization: 'Bearer admin-jwt' },
    body: { action: 'retry_notification', kind: 'request', id: secondReq.id }
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.notificationState, 'sent');

  // 7. Cron endpoint authentication
  assert.equal((await invokeHandler(cleanup, { method: 'GET' })).status, 401);
  assert.equal((await invokeHandler(cleanup, { method: 'GET', headers: { authorization: 'Bearer wrong' } })).status, 401);

  // 8. Retention expiration test!
  // Create an active request AFTER moving forward 47 hours so first request expires while second is still valid.
  clockMs += 47 * 60 * 60 * 1000; // Now +49h from first request, +47h from second request? Wait:
  // Request 1 created at T+0 (expires T+48h) -> EXPIRED at T+49h!
  // Request 2 created at T+2h (expires T+50h) -> STILL ACTIVE at T+49h!
  // Add an old orphan storage object (> 1h old) and an expired rate-limit bucket.
  db.storageMap.set('orphan-req/old.pdf', {
    bytes: PDF_BYTES,
    contentType: 'application/pdf',
    created_at: new Date(clockMs - 2 * 60 * 60 * 1000).toISOString()
  });
  db.storageMap.set('fresh-req/uploading.pdf', {
    bytes: PDF_BYTES,
    contentType: 'application/pdf',
    created_at: new Date(clockMs - 5 * 60 * 1000).toISOString()
  });
  db.tables.wi9ayah_rate_limits.push(
    { bucket_key: 'expired', hits: 5, expires_at: new Date(clockMs - 1000).toISOString() },
    { bucket_key: 'active', hits: 1, expires_at: new Date(clockMs + 3600_000).toISOString() }
  );

  // First test dry-run: reports expired items without deleting anything
  const dry = await runRetentionCleanup({ db, now: nowFn(), dryRun: true });
  assert.equal(dry.expiredRequestsFound, 1);
  assert.equal(dry.expiredFilesFound, 4);
  assert.equal(dry.orphanStorageObjectsFound, 1);
  assert.equal(db.tables.wi9ayah_requests.length, 2);

  // Test storage deletion failure safeguard: DB row must NOT be dropped if binary removal fails!
  const firstStoredPath = db.tables.wi9ayah_files[0].storage_path;
  db.setFailStorageRemoveFor(firstStoredPath);
  const failedRun = await runRetentionCleanup({ db, now: nowFn(), dryRun: false });
  assert.ok(failedRun.errors.length > 0);
  assert.equal(failedRun.deletedStorageObjects, 1); // unrelated old orphan swept safely
  assert.equal(failedRun.deletedRateLimits, 1); // expired rate limit swept independently
  assert.equal(db.tables.wi9ayah_requests.some(r => r.tracking_code === prep.body.code), true);
  db.setFailStorageRemoveFor(null);

  // Now real cleanup succeeds through /api/cleanup!
  const cleanRes = await invokeHandler(cleanup, {
    method: 'POST',
    headers: { authorization: 'Bearer cron-secret-xyz' }
  });
  assert.equal(cleanRes.status, 200);
  assert.equal(cleanRes.body.deletedRequests, 1);
  assert.equal(cleanRes.body.deletedAdditions, 1);
  assert.equal(cleanRes.body.deletedFiles, 4);
  assert.equal(cleanRes.body.deletedStorageObjects, 4); // 4 retried request/addition files
  assert.equal(cleanRes.body.deletedRateLimits, 0); // already deleted in previous run

  // Expired request gone; active request & student kept; fresh upload untouched; expired rate limit gone!
  assert.equal(db.tables.wi9ayah_requests.length, 1);
  assert.equal(db.tables.wi9ayah_requests[0].tracking_code, mailFailReq.body.code);
  assert.equal(db.tables.wi9ayah_students.length, 1);
  assert.equal(db.storageMap.has('orphan-req/old.pdf'), false);
  assert.equal(db.storageMap.has('fresh-req/uploading.pdf'), true);
  assert.equal(db.tables.wi9ayah_rate_limits.length, 1);
  assert.equal(db.tables.wi9ayah_rate_limits[0].bucket_key, 'active');

  // Expired tracking lookup returns not found
  const expiredLookup = await invokeHandler(track, { body: { action: 'lookup', code: prep.body.code } });
  assert.equal(expiredLookup.body.found, false);

  // Advance past second request's 48h expiry -> student row is also purged cleanly!
  clockMs += 2 * 60 * 60 * 1000;
  const finalCleanup = await runRetentionCleanup({ db, now: nowFn(), dryRun: false });
  assert.equal(finalCleanup.deletedRequests, 1);
  assert.equal(finalCleanup.deletedStudents, 1);
  assert.equal(db.tables.wi9ayah_requests.length, 0);
  assert.equal(db.tables.wi9ayah_students.length, 0);
  assert.equal(db.tables.wi9ayah_files.length, 0);
});

test('intake fails closed with 503 when disabled', async () => {
  const intake = createIntakeHandler({ getConfig: () => null });
  const res = await invokeHandler(intake, { body: {} });
  assert.equal(res.status, 503);
  assert.equal(res.body.error, 'service_unavailable');
});

test('cleanup fails closed with 503 when CRON_SECRET missing', async () => {
  const cleanup = createCleanupHandler({ getCronSecret: () => '', getDb: () => createMockSupabase() });
  const res = await invokeHandler(cleanup, { method: 'GET' });
  assert.equal(res.status, 503);
});

test('intake saves request and returns notification=skipped when email is not configured yet', async () => {
  const db = createMockSupabase();
  const config = {
    db,
    mailKey: '',
    mailFrom: '',
    recipient: PRIVATE_RECIPIENT,
    mailConfigured: false,
    tokenSecret: 'upload-hmac-secret',
    rateLimitSalt: 'salt-123',
    allowedOrigins: []
  };
  const intake = createIntakeHandler({ getConfig: () => config });
  const res = await invokeHandler(intake, {
    body: {
      action: 'prepare',
      first: 'خالد',
      last: 'يوسف',
      email: 'khaled@student.edu',
      service: 'free',
      lang: 'ar',
      consent: true,
      text: 'طلب محفوظ مباشرة في لوحة التحكم',
      files: []
    }
  });
  assert.equal(res.status, 201);
  assert.match(res.body.code, /^WIQ-[A-Z0-9]{6}$/);
  assert.equal(res.body.notification, 'skipped');
  assert.equal(db.tables.wi9ayah_requests.length, 1);
  assert.equal(db.tables.wi9ayah_requests[0].notification_state, 'skipped');
});
