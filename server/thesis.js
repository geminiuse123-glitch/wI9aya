import { randomUUID } from 'node:crypto';
import { getAccountConfig } from './config.js';
import { getBearerToken, getQueryParam, isOriginAllowed, readJsonBody, respond } from './http.js';
import { checkRateLimit } from './rateLimit.js';
import { generateThesisCode, validateThesisInquiry } from './validation.js';

export function createThesisHandler({
  getConfig = getAccountConfig,
  nowFn = () => new Date()
} = {}) {
  return async function thesisHandler(req, res) {
    const config = getConfig();
    if (!config) return respond(res, 503, { error: 'service_unavailable' });

    // Public anonymous verified reviews endpoint (first name + star rating + comment only)
    if (req.method === 'GET' && getQueryParam(req, 'action') === 'reviews') {
      try {
        const { data: reqs, error } = await config.db
          .from('wi9ayah_requests')
          .select('student_id, rating, feedback_comment, doc_type, rated_at')
          .gte('rating', 4)
          .order('rated_at', { ascending: false })
          .limit(12);

        if (error || !reqs?.length) return respond(res, 200, { reviews: [] });

        const withComments = reqs.filter(r => r.feedback_comment && r.feedback_comment.trim().length >= 6);
        if (!withComments.length) return respond(res, 200, { reviews: [] });

        const studentIds = [...new Set(withComments.map(r => r.student_id).filter(Boolean))];
        const namesById = new Map();
        if (studentIds.length) {
          const { data: stus } = await config.db
            .from('wi9ayah_students')
            .select('id, first_name')
            .in('id', studentIds);
          for (const s of stus || []) namesById.set(s.id, s.first_name);
        }

        const reviews = withComments.slice(0, 6).map(r => ({
          name: namesById.get(r.student_id) || 'طالب جامعي',
          rating: r.rating,
          comment: r.feedback_comment.trim().slice(0, 260),
          docType: r.doc_type || 'other',
          ratedAt: r.rated_at || null
        }));
        return respond(res, 200, { reviews });
      } catch {
        return respond(res, 200, { reviews: [] });
      }
    }

    if (req.method !== 'POST') {
      return respond(res, 405, { error: 'method_not_allowed' });
    }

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
