import { randomUUID } from 'node:crypto';
import { getAccountConfig } from './config.js';
import { getBearerToken, isOriginAllowed, readJsonBody, respond } from './http.js';
import { checkRateLimit } from './rateLimit.js';
import { generateThesisCode, validateThesisInquiry } from './validation.js';

export function createThesisHandler({
  getConfig = getAccountConfig,
  nowFn = () => new Date()
} = {}) {
  return async function thesisHandler(req, res) {
    if (req.method !== 'POST') {
      return respond(res, 405, { error: 'method_not_allowed' });
    }

    const config = getConfig();
    if (!config) return respond(res, 503, { error: 'service_unavailable' });

    if (!isOriginAllowed(req, config.allowedOrigins)) {
      return respond(res, 403, { error: 'forbidden_origin' });
    }

    const rl = await checkRateLimit({
      db: config.db,
      req,
      action: 'thesis_inquiry',
      maxHits: 10,
      windowSeconds: 3600,
      salt: config.rateLimitSalt
    });
    if (!rl.allowed) return respond(res, 429, { error: 'rate_limited' });

    let body;
    try {
      body = await readJsonBody(req, 64_000);
    } catch {
      return respond(res, 400, { error: 'invalid_request' });
    }

    const parsed = validateThesisInquiry(body);
    if (parsed.error) return respond(res, 400, { error: parsed.error });
    const data = parsed.data;

    // Optional link to logged-in student account if Bearer token present
    let studentId = null;
    const token = getBearerToken(req);
    if (token) {
      try {
        const { data: userRes } = await config.db.auth.getUser(token);
        if (userRes?.user?.id) {
          const { data: stu } = await config.db
            .from('wi9ayah_students')
            .select('id')
            .eq('user_id', userRes.user.id)
            .maybeSingle();
          if (stu?.id) studentId = stu.id;
        }
      } catch { /* guest inquiry allowed */ }
    }

    const nowIso = nowFn().toISOString();

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateThesisCode();
      const { data: inserted, error } = await config.db
        .from('wi9ayah_thesis_inquiries')
        .insert({
          id: randomUUID(),
          student_id: studentId,
          reference_code: code,
          first_name: data.first,
          last_name: data.last,
          whatsapp: data.whatsapp,
          degree: data.degree,
          topic: data.topic,
          notes: data.notes,
          status: 'new',
          client_language: data.lang,
          created_at: nowIso,
          updated_at: nowIso
        })
        .select('id, reference_code, degree, created_at')
        .single();

      if (!error && inserted) {
        return respond(res, 201, {
          ok: true,
          code: inserted.reference_code,
          degree: inserted.degree,
          createdAt: inserted.created_at
        });
      }
      if (error?.code !== '23505') {
        return respond(res, 502, { error: 'save_failed' });
      }
    }

    return respond(res, 502, { error: 'save_failed' });
  };
}

export default createThesisHandler();
