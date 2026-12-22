import { createSupabaseAdmin, STORAGE_BUCKET } from './config.js';
import { getBearerToken, getQueryParam, respond } from './http.js';
import { runRetentionCleanup } from './retention.js';
import { safeEqualStrings } from './validation.js';

export function createCleanupHandler({
  getDb = () => createSupabaseAdmin(),
  getCronSecret = () => process.env.CRON_SECRET || '',
  nowFn = () => new Date()
} = {}) {
  return async function cleanupHandler(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') {
      return respond(res, 405, { error: 'method_not_allowed' });
    }

    const expectedSecret = getCronSecret();
    if (!expectedSecret) {
      return respond(res, 503, { error: 'cron_not_configured' });
    }

    const providedToken = getBearerToken(req);
    if (!providedToken || !safeEqualStrings(providedToken, expectedSecret)) {
      return respond(res, 401, { error: 'unauthorized' });
    }

    const db = getDb();
    if (!db) {
      return respond(res, 503, { error: 'service_unavailable' });
    }

    const dryRun = getQueryParam(req, 'dryRun') === '1' || getQueryParam(req, 'dryRun') === 'true';

    try {
      const summary = await runRetentionCleanup({
        db,
        bucket: STORAGE_BUCKET,
        now: nowFn(),
        dryRun
      });
      const status = summary.errors.length ? 207 : 200;
      return respond(res, status, summary);
    } catch {
      return respond(res, 500, { error: 'cleanup_failed' });
    }
  };
}

export default createCleanupHandler();
