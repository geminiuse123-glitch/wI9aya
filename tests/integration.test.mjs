import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createAccountHandler } from '../server/account.js';
import { createAdminHandler } from '../server/admin.js';
import { createCleanupHandler } from '../server/cleanup.js';
import { createIntakeHandler } from '../server/intake.js';
import { runRetentionCleanup } from '../server/retention.js';
import { createThesisHandler } from '../server/thesis.js';
import { createTrackHandler } from '../server/track.js';

const PDF_BYTES = Buffer.from('%PDF-1.7\n%mock pdf\n', 'ascii');
const DOC_BYTES = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x01, 0x02]);
const DOCX_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

function createMockSupabase() {
  const tables = {
    wi9ayah_admins: [],
    wi9ayah_students: [],
    wi9ayah_requests: [],
    wi9ayah_additions: [],
    wi9ayah_files: [],
    wi9ayah_support_messages: [],
    wi9ayah_rate_limits: [],
    wi9ayah_thesis_inquiries: [],
    wi9ayah_push_subscriptions: []
  };
  const storageMap = new Map();
  const usersByToken = new Map();
  const usersById = new Map();
  const rateHits = new Map();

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
    if (andMatch) return andMatch[1].split(',').every(matchCond);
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
    upsert(data, opts = {}) { this.op = 'upsert'; this.payload = Array.isArray(data) ? data : [data]; this.onConflict = opts.onConflict || 'id'; return this; }
    update(data) { this.op = 'update'; this.payload = data; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(col, val) { this.filters.push(r => r[col] === val); return this; }
    is(col, val) { this.filters.push(r => (val === null ? r[col] == null : r[col] === val)); return this; }
    in(col, vals) { const set = new Set(vals); this.filters.push(r => set.has(r[col])); return this; }
    gte(col, val) { this.filters.push(r => r[col] != null && r[col] >= val); return this; }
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
        return this.wantSingle || this.wantMaybeSingle ? { data: inserted[0], error: null } : { data: inserted, error: null };
      }

      if (this.op === 'upsert') {
        const upserted = [];
        const conflictKey = this.onConflict || 'id';
        for (const item of this.payload) {
          const existing = rows.find(r => r[conflictKey] === item[conflictKey]);
          if (existing) {
            Object.assign(existing, item);
            upserted.push({ ...existing });
          } else {
            const rec = { id: item.id || randomUUID(), ...item };
            rows.push(rec);
            upserted.push({ ...rec });
          }
        }
        return this.wantSingle || this.wantMaybeSingle ? { data: upserted[0], error: null } : { data: upserted, error: null };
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
    storageMap,
    usersByToken,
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
      admin: {
        async createUser({ email, user_metadata, email_confirm }) {
          if ([...usersById.values()].some(u => u.email.toLowerCase() === email.toLowerCase())) {
            return { data: null, error: { message: 'User already registered' } };
          }
          const user = { id: randomUUID(), email, email_confirmed_at: email_confirm ? new Date().toISOString() : null, user_metadata };
          usersById.set(user.id, user);
          usersByToken.set(`jwt-${email}`, user);
          return { data: { user }, error: null };
        },
        async deleteUser(id) {
          usersById.delete(id);
          return { data: {}, error: null };
        },
        async updateUserById(id, patch) {
          const u = usersById.get(id);
          if (u) Object.assign(u, patch);
          return { data: { user: u }, error: null };
        }
      },
      async getUser(token) {
        const u = usersByToken.get(token);
        return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid token' } };
      }
    },
    storage: {
      from(bucket) {
        const key = (path) => `${bucket}:${path}`;
        return {
          async createSignedUploadUrl(path) {
            return { data: { signedUrl: `https://mock/${bucket}/${path}`, token: `tok-${path}`, path }, error: null };
          },
          async createSignedUrl(path, expiresIn) {
            if (!storageMap.has(key(path))) return { data: null, error: { message: 'not found' } };
            return { data: { signedUrl: `https://mock/dl/${bucket}/${path}?exp=${expiresIn}` }, error: null };
          },
          async upload(path, bytes, opts = {}) {
            storageMap.set(key(path), { bytes: Buffer.from(bytes), contentType: opts.contentType, created_at: new Date().toISOString() });
            return { data: { path }, error: null };
          },
          async download(path) {
            const obj = storageMap.get(key(path));
            if (!obj) return { data: null, error: { message: 'not found' } };
            return { data: new Blob([obj.bytes], { type: obj.contentType }), error: null };
          },
          async remove(paths) {
            for (const p of paths) storageMap.delete(key(p));
            return { data: paths, error: null };
          },
          async list(prefix = '') {
            const fullPrefix = `${bucket}:${prefix ? prefix + '/' : ''}`;
            const seenDirs = new Set();
            const entries = [];
            for (const [k, val] of storageMap.entries()) {
              if (!k.startsWith(fullPrefix)) continue;
              const rel = k.slice(fullPrefix.length);
              const slash = rel.indexOf('/');
              if (slash > 0) {
                const dir = rel.slice(0, slash);
                if (!seenDirs.has(dir)) {
                  seenDirs.add(dir);
                  entries.push({ name: dir, id: null, metadata: null });
                }
              } else {
                entries.push({ name: rel, id: k, metadata: { size: val.bytes.length }, created_at: val.created_at });
              }
            }
            return { data: entries, error: null };
          }
        };
      }
    }
  };
}

function invoke(handler, { method = 'POST', body = undefined, headers = {}, query = {} }) {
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

test('full account lifecycle: instant signup, avatar, auth-gated free intake, addition/merge wait, deliverables, support chat, and retention preserving accounts', async () => {
  const db = createMockSupabase();
  let clockMs = Date.UTC(2026, 11, 22, 12, 0, 0);
  const nowFn = () => new Date(clockMs);

  const config = {
    db,
    mailKey: '',
    mailFrom: '',
    recipient: '',
    mailConfigured: false,
    tokenSecret: 'hmac-secret-test',
    rateLimitSalt: 'salt-test',
    allowedOrigins: []
  };

  const account = createAccountHandler({ getConfig: () => config, nowFn });
  const intake = createIntakeHandler({ getConfig: () => config, nowFn });
  const track = createTrackHandler({ getConfig: () => config, nowFn });
  const admin = createAdminHandler({ getConfig: () => config, nowFn });
  const thesis = createThesisHandler({ getConfig: () => config, nowFn });
  const cleanup = createCleanupHandler({ getDb: () => db, getCronSecret: () => 'cron-xyz', nowFn });

  // Seed admin user
  db.usersByToken.set('admin-jwt', { id: 'admin-1', email: 'owner@wi9ayah.pro' });
  db.tables.wi9ayah_admins.push({ user_id: 'admin-1', email: 'owner@wi9ayah.pro', role: 'owner' });

  // 1. Signup WITHOUT email confirmation + avatar upload + terms accepted
  const s1 = await invoke(account, {
    body: {
      action: 'signup',
      first: 'أحمد',
      last: 'علي',
      email: 'ahmed@student.edu',
      password: 'Password123!',
      terms: true,
      avatar: { name: 'avatar.png', content: PNG_BYTES.toString('base64') }
    }
  });
  assert.equal(s1.status, 201);
  assert.equal(s1.body.ok, true);
  const jwt1 = 'jwt-ahmed@student.edu';

  // Signup without avatar must be rejected!
  const missingAvatar = await invoke(account, {
    body: { action: 'signup', first: 'بلا', last: 'صورة', email: 'noavatar@student.edu', password: 'Password123!', terms: true }
  });
  assert.equal(missingAvatar.status, 400);
  assert.equal(missingAvatar.body.error, 'avatar_required');

  // Duplicate email rejected
  assert.equal((await invoke(account, {
    body: { action: 'signup', first: 'X', last: 'Y', email: 'ahmed@student.edu', password: 'Password123!', terms: true, avatar: { name: 'a.png', content: PNG_BYTES.toString('base64') } }
  })).status, 409);

  // Second student account (for ownership check)
  await invoke(account, {
    body: { action: 'signup', first: 'منى', last: 'حسن', email: 'mona@student.edu', password: 'Password123!', terms: true, avatar: { name: 'm.png', content: PNG_BYTES.toString('base64') } }
  });
  const jwt2 = 'jwt-mona@student.edu';

  // 2. Unauthenticated request submission rejected (401)
  assert.equal((await invoke(intake, { body: { action: 'prepare', text: 'hi', consent: true } })).status, 401);

  // 3. Paid service blocked ("coming soon")
  const paidAttempt = await invoke(intake, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'prepare', service: 'paid', text: 'ماجستير', consent: true, files: [] }
  });
  assert.equal(paidAttempt.status, 400);
  assert.equal(paidAttempt.body.error, 'service_coming_soon');

  // 4. Student 1 submits free multi-file request (PDF + DOCX) WITH formatting prefs
  const prep = await invoke(intake, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: {
      action: 'prepare',
      service: 'free',
      lang: 'ar',
      consent: true,
      text: 'ملخص البحث',
      docType: 'university_research',
      citationStyle: 'apa',
      fontChoice: 'cairo',
      lineSpacing: '1.5',
      formattingNotes: 'يرجى إضافة فهرس',
      files: [{ name: 'بحث.pdf', size: PDF_BYTES.length }, { name: 'مسودة.docx', size: DOCX_BYTES.length }]
    }
  });
  assert.equal(prep.status, 201);
  await db.storage.from('wi9ayah-files').upload(prep.body.uploads[0].path, PDF_BYTES, { contentType: 'application/pdf' });
  await db.storage.from('wi9ayah-files').upload(prep.body.uploads[1].path, DOCX_BYTES, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const done = await invoke(intake, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'complete', requestId: prep.body.requestId, uploadToken: prep.body.uploadToken }
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.notification, 'skipped');

  // 5. Student 2 cannot add files to Student 1's request (403)
  const hijack = await invoke(track, {
    headers: { authorization: `Bearer ${jwt2}` },
    body: { action: 'add', code: prep.body.code, text: 'hack', files: [] }
  });
  assert.equal(hijack.status, 403);

  // 6. Student 1 adds new file -> enters waiting_merge status + 24h wait!
  const addRes = await invoke(track, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'add', code: prep.body.code, text: 'ملحق', files: [{ name: 'ملحق.doc', content: DOC_BYTES.toString('base64') }] }
  });
  assert.equal(addRes.status, 201);
  const lk = await invoke(track, { body: { action: 'lookup', code: prep.body.code } });
  assert.equal(lk.body.status, 'waiting_merge');

  // 7. Support chat: student sends -> admin sees unread -> admin replies -> student sees unread!
  const m1 = await invoke(account, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'send_message', body: 'متى يجهز التنسيق؟' }
  });
  assert.equal(m1.status, 201);

  const adminList = await invoke(admin, { method: 'GET', headers: { authorization: 'Bearer admin-jwt' } });
  assert.equal(adminList.status, 200);
  assert.equal(adminList.body.stats.unreadSupport, 1);
  assert.ok(Array.isArray(adminList.body.notifications));
  assert.equal(adminList.body.notifications.some(n => n.kind === 'new_request' && n.trackingCode === prep.body.code), true);
  assert.equal(adminList.body.notifications.some(n => n.kind === 'new_addition' && n.trackingCode === prep.body.code), true);
  assert.equal(adminList.body.notifications.some(n => n.kind === 'support_message'), true);
  const stuCard = adminList.body.students.find(s => s.email === 'ahmed@student.edu');
  assert.ok(stuCard.avatarUrl); // signed avatar URL returned!

  const reply = await invoke(admin, {
    headers: { authorization: 'Bearer admin-jwt' },
    body: { action: 'reply_support', studentId: stuCard.id, body: 'سيكون جاهزاً خلال ساعات.' }
  });
  assert.equal(reply.status, 201);

  // 8. Admin uploads completed deliverable PDF to student's request
  const dPrep = await invoke(admin, {
    headers: { authorization: 'Bearer admin-jwt' },
    body: {
      action: 'prepare_deliverable',
      requestId: prep.body.requestId,
      deliveryNote: 'تم التنسيق الكامل بنجاح',
      files: [{ name: 'بحث_منسق.pdf', size: PDF_BYTES.length }]
    }
  });
  assert.equal(dPrep.status, 201);
  await db.storage.from('wi9ayah-files').upload(dPrep.body.uploads[0].path, PDF_BYTES, { contentType: 'application/pdf' });
  const dDone = await invoke(admin, {
    headers: { authorization: 'Bearer admin-jwt' },
    body: {
      action: 'complete_deliverable',
      requestId: prep.body.requestId,
      uploadToken: dPrep.body.uploadToken,
      deliveryNote: 'تم التنسيق الكامل بنجاح'
    }
  });
  assert.equal(dDone.status, 200);

  // 9. Student opens /api/account?action=me -> sees deliverable + unread reply!
  const me = await invoke(account, { method: 'GET', headers: { authorization: `Bearer ${jwt1}` }, query: { action: 'me' } });
  assert.equal(me.status, 200);
  assert.equal(me.body.unreadSupportCount, 1);
  assert.equal(me.body.requests[0].status, 'completed');
  assert.equal(me.body.requests[0].deliverables.length, 1);
  assert.equal(me.body.requests[0].deliveryNote, 'تم التنسيق الكامل بنجاح');
  assert.equal(me.body.requests[0].docType, 'university_research');
  assert.equal(me.body.requests[0].citationStyle, 'apa');
  assert.equal(me.body.requests[0].fontChoice, 'cairo');
  assert.equal(me.body.requests[0].lineSpacing, '1.5');

  // 9b. Post-delivery rating & single minor revision limit (409 on 2nd attempt)
  const rateRes = await invoke(account, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'rate_request', requestId: prep.body.requestId, rating: 5, comment: 'عمل ممتاز جداً' }
  });
  assert.equal(rateRes.status, 200);
  assert.equal(rateRes.body.rating, 5);

  const rev1 = await invoke(account, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'request_revision', requestId: prep.body.requestId, note: 'تكبير خط العنوان الأول' }
  });
  assert.equal(rev1.status, 200);
  assert.equal(rev1.body.status, 'in_progress');
  assert.equal(rev1.body.revisionCount, 1);

  const rev2 = await invoke(account, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'request_revision', requestId: prep.body.requestId, note: 'محاولة ثانية' }
  });
  assert.equal(rev2.status, 409);
  assert.equal(rev2.body.error, 'revision_limit_reached');

  // 9c. Push key endpoint + subscribe / remove
  const pushKey = await invoke(account, { method: 'GET', query: { action: 'push_key' } });
  assert.equal(pushKey.status, 200);
  assert.equal(pushKey.body.enabled, false);
  const subSave = await invoke(account, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: {
      action: 'save_push_subscription',
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/student-sub-123456',
        keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) }
      }
    }
  });
  assert.equal(subSave.status, 200);
  assert.equal(db.tables.wi9ayah_push_subscriptions.length, 1);
  const subDel = await invoke(account, {
    headers: { authorization: `Bearer ${jwt1}` },
    body: { action: 'remove_push_subscription', endpoint: 'https://fcm.googleapis.com/fcm/send/student-sub-123456' }
  });
  assert.equal(subDel.status, 200);
  assert.equal(db.tables.wi9ayah_push_subscriptions.length, 0);

  // 9d. Paid thesis inquiry submission + admin list + status update + delete
  const ths = await invoke(thesis, {
    body: {
      first: 'سارة',
      last: 'محمد',
      whatsapp: '+201001234567',
      degree: 'master',
      topic: 'أثر التعليم الرقمي في الجامعات',
      notes: 'تخصص تربية',
      lang: 'ar'
    }
  });
  assert.equal(ths.status, 201);
  assert.match(ths.body.code, /^THS-[A-Z0-9]{6}$/);

  const adminWithThesis = await invoke(admin, { method: 'GET', headers: { authorization: 'Bearer admin-jwt' } });
  assert.equal(adminWithThesis.status, 200);
  assert.equal(adminWithThesis.body.thesisInquiries.length, 1);
  assert.equal(adminWithThesis.body.stats.thesisNew, 1);
  assert.equal(adminWithThesis.body.notifications.some(n => n.kind === 'thesis_inquiry' && n.trackingCode === ths.body.code), true);
  assert.equal(adminWithThesis.body.notifications.some(n => n.kind === 'revision_requested' && n.trackingCode === prep.body.code), true);

  const thesisId = adminWithThesis.body.thesisInquiries[0].id;
  const thsUpd = await invoke(admin, {
    headers: { authorization: 'Bearer admin-jwt' },
    body: { action: 'update_thesis_status', thesisId, status: 'contacted' }
  });
  assert.equal(thsUpd.status, 200);
  assert.equal(thsUpd.body.status, 'contacted');

  const thsDel = await invoke(admin, {
    headers: { authorization: 'Bearer admin-jwt' },
    body: { action: 'delete_thesis', thesisId }
  });
  assert.equal(thsDel.status, 200);
  assert.equal(db.tables.wi9ayah_thesis_inquiries.length, 0);

  // Student downloads own deliverable, Student 2 is blocked (403)
  const delivId = me.body.requests[0].deliverables[0].id;
  assert.equal((await invoke(account, {
    method: 'GET', headers: { authorization: `Bearer ${jwt1}` }, query: { action: 'file', id: delivId }
  })).status, 200);
  assert.equal((await invoke(account, {
    method: 'GET', headers: { authorization: `Bearer ${jwt2}` }, query: { action: 'file', id: delivId }
  })).status, 403);

  // Public reviews endpoint returns anonymous verified 5-star feedback without email
  const pubRev = await invoke(thesis, { method: 'GET', query: { action: 'reviews' } });
  assert.equal(pubRev.status, 200);
  assert.equal(pubRev.body.reviews.length, 1);
  assert.equal(pubRev.body.reviews[0].name, 'أحمد');
  assert.equal(pubRev.body.reviews[0].rating, 5);
  assert.equal(pubRev.body.reviews[0].email, undefined);

  // 10. Verify 1-year retention: at +49h NOTHING is deleted!
  clockMs += 49 * 60 * 60 * 1000;
  const earlyClean = await invoke(cleanup, { method: 'POST', headers: { authorization: 'Bearer cron-xyz' } });
  assert.equal(earlyClean.status, 200);
  assert.equal(earlyClean.body.deletedRequests, 0);
  assert.equal(earlyClean.body.deletedFiles, 0);

  // Advance past 1 full year (+365 more days) -> expired request + ALL 4 files deleted,
  // AND registered student accounts + avatars stay intact!
  clockMs += 365 * 24 * 60 * 60 * 1000;
  const cleanRes = await invoke(cleanup, { method: 'POST', headers: { authorization: 'Bearer cron-xyz' } });
  assert.equal(cleanRes.status, 200);
  assert.equal(cleanRes.body.deletedRequests, 1);
  assert.equal(cleanRes.body.deletedFiles, 4); // 2 submitted + 1 addition + 1 deliverable
  assert.equal(cleanRes.body.deletedStorageObjects, 4);
  assert.equal(cleanRes.body.deletedStudents, 0); // registered accounts preserved!
  assert.equal(db.tables.wi9ayah_students.length, 2);
});
