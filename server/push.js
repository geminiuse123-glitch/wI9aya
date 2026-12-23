import * as webpush from 'web-push';

/**
 * Returns Web Push configuration if VAPID keys are configured in environment.
 */
export function getVapidConfig(env = process.env) {
  const publicKey = (env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (env.VAPID_SUBJECT || 'mailto:support@wi9ayah.pro').trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

/**
 * Sends a Web Push notification to all registered devices for a student.
 * Silently no-ops if VAPID keys are not set, and deletes expired (404/410) endpoints.
 */
export async function sendPushToStudent({ db, studentId, title, body, url = '/account', tag = 'wi9ayah', env = process.env }) {
  const vapid = getVapidConfig(env);
  if (!vapid || !db || !studentId) return { sent: 0, configured: false };

  try {
    const { data: subs, error } = await db
      .from('wi9ayah_push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('student_id', studentId);

    if (error || !subs?.length) return { sent: 0, configured: true };

    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    const payload = JSON.stringify({ title, body, url, tag });

    let sent = 0;
    const staleIds = [];

    await Promise.all(
      subs.map(async sub => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            payload,
            { TTL: 86_400 }
          );
          sent++;
        } catch (err) {
          const status = err?.statusCode || 0;
          if (status === 404 || status === 410) staleIds.push(sub.id);
        }
      })
    );

    if (staleIds.length) {
      try {
        await db.from('wi9ayah_push_subscriptions').delete().in('id', staleIds);
      } catch {
        // Ignore stale cleanup failures
      }
    }

    return { sent, configured: true };
  } catch {
    return { sent: 0, configured: true };
  }
}
